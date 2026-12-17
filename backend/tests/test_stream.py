import asyncio
import json
from contextlib import asynccontextmanager

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app.market.stream import QuoteHub


class FakeUpstream:
    def __init__(self):
        self.sent: list[dict] = []
        self.inbox: asyncio.Queue = asyncio.Queue()

    async def send(self, message: str) -> None:
        self.sent.append(json.loads(message))

    async def recv(self) -> str:
        return await self.inbox.get()


def make_hub(fake: FakeUpstream, is_open=lambda: True):
    @asynccontextmanager
    async def factory():
        yield fake

    return QuoteHub(upstream=factory, flush_interval=0.05, is_open=is_open, enabled=lambda: True)


def test_reference_counting():
    hub = make_hub(FakeUpstream())

    async def run():
        sent = []
        a = await hub.add_client(lambda m: _append(sent, m))
        b = await hub.add_client(lambda m: _append(sent, m))
        hub.subscribe(a, ["AAPL", "VOO"])
        hub.subscribe(b, ["AAPL"])
        assert hub.refs == {"AAPL": 2, "VOO": 1}
        hub.remove_client(a)
        assert hub.refs == {"AAPL": 1}
        hub.unsubscribe(b, ["AAPL"])
        assert hub.refs == {}

    asyncio.run(run())


async def _append(lst, m):
    lst.append(m)


def test_trades_are_batched_and_only_sent_to_subscribers():
    fake = FakeUpstream()
    hub = make_hub(fake)

    async def run():
        got_a, got_b = [], []
        a = await hub.add_client(lambda m: _append(got_a, m))
        b = await hub.add_client(lambda m: _append(got_b, m))
        hub.subscribe(a, ["AAPL"])
        hub.subscribe(b, ["VOO"])
        hub.start()
        for _ in range(50):  # wait until upstream is live and subscribed
            await asyncio.sleep(0.05)
            if {m["symbol"] for m in fake.sent if m["type"] == "subscribe"} == {"AAPL", "VOO"}:
                break
        assert hub.status == "live"
        # three AAPL trades in one burst → one message with the latest price
        await fake.inbox.put(json.dumps({"type": "trade", "data": [{"s": "AAPL", "p": 100.0, "t": 1}, {"s": "AAPL", "p": 101.5, "t": 2}]}))
        await fake.inbox.put(json.dumps({"type": "trade", "data": [{"s": "AAPL", "p": 99.0, "t": 0}]}))  # out of order: ignored
        await fake.inbox.put(json.dumps({"type": "ping"}))
        await asyncio.sleep(0.2)
        await hub.stop()
        quotes_a = [m for m in got_a if m["type"] == "quotes"]
        assert quotes_a == [{"type": "quotes", "data": [{"symbol": "AAPL", "price": 101.5, "ts": 2}]}]
        assert not [m for m in got_b if m["type"] == "quotes"]

    asyncio.run(run())


def test_no_upstream_connection_when_market_closed():
    fake = FakeUpstream()
    hub = make_hub(fake, is_open=lambda: False)

    async def run():
        c = await hub.add_client(lambda m: _append([], m))
        hub.subscribe(c, ["AAPL"])
        hub.start()
        await asyncio.sleep(0.2)
        await hub.stop()
        assert hub.status == "waiting" and fake.sent == []

    asyncio.run(run())


def test_respects_free_plan_symbol_limit():
    hub = make_hub(FakeUpstream())

    async def run():
        c = await hub.add_client(lambda m: _append([], m))
        accepted = hub.subscribe(c, [f"S{i}" for i in range(60)])
        assert len(accepted) == 50 and len(hub.refs) == 50

    asyncio.run(run())


# ----------------------------------------------------------------- endpoint security

@pytest.fixture
def client(monkeypatch):
    from app.main import app
    from app.routers import stream as stream_router

    async def fake_verify(token):
        if token != "good":
            from app.errors import ApiError

            raise ApiError(401, "unauthorized", "bad")
        return {"sub": "user-1", "role": "authenticated", "exp": 9999999999}

    async def fake_types(symbols):
        return {"FXAIX": "mutual_fund"}

    monkeypatch.setattr(stream_router, "verify_token", fake_verify)
    monkeypatch.setattr(stream_router, "asset_types", fake_types)
    return TestClient(app)


def test_rejects_unknown_origin(client):
    with pytest.raises(WebSocketDisconnect) as e:
        with client.websocket_connect("/api/v1/ws/quotes", headers={"origin": "https://evil.example"}):
            pass
    assert e.value.code == 4403


def test_requires_valid_token(client):
    with client.websocket_connect("/api/v1/ws/quotes", headers={"origin": "http://localhost:5173"}) as ws:
        ws.send_json({"type": "auth", "token": "bad"})
        with pytest.raises(WebSocketDisconnect) as e:
            ws.receive_json()
    assert e.value.code == 4401


def test_subscribes_after_auth_and_skips_funds(client):
    from app.market.stream import hub

    with client.websocket_connect("/api/v1/ws/quotes", headers={"origin": "http://localhost:5173"}) as ws:
        ws.send_json({"type": "auth", "token": "good"})
        assert ws.receive_json()["type"] == "status"
        ws.send_json({"type": "subscribe", "symbols": ["AAPL", "FXAIX", "bad symbol!"]})
        for _ in range(20):
            if hub.refs:
                break
            import time

            time.sleep(0.05)
        assert set(hub.refs) == {"AAPL"}
    assert hub.refs == {}
