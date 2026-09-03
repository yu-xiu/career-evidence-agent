"""Scoring is Python, not the model. These cases pin the rubric."""

from app.agent.graph import build_categories, color_for, overall_score, requirement_score
from app.agent.state import UNREAD_EVIDENCE, unread_requirement

from helpers import evidence


def test_confident_labels_use_the_base_scores():
    assert requirement_score(evidence("match", 1.0)) == 100
    assert requirement_score(evidence("partial", 1.0)) == 55
    assert requirement_score(evidence("gap", 1.0)) == 10


def test_missing_confidence_uses_the_base_score():
    assert requirement_score(evidence("match", None)) == 100
    assert requirement_score(evidence("gap", None)) == 10


def test_zero_confidence_lands_on_the_middle_whatever_the_status():
    # Low confidence pulls toward partial. Zero is a full pull, so match, gap,
    # and partial all sit on 55. That is the unread-requirement contract.
    assert requirement_score(evidence("match", 0.0)) == 55
    assert requirement_score(evidence("gap", 0.0)) == 55
    assert requirement_score(evidence("partial", 0.0)) == 55


def test_unread_requirement_is_a_zero_confidence_partial():
    item = unread_requirement(
        {"text": "Own retrieval quality", "label": "Retrieval", "category": "AI"}
    )
    assert item["status"] == "partial"
    assert item["confidence"] == 0.0
    assert item["resumeEvidence"] == UNREAD_EVIDENCE
    assert item["requirementLabel"] == "Retrieval"
    assert requirement_score(item) == 55


def test_dropping_an_unread_row_inflates_the_overall_score():
    matched = evidence("match", 1.0, requirement="Ship LLM features")
    unread = unread_requirement(
        {"text": "Own retrieval quality", "label": "Retrieval", "category": "AI"}
    )
    kept = overall_score([matched, unread])
    dropped = overall_score([matched])
    assert kept == 78
    assert dropped == 100
    assert kept < dropped


def test_empty_evidence_scores_zero():
    assert overall_score([]) == 0


def test_half_confidence_sits_halfway_to_partial():
    # match 100 pulled halfway to 55 is 77.5, rounded by overall_score later.
    assert requirement_score(evidence("match", 0.5)) == 77.5
    assert requirement_score(evidence("gap", 0.5)) == 32.5


def test_build_categories_keeps_the_low_scoring_bucket():
    # An earlier version kept only the top five by score, which hid the gaps.
    rows = [
        evidence("match", 1.0, requirement="a", category="AI"),
        evidence("gap", 1.0, requirement="b", category="Leadership"),
        evidence("match", 1.0, requirement="c", category="AI"),
    ]
    bars = build_categories(rows)
    labels = [bar["label"] for bar in bars]
    assert labels == ["AI", "Leadership"]
    leadership = next(bar for bar in bars if bar["label"] == "Leadership")
    assert leadership["score"] == 10
    assert leadership["count"] == 1
    assert next(bar for bar in bars if bar["label"] == "AI")["count"] == 2


def test_color_for_thresholds():
    assert color_for(70) == "bg-[#4361ee]"
    assert color_for(40) == "bg-chart-3"
    assert color_for(39) == "bg-destructive"
