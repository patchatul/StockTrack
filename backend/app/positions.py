"""Average-cost position math (SPEC §2.2). Mirrors web/src/lib/positions.ts."""

from dataclasses import dataclass
from datetime import date


@dataclass
class Trade:
    side: str  # "buy" | "sell"
    trade_date: date
    shares: float
    price: float
    fees: float = 0.0
    created_at: str = ""


def sort_trades(trades: list[Trade]) -> list[Trade]:
    # By date; buys before sells on the same day.
    return sorted(trades, key=lambda t: (t.trade_date, 0 if t.side == "buy" else 1, t.created_at))


def find_oversell(trades: list[Trade]) -> date | None:
    """First date on which shares would go below zero, or None if the history is valid."""
    shares = 0.0
    for t in sort_trades(trades):
        shares += t.shares if t.side == "buy" else -t.shares
        if shares < -1e-6:
            return t.trade_date
    return None


@dataclass
class Position:
    shares: float
    avg_cost: float
    cost_basis: float
    realized: float


def compute_position(trades: list[Trade]) -> Position:
    shares = cost = realized = 0.0
    for t in sort_trades(trades):
        if t.side == "buy":
            shares += t.shares
            cost += t.shares * t.price + t.fees
        else:
            avg = cost / shares if shares > 1e-9 else 0.0
            realized += (t.price - avg) * t.shares - t.fees
            cost -= avg * t.shares
            shares -= t.shares
            if shares < 1e-9:
                shares = cost = 0.0
    return Position(shares, cost / shares if shares > 1e-9 else 0.0, cost, realized)
