from datetime import date, timedelta
from uuid import UUID

import asyncpg
from fastapi import APIRouter, Depends, Response

from .. import serialize as S
from ..db import db
from ..errors import ApiError, not_found
from ..market.service import resolve_security
from ..schemas import AddHoldingIn, HoldingPatch

router = APIRouter(tags=["holdings"])

HOLDING_SQL = """
select h.id, h.portfolio_id, h.symbol, h.tag, h.notes, h.target_price, h.created_at,
       s.symbol as s_symbol, s.name, s.asset_type, s.exchange,
       coalesce(array(select hc.category_id from public.holding_categories hc where hc.holding_id = h.id), '{}') as category_ids
from public.holdings h
join public.securities s on s.symbol = h.symbol
"""


async def load_holdings(con: asyncpg.Connection, where: str, *args) -> list[dict]:
    rows = await con.fetch(f"{HOLDING_SQL} where {where} order by h.created_at", *args)
    ids = [r["id"] for r in rows]
    txns = await con.fetch(
        "select * from public.transactions where holding_id = any($1::uuid[]) order by trade_date, created_at", ids
    ) if ids else []
    by_holding: dict = {}
    for t in txns:
        by_holding.setdefault(t["holding_id"], []).append(S.transaction(t))
    return [
        {
            "id": str(r["id"]),
            "portfolioId": str(r["portfolio_id"]),
            "symbol": r["symbol"],
            "tag": r["tag"],
            "categoryIds": [str(c) for c in r["category_ids"]],
            "notes": r["notes"],
            "targetPrice": S.num(r["target_price"]),
            "createdAt": r["created_at"].isoformat(),
            "security": {"symbol": r["s_symbol"], "name": r["name"], "assetType": r["asset_type"], "exchange": r["exchange"] or ""},
            "transactions": by_holding.get(r["id"], []),
        }
        for r in rows
    ]


def check_not_future(d: date, field: str = "tradeDate") -> None:
    if d > date.today() + timedelta(days=1):
        raise ApiError(422, "future_date", "Date cannot be in the future", field)


async def set_categories(con: asyncpg.Connection, holding_id: UUID, category_ids: list[UUID]) -> None:
    await con.execute("delete from public.holding_categories where holding_id = $1", holding_id)
    if not category_ids:
        return
    try:
        await con.executemany(
            "insert into public.holding_categories (holding_id, category_id) values ($1, $2)",
            [(holding_id, c) for c in dict.fromkeys(category_ids)],
        )
    except asyncpg.ForeignKeyViolationError:
        raise ApiError(422, "unknown_category", "One of the categories doesn't exist", "categoryIds")


@router.get("/portfolios/{pid}/holdings")
async def list_holdings(pid: UUID, con: asyncpg.Connection = Depends(db)):
    if not await con.fetchval("select 1 from public.portfolios where id = $1", pid):
        raise not_found("Portfolio not found")
    return await load_holdings(con, "h.portfolio_id = $1", pid)


@router.post("/portfolios/{pid}/holdings", status_code=201)
async def add_holding(pid: UUID, body: AddHoldingIn, con: asyncpg.Connection = Depends(db)):
    if not await con.fetchval("select 1 from public.portfolios where id = $1", pid):
        raise not_found("Portfolio not found")
    if not await con.fetchval("select 1 from public.securities where symbol = $1", body.symbol):
        # Not seen before: look it up (any US stock, ETF or fund) and save it.
        if await resolve_security(body.symbol) is None:
            raise ApiError(422, "unknown_symbol", "Unknown US ticker", "symbol")
    if body.shares > 0:
        check_not_future(body.date, "date")
    try:
        async with con.transaction():  # savepoint, so a duplicate doesn't abort the request transaction
            hid = await con.fetchval(
                "insert into public.holdings (portfolio_id, symbol, tag) values ($1, $2, $3) returning id", pid, body.symbol, body.tag
            )
    except asyncpg.UniqueViolationError:
        raise ApiError(409, "duplicate", f"{body.symbol} is already in this portfolio. Add a trade to it instead.", "symbol")
    await set_categories(con, hid, body.category_ids)
    if body.shares > 0:
        # Quick add (SPEC D6): saved as one opening-balance trade.
        await con.execute(
            """insert into public.transactions (holding_id, side, trade_date, shares, price, note, is_opening_balance)
               values ($1, 'buy', $2, $3, $4, 'Quick add', true)""",
            hid, body.date, body.shares, body.avg_price,
        )
    return (await load_holdings(con, "h.id = $1", hid))[0]


@router.patch("/holdings/{hid}", status_code=204)
async def update_holding(hid: UUID, body: HoldingPatch, con: asyncpg.Connection = Depends(db)):
    if not await con.fetchval("select 1 from public.holdings where id = $1 for update", hid):
        raise not_found("Holding not found")
    sent = body.model_fields_set
    columns = {"tag": "tag", "notes": "notes", "target_price": "target_price"}  # whitelist
    sets, args = [], [hid]
    for f, col in columns.items():
        if f in sent:
            value = getattr(body, f)
            if f in ("tag", "notes") and value is None:
                raise ApiError(422, "invalid_input", f"{f} cannot be empty", f)
            args.append(value)
            sets.append(f"{col} = ${len(args)}")
    if sets:
        await con.execute(f"update public.holdings set {', '.join(sets)} where id = $1", *args)
    if "category_ids" in sent and body.category_ids is not None:
        await set_categories(con, hid, body.category_ids)
    return Response(status_code=204)


@router.delete("/holdings/{hid}", status_code=204)
async def delete_holding(hid: UUID, con: asyncpg.Connection = Depends(db)):
    if not await con.fetchval("delete from public.holdings where id = $1 returning id", hid):
        raise not_found("Holding not found")
    return Response(status_code=204)
