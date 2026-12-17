"""
Picks a provider for each job, caches results, and stores daily prices in
Supabase (price_bars) so history is downloaded once and charts load fast.
"""

import asyncio
import logging
import time
from datetime import date, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

import asyncpg

from ..db import admin_transaction
from . import providers as P

log = logging.getLogger("stocktrack.market")
NY = ZoneInfo("America/New_York")
HISTORY_YEARS = 10

_cache: dict[str, tuple[float, Any]] = {}
_locks: dict[str, asyncio.Lock] = {}
_last_fetch_attempt: dict[str, float] = {}


def _get(key: str) -> Any | None:
    hit = _cache.get(key)
    return hit[1] if hit and hit[0] > time.monotonic() else None


def _put(key: str, value: Any, ttl: float) -> Any:
    if len(_cache) > 5000:
        _cache.clear()
    _cache[key] = (time.monotonic() + ttl, value)
    return value


def _lock(key: str) -> asyncio.Lock:
    return _locks.setdefault(key, asyncio.Lock())


def latest_expected_close(now: datetime | None = None) -> date:
    """Most recent trading day whose close should be available (after ~6:30 pm ET)."""
    now = (now or datetime.now(NY)).astimezone(NY)
    d = now.date() if (now.hour, now.minute) >= (18, 30) else now.date() - timedelta(days=1)
    while d.weekday() >= 5:
        d -= timedelta(days=1)
    return d


# ------------------------------------------------------------------------- securities

async def search(q: str, con: asyncpg.Connection) -> list[dict]:
    q = q.strip().upper()
    key = f"search:{q}"
    if (hit := _get(key)) is not None:
        return hit
    term = q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    rows = await con.fetch(
        """select symbol, name, asset_type, exchange from public.securities
           where symbol like $1 || '%' or upper(name) like '%' || $1 || '%'
           order by (symbol = $1) desc, (symbol like $1 || '%') desc, symbol limit 8""",
        term,
    )
    found = {r["symbol"]: {"symbol": r["symbol"], "name": r["name"], "assetType": r["asset_type"], "exchange": r["exchange"] or ""} for r in rows}

    async def safe(coro):
        try:
            return await asyncio.wait_for(coro, 5)
        except Exception as e:  # noqa: BLE001 - a provider failing must not break search
            log.info("search provider failed: %s", type(e).__name__)
            return []

    tasks = [safe(P.yahoo_search(q))]
    if P.finnhub_available():
        tasks.insert(0, safe(P.finnhub_search(q)))
    for results in await asyncio.gather(*tasks):
        for r in results:
            found.setdefault(r["symbol"], r)
    ordered = sorted(found.values(), key=lambda r: (r["symbol"] != q, not r["symbol"].startswith(q), len(r["symbol"])))[:8]
    return _put(key, ordered, 600)


async def resolve_security(symbol: str) -> dict | None:
    """Known security from the DB, or look it up and save it (any US stock/ETF/fund)."""
    symbol = symbol.strip().upper()
    if not P.US_SYMBOL.match(symbol):
        return None
    async with admin_transaction() as con:
        r = await con.fetchrow("select symbol, name, asset_type, exchange from public.securities where symbol = $1", symbol)
    if r:
        return {"symbol": r["symbol"], "name": r["name"], "assetType": r["asset_type"], "exchange": r["exchange"] or ""}
    async with _lock(f"sec:{symbol}"):
        candidates: list[dict] = []
        for fn in ([P.finnhub_search] if P.finnhub_available() else []) + [P.yahoo_search]:
            try:
                candidates += await fn(symbol)
            except Exception as e:  # noqa: BLE001
                log.info("resolve via %s failed: %s", fn.__name__, type(e).__name__)
        match = next((c for c in candidates if c["symbol"] == symbol), None)
        if not match:
            return None
        if symbol in P.MONEY_MARKET:
            match["assetType"] = "money_market"
        async with admin_transaction() as con:
            await con.execute(
                """insert into public.securities (symbol, name, asset_type, exchange) values ($1, $2, $3, $4)
                   on conflict (symbol) do nothing""",
                symbol, match["name"][:200], match["assetType"], match["exchange"][:40],
            )
        return match


async def asset_types(symbols: list[str]) -> dict[str, str]:
    async with admin_transaction() as con:
        rows = await con.fetch("select symbol, asset_type from public.securities where symbol = any($1::text[])", symbols)
    return {r["symbol"]: r["asset_type"] for r in rows}


