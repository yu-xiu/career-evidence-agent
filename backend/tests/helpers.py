"""Shared builders. No network, no database."""

from app.agent.state import BulletRewrite, EvidenceItem


def evidence(
    status: str,
    confidence: float | None = 1.0,
    requirement: str = "Ship LLM features in production",
    category: str = "AI",
    resume_evidence: str = "Built a RAG pipeline",
    label: str = "",
) -> EvidenceItem:
    item: EvidenceItem = {
        "requirement": requirement,
        "requirementLabel": label or requirement,
        "category": category,
        "status": status,
        "confidence": confidence if confidence is not None else 1.0,
        "evidenceLabel": "",
        "resumeEvidence": resume_evidence,
    }
    if confidence is None:
        # The scorer treats a missing key as "use the base score".
        del item["confidence"]  # type: ignore[misc]
    return item


def rewrite(
    before: str,
    after: str,
    requirement: str = "Experience with retrieval systems",
    **kwargs,
) -> BulletRewrite:
    return BulletRewrite(
        requirement=requirement,
        requirementLabel=kwargs.get("requirementLabel", ""),
        before=before,
        after=after,
        why=kwargs.get("why", "The job asked for retrieval, the line did not name it."),
        needsInput=kwargs.get("needsInput", []),
    )
