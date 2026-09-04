"""OpenAI access: one structured-output helper and one embedding helper."""

import asyncio
from functools import lru_cache
from typing import TypeVar

from openai import AsyncOpenAI
from pydantic import BaseModel

from ..config import get_settings
from . import usage

T = TypeVar("T", bound=BaseModel)


@lru_cache
def _client() -> AsyncOpenAI:
    """One shared client, with the timeout and the retry budget both set on purpose.

    The SDK already retries connection errors, 429s, and 5xx twice with backoff, so that
    number is passed in only to pin it rather than to change it. The timeout is the part
    that matters: the default read timeout is 600 seconds, long enough that a single
    stalled call outlives every proxy between here and the browser.
    """
    settings = get_settings()
    return AsyncOpenAI(
        api_key=settings.openai_api_key,
        timeout=settings.llm_timeout_seconds,
        max_retries=settings.llm_max_retries,
    )


async def structured(
    system: str,
    user: str,
    schema: type[T],
    model: str | None = None,
    reasoning_effort: str | None = None,
    label: str = "other",
) -> T:
    """Call a chat model and parse the reply into `schema`.

    Everything the agent produces goes through a Pydantic model, so a malformed or
    surprising reply fails loudly instead of flowing into the database.

    `label` names the step this call belongs to, so a run can be costed per node rather
    than as one opaque total.

    Raises `TimeoutError` once the deadline passes. The per-attempt timeout on the client
    cannot do this job alone, because the retries multiply it.

    Note there is no temperature knob: the GPT-5 family rejects any value other than
    the default. Determinism comes from the schema and the prompts instead.
    """
    return await _parse(system, user, schema, model, reasoning_effort, label)


async def structured_from_images(
    system: str,
    user: str,
    images: list[str],
    schema: type[T],
    model: str | None = None,
    reasoning_effort: str | None = None,
    label: str = "other",
) -> T:
    """`structured`, with images in the user turn alongside the text.

    `images` are data URLs. The bytes travel in the request and are gone when it returns:
    nothing is uploaded to a store first, the same rule the resume upload follows.
    """
    parts: list[dict] = [{"type": "text", "text": user}]
    parts += [{"type": "image_url", "image_url": {"url": url}} for url in images]
    return await _parse(system, parts, schema, model, reasoning_effort, label)


async def _parse(
    system: str,
    user: str | list[dict],
    schema: type[T],
    model: str | None,
    reasoning_effort: str | None,
    label: str,
) -> T:
    settings = get_settings()
    resolved = model or settings.chat_model
    extra = {"reasoning_effort": reasoning_effort} if reasoning_effort else {}
    completion = await asyncio.wait_for(
        _client().beta.chat.completions.parse(
            model=resolved,
            messages=[
                {"role": "system", "content": system},
                {"role": "user", "content": user},
            ],
            response_format=schema,
            **extra,
        ),
        timeout=settings.llm_deadline_seconds,
    )
    usage.record(label, resolved, completion.usage)
    parsed = completion.choices[0].message.parsed
    if parsed is None:
        raise ValueError("Model returned no parsable content")
    return parsed


async def embed(texts: list[str], label: str = "embed") -> list[list[float]]:
    if not texts:
        return []
    settings = get_settings()
    resp = await asyncio.wait_for(
        _client().embeddings.create(
            model=settings.embedding_model,
            dimensions=settings.embedding_dimensions,
            input=texts,
        ),
        timeout=settings.llm_deadline_seconds,
    )
    usage.record(label, settings.embedding_model, resp.usage)
    return [item.embedding for item in resp.data]
