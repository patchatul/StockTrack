"""Request bodies. Field names are camelCase on the wire to match the web app."""

from datetime import date
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from pydantic.alias_generators import to_camel

Name40 = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40)]
Name30 = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=30)]
Symbol = Annotated[str, StringConstraints(strip_whitespace=True, to_upper=True, pattern=r"^[A-Za-z0-9.\-]{1,10}$")]
Color = Annotated[str, StringConstraints(pattern=r"^#[0-9a-fA-F]{6}$")]
Tag = Literal["buy", "hold", "sell"]
Money = Annotated[float, Field(ge=0, le=1e12, allow_inf_nan=False)]


class In(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="forbid")


class PortfolioIn(In):
    name: Name40


class AddHoldingIn(In):
    symbol: Symbol
    tag: Tag = "hold"
    category_ids: list[UUID] = Field(default_factory=list, max_length=50)
    avg_price: Money = 0
    shares: Annotated[float, Field(ge=0, le=1e12, allow_inf_nan=False)] = 0
    date: date


class HoldingPatch(In):
    tag: Tag | None = None
    category_ids: list[UUID] | None = Field(default=None, max_length=50)
    notes: Annotated[str, StringConstraints(max_length=2000)] | None = None
    target_price: Annotated[float, Field(gt=0, le=1e12, allow_inf_nan=False)] | None = None


class TransactionIn(In):
    side: Literal["buy", "sell"]
    trade_date: date
    shares: Annotated[float, Field(gt=0, le=1e12, allow_inf_nan=False)]
    price: Money
    fees: Money = 0
    note: Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)] = ""


class CategoryIn(In):
    name: Name30
    color: Color = "#4fc3f7"


class CategoryPatch(In):
    name: Name30 | None = None
    color: Color | None = None
