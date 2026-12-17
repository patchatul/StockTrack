import logging
import time
from collections import defaultdict, deque
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .config import get_settings
from .db import close_pool, open_pool
from .market.providers import close_client
from .market.stream import hub
from .errors import install_error_handlers
from .routers import categories, holdings, market, me, portfolios, stream, transactions, watchlist

logging.basicConfig(level=logging.INFO)
settings = get_settings()


@asynccontextmanager
async def lifespan(_: FastAPI):
    await open_pool()
    hub.start()
    yield
    await hub.stop()
    await close_pool()
    await close_client()


app = FastAPI(
    title="StockTrack API",
    version="0.3.0",
    lifespan=lifespan,
    docs_url="/docs" if settings.enable_docs else None,
    redoc_url=None,
    openapi_url="/openapi.json" if settings.enable_docs else None,
)
install_error_handlers(app)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.origins,
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
    max_age=600,
)

_hits: dict[str, deque] = defaultdict(deque)


@app.middleware("http")
async def rate_limit_and_headers(request: Request, call_next):
    # Simple per-IP limit (SPEC §9). Single process, so in-memory is enough for now.
    if request.method != "OPTIONS" and request.url.path.startswith("/api/"):
        ip = request.client.host if request.client else "?"
        now = time.monotonic()
        q = _hits[ip]
        while q and now - q[0] > 60:
            q.popleft()
        if len(q) >= settings.rate_limit_per_minute:
            return JSONResponse({"error": {"code": "rate_limited", "message": "Too many requests. Slow down a little."}}, status_code=429)
        q.append(now)
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["X-Frame-Options"] = "DENY"
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response


@app.get("/health")
async def health():
    return {"ok": True}


for r in (portfolios.router, holdings.router, transactions.router, categories.router, market.router, me.router, stream.router, watchlist.router):
    app.include_router(r, prefix="/api/v1")
