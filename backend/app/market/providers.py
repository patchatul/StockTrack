"""
Free market-data sources (SPEC §5.1), all behind small functions so they can be swapped.

  Finnhub  (key)  live quotes + US ticker search      60 calls/min free
  Tiingo   (key)  daily history incl. mutual funds     ~1,000 calls/day free
  Yahoo    (none) backup for everything + intraday     unofficial, personal use only

API keys are sent in headers (not URLs) so they never appear in logs.
"""

import re
import time
from collections import deque
from datetime import date, datetime, timezone
from typing import Any

import httpx

from ..config import get_settings

UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36"}
_client: httpx.AsyncClient | None = None


def client() -> httpx.AsyncClient:
    global _client
    if _client is None:
        _client = httpx.AsyncClient(timeout=httpx.Timeout(8.0, connect=5.0), headers=UA, follow_redirects=True)
    return _client


async def close_client() -> None:
    if _client:
        await _client.aclose()


class ProviderError(Exception):
    pass


# Our symbols use "." for share classes (BRK.B); Yahoo and Tiingo use "-" (BRK-B).
def to_dash(symbol: str) -> str:
    return symbol.replace(".", "-")


def from_dash(symbol: str) -> str:
    return re.sub(r"^([A-Z]+)-([A-Z])$", r"\1.\2", symbol)


US_SYMBOL = re.compile(r"^[A-Z]{1,5}(\.[A-Z])?$")
MONEY_MARKET = {"SPAXX", "FDRXX", "FZFXX", "SPRXX", "FZDXX", "FDLXX", "VMFXX", "SWVXX", "TTTXX"}


# ----------------------------------------------------------------------------- Finnhub

_finnhub_calls: deque[float] = deque()


def finnhub_available() -> bool:
    """Has a key and is under 55 calls in the last minute (free limit is 60)."""
    if not get_settings().finnhub_api_key:
        return False
    now = time.monotonic()
    while _finnhub_calls and now - _finnhub_calls[0] > 60:
        _finnhub_calls.popleft()
    return len(_finnhub_calls) < 55


async def _finnhub(path: str, params: dict) -> Any:
    _finnhub_calls.append(time.monotonic())
    r = await client().get(f"https://finnhub.io/api/v1{path}", params=params, headers={"X-Finnhub-Token": get_settings().finnhub_api_key or ""})
    if r.status_code != 200:
        raise ProviderError(f"finnhub {r.status_code}")
    return r.json()


async def finnhub_quote(symbol: str) -> dict | None:
    q = await _finnhub("/quote", {"symbol": symbol})
    if not q or not q.get("c"):
        return None  # unknown symbol
    return {"price": float(q["c"]), "prevClose": float(q.get("pc") or q["c"]), "ts": int(q.get("t") or time.time()) * 1000}


async def finnhub_search(q: str) -> list[dict]:
    data = await _finnhub("/search", {"q": q, "exchange": "US"})
    out = []
    for r in data.get("result", []):
        sym, typ = r.get("symbol", ""), r.get("type", "")
        asset = {"Common Stock": "stock", "ADR": "stock", "REIT": "stock", "ETP": "etf"}.get(typ)
        if asset and US_SYMBOL.match(sym):
            out.append({"symbol": sym, "name": (r.get("description") or sym).title(), "assetType": asset, "exchange": "US"})
    return out


# ------------------------------------------------------------------------------ Tiingo

def tiingo_available() -> bool:
    return bool(get_settings().tiingo_api_key)


async def tiingo_daily(symbol: str, start: date) -> list[tuple[date, float]]:
    r = await client().get(
        f"https://api.tiingo.com/tiingo/daily/{to_dash(symbol).lower()}/prices",
        params={"startDate": start.isoformat()},
        headers={"Authorization": f"Token {get_settings().tiingo_api_key}", "Content-Type": "application/json"},
    )
    if r.status_code != 200:
        raise ProviderError(f"tiingo {r.status_code}")
    # Raw (unadjusted) close, so it lines up with the prices you actually traded at.
    return [(date.fromisoformat(row["date"][:10]), float(row["close"])) for row in r.json() if row.get("close") is not None]


