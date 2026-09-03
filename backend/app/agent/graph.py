"""The analysis agent as a LangGraph state machine.

    extract -> evaluate -> verdict -> ingest_resume_to_memory

Scoring reads the resume and nothing else. Experience is neither read nor written until the
verdict is already fixed, for two reasons. The score answers "how does this resume read
against this job", and the employer only ever sees the resume, so counting evidence that
lives elsewhere inflates it. And when ingest ran first, every run changed Experience, which
changed the next run's evidence, so the same inputs never scored the same twice.

Whether Experience can close a gap is a separate question, asked separately and only when the
user asks it: see `scan_workspace`.

Each node appends to `trace`, which is what the UI shows while the run is in flight.
"""

import asyncio
import logging

from langgraph.graph import END, START, StateGraph
from postgrest.exceptions import APIError
from supabase import Client

from ..config import get_settings
from ..services import memory as memory_service
from ..services.analyses import fingerprint
from ..services.dedup import MyWorkIndex
from ..services.llm import structured
from ..services.redaction import redact
from . import prompts
from .state import (
    AgentState,
    BulletRewrite,
    EvidenceItem,
    Evaluation,
    GapSuggestion,
    RequirementList,
    ResumeIngest,
    RewriteSet,
    Verdict,
    trace_event,
    unread_requirement,
)

log = logging.getLogger(__name__)

STATUS_SCORE = {"match": 100, "partial": 55, "gap": 10}
BAR_COLORS = ["bg-[#4361ee]", "bg-chart-3", "bg-destructive"]


def _safe(text: str, state: AgentState) -> str:
    """Strip identifiers when Privacy mode is on. Off is an explicit choice, not the default."""
    if state.get("privacy_mode", True):
        return redact(text)
    return text


def _clean_bullet_body(body: str) -> str:
    """Drop leading hyphen/bullet glyphs. Experience cards draw their own marker."""
    lines = [
        line.strip().lstrip("-•*·—–").strip()
        for line in body.splitlines()
    ]
    return "\n".join(line for line in lines if line)


def unscanned_gap() -> GapSuggestion:
    """What one requirement gets when its scan call fails.

    Says so plainly rather than reading as "Experience has nothing for this", which is the
    same shape of answer and a very different claim.
    """
    return GapSuggestion(
        closest=None,
        assessment="Experience could not be searched for this one on this run.",
        actions=[],
    )


