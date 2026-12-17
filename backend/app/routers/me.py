import httpx
from fastapi import APIRouter, Depends, Response

from ..auth import User, current_user
from ..config import get_settings
from ..errors import ApiError

router = APIRouter(tags=["account"])


@router.get("/me")
async def me(user: User = Depends(current_user)):
    return {"id": user.id, "email": user.email}


@router.delete("/me", status_code=204)
async def delete_me(user: User = Depends(current_user)):
    """Deletes the Supabase user. All their rows go with it (on delete cascade)."""
    s = get_settings()
    if not s.supabase_secret_key:
        raise ApiError(503, "not_configured", "Account deletion isn't set up on the server yet (missing SUPABASE_SECRET_KEY).")
    async with httpx.AsyncClient(timeout=15) as client:
        r = await client.delete(
            f"{s.supabase_url}/auth/v1/admin/users/{user.id}",
            headers={"apikey": s.supabase_secret_key, "Authorization": f"Bearer {s.supabase_secret_key}"},
        )
    if r.status_code not in (200, 204):
        raise ApiError(502, "delete_failed", "Supabase could not delete the account. Please try again.")
    return Response(status_code=204)
