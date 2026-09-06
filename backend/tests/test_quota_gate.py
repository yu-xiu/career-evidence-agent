"""The gate that stops concurrent requests from all passing the same quota check. No network.

`require` counts rows that only exist once an action has succeeded, so without this a burst
of requests all read the same count and all run, and the ceiling becomes the caller's
concurrency rather than the number on their plan.
"""

import asyncio

import pytest
from fastapi import HTTPException

from app.services import entitlements


@pytest.fixture(autouse=True)
def empty_table():
    entitlements._gates.clear()
    yield
    entitlements._gates.clear()


async def action(user: str, kind: str, hold: float, ran: list[str]) -> None:
    async with entitlements.one_at_a_time(user, kind):  # type: ignore[arg-type]
        await asyncio.sleep(hold)
        ran.append(user)


def test_a_second_action_of_the_same_kind_is_refused_while_the_first_runs():
    async def scenario() -> list[str]:
        ran: list[str] = []
        first = asyncio.create_task(action("user_1", "analysis", 0.05, ran))
        # Let the first one take the gate before the second arrives.
        await asyncio.sleep(0)
        with pytest.raises(HTTPException) as raised:
            await action("user_1", "analysis", 0, ran)
        assert raised.value.status_code == 429
        await first
        return ran

    assert asyncio.run(scenario()) == ["user_1"]


def test_a_burst_lands_exactly_one_action():
    """The regression this file exists for. Twenty at once used to be twenty runs."""

    async def scenario() -> list[str]:
        ran: list[str] = []
        results = await asyncio.gather(
            *(action("user_1", "analysis", 0.02, ran) for _ in range(20)),
            return_exceptions=True,
        )
        refused = [r for r in results if isinstance(r, HTTPException)]
        assert len(refused) == 19
        assert all(r.status_code == 429 for r in refused)
        return ran

    assert asyncio.run(scenario()) == ["user_1"]


def test_two_people_do_not_block_each_other():
    async def scenario() -> list[str]:
        ran: list[str] = []
        await asyncio.gather(
            action("user_1", "analysis", 0.02, ran),
            action("user_2", "analysis", 0.02, ran),
        )
        return sorted(ran)

    assert asyncio.run(scenario()) == ["user_1", "user_2"]


def test_two_kinds_do_not_block_each_other():
    """A rewrite and an interview set are separate caps, so they are separate gates."""

    async def scenario() -> list[str]:
        ran: list[str] = []
        await asyncio.gather(
            action("user_1", "rewrite", 0.02, ran),
            action("user_1", "interview_set", 0.02, ran),
        )
        return ran

    assert len(asyncio.run(scenario())) == 2


def test_the_same_person_can_go_again_once_the_first_is_done():
    async def scenario() -> list[str]:
        ran: list[str] = []
        await action("user_1", "analysis", 0, ran)
        await action("user_1", "analysis", 0, ran)
        return ran

    assert asyncio.run(scenario()) == ["user_1", "user_1"]


def test_the_table_is_empty_again_afterwards():
    """One entry per person per kind kept for the life of the process is a slow leak."""

    async def scenario() -> None:
        ran: list[str] = []
        await asyncio.gather(
            *(action(f"user_{n}", "analysis", 0, ran) for n in range(50)),
            return_exceptions=True,
        )

    asyncio.run(scenario())
    assert entitlements._gates == {}


def test_a_failed_action_still_frees_the_gate():
    async def scenario() -> None:
        with pytest.raises(RuntimeError):
            async with entitlements.one_at_a_time("user_1", "analysis"):
                raise RuntimeError("the model call died")
        # Not left holding the gate, so the next attempt is not a 429.
        async with entitlements.one_at_a_time("user_1", "analysis"):
            pass

    asyncio.run(scenario())
    assert entitlements._gates == {}