# ------------------------------------------------------------------------------ bars

async def daily_bars(symbol: str) -> list[dict]:
    """Daily closes from price_bars, topping up from Tiingo (or Yahoo) when stale."""
    symbol = symbol.upper()
    async with _lock(f"bars:{symbol}"):
        async with admin_transaction() as con:
            last: date | None = await con.fetchval("select max(day) from public.price_bars where symbol = $1", symbol)
        need = latest_expected_close()
        recently_tried = time.monotonic() - _last_fetch_attempt.get(symbol, 0) < 1800
        if (last is None or last < need) and not recently_tried:
            _last_fetch_attempt[symbol] = time.monotonic()
            start = last + timedelta(days=1) if last else date.today().replace(year=date.today().year - HISTORY_YEARS)
            rows: list[tuple[date, float]] = []
            sources = ([P.tiingo_daily] if P.tiingo_available() else []) + [P.yahoo_daily]
            for fn in sources:
                try:
                    rows = await fn(symbol, start)
                    break
                except Exception as e:  # noqa: BLE001
                    log.info("daily bars via %s failed for %s: %s", fn.__name__, symbol, type(e).__name__)
            # Keep only completed sessions; today's moving price comes from quotes.
            rows = [(d, c) for d, c in rows if d <= need]
            if rows:
                if await resolve_security(symbol) is None:
                    return []
                async with admin_transaction() as con:
                    await con.executemany(
                        """insert into public.price_bars (symbol, day, close) values ($1, $2, $3)
                           on conflict (symbol, day) do update set close = excluded.close""",
                        [(symbol, d, c) for d, c in rows],
                    )
        async with admin_transaction() as con:
            out = await con.fetch("select day, close from public.price_bars where symbol = $1 order by day", symbol)
    return [{"date": r["day"].isoformat(), "close": float(r["close"])} for r in out]


# ----------------------------------------------------------------------------- quotes

async def _live_quote(symbol: str) -> dict | None:
    key = f"q:{symbol}"
    if (hit := _get(key)) is not None:
        return hit
    q = None
    if P.finnhub_available():
        try:
            q = await P.finnhub_quote(symbol)
        except Exception as e:  # noqa: BLE001
            log.info("finnhub quote failed for %s: %s", symbol, type(e).__name__)
    if q is None:
        try:
            y = await P.yahoo_intraday(symbol)
            if y["price"] is not None:
                q = {"price": y["price"], "prevClose": y["prevClose"] or y["price"], "ts": y["ts"]}
        except Exception as e:  # noqa: BLE001
            log.info("yahoo quote failed for %s: %s", symbol, type(e).__name__)
    return _put(key, q, 30) if q else None  # 30 s: dedupes bursts; refresh timer sets freshness


async def _nav_quote(symbol: str) -> dict | None:
    """Mutual funds price once a day: latest NAV vs the one before."""
    bars = await daily_bars(symbol)
    if not bars:
        return None
    last = bars[-1]
    prev = bars[-2]["close"] if len(bars) > 1 else last["close"]
    return {"price": last["close"], "prevClose": prev, "ts": int(datetime.fromisoformat(last["date"]).replace(tzinfo=NY).timestamp()) * 1000, "asOf": last["date"]}


async def quotes(symbols: list[str]) -> list[dict]:
    symbols = list(dict.fromkeys(s.upper() for s in symbols if P.US_SYMBOL.match(s.upper())))[:60]
    types = await asset_types(symbols)
    sem = asyncio.Semaphore(6)

    async def one(sym: str) -> dict | None:
        async with sem:
            t = types.get(sym, "stock")
            if t == "money_market":
                return {"symbol": sym, "price": 1.0, "prevClose": 1.0, "ts": int(time.time() * 1000), "live": False}
            q = await (_nav_quote(sym) if t == "mutual_fund" else _live_quote(sym))
            return {"symbol": sym, **q, "live": t != "mutual_fund"} if q else None

    return [q for q in await asyncio.gather(*(one(s) for s in symbols)) if q]


async def intraday(symbol: str) -> dict:
    key = f"intra:{symbol}"
    if (hit := _get(key)) is not None:
        return hit
    try:
        y = await P.yahoo_intraday(symbol)
        return _put(key, {"prevClose": y["prevClose"], "points": y["points"]}, 60)
    except Exception as e:  # noqa: BLE001
        log.info("intraday failed for %s: %s", symbol, type(e).__name__)
        return {"prevClose": None, "points": []}
