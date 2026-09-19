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


def test_a_confident_label_searches_its_own_document_as_well_as_all_of_them():
    """Both passes always run. The category one is why classifying is worth doing, and the
    unfiltered one is what stops a wrong label from hiding the answer."""
    db = FakeDb([row(0.5, "faq")], [row(0.5, "privacy")])
    found = run(support.retrieve(db, "do you keep my resume", "privacy", 0.9))
    assert db.categories == [None, "privacy"]
    assert found


def test_the_classified_category_is_preferred_over_a_slightly_closer_outsider():
    """The boost is the whole point: a question's own document should win a near tie."""
    boost = get_settings().support_category_boost
    db = FakeDb([row(0.50, "faq")], [row(0.50 - boost / 2, "privacy")])
    found = run(support.retrieve(db, "do you keep my resume", "privacy", 0.9))
    assert found[0].category == "privacy"


def test_a_clearly_closer_outsider_still_wins():
    """A preference that cannot be overcome is a filter wearing a different name, and a
    filter is what made one bad label cost every chunk in the right file."""
    boost = get_settings().support_category_boost
    db = FakeDb([row(0.50, "faq")], [row(0.50 - boost * 2, "privacy")])
    found = run(support.retrieve(db, "what does a partial mean", "privacy", 0.9))
    assert found[0].category == "faq"


def test_the_same_chunk_from_both_passes_is_returned_once():
    db = FakeDb([row(0.5, "privacy")], [row(0.5, "privacy")])
    found = run(support.retrieve(db, "do you keep my resume", "privacy", 0.9))
    assert len(found) == 1


def test_an_unsure_label_prefers_nothing_and_costs_one_query():
    """Preferring a guess ranks the wrong file up before retrieval gets a say."""
    db = FakeDb([row(0.8, "faq")])
    found = run(support.retrieve(db, "how does this work", "terms", 0.1))
    assert db.categories == [None]
    assert found


def test_an_intent_with_no_document_of_its_own_prefers_nothing():
    db = FakeDb([row(0.8, "faq")])
    found = run(support.retrieve(db, "what plan am I on", "account", 0.99))
    assert db.categories == [None]
    assert found


def test_everything_far_away_is_judged_weak():
    floor = get_settings().support_similarity_floor
    db = FakeDb([row(floor - 0.1, "faq")], [row(floor - 0.05, "privacy")])
    found = run(support.retrieve(db, "what is the weather", "privacy", 0.9))
    assert not support.strong_enough(found)


def test_weakness_is_judged_on_raw_similarity_not_on_the_boosted_order():
    """The rows are ranked by a boosted score, so the first row is not always the closest
    one. Reading position zero would decline a set that holds a perfectly close chunk."""
    settings = get_settings()
    floor, boost = settings.support_similarity_floor, settings.support_category_boost
    db = FakeDb([row(floor + boost / 2, "faq")], [row(floor - 0.01, "privacy")])
    found = run(support.retrieve(db, "do you keep my resume", "privacy", 0.9))
    assert found[0].similarity < floor
    assert support.strong_enough(found)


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


def grounded(answer="we keep it until you delete it", settled=True, supported=True):
    return support._Grounded(answer=answer, settled=settled, supported=supported)


def test_an_answer_that_is_settled_and_supported_is_sent():
    assert support._worth_sending(grounded())


def test_an_honest_non_answer_is_handed_over_even_though_nothing_was_invented():
    """The case that split this into two flags.

    "The documentation does not specify which country the servers are in" invents nothing, so
    the model marks it supported, and it is right to. It is still not an answer, and the
    person asking needs a human rather than a polite dead end.
    """
    withheld = grounded("the documentation does not specify", settled=False)
    assert not support._worth_sending(withheld)
    assert support._why_withheld(withheld) == "the context did not settle the question"


def test_an_invented_answer_is_handed_over_even_when_it_addresses_the_question():
    withheld = grounded(supported=False)
    assert not support._worth_sending(withheld)
    assert support._why_withheld(withheld) == "answer was not supported by the context"


@pytest.mark.parametrize("answer", ["", "   ", "\n"])
def test_an_empty_answer_is_handed_over_however_the_flags_came_back(answer):
    assert not support._worth_sending(grounded(answer))
