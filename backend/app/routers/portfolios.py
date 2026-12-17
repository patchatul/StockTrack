import asyncpg
from fastapi import APIRouter, Depends, Response
from uuid import UUID

from .. import serialize as S
from ..db import db
from ..errors import ApiError, not_found
from ..schemas import PortfolioIn

router = APIRouter(tags=["portfolios"])


@router.get("/portfolios")
async def list_portfolios(con: asyncpg.Connection = Depends(db)):
    rows = await con.fetch("select id, name, is_default, created_at from public.portfolios order by is_default desc, created_at")
    return [S.portfolio(r) for r in rows]


@router.post("/portfolios", status_code=201)
async def create_portfolio(body: PortfolioIn, con: asyncpg.Connection = Depends(db)):
    count = await con.fetchval("select count(*) from public.portfolios")
    if count >= 20:
        raise ApiError(400, "limit", "You can have up to 20 portfolios.")
    r = await con.fetchrow("insert into public.portfolios (name) values ($1) returning id, name, is_default, created_at", body.name)
    return S.portfolio(r)


@router.patch("/portfolios/{pid}", status_code=204)
async def rename_portfolio(pid: UUID, body: PortfolioIn, con: asyncpg.Connection = Depends(db)):
    if not await con.fetchval("update public.portfolios set name = $2 where id = $1 returning id", pid, body.name):
        raise not_found("Portfolio not found")
    return Response(status_code=204)


@router.delete("/portfolios/{pid}", status_code=204)
async def delete_portfolio(pid: UUID, con: asyncpg.Connection = Depends(db)):
    is_default = await con.fetchval("select is_default from public.portfolios where id = $1", pid)
    if is_default is None:
        raise not_found("Portfolio not found")
    if is_default:
        raise ApiError(400, "default_portfolio", "The default portfolio cannot be deleted")
    await con.execute("delete from public.portfolios where id = $1", pid)
    return Response(status_code=204)
