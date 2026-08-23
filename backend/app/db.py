"""Supabase clients.

`user_client` carries the caller's JWT so every query runs under RLS. A fresh client
is built per request on purpose: a shared client's auth header is mutable global
state and concurrent requests would leak each other's identity.

`service_client` bypasses RLS and is only for background work with no request
context; it must never be handed unchecked values from the browser.
"""

from functools import lru_cache

from fastapi import Depends
from supabase import Client, create_client
from supabase.client import ClientOptions

from .auth import CurrentUser, get_current_user
from .config import Settings, get_settings


def user_client(
    user: CurrentUser = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
) -> Client:
    return create_client(
        settings.supabase_url,
        settings.supabase_anon_key,
        options=ClientOptions(headers={"Authorization": f"Bearer {user.token}"}),
    )


def client_for_token(token: str) -> Client:
    """Same as `user_client`, for code running outside a request (background tasks)."""
    settings = get_settings()
    return create_client(
        settings.supabase_url,
        settings.supabase_anon_key,
        options=ClientOptions(headers={"Authorization": f"Bearer {token}"}),
    )


@lru_cache
def service_client() -> Client:
    settings = get_settings()
    return create_client(settings.supabase_url, settings.supabase_service_role_key)
