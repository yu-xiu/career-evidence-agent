"""The support assistant's routing, without a model or a database.

Two things are worth pinning here. The knowledge base is built from files a person edits,
so the splitter has to keep answering with sections rather than with the note at the top of
each file telling an ingester what to do. And the router has to hand a question over when
it cannot answer it, because a support bot that guesses a refund rule reads exactly like
the policy it invented.
"""

import asyncio

import pytest

from app.config import get_settings
from app.services import support

FAQ = """# DaResume Frequently Asked Questions

Answers match the product as built.

This file is the product Q&A for a support assistant. Ingest it as Markdown. Split on `##`
headings. One question is one chunk.

---

## What is DaResume?

DaResume scores a resume against a job description.

Keywords: overview

---

## What file types can I upload?

PDF, DOCX, TXT, or Markdown, up to 5 MB.
"""


def run(coro):
    return asyncio.run(coro)


# ------------------------------------------------------------------- chunking


def test_the_note_at_the_top_of_a_file_is_not_a_chunk():
    """It tells an ingester how to read the file. It answers nothing, and it matches
    every question about the file itself."""
    headings = [heading for heading, _ in support.split_sections(FAQ)]
    assert headings == ["What is DaResume?", "What file types can I upload?"]


def test_a_section_keeps_its_own_body_and_nothing_of_its_neighbour():
    sections = dict(support.split_sections(FAQ))
    assert "scores a resume" in sections["What is DaResume?"]
    assert "5 MB" not in sections["What is DaResume?"]


def test_the_separator_rules_are_dropped():
    assert all("---" not in body for _, body in support.split_sections(FAQ))


def test_the_heading_rides_inside_the_embedded_text():
    """"What plan am I on" is closer to a heading than to the prose underneath it."""
    chunks = support.chunks_for("faq.md", "faq", FAQ)
    assert chunks[0].content.startswith("What is DaResume?")
    assert chunks[0].heading == "What is DaResume?"
    assert chunks[0].category == "faq"
    assert chunks[0].source == "faq.md"


def test_a_document_with_no_sections_yields_nothing_rather_than_one_huge_chunk():
    assert support.chunks_for("x.md", "faq", "# Title\n\nSome preamble only.\n") == []


# ----------------------------------------------------------------- escalation


@pytest.mark.parametrize(
    "question",
    [
        "can I talk to a human",
        "I want to speak with someone",
        "get me a real person",
        "that didn't help",
        "this does not answer my question",
        "not what I asked",
    ],
)
def test_an_explicit_ask_for_a_person_is_caught_before_any_model_call(question):
    assert support.wants_a_person(question)


@pytest.mark.parametrize(
    "question",
    [
        "how do I contact support?",
        "does DaResume work for human resources roles?",
        "who are the humans behind this product?",
        "what is the support email",
    ],
)
def test_a_question_the_documents_answer_is_not_mistaken_for_a_handover(question):
    """contact.md holds the address. Escalating instead of quoting it would be worse."""
    assert not support.wants_a_person(question)


# ------------------------------------------------------------------ retrieval


class FakeDb:
    """Records the calls `retrieve` makes and replays canned rows."""

    def __init__(self, *passes: list[dict]):
        self.passes = list(passes)
        self.categories: list[str | None] = []

    def rpc(self, name, params):
        assert name == "match_support_chunks"
        self.categories.append(params["p_category"])
        rows = self.passes.pop(0) if self.passes else []
        return type("R", (), {"execute": lambda _self: type("E", (), {"data": rows})()})()


def row(similarity: float, category: str = "privacy") -> dict:
    return {
        "heading": "What we collect",
        "source": f"{category}.md",
        "category": category,
        "content": "Account: email, display name.",
        "similarity": similarity,
    }


@pytest.fixture(autouse=True)
def fixed_vector(monkeypatch):
    async def fake_embed(texts, label="embed"):
        return [[0.0] * 1536 for _ in texts]

    monkeypatch.setattr(support, "embed", fake_embed)


def test_a_confident_label_searches_that_document_first():
    floor = get_settings().support_similarity_floor
    db = FakeDb([row(floor + 0.2)])
    found = run(support.retrieve(db, "do you keep my resume", "privacy", 0.9))
    assert db.categories == ["privacy"]
    assert found[0].category == "privacy"


def test_a_confident_label_that_finds_nothing_close_gets_a_second_unfiltered_look():
    """The classifier is a model. One bad label must not become a refusal to answer a
    question the documents cover."""
    floor = get_settings().support_similarity_floor
    db = FakeDb([row(floor - 0.2, "terms")], [row(floor + 0.3, "faq")])
    found = run(support.retrieve(db, "what does a partial mean", "terms", 0.9))
    assert db.categories == ["terms", None]
    assert found[0].category == "faq"


def test_an_unsure_label_does_not_filter_at_all():
    """Filtering on a guess narrows to the wrong file before retrieval gets a say."""
    db = FakeDb([row(0.8, "faq")])
    found = run(support.retrieve(db, "how does this work", "terms", 0.1))
    assert db.categories == [None]
    assert found


def test_a_second_pass_that_is_also_weak_is_still_returned_and_judged_weak():
    floor = get_settings().support_similarity_floor
    db = FakeDb([row(floor - 0.3)], [row(floor - 0.25)])
    found = run(support.retrieve(db, "what is the weather", "privacy", 0.9))
    assert not support.strong_enough(found)


def test_nothing_retrieved_is_not_strong_enough():
    assert not support.strong_enough([])


class BrokenDb:
    """A knowledge base that cannot be read: migration not run, or the table is gone."""

    def rpc(self, name, params):
        raise RuntimeError("could not find the function public.match_support_chunks")


def test_an_unreadable_knowledge_base_hands_over_instead_of_raising():
    """A migration that has not been run means this question cannot be answered from
    documentation, which already has an answer here, and it is the handover."""
    found = run(support.retrieve(BrokenDb(), "do you keep my resume", "privacy", 0.9))
    assert not support.strong_enough(found)


def test_an_answer_carries_no_sources_to_the_browser():
    """Which sections it leaned on is a log line, not something the person asked for."""
    assert not hasattr(support.Reply(text="x", escalate=False, intent="faq"), "sources")
