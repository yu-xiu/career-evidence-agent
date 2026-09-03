"""Deterministic rewrite checks. The model is not in the loop."""

from app.services.rewrite import invented_numbers, leading_blanks, verify

from helpers import rewrite

RESUME = (
    "Shipped a RAG pipeline for support tickets.\n"
    "Owned retrieval quality for the search stack.\n"
    "Grew the team during a hiring freeze."
)

SOURCE = "Shipped a RAG pipeline for support tickets."


def test_keeps_a_grounded_rewrite():
    item = rewrite(
        SOURCE,
        "Shipped a RAG pipeline for support tickets, naming the retrieval work.",
    )
    assert verify([item], RESUME) == [item]


def test_drops_a_line_that_is_not_on_the_resume():
    item = rewrite(
        "Designed a global payments platform from scratch.",
        "Designed a global payments platform from scratch, at scale.",
    )
    assert verify([item], RESUME) == []


def test_drops_a_source_shorter_than_twenty_canonical_characters():
    # "built rag here" is 14 characters after canonicalization. A couple of
    # words could match by accident, which is why the floor exists.
    item = rewrite("Built RAG here.", "Built RAG here for the search team.")
    assert verify([item], "Built RAG here. Owned retrieval quality for the search stack.") == []


def test_survives_punctuation_the_model_dropped():
    # The resume has a period. The model quoting it back often does not.
    item = rewrite(
        "Shipped a RAG pipeline for support tickets",
        "Shipped a RAG pipeline for support tickets, with evaluation.",
    )
    assert verify([item], RESUME) == [item]


def test_invented_numbers_are_the_digits_after_did_not_have():
    assert invented_numbers("Grew the team during a hiring freeze.", "Grew the team to 12.") == ["12"]
    assert invented_numbers("Grew the team to 12.", "Grew the team to 12 engineers.") == []
    assert invented_numbers("Cut latency by 3.5x.", "Cut latency by 3.5x on the hot path.") == []


def test_drops_a_rewrite_that_invents_a_number():
    item = rewrite(
        "Grew the team during a hiring freeze.",
        "Grew the team to 12 people during a hiring freeze.",
    )
    assert verify([item], RESUME) == []


def test_placeholders_without_digits_are_not_invented_numbers():
    item = rewrite(
        SOURCE,
        "Shipped a RAG pipeline for support tickets, serving [ticket volume] a week.",
    )
    assert invented_numbers(item.before, item.after) == []
    assert verify([item], RESUME) == [item]


def test_leading_blank_echoes_the_requirement():
    requirement = "Experience with SQL and data modelling"
    after = "Built OKR dashboards in Looker using [SQL and data modelling]"
    assert leading_blanks(requirement, after) == ["SQL and data modelling"]


def test_drops_a_blank_that_hands_the_candidate_the_requirement():
    item = rewrite(
        SOURCE,
        "Shipped a RAG pipeline for support tickets using [retrieval systems]",
        requirement="Experience with retrieval systems",
    )
    assert verify([item], RESUME) == []


def test_a_blank_that_asks_for_a_fact_is_kept():
    item = rewrite(
        SOURCE,
        "Shipped a RAG pipeline for support tickets, covering [which queues].",
        requirement="Experience with retrieval systems",
    )
    assert leading_blanks(item.requirement, item.after) == []
    assert verify([item], RESUME) == [item]


def test_one_rewrite_per_source_line():
    first = rewrite(SOURCE, "Shipped a RAG pipeline for support tickets, with evals.")
    second = rewrite(
        SOURCE,
        "Shipped a RAG pipeline for support tickets, citing recall.",
        requirement="Experience with evaluation harnesses",
    )
    kept = verify([first, second], RESUME)
    assert kept == [first]
