"""Partial LLM failure must cost one row, not the run.

structured is replaced. No OpenAI call is made. The database is never opened.
"""

import asyncio
from unittest.mock import patch

from app.agent.graph import AnalysisAgent, overall_score, unscanned_gap
from app.agent.state import UNREAD_EVIDENCE, Evaluation, GapSuggestion


def _agent() -> AnalysisAgent:
    return AnalysisAgent(db=None, user_id="test-user")


def test_evaluate_stands_down_a_timeout_and_keeps_the_other_rows():
    async def fake_structured(system, user, schema, **kwargs):
        requirement = user.split("REQUIREMENT: ", 1)[1]
        if "retrieval" in requirement.lower():
            raise TimeoutError("simulated deadline")
        return Evaluation(
            status="match",
            confidence=0.9,
            evidenceLabel="RAG pipeline",
            resumeEvidence="Built a RAG pipeline",
        )

    state = {
        "resume_text": "Built a RAG pipeline at Acme.",
        "privacy_mode": False,
        "requirements": [
            {"text": "Ship LLM features", "label": "LLM in prod", "category": "AI"},
            {"text": "Own retrieval quality", "label": "Retrieval", "category": "AI"},
            {"text": "Work with APIs", "label": "APIs", "category": "Eng"},
        ],
        "trace": [],
    }

    with patch("app.agent.graph.structured", fake_structured):
        out = asyncio.run(_agent().evaluate(state))

    rows = out["evidence"]
    assert [row["requirementLabel"] for row in rows] == ["LLM in prod", "Retrieval", "APIs"]
    assert rows[0]["status"] == "match"
    assert rows[2]["status"] == "match"
    assert rows[1]["status"] == "partial"
    assert rows[1]["confidence"] == 0.0
    assert rows[1]["resumeEvidence"] == UNREAD_EVIDENCE
    assert "1 could not be read" in out["trace"][-1]["detail"]
    assert overall_score(rows) == 82


def test_evaluate_does_not_raise_when_every_call_fails():
    async def boom(*args, **kwargs):
        raise TimeoutError("simulated deadline")

    state = {
        "resume_text": "Built a RAG pipeline at Acme.",
        "privacy_mode": False,
        "requirements": [
            {"text": "Ship LLM features", "label": "LLM in prod", "category": "AI"},
            {"text": "Own retrieval quality", "label": "Retrieval", "category": "AI"},
        ],
        "trace": [],
    }

    with patch("app.agent.graph.structured", boom):
        out = asyncio.run(_agent().evaluate(state))

    assert len(out["evidence"]) == 2
    assert all(row["resumeEvidence"] == UNREAD_EVIDENCE for row in out["evidence"])
    assert overall_score(out["evidence"]) == 55


def test_workspace_scan_stands_down_one_failed_requirement():
    ok = GapSuggestion(
        closest=None,
        assessment="Experience already covers this.",
        actions=["Write the eval set down."],
    )

    async def fake_scan(self, requirement, resume):
        if "retrieval" in requirement.lower():
            raise TimeoutError("simulated deadline")
        return ok

    with patch.object(AnalysisAgent, "_scan_one", fake_scan):
        scanned = asyncio.run(
            _agent().scan_workspace(
                ["Ship LLM features", "Own retrieval quality"],
                "Built a RAG pipeline at Acme.",
            )
        )

    by_req = dict(scanned)
    assert by_req["Ship LLM features"] == ok
    failed = by_req["Own retrieval quality"]
    assert failed.assessment == unscanned_gap().assessment
    assert failed.closest is None
    assert failed.actions == []
