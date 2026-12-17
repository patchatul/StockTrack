from uuid import UUID

import asyncpg
from fastapi import APIRouter, Depends, Response

from .. import serialize as S
from ..db import db
from ..errors import ApiError, not_found
from ..positions import Trade, find_oversell
from ..schemas import TransactionIn
from .holdings import check_not_future

router = APIRouter(tags=["transactions"])


async def lock_holding(con: asyncpg.Connection, hid: UUID) -> None:
    # Row lock so two edits to the same holding can't race past the oversell check.
    if not await con.fetchval("select 1 from public.holdings where id = $1 for update", hid):
        raise not_found("Holding not found")


async def check_history(con: asyncpg.Connection, hid: UUID, *, add: TransactionIn | None = None, replace: tuple[UUID, TransactionIn] | None = None, remove: UUID | None = None) -> None:
    rows = await con.fetch("select id, side, trade_date, shares, price, fees, created_at from public.transactions where holding_id = $1", hid)
    trades: list[Trade] = []
    for r in rows:
        if remove and r["id"] == remove:
            continue
        if replace and r["id"] == replace[0]:
            b = replace[1]
            trades.append(Trade(b.side, b.trade_date, b.shares, b.price, b.fees, r["created_at"].isoformat()))
            continue
        trades.append(Trade(r["side"], r["trade_date"], float(r["shares"]), float(r["price"]), float(r["fees"]), r["created_at"].isoformat()))
    if add:
        trades.append(Trade(add.side, add.trade_date, add.shares, add.price, add.fees, "~"))
    bad = find_oversell(trades)
    if bad:
        raise ApiError(422, "oversell", f"This would sell more shares than you own on {bad:%b} {bad.day}, {bad.year}.", "shares")


@router.post("/holdings/{hid}/transactions", status_code=201)
async def add_transaction(hid: UUID, body: TransactionIn, con: asyncpg.Connection = Depends(db)):
    check_not_future(body.trade_date)
    await lock_holding(con, hid)
    await check_history(con, hid, add=body)
    r = await con.fetchrow(
        """insert into public.transactions (holding_id, side, trade_date, shares, price, fees, note)
           values ($1, $2, $3, $4, $5, $6, $7) returning *""",
        hid, body.side, body.trade_date, body.shares, body.price, body.fees, body.note,
    )
    return S.transaction(r)


@router.patch("/transactions/{tid}", status_code=204)
async def update_transaction(tid: UUID, body: TransactionIn, con: asyncpg.Connection = Depends(db)):
    check_not_future(body.trade_date)
    hid = await con.fetchval("select holding_id from public.transactions where id = $1", tid)
    if not hid:
        raise not_found("Trade not found")
    await lock_holding(con, hid)
    await check_history(con, hid, replace=(tid, body))
    await con.execute(
        "update public.transactions set side=$2, trade_date=$3, shares=$4, price=$5, fees=$6, note=$7 where id = $1",
        tid, body.side, body.trade_date, body.shares, body.price, body.fees, body.note,
    )
    return Response(status_code=204)


@router.delete("/transactions/{tid}", status_code=204)
async def delete_transaction(tid: UUID, con: asyncpg.Connection = Depends(db)):
    hid = await con.fetchval("select holding_id from public.transactions where id = $1", tid)
    if not hid:
        return Response(status_code=204)
    await lock_holding(con, hid)
    await check_history(con, hid, remove=tid)
    await con.execute("delete from public.transactions where id = $1", tid)
    return Response(status_code=204)
