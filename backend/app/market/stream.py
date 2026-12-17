"""
Live quote streaming (SPEC §5.3).

One upstream WebSocket to Finnhub carries the union of every symbol that connected
browsers are watching (reference-counted, max 50 on the free plan). Trades are kept
as "latest price per symbol" and pushed to each browser at most once per second,
batched, and only for symbols that browser subscribed to.

The upstream connection only exists while someone is watching and the market is open.
"""

import asyncio
import json
import logging
import random
from collections.abc import Awaitable, Callable
from contextlib import AbstractAsyncContextManager
from dataclasses import dataclass, field
from typing import Any, Protocol

from ..config import get_settings
from .hours import market_open

log = logging.getLogger("stocktrack.stream")
MAX_UPSTREAM_SYMBOLS = 50


class Upstream(Protocol):
    async def send(self, message: str) -> None: ...
    async def recv(self) -> str | bytes: ...


UpstreamFactory = Callable[[], AbstractAsyncContextManager[Upstream]]


def finnhub_upstream() -> AbstractAsyncContextManager[Upstream]:
    from websockets.asyncio.client import connect

    # Finnhub only accepts the key in the URL for WebSockets. It is never logged.
    return connect(f"wss://ws.finnhub.io?token={get_settings().finnhub_api_key}", ping_interval=20, open_timeout=10, max_size=2**20)


@dataclass(eq=False)
class Client:
    send: Callable[[dict], Awaitable[None]]
    symbols: set[str] = field(default_factory=set)
    pending: dict[str, tuple[float, int]] = field(default_factory=dict)


class QuoteHub:
    def __init__(self, upstream: UpstreamFactory | None = None, flush_interval: float = 1.0, is_open: Callable[[], bool] = market_open, enabled: Callable[[], bool] | None = None):
        self._upstream_factory = upstream or finnhub_upstream
        self._flush_interval = flush_interval
        self._is_open = is_open
        self._enabled = enabled or (lambda: bool(get_settings().finnhub_api_key))
        self.clients: set[Client] = set()
        self.refs: dict[str, int] = {}
        self.latest: dict[str, tuple[float, int]] = {}
        self.status = "waiting"
        self._tasks: list[asyncio.Task] = []
        self._subscribed: set[str] = set()

    # ------------------------------------------------------------------ lifecycle
    def start(self) -> None:
        if not self._tasks:
            self._tasks = [asyncio.create_task(self._upstream_loop()), asyncio.create_task(self._flush_loop())]

    async def stop(self) -> None:
        for t in self._tasks:
            t.cancel()
        await asyncio.gather(*self._tasks, return_exceptions=True)
        self._tasks = []

    # -------------------------------------------------------------------- clients
    async def add_client(self, send: Callable[[dict], Awaitable[None]]) -> Client:
        c = Client(send)
        self.clients.add(c)
        await self._safe_send(c, {"type": "status", "status": self.status})
        return c

    def remove_client(self, c: Client) -> None:
        self.unsubscribe(c, list(c.symbols))
        self.clients.discard(c)

    def subscribe(self, c: Client, symbols: list[str]) -> list[str]:
        accepted = []
        for s in symbols:
            if s in c.symbols:
                accepted.append(s)
                continue
            if s not in self.refs and len(self.refs) >= MAX_UPSTREAM_SYMBOLS:
                continue  # free plan limit reached; this symbol falls back to polling
            c.symbols.add(s)
            self.refs[s] = self.refs.get(s, 0) + 1
            accepted.append(s)
            if s in self.latest:
                c.pending[s] = self.latest[s]
        return accepted

    def unsubscribe(self, c: Client, symbols: list[str]) -> None:
        for s in symbols:
            if s in c.symbols:
                c.symbols.discard(s)
                c.pending.pop(s, None)
                self.refs[s] -= 1
                if self.refs[s] <= 0:
                    del self.refs[s]

    # --------------------------------------------------------------------- trades
    def on_message(self, raw: str | bytes) -> None:
        try:
            msg = json.loads(raw)
        except (ValueError, TypeError):
            return
        if msg.get("type") != "trade":
            return
        for t in msg.get("data") or []:
            s, p, ts = t.get("s"), t.get("p"), t.get("t")
            if not isinstance(s, str) or not isinstance(p, (int, float)) or p <= 0:
                continue
            prev = self.latest.get(s)
            if prev and isinstance(ts, int) and ts < prev[1]:
                continue  # out-of-order trade
            self.latest[s] = (float(p), int(ts or 0))
            for c in self.clients:
                if s in c.symbols:
                    c.pending[s] = self.latest[s]

    async def _flush_loop(self) -> None:
        while True:
            await asyncio.sleep(self._flush_interval)
            for c in list(self.clients):
                if c.pending:
                    data = [{"symbol": s, "price": p, "ts": ts} for s, (p, ts) in c.pending.items()]
                    c.pending = {}
                    await self._safe_send(c, {"type": "quotes", "data": data})

    async def _safe_send(self, c: Client, message: dict) -> None:
        try:
            await c.send(message)
        except Exception:  # noqa: BLE001 - a dead browser connection is cleaned up by its handler
            pass

    async def _set_status(self, status: str) -> None:
        if status != self.status:
            self.status = status
            for c in list(self.clients):
                await self._safe_send(c, {"type": "status", "status": status})

    # ------------------------------------------------------------------- upstream
    def _should_connect(self) -> bool:
        return bool(self.refs) and self._enabled() and self._is_open()

    async def _upstream_loop(self) -> None:
        backoff = 1.0
        while True:
            if not self._enabled():
                await self._set_status("unavailable")
                await asyncio.sleep(10)
                continue
            if not self._should_connect():
                await self._set_status("waiting")
                await asyncio.sleep(2)
                continue
            try:
                await self._set_status("connecting")
                async with self._upstream_factory() as ws:
                    self._subscribed = set()
                    await self._set_status("live")
                    backoff = 1.0
                    reader = asyncio.create_task(self._read(ws))
                    try:
                        while self._should_connect() and not reader.done():
                            await self._sync_subscriptions(ws)
                            await asyncio.sleep(1)
                    finally:
                        reader.cancel()
                        await asyncio.gather(reader, return_exceptions=True)
                    if reader.done() and not reader.cancelled() and reader.exception():
                        raise reader.exception()  # type: ignore[misc]
            except asyncio.CancelledError:
                raise
            except Exception as e:  # noqa: BLE001
                log.info("upstream stream error: %s; retrying in %.0fs", type(e).__name__, backoff)
                await self._set_status("reconnecting")
                await asyncio.sleep(backoff + random.random())
                backoff = min(backoff * 2, 60)

    async def _read(self, ws: Upstream) -> None:
        while True:
            self.on_message(await ws.recv())

    async def _sync_subscriptions(self, ws: Upstream) -> None:
        want = set(self.refs)
        for s in want - self._subscribed:
            await ws.send(json.dumps({"type": "subscribe", "symbol": s}))
        for s in self._subscribed - want:
            await ws.send(json.dumps({"type": "unsubscribe", "symbol": s}))
        self._subscribed = want


hub = QuoteHub()
