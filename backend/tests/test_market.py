from datetime import date, datetime

from app.market.providers import US_SYMBOL, from_dash, to_dash
from app.market.service import NY, latest_expected_close


def test_share_class_symbols():
    assert to_dash("BRK.B") == "BRK-B"
    assert from_dash("BRK-B") == "BRK.B"
    assert from_dash("AAPL") == "AAPL"


def test_us_symbols_only():
    assert US_SYMBOL.match("AAPL") and US_SYMBOL.match("BRK.B") and US_SYMBOL.match("FXAIX")
    assert not US_SYMBOL.match("AAPL.MX") and not US_SYMBOL.match("7203.T") and not US_SYMBOL.match("BTC-USD")


def test_latest_expected_close():
    # Wednesday before 6:30 pm ET → Tuesday's close; after → Wednesday's
    assert latest_expected_close(datetime(2026, 12, 16, 12, 0, tzinfo=NY)) == date(2026, 12, 15)
    assert latest_expected_close(datetime(2026, 12, 16, 19, 0, tzinfo=NY)) == date(2026, 12, 16)
    # Weekend and Monday morning → Friday
    assert latest_expected_close(datetime(2026, 12, 19, 12, 0, tzinfo=NY)) == date(2026, 12, 18)
    assert latest_expected_close(datetime(2026, 12, 21, 9, 0, tzinfo=NY)) == date(2026, 12, 18)
