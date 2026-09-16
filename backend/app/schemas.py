"""API models. Field names are camelCase to match the frontend types directly."""

from typing import Any, Literal

from pydantic import BaseModel, Field

EvidenceStatus = Literal["match", "partial", "gap"]
GapPriority = Literal["critical", "important", "minor"]
MemoryKind = Literal["project", "experience", "skill", "evidence"]


# ------------------------------------------------------------------- memory


class MemoryEntryIn(BaseModel):
    kind: MemoryKind
    title: str = Field(min_length=1, max_length=200)
    body: str = Field(min_length=1, max_length=8000)
    metadata: dict[str, Any] = Field(default_factory=dict)


class MemoryEntryPatch(BaseModel):
    kind: MemoryKind | None = None
    title: str | None = Field(default=None, min_length=1, max_length=200)
    body: str | None = Field(default=None, min_length=1, max_length=8000)
    metadata: dict[str, Any] | None = None


class MemoryEntryOut(BaseModel):
    id: str
    kind: MemoryKind
    title: str
    body: str
    metadata: dict[str, Any]
    verified: bool
    createdAt: str


class MemoryDraftOut(BaseModel):
    """An entry read off a screenshot, offered to the person and not yet filed.

    Same rule as duplicate review: the machine does not put work into Experience on its
    own. A screenshot can be cropped or misread, so the person checks the text and saves
    it through `POST /memory` like anything they typed.
    """

    kind: MemoryKind
    title: str
    body: str
    metadata: dict[str, Any] = Field(default_factory=dict)


class DuplicateOut(BaseModel):
    """An ingested entry that resembles one already filed, waiting on the user."""

    id: str
    kind: MemoryKind
    title: str
    body: str
    metadata: dict[str, Any]
    similarity: float
    existing: MemoryEntryOut


class DuplicateResolve(BaseModel):
    # merge folds the new bullets into the existing entry, keep adds it as its own entry,
    # discard throws the candidate away.
    action: Literal["merge", "keep", "discard"]


# ----------------------------------------------------------------- analysis


class EvidenceRow(BaseModel):
    """One requirement judged against the resume. No Experience here, by design: see graph.py."""

    status: EvidenceStatus
    requirement: str
    resumeEvidence: str
    confidence: float | None = None
    # The scannable half of the row. Both fall back to the full text on rows stored before
    # labels existed, so the UI never has to render a blank cell.
    requirementLabel: str = ""
    evidenceLabel: str = ""


class WorkspaceMatch(BaseModel):
    kind: Literal["project", "experience"]
    name: str
    why: str


class GapSuggestion(BaseModel):
    """What the evidence agent found in Experience for one unproven requirement."""

    requirement: str
    status: EvidenceStatus
    closest: WorkspaceMatch | None = None
    assessment: str
    actions: list[str] = Field(default_factory=list)


class BulletRewrite(BaseModel):
    """One resume line said better, for a requirement the resume only half proves.

    Everything here is verified against the stored resume before it is returned, so `after`
    never states a fact, and never states a number, that `before` did not already carry.
    See services/rewrite.py.
    """

    requirement: str
    # Short title for the card. Falls back to `requirement` when empty (older model replies).
    requirementLabel: str = ""
    before: str
    after: str
    why: str
    # Square bracket placeholders in `after`, named. The rewrite asks rather than guesses.
    needsInput: list[str] = Field(default_factory=list)


class SkillGap(BaseModel):
    priority: GapPriority
    skill: str
    impact: str
    action: str
    suggestedProjects: list[str]


class ScoreCategory(BaseModel):
    label: str
    score: int
    # How many requirements this bar averages. Defaults to 0 on analyses stored before the
    # field existed, and the UI hides the count rather than printing "0 requirements".
    count: int = 0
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
    trace: list[TraceEvent] = Field(default_factory=list)
    # Null until the user has generated them. Empty list means generated and nothing to show.
    rewrites: list[BulletRewrite] | None = None
    workspaceScan: list[GapSuggestion] | None = None


class AnalysisSummary(BaseModel):
    id: str
    role: str
    company: str
    overall: int
    analyzedAt: str
    status: Literal["running", "done", "error"]
    # The gap worth acting on first, so the history list says what to do next.
    topGap: str = ""


class AnalysisRequest(BaseModel):
    # Required, because a job description often does not name the role anywhere in its body
    # and the result has to be able to say what was applied for.
    jobTitle: str = Field(min_length=2, max_length=200)
    jdText: str = Field(min_length=20, max_length=20000)
    resumeText: str = Field(min_length=20, max_length=40000)
    resumeLabel: str = "resume"
    # Default on. Phone, email, and street address are stripped before any model call.
    # Turning it off sends the resume as typed, which most candidates should not need.
    privacyMode: bool = True


# ---------------------------------------------------------------- interview


class InterviewGenerateRequest(BaseModel):
    jdText: str = Field(min_length=20, max_length=20000)
    count: int = Field(default=4, ge=1, le=8)
    # Questions already in the bank. Sent so a second round of generation adds to the set
    # instead of asking the same thing again in different words.
    exclude: list[str] = Field(default_factory=list, max_length=60)
    # Themes the bank already groups on, so a second batch joins those groups rather than
    # opening a near duplicate one beside them.
    knownTopics: list[str] = Field(default_factory=list, max_length=20)


