from datetime import datetime

import asyncpg
from fastapi import APIRouter, Depends, Response

from ..db import db
from ..errors import ApiError
from ..market.service import resolve_security
from ..schemas import Symbol, In

router = APIRouter(tags=["watchlist"])
MAX_ITEMS = 100


class WatchIn(In):
    symbol: Symbol


def _item(r: asyncpg.Record) -> dict:
    created: datetime = r["created_at"]
    return {
        "id": str(r["id"]),
        "symbol": r["symbol"],
        "createdAt": created.isoformat(),
        "security": {"symbol": r["symbol"], "name": r["name"], "assetType": r["asset_type"], "exchange": r["exchange"] or ""},
    }


SELECT = """select w.id, w.symbol, w.created_at, s.name, s.asset_type, s.exchange
            from public.watchlist w join public.securities s on s.symbol = w.symbol"""


@router.get("/watchlist")
async def list_watchlist(con: asyncpg.Connection = Depends(db)):
    return [_item(r) for r in await con.fetch(f"{SELECT} order by w.created_at")]


@router.post("/watchlist", status_code=201)
async def add_to_watchlist(body: WatchIn, con: asyncpg.Connection = Depends(db)):
    if await con.fetchval("select count(*) from public.watchlist") >= MAX_ITEMS:
        raise ApiError(400, "limit", f"Your watchlist can hold up to {MAX_ITEMS} tickers.")
    if not await con.fetchval("select 1 from public.securities where symbol = $1", body.symbol):
        if await resolve_security(body.symbol) is None:
            raise ApiError(422, "unknown_symbol", "Unknown US ticker", "symbol")
    try:
        async with con.transaction():
            wid = await con.fetchval("insert into public.watchlist (symbol) values ($1) returning id", body.symbol)
    except asyncpg.UniqueViolationError:
        raise ApiError(409, "duplicate", f"{body.symbol} is already on your watchlist.", "symbol")
    return _item(await con.fetchrow(f"{SELECT} where w.id = $1", wid))


@router.delete("/watchlist/{symbol}", status_code=204)
async def remove_from_watchlist(symbol: str, con: asyncpg.Connection = Depends(db)):
    await con.execute("delete from public.watchlist where symbol = $1", symbol.strip().upper())
    return Response(status_code=204)
