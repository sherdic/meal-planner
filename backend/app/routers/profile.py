"""
Profile router — User profile (name, email, timezone).
"""
from typing import Optional

from fastapi import APIRouter
from pydantic import BaseModel

from app.db.client import get_db

router = APIRouter()


class UserProfile(BaseModel):
    user_id: str = "scott"
    name: str = "Scott"
    email: Optional[str] = None
    timezone: str = "America/New_York"
    servings: int = 2  # Number of people to plan meals for


@router.get("/")
async def get_profile():
    """Return the current user profile."""
    db = get_db()
    profile = await db.get_user_profile()
    if not profile:
        return UserProfile().model_dump()
    return profile


@router.put("/")
async def update_profile(profile: UserProfile):
    """Update the user profile."""
    db = get_db()
    data = profile.model_dump()
    await db.save_user_profile(data)
    return data
