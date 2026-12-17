from uuid import UUID

import asyncpg
from fastapi import APIRouter, Depends, Response

from .. import serialize as S
from ..db import db
from ..errors import ApiError
from ..schemas import CategoryIn, CategoryPatch

router = APIRouter(tags=["categories"])
DUP = ApiError(409, "duplicate", "A category with that name exists", "name")


@router.get("/categories")
async def list_categories(con: asyncpg.Connection = Depends(db)):
    return [S.category(r) for r in await con.fetch("select id, name, color from public.categories order by name")]


@router.post("/categories", status_code=201)
async def create_category(body: CategoryIn, con: asyncpg.Connection = Depends(db)):
    if await con.fetchval("select 1 from public.categories where lower(name) = lower($1)", body.name):
        raise DUP
    r = await con.fetchrow("insert into public.categories (name, color) values ($1, $2) returning id, name, color", body.name, body.color)
    return S.category(r)


@router.patch("/categories/{cid}", status_code=204)
async def update_category(cid: UUID, body: CategoryPatch, con: asyncpg.Connection = Depends(db)):
    if body.name and await con.fetchval("select 1 from public.categories where lower(name) = lower($1) and id <> $2", body.name, cid):
        raise DUP
    await con.execute(
        "update public.categories set name = coalesce($2, name), color = coalesce($3, color) where id = $1", cid, body.name, body.color
    )
    return Response(status_code=204)


@router.delete("/categories/{cid}", status_code=204)
async def delete_category(cid: UUID, con: asyncpg.Connection = Depends(db)):
    await con.execute("delete from public.categories where id = $1", cid)
    return Response(status_code=204)
