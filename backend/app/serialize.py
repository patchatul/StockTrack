"""Database rows → JSON shapes used by the web app (camelCase)."""

from decimal import Decimal
from typing import Any

import asyncpg


def num(v: Any) -> float | None:
    return float(v) if isinstance(v, Decimal) else v


def portfolio(r: asyncpg.Record) -> dict:
    return {"id": str(r["id"]), "name": r["name"], "isDefault": r["is_default"], "createdAt": r["created_at"].isoformat()}


def category(r: asyncpg.Record) -> dict:
    return {"id": str(r["id"]), "name": r["name"], "color": r["color"]}


def security(r: asyncpg.Record) -> dict:
    return {"symbol": r["symbol"], "name": r["name"], "assetType": r["asset_type"], "exchange": r["exchange"] or ""}


def transaction(r: asyncpg.Record) -> dict:
    return {
        "id": str(r["id"]),
        "holdingId": str(r["holding_id"]),
        "side": r["side"],
        "tradeDate": r["trade_date"].isoformat(),
        "shares": num(r["shares"]),
        "price": num(r["price"]),
        "fees": num(r["fees"]),
        "note": r["note"],
        "isOpeningBalance": r["is_opening_balance"],
        "createdAt": r["created_at"].isoformat(),
    }
