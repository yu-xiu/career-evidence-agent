from datetime import datetime, timezone
from typing import Any, Literal, TypedDict

from pydantic import BaseModel, Field

# ------------------------------------------------- structured model outputs


class Requirement(BaseModel):
    text: str = Field(description="One concrete requirement from the job description")
    category: str = Field(description="Short bucket, e.g. Product Strategy, Data, Leadership")
    weight: Literal["core", "nice-to-have"] = "core"


class RequirementList(BaseModel):
    role: str
    company: str
    requirements: list[Requirement]


class ResumeProject(BaseModel):
    title: str = Field(description="Project name exactly as on the resume")
    role: str = Field(default="", description="Role on the project, if stated")
    year: str = Field(default="", description="Year or date range if stated")
    impact: str = Field(default="", description="Impact line if stated; otherwise empty")
    body: str = Field(
        description="Near-verbatim bullets / description from the resume. One bullet per line. Do not rewrite."
    )
    tags: list[str] = Field(default_factory=list)


class ResumeExperience(BaseModel):
    title: str = Field(description="Company name exactly as on the resume")
    role: str = Field(default="", description="Job title")
    period: str = Field(default="", description="Date range if stated")
    body: str = Field(
        description="Near-verbatim highlight bullets from the resume. One bullet per line. Do not rewrite."
    )


class ResumeIngest(BaseModel):
    projects: list[ResumeProject] = Field(default_factory=list)
    experience: list[ResumeExperience] = Field(default_factory=list)


class BestPick(BaseModel):
    kind: Literal["project", "experience"]
    name: str
    why: str
    howToUse: str


class Evaluation(BaseModel):
    status: Literal["match", "partial", "gap"]
    confidence: float = Field(ge=0, le=1)
    resumeEvidence: str = Field(description="What the resume itself shows. Say so plainly if nothing.")
    memoryEvidence: str = Field(description="What Career Memory adds beyond the resume.")
    bestPick: BestPick | None = None


class FollowupQuestion(BaseModel):
    context: str = Field(description="What was found and what is still missing")
    question: str = Field(description="One direct yes/no question to the candidate")


class GapItem(BaseModel):
    priority: Literal["critical", "important", "minor"]
    skill: str
    impact: str
    action: str
    suggestedProjects: list[str]


class Verdict(BaseModel):
    summary: str
    recommendation: str
    gaps: list[GapItem]


# ------------------------------------------------------------- agent state


class EvidenceItem(TypedDict):
    requirement: str
    category: str
    status: str
    confidence: float
    resumeEvidence: str
    memoryEvidence: str
    bestPick: dict[str, Any] | None


class FollowupItem(TypedDict):
    requirement: str
    initialStatus: str
    resumeSummary: str
    memorySummary: str
    context: str
    question: str


class TraceEvent(TypedDict):
    step: str
    label: str
    detail: str
    at: str


def trace_event(step: str, label: str, detail: str = "") -> TraceEvent:
    return {
        "step": step,
        "label": label,
        "detail": detail,
        "at": datetime.now(timezone.utc).isoformat(),
    }


class AgentState(TypedDict, total=False):
    user_id: str
    analysis_id: str
    token: str
    jd_text: str
    resume_text: str

    role: str
    company: str
    requirements: list[dict[str, Any]]
    evidence: list[EvidenceItem]
    followups: list[FollowupItem]
    gaps: list[dict[str, Any]]
    categories: list[dict[str, Any]]
    summary: str
    recommendation: str
    overall: int
    memory_ingested: int
    trace: list[TraceEvent]
