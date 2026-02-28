"""
Replan router — On-demand meal plan replanning endpoints.

Supports scopes: single meal, full day, week remainder, full week.
"""
from typing import Optional

from fastapi import APIRouter, BackgroundTasks
from pydantic import BaseModel

router = APIRouter()


class ReplanRequest(BaseModel):
    week_id: str
    scope: str          # single | day | remainder | full_week
    day: Optional[str] = None          # for scope=single or scope=day
    meal_slot: Optional[str] = None    # for scope=single (breakfast|lunch|dinner)
    reason: Optional[str] = None       # User-provided reason
    reason_category: Optional[str] = None  # schedule_changed | dont_want | ingredient_unavailable | guests_changed | other


@router.post("/")
async def trigger_replan(req: ReplanRequest, background_tasks: BackgroundTasks):
    """
    Trigger a meal plan replan. Responds immediately; processing is async.
    """
    from app.services.planner import replan_meals
    background_tasks.add_task(
        replan_meals,
        week_id=req.week_id,
        scope=req.scope,
        day=req.day,
        meal_slot=req.meal_slot,
        reason=req.reason,
        reason_category=req.reason_category,
    )
    scope_descriptions = {
        "single": f"Replanning {req.day} {req.meal_slot}",
        "day": f"Replanning all meals on {req.day}",
        "remainder": "Replanning remainder of week",
        "full_week": "Replanning full week",
    }
    return {
        "message": scope_descriptions.get(req.scope, "Replan triggered"),
        "status": "processing",
    }


@router.get("/status/{week_id}")
async def get_replan_status(week_id: str):
    """Check if a replan is currently in progress for the given week."""
    from app.db.client import get_db
    db = get_db()
    status = await db.get_replan_status(week_id)
    return status or {"week_id": week_id, "status": "idle"}
