"""The analysis agent as a LangGraph state machine.

    ingest_resume_to_memory -> extract -> retrieve+evaluate -> (followups) -> verdict

Each node appends to `trace`, which is what the UI shows while the run is in flight.
"""

import asyncio

from langgraph.graph import END, START, StateGraph
from supabase import Client

from ..config import get_settings
from ..services import memory as memory_service
from ..services.llm import structured
from ..services.redaction import redact
from . import prompts
from .state import (
    AgentState,
    EvidenceItem,
    Evaluation,
    FollowupItem,
    FollowupQuestion,
    RequirementList,
    ResumeIngest,
    Verdict,
    trace_event,
)

STATUS_SCORE = {"match": 100, "partial": 55, "gap": 10}
BAR_COLORS = ["bg-[#4361ee]", "bg-chart-3", "bg-destructive"]


class AnalysisAgent:
    """Holds the per-run dependencies the graph nodes need."""

    def __init__(self, db: Client, user_id: str) -> None:
        self.db = db
        self.user_id = user_id
        self.settings = get_settings()
        self.graph = self._build()

    # ------------------------------------------------------------- nodes

    async def ingest_resume_to_memory(self, state: AgentState) -> AgentState:
        """Extract projects & experience from the resume into Career Memory (near-verbatim).

        Runs before evaluate so vector search can use the new entries. Existing titles
        of the same kind are skipped so re-running analysis does not duplicate rows.
        """
        resume = redact(state["resume_text"])
        extracted = await structured(
            prompts.INGEST_RESUME_SYSTEM,
            f"RESUME:\n{resume}",
            ResumeIngest,
            temperature=0.1,
        )

        existing = memory_service.list_entries(self.db, kinds=["project", "experience"])
        seen = {
            (row["kind"], memory_service.normalize_title(row["title"])) for row in existing
        }

        created = 0
        skipped = 0

        for project in extracted.projects[:12]:
            title = project.title.strip()
            body = project.body.strip()
            if not title or not body:
                continue
            key = ("project", memory_service.normalize_title(title))
            if key in seen:
                skipped += 1
                continue
            row = (
                self.db.table("memory_entries")
                .insert(
                    {
                        "user_id": self.user_id,
                        "kind": "project",
                        "title": title,
                        "body": body,
                        "metadata": {
                            "role": project.role,
                            "year": project.year,
                            "impact": project.impact,
                            "tags": project.tags,
                            "source": "resume_ingest",
                        },
                        "verified": False,
                    }
                )
                .execute()
                .data[0]
            )
            await memory_service.reindex_entry(self.db, self.user_id, row)
            seen.add(key)
            created += 1

        for role in extracted.experience[:12]:
            title = role.title.strip()
            body = role.body.strip()
            if not title or not body:
                continue
            key = ("experience", memory_service.normalize_title(title))
            if key in seen:
                skipped += 1
                continue
            row = (
                self.db.table("memory_entries")
                .insert(
                    {
                        "user_id": self.user_id,
                        "kind": "experience",
                        "title": title,
                        "body": body,
                        "metadata": {
                            "role": role.role,
                            "period": role.period,
                            "source": "resume_ingest",
                        },
                        "verified": False,
                    }
                )
                .execute()
                .data[0]
            )
            await memory_service.reindex_entry(self.db, self.user_id, row)
            seen.add(key)
            created += 1

        detail = f"Added {created} entries to Career Memory"
        if skipped:
            detail += f" · skipped {skipped} already present"

        return {
            "memory_ingested": created,
            "trace": [
                *state.get("trace", []),
                trace_event("ingest", "Ingesting resume into Career Memory", detail),
            ],
        }

    async def extract(self, state: AgentState) -> AgentState:
        result = await structured(
            prompts.EXTRACT_SYSTEM.format(max_requirements=self.settings.max_requirements),
            f"JOB DESCRIPTION:\n{redact(state['jd_text'])}",
            RequirementList,
        )
        requirements = [r.model_dump() for r in result.requirements][: self.settings.max_requirements]
        return {
            "role": result.role or "Role",
            "company": result.company or "",
            "requirements": requirements,
            "trace": [
                *state.get("trace", []),
                trace_event(
                    "extract",
                    "Parsing job description",
                    f"{len(requirements)} requirements identified",
                ),
            ],
        }

    async def evaluate(self, state: AgentState) -> AgentState:
        resume = redact(state["resume_text"])
        evidence = await asyncio.gather(
            *(self._evaluate_one(req, resume) for req in state["requirements"])
        )
        matched = sum(1 for e in evidence if e["status"] == "match")
        return {
            "evidence": list(evidence),
            "trace": [
                *state.get("trace", []),
                trace_event("retrieve", "Searching Career Memory", "Vector search per requirement"),
                trace_event(
                    "evaluate",
                    "Scoring evidence",
                    f"{matched}/{len(evidence)} requirements fully evidenced",
                ),
            ],
        }

    async def ask_followups(self, state: AgentState) -> AgentState:
        weak = [
            item
            for item in state["evidence"]
            if item["status"] != "match" or item["confidence"] < self.settings.confidence_threshold
        ]
        followups = await asyncio.gather(*(self._followup_for(item) for item in weak))
        return {
            "followups": list(followups),
            "trace": [
                *state.get("trace", []),
                trace_event(
                    "followup",
                    "Preparing follow-up questions",
                    f"{len(followups)} requirements need your confirmation",
                ),
            ],
        }

    async def verdict(self, state: AgentState) -> AgentState:
        evidence = state["evidence"]
        lines = "\n".join(
            f"- [{e['status']} {e['confidence']:.2f}] {e['requirement']}\n"
            f"  resume: {e['resumeEvidence']}\n  memory: {e['memoryEvidence']}"
            for e in evidence
        )
        result = await structured(
            prompts.VERDICT_SYSTEM,
            f"ROLE: {state.get('role')} at {state.get('company')}\n\nREQUIREMENT VERDICTS:\n{lines}",
            Verdict,
        )
        return {
            "summary": result.summary,
            "recommendation": result.recommendation,
            "gaps": [g.model_dump() for g in result.gaps],
            "categories": build_categories(evidence),
            "overall": overall_score(evidence),
            "trace": [
                *state.get("trace", []),
                trace_event("verdict", "Writing recommendation", "Analysis complete"),
            ],
        }

    # ------------------------------------------------------------ helpers

    async def _evaluate_one(self, requirement: dict, resume: str) -> EvidenceItem:
        chunks = await memory_service.search(self.db, self.user_id, requirement["text"])
        memory_text = (
            "\n".join(f"- {c['content']} (similarity {c['similarity']:.2f})" for c in chunks)
            or "No relevant Career Memory found."
        )
        evaluation = await structured(
            prompts.EVALUATE_SYSTEM,
            f"REQUIREMENT: {requirement['text']}\n\nRESUME:\n{resume}\n\nCAREER MEMORY:\n{memory_text}",
            Evaluation,
        )
        return {
            "requirement": requirement["text"],
            "category": requirement.get("category", "General"),
            "status": evaluation.status,
            "confidence": evaluation.confidence,
            "resumeEvidence": evaluation.resumeEvidence,
            "memoryEvidence": evaluation.memoryEvidence,
            "bestPick": evaluation.bestPick.model_dump() if evaluation.bestPick else None,
        }

    async def _followup_for(self, item: EvidenceItem) -> FollowupItem:
        result = await structured(
            prompts.FOLLOWUP_SYSTEM,
            f"REQUIREMENT: {item['requirement']}\nSTATUS: {item['status']} "
            f"(confidence {item['confidence']:.2f})\n"
            f"RESUME: {item['resumeEvidence']}\nMEMORY: {item['memoryEvidence']}",
            FollowupQuestion,
        )
        return {
            "requirement": item["requirement"],
            "initialStatus": item["status"],
            "resumeSummary": item["resumeEvidence"],
            "memorySummary": item["memoryEvidence"],
            "context": result.context,
            "question": result.question,
        }

    def _build(self):
        graph = StateGraph(AgentState)
        graph.add_node("ingest_resume_to_memory", self.ingest_resume_to_memory)
        graph.add_node("extract", self.extract)
        graph.add_node("evaluate", self.evaluate)
        graph.add_node("ask_followups", self.ask_followups)
        graph.add_node("verdict", self.verdict)

        graph.add_edge(START, "ingest_resume_to_memory")
        graph.add_edge("ingest_resume_to_memory", "extract")
        graph.add_edge("extract", "evaluate")
        graph.add_conditional_edges(
            "evaluate",
            self._needs_followups,
            {"ask_followups": "ask_followups", "verdict": "verdict"},
        )
        graph.add_edge("ask_followups", "verdict")
        graph.add_edge("verdict", END)
        return graph.compile()

    def _needs_followups(self, state: AgentState) -> str:
        weak = any(
            item["status"] != "match" or item["confidence"] < self.settings.confidence_threshold
            for item in state["evidence"]
        )
        return "ask_followups" if weak else "verdict"

    async def run(self, jd_text: str, resume_text: str) -> AgentState:
        return await self.graph.ainvoke(
            {
                "user_id": self.user_id,
                "jd_text": jd_text,
                "resume_text": resume_text,
                "evidence": [],
                "followups": [],
                "memory_ingested": 0,
                "trace": [trace_event("start", "Reading resume", "Extracting text and redacting PII")],
            }
        )

    async def reevaluate(self, requirement: str, resume_text: str) -> EvidenceItem:
        """Re-score a single requirement after the user answers a follow-up."""
        return await self._evaluate_one(
            {"text": requirement, "category": "General"}, redact(resume_text)
        )


# ------------------------------------------------------------------ scoring


def overall_score(evidence: list[EvidenceItem]) -> int:
    if not evidence:
        return 0
    total = sum(STATUS_SCORE[item["status"]] for item in evidence)
    return round(total / len(evidence))


def build_categories(evidence: list[EvidenceItem]) -> list[dict]:
    """Average the per-requirement scores inside each category the extractor named."""
    buckets: dict[str, list[int]] = {}
    for item in evidence:
        buckets.setdefault(item["category"] or "General", []).append(STATUS_SCORE[item["status"]])

    ranked = sorted(
        ((label, round(sum(scores) / len(scores))) for label, scores in buckets.items()),
        key=lambda pair: pair[1],
        reverse=True,
    )[:5]

    return [
        {"label": label, "score": score, "color": color_for(score)} for label, score in ranked
    ]


def color_for(score: int) -> str:
    if score >= 70:
        return BAR_COLORS[0]
    if score >= 40:
        return BAR_COLORS[1]
    return BAR_COLORS[2]
