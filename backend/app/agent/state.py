from datetime import datetime, timezone
from typing import Any, Literal, TypedDict

from pydantic import BaseModel, Field

# ------------------------------------------------- structured model outputs


LABEL_RULE = (
    "A noun phrase of at most 4 words, title case, naming the thing itself. No verbs, no "
    'sentence, no trailing punctuation. "RAG pipelines", "Team leadership", "SQL querying". '
    "This is the scannable line in the UI, and the full text sits behind it."
)


class Requirement(BaseModel):
    label: str = Field(description=f"Short name for this requirement. {LABEL_RULE}")
    text: str = Field(description="One concrete requirement from the job description")
    category: str = Field(description="Short bucket, e.g. Product Strategy, Data, Leadership")
    weight: Literal["core", "nice-to-have"] = "core"


class RequirementList(BaseModel):
    """What the extract step reads out of a job description.

    No role title here: the user types that on the form now. Plenty of pasted JDs never
    state the title in the body, so asking the model for it produced a blank that the UI
    then had to render as the placeholder "Role".
    """

    company: str
    requirements: list[Requirement]


IMPACT_RULE = (
    "The strongest measured outcome, quoted from the resume: what changed because of this "
    "work, such as a rate, a delta, money, or time saved. Size alone is not an outcome, so "
    '"a 2,240-record dataset" or "used by 40 people" does not count. Empty if the resume '
    "states no outcome. Never estimate one."
)


class ResumeProject(BaseModel):
    """An entry from a Projects section. Never one synthesised out of a role's bullets.

    Titles used to be composed by the model when a resume had no Projects section. Writing
    is not repeatable, so the same work came back named differently on every run and no
    amount of string matching could recognise it, while its bullets sat in the role entry
    as well. Projects are transcribed now, or not created.
    """

    title: str = Field(description="Project name exactly as printed on the resume")
    role: str = Field(default="", description="Role on the project, if stated")
    year: str = Field(default="", description="Year or date range if stated")
    impact: str = Field(default="", description=IMPACT_RULE)
    body: str = Field(
        description="Near-verbatim bullets / description from the resume. One bullet per line. Do not rewrite."
    )
    tags: list[str] = Field(default_factory=list)


class ResumeExperience(BaseModel):
    title: str = Field(description="Company name exactly as on the resume")
    role: str = Field(default="", description="Job title")
    period: str = Field(default="", description="Date range if stated")
    impact: str = Field(default="", description=IMPACT_RULE)
    body: str = Field(
        description="Near-verbatim highlight bullets from the resume. One bullet per line. Do not rewrite."
    )


class ResumeIngest(BaseModel):
    projects: list[ResumeProject] = Field(default_factory=list)
    experience: list[ResumeExperience] = Field(default_factory=list)


class Evaluation(BaseModel):
    """One requirement judged against the resume alone.

    Experience deliberately plays no part here. The score answers "how does this resume read
    against this job", so pulling in evidence the employer will never see would inflate it,
    and it also made the score move whenever Experience changed.
    """

    status: Literal["match", "partial", "gap"]
    confidence: float = Field(ge=0, le=1)
    evidenceLabel: str = Field(
        description=(
            "Short name for the thing in the resume that carries this requirement, usually a "
            f"project, role, or employer. {LABEL_RULE} Empty string when the resume shows nothing."
        )
    )
    resumeEvidence: str = Field(description="What the resume itself shows. Say so plainly if nothing.")


class WorkspaceMatch(BaseModel):
    kind: Literal["project", "experience"]
    name: str = Field(description="Title of the Experience entry, exactly as stored")
    why: str = Field(description="One sentence on what makes this the closest thing they have")


class GapSuggestion(BaseModel):
    """The evidence agent's read on one uncovered requirement."""

    closest: WorkspaceMatch | None = Field(
        default=None,
        description="The nearest entry in Experience, or null when nothing in it is relevant.",
    )
    assessment: str = Field(
        description="One or two sentences: what Experience already covers here and what it does not."
    )
    actions: list[str] = Field(
        default_factory=list,
        description=(
            "At most 3 concrete steps that would turn the closest entry into real proof of this "
            "requirement, each a single imperative sentence. Empty when Experience has nothing to "
            "build on."
        ),
    )


class BulletRewrite(BaseModel):
    """One resume line, said better against one requirement.

    `before` is load bearing rather than decorative. It is checked against the stored
    resume, and a rewrite whose source line cannot be found there is discarded, so the
    model cannot improve a sentence the candidate never wrote. See services/rewrite.py.
    """

    requirement: str = Field(description="The requirement this line is being sharpened for")
    # Short scannable name from extract, e.g. "LLM API experience". Empty when the model
    # did not copy it; the API fills it from evidence_matches when it can.
    requirementLabel: str = Field(
        default="",
        description="Short name for this requirement, at most 4 words. Copy from the input list.",
    )
    before: str = Field(
        description=(
            "One line copied from the resume, character for character, with no cleanup. "
            "This is what the rewrite replaces."
        )
    )
    after: str = Field(description="The same line, rewritten. Same facts, better said.")
    why: str = Field(
        description="One sentence naming what the job asked for that the original did not say."
    )
    needsInput: list[str] = Field(
        default_factory=list,
        description=(
            "What each square bracket placeholder in `after` is asking the candidate for, e.g. "
            '"team size". Empty when the rewrite needed nothing they had not already written.'
        ),
    )


class RewriteSet(BaseModel):
    rewrites: list[BulletRewrite] = Field(default_factory=list)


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
    """Short scannable name for the requirement. Empty on rows stored before labels existed."""
    requirementLabel: str
    category: str
    status: str
    confidence: float
    """Short name for what carries it, e.g. a project. Empty when the resume shows nothing."""
    evidenceLabel: str
    resumeEvidence: str


UNREAD_EVIDENCE = "This requirement could not be read on this run."


def unread_requirement(requirement: dict[str, Any]) -> EvidenceItem:
    """A requirement whose model call failed, recorded as no opinion rather than dropped.

    Dropping it is the tempting option and the wrong one. The overall score is an average
    over whatever ends up in this list, so a silently missing row raises the score, and
    the requirement disappears from the evidence map as if the job had never asked for it.

    Zero confidence does the real work. `requirement_score` folds confidence toward the
    middle of the scale, so a zero puts this row on the neutral score whatever status it
    carries, which is the only honest answer when nothing was read. The status is `partial`
    because the column allows three values and that is the one claiming least about the
    resume. `UNREAD_EVIDENCE` marks the row so later steps can tell it apart from a real
    half match: see the rewrites route, which has nothing to sharpen here.
    """
    return {
        "requirement": requirement["text"],
        "requirementLabel": requirement.get("label") or requirement["text"],
        "category": requirement.get("category", "General"),
        "status": "partial",
        "confidence": 0.0,
        "evidenceLabel": "",
        "resumeEvidence": UNREAD_EVIDENCE,
    }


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
    """When True (the default), phone, email, and street address are stripped before the model sees the text."""
    privacy_mode: bool

    role: str
    company: str
    requirements: list[dict[str, Any]]
    evidence: list[EvidenceItem]
    gaps: list[dict[str, Any]]
    categories: list[dict[str, Any]]
    summary: str
    recommendation: str
    overall: int
    memory_ingested: int
    trace: list[TraceEvent]