# ------------------------------------------------------------------------------- Yahoo

YAHOO_US_EXCHANGES = {"NMS", "NGM", "NCM", "NYQ", "ASE", "PCX", "BTS", "NAS", "PNK", "OQB", "OQX", "NIM", "CXI", "OBB", "OPR"}
YAHOO_TYPES = {"EQUITY": "stock", "ETF": "etf", "MUTUALFUND": "mutual_fund", "MONEYMARKET": "money_market"}


async def _yahoo_chart(symbol: str, params: dict) -> dict:
    r = await client().get(f"https://query1.finance.yahoo.com/v8/finance/chart/{to_dash(symbol)}", params=params)
    if r.status_code != 200:
        raise ProviderError(f"yahoo {r.status_code}")
    res = (r.json().get("chart") or {}).get("result")
    if not res:
        raise ProviderError("yahoo empty")
    return res[0]


async def yahoo_intraday(symbol: str) -> dict:
    """Today's 5-minute prices plus the previous close and latest price."""
    c = await _yahoo_chart(symbol, {"interval": "5m", "range": "1d", "includePrePost": "false"})
    meta = c.get("meta", {})
    offset = int(meta.get("gmtoffset") or -18000)
    closes = ((c.get("indicators") or {}).get("quote") or [{}])[0].get("close") or []
    points = []
    for ts, px in zip(c.get("timestamp") or [], closes):
        if px is None:
            continue
        t = datetime.fromtimestamp(ts + offset, tz=timezone.utc)
        h = t.hour % 12 or 12
        points.append({"time": f"{h}:{t.minute:02d}", "price": round(float(px), 4)})
    price = meta.get("regularMarketPrice")
    prev = meta.get("chartPreviousClose") or meta.get("previousClose")
    return {
        "price": float(price) if price is not None else (points[-1]["price"] if points else None),
        "prevClose": float(prev) if prev is not None else None,
        "ts": int(meta.get("regularMarketTime") or time.time()) * 1000,
        "points": points,
    }


async def yahoo_daily(symbol: str, start: date) -> list[tuple[date, float]]:
    p1 = int(datetime(start.year, start.month, start.day, tzinfo=timezone.utc).timestamp())
    c = await _yahoo_chart(symbol, {"interval": "1d", "period1": p1, "period2": int(time.time()) + 86400})
    closes = ((c.get("indicators") or {}).get("quote") or [{}])[0].get("close") or []
    out: dict[date, float] = {}
    for ts, px in zip(c.get("timestamp") or [], closes):
        if px is not None:
            # Daily bars are stamped at the US market open, so the UTC date is the trading date.
            out[datetime.fromtimestamp(ts, tz=timezone.utc).date()] = round(float(px), 4)
    return sorted(out.items())


async def yahoo_search(q: str) -> list[dict]:
    r = await client().get("https://query1.finance.yahoo.com/v1/finance/search", params={"q": q, "quotesCount": 10, "newsCount": 0, "listsCount": 0})
    if r.status_code != 200:
        raise ProviderError(f"yahoo search {r.status_code}")
    out = []
    for it in r.json().get("quotes", []):
        sym = from_dash(str(it.get("symbol", "")))
        asset = YAHOO_TYPES.get(str(it.get("quoteType", "")))
        if not asset or it.get("exchange") not in YAHOO_US_EXCHANGES or not US_SYMBOL.match(sym):
            continue
        name = it.get("longname") or it.get("shortname") or sym
        if sym in MONEY_MARKET or (asset == "mutual_fund" and "money market" in name.lower()):
            asset = "money_market"
        out.append({"symbol": sym, "name": name, "assetType": asset, "exchange": it.get("exchDisp") or it.get("exchange") or ""})
    return out
