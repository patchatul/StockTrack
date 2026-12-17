from datetime import date

from app.positions import Trade, compute_position, find_oversell


def t(side, d, shares, price, fees=0.0):
    return Trade(side, date.fromisoformat(d), shares, price, fees)


def test_average_cost_with_fees():
    p = compute_position([t("buy", "2024-01-02", 10, 100, 5), t("buy", "2024-02-01", 10, 120)])
    assert p.shares == 20 and abs(p.cost_basis - 2205) < 1e-9 and abs(p.avg_cost - 110.25) < 1e-9


def test_sell_realizes_without_changing_avg():
    p = compute_position([t("buy", "2024-01-02", 10, 100), t("sell", "2024-03-01", 4, 150, 1)])
    assert p.shares == 6 and abs(p.avg_cost - 100) < 1e-9 and abs(p.realized - 199) < 1e-9


def test_oversell_detection():
    assert find_oversell([t("buy", "2024-02-01", 5, 10), t("sell", "2024-01-15", 3, 10)]) == date(2024, 1, 15)
    assert find_oversell([t("buy", "2024-01-01", 5, 10), t("sell", "2024-01-15", 5, 10)]) is None
    # same day: buy applies before sell
    assert find_oversell([t("sell", "2024-01-01", 5, 11), t("buy", "2024-01-01", 5, 10)]) is None
