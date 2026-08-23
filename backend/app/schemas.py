"""API models. Field names are camelCase to match the frontend types directly."""

from typing import Any, Literal

from pydantic import BaseModel, Field

EvidenceStatus = Literal["match", "partial", "gap"]
GapPriority = Literal["critical", "important", "minor"]
MemoryKind = Literal["project", "experience", "skill", "evidence"]
FollowupAnswerKind = Literal["yes", "no", "details"]


# ------------------------------------------------------------------- memory


class MemoryEntryIn(BaseModel):
    kind: MemoryKind
    title: str = Field(min_length=1, max_length=200)
    body: str = Field(min_length=1, max_length=8000)
    metadata: dict[str, Any] = Field(default_factory=dict)


class MemoryEntryPatch(BaseModel):
    title: str | None = Field(default=None, max_length=200)
    body: str | None = Field(default=None, max_length=8000)
    metadata: dict[str, Any] | None = None


class MemoryEntryOut(BaseModel):
    id: str
    kind: MemoryKind
    title: str
    body: str
    metadata: dict[str, Any]
    verified: bool
    createdAt: str


# ----------------------------------------------------------------- analysis


class MemoryPick(BaseModel):
    kind: Literal["project", "experience"]
    name: str
    why: str
    howToUse: str


class EvidenceRow(BaseModel):
    status: EvidenceStatus
    requirement: str
    resumeEvidence: str
    memoryEvidence: str
    confidence: float | None = None
    bestPick: MemoryPick | None = None


class FollowupAnswer(BaseModel):
    kind: FollowupAnswerKind
    details: str
    at: str


class FollowupResolution(BaseModel):
    previousStatus: EvidenceStatus
    newStatus: EvidenceStatus
    note: str


class EvidenceFollowup(BaseModel):
    id: str
    requirement: str
    initialStatus: EvidenceStatus
    resumeSummary: str
    memorySummary: str
    context: str
    question: str
    answer: FollowupAnswer | None = None
    resolution: FollowupResolution | None = None


class SkillGap(BaseModel):
    priority: GapPriority
    skill: str
    impact: str
    action: str
    suggestedProjects: list[str]


class ScoreCategory(BaseModel):
    label: str
    score: int
    color: str = "bg-[#4361ee]"


class TraceEvent(BaseModel):
    step: str
    label: str
    detail: str = ""
    at: str


class AnalysisResult(BaseModel):
    id: str
    status: Literal["running", "done", "error"]
    role: str
    company: str
    overall: int
    analyzedAt: str
    summary: str
    recommendation: str
    categories: list[ScoreCategory]
    evidence: list[EvidenceRow]
    gaps: list[SkillGap]
    followups: list[EvidenceFollowup]
    trace: list[TraceEvent] = Field(default_factory=list)


class AnalysisSummary(BaseModel):
    id: str
    role: str
    company: str
    overall: int
    analyzedAt: str
    status: Literal["running", "done", "error"]


class AnalysisRequest(BaseModel):
    jdText: str = Field(min_length=20, max_length=20000)
    resumeText: str = Field(min_length=20, max_length=40000)
    resumeLabel: str = "resume"


class FollowupAnswerRequest(BaseModel):
    kind: FollowupAnswerKind
    details: str = Field(default="", max_length=4000)


# ---------------------------------------------------------------- interview


class InterviewGenerateRequest(BaseModel):
    jdText: str = Field(min_length=20, max_length=20000)
    count: int = Field(default=4, ge=1, le=8)


class InterviewQuestion(BaseModel):
    id: str
    prompt: str
    kind: Literal["technical", "behavioral", "custom"]
    tag: str
    source: Literal["generated", "custom"] = "generated"
    followup: str
    memoryAnchors: list[str] = Field(default_factory=list)


class InterviewEvaluateRequest(BaseModel):
    question: str
    answer: str = Field(min_length=1, max_length=8000)
    followupAnswer: str = ""


class InterviewFeedback(BaseModel):
    score: int
    verdict: str
    strengths: list[str]
    improve: list[str]
    suggestedAnswer: str


# ------------------------------------------------------------- applications


class ApplicationRound(BaseModel):
    id: str
    roundNumber: int
    withWhom: str = ""
    questionsAsked: str = ""
    reflection: str = ""
    date: str = ""


class ApplicationIn(BaseModel):
    company: str = Field(min_length=1, max_length=200)
    title: str = Field(min_length=1, max_length=200)
    status: Literal["applied", "interviewing", "offer", "rejected", "withdrawn"] = "applied"
    appliedDate: str | None = None
    link: str = ""
    rounds: list[ApplicationRound] = Field(default_factory=list)


class ApplicationOut(ApplicationIn):
    id: str