class AnalysisAgent:
    """Holds the per-run dependencies the graph nodes need."""

    def __init__(self, db: Client, user_id: str, tier: str = "pro") -> None:
        self.db = db
        self.user_id = user_id
        self.settings = get_settings()
        self.model = self.settings.model_for_tier(tier)
        self.graph = self._build()

    # ------------------------------------------------------------- nodes

    async def ingest_resume_to_memory(self, state: AgentState) -> AgentState:
        """Extract projects & experience from the resume into Experience (near-verbatim).

        Runs last, after the verdict is fixed, so filing the resume can never move the
        score.
        """
        existing = memory_service.list_entries(self.db, kinds=["project", "experience"])
        resume_hash = fingerprint(state["resume_text"])

        # This exact resume has been filed before, so there is nothing here that is not
        # already in Experience. Returning now also skips the model call, which is the whole
        # cost of this node.
        if any((row.get("metadata") or {}).get("resume_hash") == resume_hash for row in existing):
            return {
                "memory_ingested": 0,
                "trace": [
                    *state.get("trace", []),
                    trace_event(
                        "ingest",
                        "Adding your resume to Experience",
                        "Already filed, nothing new to add",
                    ),
                ],
            }

        extracted = await structured(
            prompts.INGEST_RESUME_SYSTEM,
            f"RESUME:\n{_safe(state['resume_text'], state)}",
            ResumeIngest,
            model=self.model,
            # Enough deliberation to group bullets into one artifact, not enough to
            # start editorialising the wording.
            reasoning_effort="low",
            label="ingest",
        )

        index = MyWorkIndex(existing)
        created = 0
        skipped = 0
        flagged = 0

        def base(kind: str, title: str, body: str) -> dict:
            return {
                "user_id": self.user_id,
                "kind": kind,
                "title": title,
                "body": _clean_bullet_body(body),
                "verified": False,
            }

        rows: list[dict] = []
        for project in extracted.projects[:12]:
            rows.append(
                base("project", project.title.strip(), project.body)
                | {
                    "metadata": {
                        "role": project.role,
                        "year": project.year,
                        "impact": project.impact,
                        "tags": project.tags,
                        "source": "resume_ingest",
                        "resume_hash": resume_hash,
                    }
                }
            )
        for role in extracted.experience[:12]:
            rows.append(
                base("experience", role.title.strip(), role.body)
                | {
                    "metadata": {
                        "role": role.role,
                        "period": role.period,
                        "impact": role.impact,
                        "source": "resume_ingest",
                        "resume_hash": resume_hash,
                    }
                }
            )

        for entry in rows:
            if not entry["title"] or not entry["body"]:
                continue
            if index.holds(entry["kind"], entry["title"], entry["body"], entry["metadata"]):
                skipped += 1
                continue

            # A project that survived the exact tests may still be the same work written up
            # differently for a different job. Embedding is the only test that sees through
            # rewording, and it is not sure enough to act on, so the user is asked.
            resembles = await self._resembles_existing(entry)
            if resembles:
                try:
                    self.db.table("memory_duplicates").insert(
                        {
                            "user_id": self.user_id,
                            "kind": entry["kind"],
                            "title": entry["title"],
                            "body": entry["body"],
                            "metadata": entry["metadata"],
                            "similar_to": resembles[0],
                            "similarity": resembles[1],
                        }
                    ).execute()
                    flagged += 1
                    continue
                except APIError as exc:
                    if exc.code != "PGRST205":
                        raise
                    log.warning(
                        "memory_duplicates is missing. Run backend/migrations/0007_duplicate_review.sql "
                        "in the Supabase SQL editor. Filing this entry as new instead of parking it."
                    )

            stored = self.db.table("memory_entries").insert(entry).execute().data[0]
            await memory_service.reindex_entry(self.db, self.user_id, stored)
            index.add(entry["kind"], entry["title"], entry["body"], entry["metadata"])
            created += 1

        detail = f"Added {created} entries to Experience"
        if skipped:
            detail += f" · skipped {skipped} already present"
        if flagged:
            detail += f" · {flagged} to review"

        return {
            "memory_ingested": created,
            "trace": [
                *state.get("trace", []),
                trace_event("ingest", "Adding your resume to Experience", detail),
            ],
        }

    async def _resembles_existing(self, entry: dict) -> tuple[str, float] | None:
        """The closest entry of the same kind, if it is close enough to be worth asking about.

        Only projects go through this. A role is settled by employer and dates, which are
        facts rather than prose, so paying for an embedding there would buy nothing.

        The candidate has not been indexed yet, so it cannot match itself.
        """
        if entry["kind"] != "project":
            return None

        text = memory_service.entry_text(
            entry["kind"], entry["title"], entry["body"], entry["metadata"]
        )
        chunks = await memory_service.search(self.db, self.user_id, text, limit=8)
        if not chunks:
            return None

        # Chunks, not entries, come back. A long entry contributes several, so keep the
        # best score seen for each.
        best: dict[str, float] = {}
        for row in chunks:
            score = float(row.get("similarity") or 0)
            if score > best.get(row["entry_id"], 0):
                best[row["entry_id"]] = score

        owners = memory_service.entries_by_id(self.db, list(best))
        candidates = [
            (entry_id, score)
            for entry_id, score in best.items()
            if (owners.get(entry_id) or {}).get("kind") == entry["kind"]
            and score >= self.settings.duplicate_similarity
        ]
        if not candidates:
            return None
        return max(candidates, key=lambda pair: pair[1])

    async def extract(self, state: AgentState) -> AgentState:
        result = await structured(
            prompts.EXTRACT_SYSTEM.format(max_requirements=self.settings.max_requirements),
            f"JOB DESCRIPTION:\n{_safe(state['jd_text'], state)}",
            RequirementList,
            model=self.model,
            label="extract",
        )
        requirements = [r.model_dump() for r in result.requirements][: self.settings.max_requirements]
        return {
            # `role` is not set here. It comes from the form and is already in the state.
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
        """Judge every requirement, and survive the ones that cannot be judged.

        Twelve calls go out at once and any of them can time out or come back unparsable.
        A bare gather raises the first of those out of the node, which throws away eleven
        verdicts that were already in hand and costs the user the whole analysis. The
        failures are collected instead and stand down to no opinion, so one bad call costs
        one row.
        """
        resume = _safe(state["resume_text"], state)
        settled = await asyncio.gather(
            *(self._evaluate_one(req, resume) for req in state["requirements"]),
            return_exceptions=True,
        )

        evidence: list[EvidenceItem] = []
        unread = 0
        for requirement, result in zip(state["requirements"], settled, strict=True):
            if isinstance(result, BaseException):
                log.warning(
                    "evaluate failed on %r, standing it down: %s",
                    requirement.get("label") or requirement["text"],
                    type(result).__name__,
                )
                evidence.append(unread_requirement(requirement))
                unread += 1
            else:
                evidence.append(result)

        matched = sum(1 for e in evidence if e["status"] == "match")
        detail = f"{matched}/{len(evidence)} requirements fully evidenced"
        if unread:
            detail += f" · {unread} could not be read"
        return {
            "evidence": evidence,
            "trace": [
                *state.get("trace", []),
                trace_event("evaluate", "Scoring your resume", detail),
            ],
        }

    async def verdict(self, state: AgentState) -> AgentState:
        evidence = state["evidence"]
        lines = "\n".join(
            f"- [{e['status']} {e['confidence']:.2f}] {e['requirement']}\n"
            f"  resume: {e['resumeEvidence']}"
            for e in evidence
        )
        result = await structured(
            prompts.VERDICT_SYSTEM,
            f"ROLE: {state.get('role')} at {state.get('company')}\n\nREQUIREMENT VERDICTS:\n{lines}",
            Verdict,
            model=self.model,
            label="verdict",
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
        # The resume leads and the requirement trails, so the long half of the prompt is
        # byte-identical across all twelve calls and the provider's prefix cache can hold
        # it. With the requirement first, every call looked like a new prompt.
        evaluation = await structured(
            prompts.EVALUATE_SYSTEM,
            f"RESUME:\n{resume}\n\nREQUIREMENT: {requirement['text']}",
            Evaluation,
            model=self.model,
            label="evaluate",
        )
        return {
            "requirement": requirement["text"],
            "requirementLabel": requirement.get("label") or requirement["text"],
            "category": requirement.get("category", "General"),
            "status": evaluation.status,
            "confidence": evaluation.confidence,
            "evidenceLabel": evaluation.evidenceLabel.strip(),
            "resumeEvidence": evaluation.resumeEvidence,
        }

    async def scan_workspace(
        self, requirements: list[str], resume: str
    ) -> list[tuple[str, GapSuggestion]]:
        """Search Experience for anything that could close each requirement.

        Deliberately outside the graph. This runs when the user asks for it, not on every
        analysis, so it costs nothing for the majority of runs nobody follows up on.

        Failures stand down one at a time, as in `evaluate`. This one is asked for by hand
        and the whole result is then cached on the row, so losing all of it to one bad call
        would mean the user clicks again and pays again for the answers that did arrive.
        """
        results = await asyncio.gather(
            *(self._scan_one(req, resume) for req in requirements),
            return_exceptions=True,
        )

        out: list[tuple[str, GapSuggestion]] = []
        for requirement, result in zip(requirements, results, strict=True):
            if isinstance(result, BaseException):
                log.warning(
                    "workspace scan failed on %r: %s", requirement, type(result).__name__
                )
                out.append((requirement, unscanned_gap()))
            else:
                out.append((requirement, result))
        return out

    async def _scan_one(self, requirement: str, resume: str) -> GapSuggestion:
        chunks = await memory_service.search(self.db, self.user_id, requirement)
        workspace = (
            "\n".join(f"- {c['content']} (similarity {c['similarity']:.2f})" for c in chunks)
            or "Experience is empty, or holds nothing related to this."
        )
        return await structured(
            prompts.WORKSPACE_SCAN_SYSTEM,
            f"EXPERIENCE:\n{workspace}\n\nRESUME:\n{resume}\n\nREQUIREMENT NOT PROVEN: {requirement}",
            GapSuggestion,
            model=self.model,
            label="workspace_scan",
        )

    async def suggest_rewrites(
        self, partials: list[dict], resume: str, jd_text: str
    ) -> list[BulletRewrite]:
        """Sharpen the resume lines behind requirements it only half proves.

        Outside the graph for the same reason as `scan_workspace`: most runs never ask.

        One call for all of them, unlike `scan_workspace` which fans out. The model has to
        see every partial at once, because two requirements often rest on the same bullet
        and rewriting it twice in isolation produces two versions that contradict each
        other. It also lets one pass carry the resume rather than repeating it per call.

        What comes back is unverified. The caller runs it through services/rewrite.py.
        """
        if not partials:
            return []

        asks = "\n".join(
            f"- label: {item.get('requirementLabel') or item['requirement']}\n"
            f"  requirement: {item['requirement']}\n"
            f"  resume currently: {item.get('resumeEvidence') or 'nothing'}"
            for item in partials
        )
        result = await structured(
            prompts.REWRITE_SYSTEM,
            f"RESUME:\n{resume}\n\nJOB DESCRIPTION:\n{redact(jd_text)}\n\nHALF PROVEN:\n{asks}",
            RewriteSet,
            model=self.model,
            label="rewrite",
        )
        return result.rewrites

    def _build(self):
        graph = StateGraph(AgentState)
        graph.add_node("extract", self.extract)
        graph.add_node("evaluate", self.evaluate)
        graph.add_node("verdict", self.verdict)
        graph.add_node("ingest_resume_to_memory", self.ingest_resume_to_memory)

        graph.add_edge(START, "extract")
        graph.add_edge("extract", "evaluate")
        graph.add_edge("evaluate", "verdict")
        graph.add_edge("verdict", "ingest_resume_to_memory")
        graph.add_edge("ingest_resume_to_memory", END)
        return graph.compile()

    async def run(
        self, jd_text: str, resume_text: str, job_title: str, privacy_mode: bool = True
    ) -> AgentState:
        detail = (
            "Extracting text and redacting personal identifiers"
            if privacy_mode
            else "Extracting text (Privacy mode off)"
        )
        return await self.graph.ainvoke(
            {
                "user_id": self.user_id,
                "jd_text": jd_text,
                "resume_text": resume_text,
                "role": job_title,
                "privacy_mode": privacy_mode,
                "evidence": [],
                "memory_ingested": 0,
                "trace": [trace_event("start", "Reading resume", detail)],
            }
        )


# ------------------------------------------------------------------ scoring


def requirement_score(item: EvidenceItem) -> float:
    """Score one requirement, discounted by how sure the agent was.

    A confident "gap" earns the full penalty. An unsure one should not, because the agent
    is telling us it could not read the evidence either way, and punishing the candidate
    for the agent's own doubt is unfair. Low confidence therefore pulls the score toward
    the middle of the scale rather than the extremes.
    """
    base = STATUS_SCORE[item["status"]]
    confidence = item.get("confidence")
    if confidence is None:
        return float(base)
    weight = min(max(float(confidence), 0.0), 1.0)
    return base * weight + STATUS_SCORE["partial"] * (1 - weight)


def overall_score(evidence: list[EvidenceItem]) -> int:
    if not evidence:
        return 0
    return round(sum(requirement_score(item) for item in evidence) / len(evidence))


def build_categories(evidence: list[EvidenceItem]) -> list[dict]:
    """Average the per-requirement scores inside each category the extractor named.

    Every category is returned. This used to keep only the top five by score, which meant
    the categories quietly dropped were always the lowest scoring ones. On a product whose
    job is to show people their gaps, that hid exactly the rows worth reading, and it also
    left the visible bars averaging higher than the overall score.

    `count` rides along because these bars are averages of unequal groups. A category
    holding one requirement looks the same as one holding five, so without the count there
    is no way for a reader to see why the bars do not average out to the overall score.
    """
    buckets: dict[str, list[float]] = {}
    for item in evidence:
        buckets.setdefault(item["category"] or "General", []).append(requirement_score(item))

    ranked = sorted(
        (
            (label, round(sum(scores) / len(scores)), len(scores))
            for label, scores in buckets.items()
        ),
        key=lambda row: row[1],
        reverse=True,
    )

    return [
        {"label": label, "score": score, "count": count, "color": color_for(score)}
        for label, score, count in ranked
    ]


def color_for(score: int) -> str:
    if score >= 70:
        return BAR_COLORS[0]
    if score >= 40:
        return BAR_COLORS[1]
    return BAR_COLORS[2]