class InterviewQuestion(BaseModel):
    id: str
    prompt: str
    kind: Literal["technical", "behavioral", "custom"]
    tag: str
    # The theme the bank groups on, coarser than `tag` on purpose: a tag names one
    # question, a topic has to be worth reusing across several. Empty on runs saved
    # before topics existed, which the bank shows as unsorted.
    topic: str = ""
    source: Literal["generated", "custom"] = "generated"
    followup: str
    memoryAnchors: list[str] = Field(default_factory=list)


class InterviewTopicsRequest(BaseModel):
    """Typed questions waiting for a theme, plus the themes the bank already uses."""

    prompts: list[str] = Field(min_length=1, max_length=20)
    known: list[str] = Field(default_factory=list, max_length=20)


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


class InterviewAnswer(BaseModel):
    """What the person said for one question, and what it scored."""

    answer: str = ""
    followupAnswer: str = ""
    feedback: InterviewFeedback | None = None


class InterviewSessionIn(BaseModel):
    label: str = Field(default="Practice session", max_length=200)
    # The Applied row this run prepares for. Null when practice started on its own.
    applicationId: str | None = None
    jdText: str = Field(default="", max_length=20000)
    questions: list[InterviewQuestion] = Field(default_factory=list)
    # Keyed by question id, so regenerating the bank cannot overwrite a paid score.
    results: dict[str, InterviewAnswer] = Field(default_factory=dict)
    queueIndex: int = Field(default=0, ge=0)


class InterviewSessionOut(InterviewSessionIn):
    id: str
    updatedAt: str


class InterviewSessionPreview(BaseModel):
    """One question as the saved list needs it, without the answer text.

    The score comes along because the list is where they decide what to revisit. The
    answer itself does not: that is a whole run's worth of prose behind a second request.
    """

    # Position in the bank. Carried rather than inferred from this list, which skips
    # anything with no prompt and so does not line up with the queue.
    index: int
    prompt: str
    topic: str = ""
    score: int | None = None


class InterviewSessionSummary(BaseModel):
    """List row. Answers and scores stay behind a second request."""

    id: str
    label: str
    applicationId: str | None
    questionCount: int
    scoredCount: int
    averageScore: int | None
    # What the run covered, in bank order. Read from the questions already fetched for
    # the counts, so listing costs no extra query.
    topics: list[str] = Field(default_factory=list)
    # Prompt plus topic, so Saved practice can fold by theme without loading each run.
    previews: list[InterviewSessionPreview] = Field(default_factory=list)
    updatedAt: str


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


class PrepPlan(BaseModel):
    """What to do before the next round of one application."""

    encouragement: str
    focusAreas: list[str] = Field(default_factory=list)
    practiceQuestions: list[str] = Field(default_factory=list)
    nextActions: list[str] = Field(default_factory=list)


class PrepPlanRequest(BaseModel):
    # False returns the stored plan when there is one, so reopening the card is free.
    refresh: bool = False


class ApplicationOut(ApplicationIn):
    id: str
    # Written by the prep-plan route, never by the client. PATCH ignores it.
    prepPlan: PrepPlan | None = None
    prepPlanAt: str | None = None


# ------------------------------------------------------------------- billing


class CheckoutIn(BaseModel):
    planId: Literal["beta_monthly", "beta_quarterly"]


class CheckoutOut(BaseModel):
    url: str
    planId: Literal["beta_monthly", "beta_quarterly"]


class PortalOut(BaseModel):
    url: str


# ------------------------------------------------------------------- account


class ActionUsage(BaseModel):
    used: int
    limit: int | None
    """Null means no quota on this action."""
    left: int | None
    """Null means nothing is stopping the next one."""


class AccountUsage(BaseModel):
    analysesUsed: int
    analysesLimit: int | None
    """Null means no quota, which is what a staff account has."""
    analysesLeft: int | None
    """Null means nothing is stopping the next run: no cap, or no Stripe keys to sell one."""
    periodStart: str
    actions: dict[str, ActionUsage] = {}
    """Per kind counts for the actions the pricing page names. Same numbers a 402 refuses on."""


class AccountOut(BaseModel):
    email: str
    name: str
    createdAt: str | None = None
    planId: Literal["free", "beta_monthly", "beta_quarterly", "staff"]
    planName: str
    usage: AccountUsage


# ------------------------------------------------------------------- feedback


class FeedbackIn(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    replyEmail: str | None = Field(default=None, max_length=320)
    page: str | None = Field(default=None, max_length=200)


class FeedbackOut(BaseModel):
    status: Literal["sent"]


# -------------------------------------------------------------------- support


class SupportTurn(BaseModel):
    role: Literal["user", "bot"]
    text: str = Field(max_length=4000)


class SupportAskIn(BaseModel):
    question: str = Field(min_length=1, max_length=1000)
    # Sent by the client rather than held on the server. The assistant stores nothing, so
    # there is no session to look a history up from, and a conversation that lives only in
    # the open tab is one less place a person's question is kept.
    history: list[SupportTurn] = Field(default_factory=list, max_length=20)
    page: str | None = Field(default=None, max_length=200)


class SupportAskOut(BaseModel):
    answer: str
    # True when the assistant declined to answer. The widget turns this into the button
    # that opens the comment form.
    escalate: bool = False
    intent: str = "unknown"

    # No sources here on purpose. Which sections an answer leaned on is how the retrieval
    # thresholds eventually get tuned, and that is read off the log rather than handed to
    # the person asking, who wanted an answer and not a bibliography.
