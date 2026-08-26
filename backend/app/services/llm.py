"""OpenAI access: one structured-output helper and one embedding helper."""

from functools import lru_cache
from typing import TypeVar

from openai import AsyncOpenAI
from pydantic import BaseModel

from ..config import get_settings
from . import usage

T = TypeVar("T", bound=BaseModel)


@lru_cache
def _client() -> AsyncOpenAI:
    return AsyncOpenAI(api_key=get_settings().openai_api_key)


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

    Note there is no temperature knob: the GPT-5 family rejects any value other than
    the default. Determinism comes from the schema and the prompts instead.
    """
    settings = get_settings()
    resolved = model or settings.chat_model
    extra = {"reasoning_effort": reasoning_effort} if reasoning_effort else {}
    completion = await _client().beta.chat.completions.parse(
        model=resolved,
        messages=[
            {"role": "system", "content": system},
            {"role": "user", "content": user},
        ],
        response_format=schema,
        **extra,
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
    resp = await _client().embeddings.create(
        model=settings.embedding_model,
        dimensions=settings.embedding_dimensions,
        input=texts,
    )
    usage.record(label, settings.embedding_model, resp.usage)
    return [item.embedding for item in resp.data]
