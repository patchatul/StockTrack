"""
Database access. Every request runs inside a transaction that switches to the
`authenticated` role with the user's JWT claims, so Supabase Row Level Security
applies to the backend too: the server can only ever touch the caller's rows.
"""

import json
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import asyncpg
from fastapi import Depends

from .auth import User, current_user
from .config import get_settings

_pool: asyncpg.Pool | None = None


async def open_pool() -> None:
    global _pool
    dsn = get_settings().database_url
    local = "localhost" in dsn or "127.0.0.1" in dsn
    # statement_cache_size=0 keeps it compatible with Supabase's connection pooler.
    _pool = await asyncpg.create_pool(dsn, min_size=1, max_size=5, statement_cache_size=0, ssl=None if local else "require", command_timeout=15)


async def close_pool() -> None:
    if _pool:
        await _pool.close()


@asynccontextmanager
async def user_transaction(user: User) -> AsyncIterator[asyncpg.Connection]:
    if _pool is None:
        raise RuntimeError("Database pool is not open")
    async with _pool.acquire() as con:
        async with con.transaction():
            await con.execute("select set_config('request.jwt.claims', $1, true)", json.dumps(user.claims))
            await con.execute("set local role authenticated")
            yield con


@asynccontextmanager
async def admin_transaction() -> AsyncIterator[asyncpg.Connection]:
    """Server-only writes to SHARED market data (securities, price_bars). Bypasses RLS,
    so it must never be used for user data or with user-supplied SQL."""
    if _pool is None:
        raise RuntimeError("Database pool is not open")
    async with _pool.acquire() as con:
        async with con.transaction():
            yield con


async def db(user: User = Depends(current_user)) -> AsyncIterator[asyncpg.Connection]:
    """FastAPI dependency: an RLS-scoped connection for the signed-in user."""
    async with user_transaction(user) as con:
        yield con
