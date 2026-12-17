"""
Verifies Supabase access tokens (JWTs) on every request.

* Projects using asymmetric signing keys (ES256/RS256): the signature is checked
  locally against Supabase's public JWKS, so no secret is needed.
* Projects still on the legacy shared secret (HS256): the token is checked by
  asking Supabase Auth (GET /auth/v1/user), and the answer is cached for 60 s.
"""

import hashlib
import time
from dataclasses import dataclass, field
from typing import Any

import anyio
import httpx
import jwt
from fastapi import Header

from .config import get_settings
from .errors import ApiError


@dataclass(frozen=True)
class User:
    id: str
    email: str
    claims: dict[str, Any] = field(repr=False)


_jwks_client: jwt.PyJWKClient | None = None
_user_cache: dict[str, tuple[float, dict[str, Any]]] = {}


def _jwks() -> jwt.PyJWKClient:
    global _jwks_client
    if _jwks_client is None:
        url = f"{get_settings().supabase_url}/auth/v1/.well-known/jwks.json"
        _jwks_client = jwt.PyJWKClient(url, cache_keys=True, lifespan=600, timeout=10)
    return _jwks_client


def _unauthorized(msg: str = "Please sign in again.") -> ApiError:
    return ApiError(401, "unauthorized", msg)


def verify_with_jwks(token: str, client: jwt.PyJWKClient, issuer: str) -> dict[str, Any]:
    key = client.get_signing_key_from_jwt(token).key
    alg = jwt.get_unverified_header(token).get("alg")
    return jwt.decode(
        token,
        key,
        algorithms=[alg] if alg in ("ES256", "RS256", "EdDSA") else ["ES256"],
        audience="authenticated",
        issuer=issuer,
        options={"require": ["exp", "sub", "aud", "iss"]},
        leeway=30,
    )


async def _verify_with_auth_server(token: str) -> dict[str, Any]:
    digest = hashlib.sha256(token.encode()).hexdigest()
    hit = _user_cache.get(digest)
    if hit and hit[0] > time.time():
        return hit[1]
    s = get_settings()
    async with httpx.AsyncClient(timeout=10) as client:
        r = await client.get(f"{s.supabase_url}/auth/v1/user", headers={"apikey": s.supabase_publishable_key, "Authorization": f"Bearer {token}"})
    if r.status_code != 200:
        raise _unauthorized()
    u = r.json()
    claims = {"sub": u["id"], "email": u.get("email", ""), "role": "authenticated", "aud": "authenticated"}
    if len(_user_cache) > 1000:
        _user_cache.clear()
    _user_cache[digest] = (time.time() + 60, claims)
    return claims


async def verify_token(token: str) -> dict[str, Any]:
    try:
        header = jwt.get_unverified_header(token)
    except jwt.PyJWTError:
        raise _unauthorized()
    if header.get("alg") == "HS256":
        return await _verify_with_auth_server(token)
    issuer = f"{get_settings().supabase_url}/auth/v1"
    try:
        return await anyio.to_thread.run_sync(verify_with_jwks, token, _jwks(), issuer)
    except jwt.ExpiredSignatureError:
        raise _unauthorized("Your session expired. Please sign in again.")
    except (jwt.PyJWTError, jwt.PyJWKClientError):
        raise _unauthorized()


async def current_user(authorization: str | None = Header(default=None)) -> User:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise _unauthorized("Not signed in.")
    claims = await verify_token(authorization.split(" ", 1)[1].strip())
    if claims.get("role") != "authenticated" or not claims.get("sub"):
        raise _unauthorized()
    return User(id=str(claims["sub"]), email=str(claims.get("email", "")), claims=claims)
