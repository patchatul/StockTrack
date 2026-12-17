"""
WS /api/v1/ws/quotes: live prices for the signed-in user's symbols.

Protocol (JSON messages):
  browser → {"type":"auth","token":"<supabase access token>"}   (first message, within 10 s)
  browser → {"type":"subscribe","symbols":["AAPL","VOO"]} / {"type":"unsubscribe",...}
  server  → {"type":"status","status":"live|waiting|connecting|reconnecting|unavailable"}
  server  → {"type":"quotes","data":[{"symbol","price","ts"}]}   (at most once per second)

The token goes in a message rather than the URL so it never shows up in logs.
"""

import asyncio
import re
import time
from collections import Counter

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from ..auth import verify_token
from ..config import get_settings
from ..errors import ApiError
from ..market.service import asset_types
from ..market.stream import hub

router = APIRouter(tags=["stream"])
SYMBOL = re.compile(r"^[A-Z]{1,5}(\.[A-Z])?$")
MAX_SYMBOLS_PER_CLIENT = 50
MAX_CONNECTIONS_PER_USER = 5
_connections: Counter[str] = Counter()

# Custom close codes the web app understands
UNAUTHORIZED, FORBIDDEN, TOO_MANY = 4401, 4403, 4429


@router.websocket("/ws/quotes")
async def ws_quotes(ws: WebSocket):
    # Browsers don't apply CORS to WebSockets, so check the Origin ourselves.
    if ws.headers.get("origin", "").rstrip("/") not in get_settings().origins:
        await ws.close(code=FORBIDDEN)
        return
    await ws.accept()
    try:
        first = await asyncio.wait_for(ws.receive_json(), timeout=10)
        if not isinstance(first, dict) or first.get("type") != "auth" or not isinstance(first.get("token"), str):
            raise ApiError(401, "unauthorized", "auth required")
        claims = await verify_token(first["token"])
        if claims.get("role") != "authenticated" or not claims.get("sub"):
            raise ApiError(401, "unauthorized", "bad token")
    except (asyncio.TimeoutError, ApiError, ValueError, KeyError, WebSocketDisconnect):
        await _close(ws, UNAUTHORIZED)
        return

    user_id = str(claims["sub"])
    if _connections[user_id] >= MAX_CONNECTIONS_PER_USER:
        await _close(ws, TOO_MANY)
        return
    _connections[user_id] += 1
    client = await hub.add_client(ws.send_json)

    # Close when the token expires; the browser reconnects with a fresh one.
    exp = claims.get("exp")
    expiry = asyncio.create_task(_close_at(ws, float(exp))) if isinstance(exp, (int, float)) else None
    try:
        while True:
            msg = await ws.receive_json()
            if not isinstance(msg, dict):
                continue
            symbols = msg.get("symbols")
            if not isinstance(symbols, list):
                continue
            clean = list(dict.fromkeys(s.strip().upper() for s in symbols[:MAX_SYMBOLS_PER_CLIENT] if isinstance(s, str) and SYMBOL.match(s.strip().upper())))
            if msg.get("type") == "subscribe":
                room = MAX_SYMBOLS_PER_CLIENT - len(client.symbols)
                types = await asset_types(clean[: max(room, 0)])
                # Funds and money market price once a day: nothing to stream.
                live = [s for s in clean[: max(room, 0)] if types.get(s, "stock") in ("stock", "etf")]
                hub.subscribe(client, live)
            elif msg.get("type") == "unsubscribe":
                hub.unsubscribe(client, clean)
    except (WebSocketDisconnect, RuntimeError):
        pass
    except ValueError:
        await _close(ws, 1003)  # not JSON
    finally:
        hub.remove_client(client)
        _connections[user_id] -= 1
        if _connections[user_id] <= 0:
            del _connections[user_id]
        if expiry:
            expiry.cancel()


async def _close_at(ws: WebSocket, exp: float) -> None:
    await asyncio.sleep(max(exp - time.time(), 0))
    await _close(ws, UNAUTHORIZED)


async def _close(ws: WebSocket, code: int) -> None:
    try:
        await ws.close(code=code)
    except RuntimeError:
        pass
