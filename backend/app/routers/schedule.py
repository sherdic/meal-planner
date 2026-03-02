"""
Schedule router — Weekly schedule configuration (home for lunch/dinner toggles,
guest counts, default schedule).

Route ordering matters: /defaults/ must be registered BEFORE /{week_id} so
FastAPI doesn't greedily match "defaults" as a week_id value.
"""
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import Optional

from app.db.client import get_db

router = APIRouter()


class DaySchedule(BaseModel):
    home_for_lunch: bool = False
    home_for_dinner: bool = True
    lunch_guest_count: int = 0
    dinner_guest_count: int = 0
    dinner_servings: Optional[int] = None  # None = use profile default
    lunch_servings: Optional[int] = None   # None = use profile default
    notes: Optional[str] = None


class WeekScheduleUpdate(BaseModel):
    days: dict[str, DaySchedule]  # day_name -> schedule


class DefaultSchedule(BaseModel):
    """Scott's default weekly schedule — applied automatically to new weeks."""
    days: dict[str, DaySchedule]


# ── Default schedule FIRST — must come before /{week_id} ──────────────────

@router.get("/defaults/")
async def get_default_schedule():
    """Get Scott's default weekly schedule."""
    db = get_db()
    defaults = await db.get_default_schedule()
    return {"defaults": defaults}


@router.put("/defaults/")
async def update_default_schedule(schedule: DefaultSchedule):
    """Update Scott's default weekly schedule."""
    db = get_db()
    await db.save_default_schedule({
        day: sched.model_dump() for day, sched in schedule.days.items()
    })
    return {"updated": True}


# ── Week-specific schedule (dynamic segment) — must come AFTER /defaults/ ──

@router.get("/{week_id}")
async def get_week_schedule(week_id: str):
    """Get schedule for a specific ISO week (e.g., 2025-W01)."""
    db = get_db()
    schedule = await db.get_week_schedule(week_id)
    if not schedule:
        # Return default schedule if no override exists
        default = await db.get_default_schedule()
        return {"week_id": week_id, "days": default or {}, "is_default": True}
    return {"week_id": week_id, "days": schedule, "is_default": False}


@router.put("/{week_id}")
async def update_week_schedule(week_id: str, update: WeekScheduleUpdate):
    """Update schedule for a specific week."""
    db = get_db()
    await db.save_week_schedule(week_id, {
        day: sched.model_dump() for day, sched in update.days.items()
    })
    return {"week_id": week_id, "updated": True}


@router.patch("/{week_id}/{day}")
async def update_day_schedule(week_id: str, day: str, sched: DaySchedule):
    """Update schedule for a single day within a week."""
    db = get_db()
    await db.update_day_in_schedule(week_id, day, sched.model_dump())
    return {"week_id": week_id, "day": day, "updated": True}
