"""
Meals router — Meal definitions, meal plan CRUD, breakfast options.
"""
import uuid
from datetime import date
from typing import Optional

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel

from app.db.client import get_db
from app.models.meal import MealDefinition, MealPlanEntry, BreakfastOption

router = APIRouter()


# ── Meal Definitions ───────────────────────────────────────────────────────

class MealCreate(BaseModel):
    name: str
    meal_type: str  # breakfast | lunch | dinner
    source: str     # home_cooked | hellofresh | leftover
    cuisine: Optional[str] = None
    prep_time_minutes: Optional[int] = None
    calories_per_serving: Optional[int] = None
    protein_g: Optional[float] = None
    carbs_g: Optional[float] = None
    fat_g: Optional[float] = None
    servings: int = 2
    ingredients: list[dict] = []
    dish_ids: list[str] = []    # Component dishes (optional — meal can reference dishes)
    recipe_steps: list[str] = []
    recipe_tips: Optional[str] = None
    notes: Optional[str] = None


@router.get("/")
async def list_meals(
    meal_type: Optional[str] = None,
    cuisine: Optional[str] = None,
    limit: int = Query(50, le=200),
):
    db = get_db()
    meals = await db.list_meals(meal_type=meal_type, cuisine=cuisine, limit=limit)
    return {"meals": meals}


@router.post("/")
async def create_meal(meal: MealCreate):
    db = get_db()
    meal_id = str(uuid.uuid4())
    item = meal.model_dump()
    item["meal_id"] = meal_id
    await db.save_meal(meal_id, item)
    return {"meal_id": meal_id, **item}


@router.get("/{meal_id}")
async def get_meal(meal_id: str):
    db = get_db()
    meal = await db.get_meal(meal_id)
    if not meal:
        raise HTTPException(status_code=404, detail="Meal not found")
    return meal


@router.put("/{meal_id}")
async def update_meal(meal_id: str, meal: MealCreate):
    db = get_db()
    existing = await db.get_meal(meal_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Meal not found")
    item = meal.model_dump()
    item["meal_id"] = meal_id
    await db.save_meal(meal_id, item)
    return item


@router.delete("/{meal_id}")
async def delete_meal(meal_id: str):
    db = get_db()
    await db.delete_meal(meal_id)
    return {"deleted": meal_id}


# ── Meal Plan ──────────────────────────────────────────────────────────────

@router.get("/plan/{week_id}")
async def get_meal_plan(week_id: str):
    """Get the meal plan for a given ISO week (e.g., 2025-W01)."""
    db = get_db()
    plan = await db.get_meal_plan(week_id)
    if not plan:
        raise HTTPException(status_code=404, detail="No meal plan found for this week")
    return plan


@router.post("/plan/{week_id}/generate", status_code=202)
async def trigger_meal_plan(week_id: str):
    """Trigger meal plan generation via async Lambda self-invocation.

    Returns 202 immediately. A separate Lambda invocation runs the generation
    (~30-60s) without hitting the 29-second API Gateway timeout.
    A Slack notification is sent when the plan is ready.
    """
    import boto3
    import json
    import os

    function_name = os.environ.get("AWS_LAMBDA_FUNCTION_NAME", "remy-main")
    client = boto3.client("lambda", region_name=os.environ.get("AWS_REGION_NAME", "us-east-1"))
    client.invoke(
        FunctionName=function_name,
        InvocationType="Event",  # Async — returns immediately, no timeout concern
        Payload=json.dumps({"background_action": "generate_meal_plan", "week_id": week_id}).encode(),
    )
    return {"status": "generating", "week_id": week_id}


@router.patch("/plan/{week_id}/{day}/{meal_slot}")
async def update_meal_slot(
    week_id: str,
    day: str,
    meal_slot: str,
    body: dict,
):
    """Update a single meal slot in the plan."""
    db = get_db()
    await db.update_meal_slot(week_id, day, meal_slot, body)
    return {"updated": True}


# ── Breakfast Options ──────────────────────────────────────────────────────

class BreakfastCreate(BaseModel):
    name: str
    schedule_type: str  # WEEKDAY | WEEKEND
    calories: int
    protein_g: float
    prep_time_minutes: int
    notes: Optional[str] = None
    is_active: bool = True


@router.get("/breakfasts/")
async def list_breakfasts(schedule_type: Optional[str] = None):
    db = get_db()
    items = await db.list_breakfasts(schedule_type=schedule_type)
    return {"breakfasts": items}


@router.post("/breakfasts/")
async def create_breakfast(item: BreakfastCreate):
    db = get_db()
    breakfast_id = str(uuid.uuid4())
    data = item.model_dump()
    data["breakfast_id"] = breakfast_id
    await db.save_breakfast(breakfast_id, data)
    return {"breakfast_id": breakfast_id, **data}


@router.put("/breakfasts/{breakfast_id}")
async def update_breakfast(breakfast_id: str, item: BreakfastCreate):
    db = get_db()
    existing = await db.get_breakfast(breakfast_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Breakfast option not found")
    data = item.model_dump()
    data["breakfast_id"] = breakfast_id
    await db.save_breakfast(breakfast_id, data)
    return data


@router.delete("/breakfasts/{breakfast_id}")
async def delete_breakfast(breakfast_id: str):
    db = get_db()
    await db.delete_breakfast(breakfast_id)
    return {"deleted": breakfast_id}
