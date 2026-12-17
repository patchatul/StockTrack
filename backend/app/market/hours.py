from datetime import datetime
from zoneinfo import ZoneInfo

NY = ZoneInfo("America/New_York")


def market_open(now: datetime | None = None) -> bool:
    """Regular US session, 9:30–16:00 ET on weekdays (holidays not handled yet)."""
    now = (now or datetime.now(NY)).astimezone(NY)
    if now.weekday() >= 5:
        return False
    minutes = now.hour * 60 + now.minute
    return 570 <= minutes < 960
