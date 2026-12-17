import asyncpg
from fastapi import APIRouter, Depends, Query

from .. import serialize as S
from ..db import db
from ..errors import not_found

router = APIRouter(prefix="/market", tags=["market"])


def _like_escape(s: str) -> str:
    return s.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


@router.get("/search")
async def search(q: str = Query(min_length=1, max_length=40), con: asyncpg.Connection = Depends(db)):
    """Ticker autocomplete over known US securities (Finnhub-backed in M4)."""
    term = _like_escape(q.strip().upper())
    rows = await con.fetch(
        """select symbol, name, asset_type, exchange from public.securities
           where symbol like $1 || '%' or upper(name) like '%' || $1 || '%'
           order by (symbol like $1 || '%') desc, symbol limit 8""",
        term,
    )
    return [S.security(r) for r in rows]


@router.get("/securities/{symbol}")
async def get_security(symbol: str, con: asyncpg.Connection = Depends(db)):
    r = await con.fetchrow("select symbol, name, asset_type, exchange from public.securities where symbol = $1", symbol.upper())
    if not r:
        raise not_found("Unknown ticker")
    return S.security(r)
