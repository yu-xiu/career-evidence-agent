"""Role dates and bullet overlap. Embedding comparison is out of scope here."""

from app.services.dedup import MyWorkIndex, bullets, parse_period, periods_overlap

ROLE_BODY = (
    "Led the search ranking rewrite for marketplace listings\n"
    "Owned the evaluation set used to ship ranking changes"
)

PROJECT_BODY = (
    "Shipped a retrieval pipeline for support tickets at Acme\n"
    "Measured recall weekly and published the eval report"
)


def test_parse_period_reads_present_and_year_only_ranges():
    start, end = parse_period("Jan 2022 - Present")
    assert start == 2022 * 12
    assert end == 9999 * 12

    span = parse_period("2020-2022")
    assert span == (2020 * 12, 2022 * 12 + 11)

    assert parse_period("sometime last year") is None


def test_ranges_that_share_a_month_overlap():
    assert periods_overlap("2020-2021", "Mar 2021 - Dec 2021") is True


def test_ranges_that_only_touch_at_an_endpoint_do_not_overlap():
    # A promotion written as PM to Jun 2021, then Senior PM from Jun 2021.
    assert periods_overlap("Jan 2020 - Jun 2021", "Jun 2021 - Present") is False


def test_unreadable_dates_return_none():
    assert periods_overlap("Jan 2020 - Present", "dates not listed") is None


def test_short_lines_are_not_bullets():
    assert bullets("Led search\nOwned it") == set()
    lines = bullets(ROLE_BODY)
    assert any("search ranking rewrite" in line for line in lines)
    assert all(len(line) >= 24 for line in lines)


def test_same_employer_and_overlapping_dates_is_the_same_role():
    index = MyWorkIndex(
        [
            {
                "kind": "experience",
                "title": "Acme Corp",
                "body": ROLE_BODY,
                "metadata": {"period": "Jan 2020 - Present"},
            }
        ]
    )
    assert index.holds(
        "experience",
        "Acme Corp",
        "Rewrote the bullets for this job application",
        {"period": "Mar 2021 - Present"},
    )


def test_a_promotion_at_the_same_employer_is_not_the_same_role():
    index = MyWorkIndex(
        [
            {
                "kind": "experience",
                "title": "Acme Corp",
                "body": ROLE_BODY,
                "metadata": {"period": "Jan 2020 - Jun 2021"},
            }
        ]
    )
    assert not index.holds(
        "experience",
        "Acme Corp",
        ROLE_BODY,
        {"period": "Jun 2021 - Present"},
    )


def test_same_employer_with_no_dates_is_treated_as_the_same_role():
    index = MyWorkIndex(
        [
            {
                "kind": "experience",
                "title": "Acme Corp",
                "body": ROLE_BODY,
                "metadata": {},
            }
        ]
    )
    assert index.holds("experience", "Acme Corp", ROLE_BODY, {})


def test_project_with_the_same_normalized_title_is_already_filed():
    index = MyWorkIndex(
        [
            {
                "kind": "project",
                "title": "RAG Pipelines",
                "body": PROJECT_BODY,
                "metadata": {},
            }
        ]
    )
    assert index.holds("project", "rag  pipelines", "A totally rewritten writeup", {})


def test_bullet_overlap_catches_the_same_work_under_a_new_title():
    index = MyWorkIndex(
        [
            {
                "kind": "project",
                "title": "Support search",
                "body": PROJECT_BODY,
                "metadata": {},
            }
        ]
    )
    # Two of two long lines match. The title is different, so this is rule 2.
    assert index.holds(
        "project",
        "Ticket retrieval",
        PROJECT_BODY + "\nAdded a third long bullet about latency that is new",
        {},
    )


def test_unrelated_projects_do_not_match_on_short_shared_words():
    index = MyWorkIndex(
        [
            {
                "kind": "project",
                "title": "Support search",
                "body": PROJECT_BODY,
                "metadata": {},
            }
        ]
    )
    assert not index.holds(
        "project",
        "Billing export",
        "Exported invoices for the finance team each month\n"
        "Closed the books with a spreadsheet the accountants owned",
        {},
    )
