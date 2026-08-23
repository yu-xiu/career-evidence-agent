"""OpenAI access: one structured-output helper and one embedding helper."""

from functools import lru_cache
from typing import TypeVar

from openai import AsyncOpenAI
from pydantic import BaseModel

from ..config import get_settings

T = TypeVar("T", bound=BaseModel)


@lru_cache
def _client() -> AsyncOpenAI:
    return AsyncOpenAI(api_key=get_settings().openai_api_key)


async def structured(system: str, user: str, schema: type[T], temperature: float = 0.2) -> T:
    """Call the chat model and parse the reply into `schema`.

    Everything the agent produces goes through a Pydantic model, so a malformed or
    surprising reply fails loudly instead of flowing into the database.
    """
    settings = get_settings()
    completion = await _client().beta.chat.completions.parse(
        model=settings.chat_model,
        temperature=temperature,
        messages=[
            {"role": "system", "content": system},
            {"role": "user", "content": user},
        ],
        response_format=schema,
    )
    parsed = completion.choices[0].message.parsed
    if parsed is None:
        raise ValueError("Model returned no parsable content")
    return parsed


async def embed(texts: list[str]) -> list[list[float]]:
    if not texts:
        return []
    settings = get_settings()
    resp = await _client().embeddings.create(
        model=settings.embedding_model,
        dimensions=settings.embedding_dimensions,
        input=texts,
    )
    return [item.embedding for item in resp.data]
