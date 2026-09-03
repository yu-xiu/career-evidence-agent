"""Resume and job fingerprints ignore only whitespace."""

from app.services.analyses import fingerprint, job_fingerprint


RESUME = "Built a RAG pipeline.\nOwned retrieval quality."


def test_whitespace_does_not_change_the_resume_hash():
    pasted = "Built a RAG pipeline.\nOwned retrieval quality."
    uploaded = "Built   a RAG pipeline.\n\nOwned retrieval quality.  "
    assert fingerprint(pasted) == fingerprint(uploaded)
    assert fingerprint(RESUME) == fingerprint(f"  {RESUME}  ")


def test_a_single_word_edit_changes_the_hash():
    edited = RESUME.replace("pipeline", "system")
    assert fingerprint(RESUME) != fingerprint(edited)


def test_empty_and_none_collapse_to_the_same_hash():
    assert fingerprint("") == fingerprint("   ")
    assert fingerprint("") == fingerprint(None)  # type: ignore[arg-type]


def test_job_fingerprint_includes_the_title():
    jd = "Build LLM features and own retrieval quality."
    same_jd_new_title = job_fingerprint("Staff Engineer", jd)
    original = job_fingerprint("Applied AI Engineer", jd)
    assert original != same_jd_new_title


def test_job_fingerprint_is_stable_under_whitespace():
    jd = "Build LLM features.\nOwn retrieval."
    assert job_fingerprint("Applied AI Engineer", jd) == job_fingerprint(
        "Applied AI Engineer", "Build   LLM features. Own retrieval."
    )
