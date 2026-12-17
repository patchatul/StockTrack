import re

import asyncpg
from fastapi import APIRouter, Depends, Query

from ..auth import User, current_user
from ..db import db
from ..errors import ApiError, not_found
from ..market import service

router = APIRouter(prefix="/market", tags=["market"])
SYMBOL = re.compile(r"^[A-Z0-9.\-]{1,10}$")


def _symbol(s: str) -> str:
    s = s.strip().upper()
    if not SYMBOL.match(s):
        raise ApiError(422, "invalid_symbol", "Invalid ticker symbol", "symbol")
    return s


@router.get("/search")
async def search(q: str = Query(min_length=1, max_length=40), con: asyncpg.Connection = Depends(db)):
    """US ticker autocomplete: saved securities + Finnhub (if key) + Yahoo."""
    return await service.search(q, con)


@router.get("/securities/{symbol}")
async def get_security(symbol: str, _: User = Depends(current_user)):
    sec = await service.resolve_security(_symbol(symbol))
    if not sec:
        raise not_found("Unknown ticker")
    return sec


@router.get("/quotes")
async def quotes(symbols: str = Query(min_length=1, max_length=700), _: User = Depends(current_user)):
    """Latest price + previous close for up to 60 comma-separated symbols."""
    return await service.quotes([s for s in symbols.split(",") if s.strip()])


@router.get("/bars/{symbol}")
async def bars(symbol: str, _: User = Depends(current_user)):
    """Daily closes (up to 10 years), cached in Supabase."""
    return await service.daily_bars(_symbol(symbol))


@router.get("/intraday/{symbol}")
async def intraday(symbol: str, _: User = Depends(current_user)):
    """Today's 5-minute prices for the 1D chart."""
    return await service.intraday(_symbol(symbol))
