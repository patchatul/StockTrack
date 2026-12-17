from fastapi.testclient import TestClient

from app.main import app

# No "with" block: the database pool isn't opened, so these only test the HTTP layer.
client = TestClient(app)


def test_health():
    assert client.get("/health").json() == {"ok": True}


def test_requires_sign_in():
    r = client.get("/api/v1/portfolios")
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "unauthorized"
    assert r.headers["cache-control"] == "no-store"


def test_rejects_garbage_token():
    r = client.get("/api/v1/portfolios", headers={"Authorization": "Bearer not-a-jwt"})
    assert r.status_code == 401


def test_cors_allows_only_configured_origins():
    ok = client.options("/api/v1/portfolios", headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "GET"})
    bad = client.options("/api/v1/portfolios", headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "GET"})
    assert ok.headers.get("access-control-allow-origin") == "http://localhost:5173"
    assert "access-control-allow-origin" not in bad.headers
