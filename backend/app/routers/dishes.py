"""
Dishes router — Component dishes built from ingredients.

A dish is a reusable recipe component (e.g., "Brown Rice", "Stir Fry Sauce",
"Grilled Chicken Breast") that can be combined into a full meal.  Nutrition is
calculated from ingredients stored in inventory when data is available.
"""
import uuid
from typing import Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from app.db.client import get_db

router = APIRouter()


class DishCreate(BaseModel):
    name: str
    description: Optional[str] = None
    cuisine: Optional[str] = None
    servings: int = 2
    prep_time_minutes: Optional[int] = None
    ingredients: list[dict] = []   # [{name, quantity, unit, is_pantry_staple?}]
    instructions: list[str] = []
    notes: Optional[str] = None
    # Manually set nutrition (overrides calculated if provided)
    calories_per_serving: Optional[float] = None
    protein_g: Optional[float] = None
    carbs_g: Optional[float] = None
    fat_g: Optional[float] = None


async def _calculate_nutrition(ingredients: list[dict]) -> dict:
    """
    Estimate dish nutrition from inventory item nutrition data.
    Matches ingredient names to inventory items, scales by quantity ratio.
    Returns partial dict — missing values stay None.
    """
    db = get_db()
    inv_items = await db.list_inventory()
    # Build lookup: lowercase name -> inventory item
    inv_map = {i.get("name", "").lower(): i for i in inv_items}

    total_cal = 0.0
    total_prot = 0.0
    total_carbs = 0.0
    total_fat = 0.0
    matched = 0

    for ing in ingredients:
        ing_name = ing.get("name", "").lower()
        ing_qty = float(ing.get("quantity", 0))
        # Fuzzy name match
        inv = None
        for inv_name, inv_item in inv_map.items():
            if ing_name in inv_name or inv_name in ing_name:
                inv = inv_item
                break
        if not inv:
            continue
        cal_per_serving = inv.get("calories_per_serving")
        if not cal_per_serving:
            continue
        # We assume the ingredient quantity corresponds to one serving
        # (this is approximate — proper scaling would need unit conversion)
        total_cal += cal_per_serving * ing_qty
        total_prot += (inv.get("protein_g") or 0) * ing_qty
        total_carbs += (inv.get("carbs_g") or 0) * ing_qty
        total_fat += (inv.get("fat_g") or 0) * ing_qty
        matched += 1

    if matched == 0:
        return {}
    return {
        "calculated_calories": round(total_cal, 1),
        "calculated_protein_g": round(total_prot, 1),
        "calculated_carbs_g": round(total_carbs, 1),
        "calculated_fat_g": round(total_fat, 1),
        "nutrition_matched_ingredients": matched,
    }


@router.get("/")
async def list_dishes(cuisine: Optional[str] = None):
    db = get_db()
    dishes = await db.list_dishes(cuisine=cuisine)
    return {"dishes": dishes}


@router.post("/")
async def create_dish(dish: DishCreate):
    db = get_db()
    dish_id = str(uuid.uuid4())
    data = dish.model_dump()
    data["dish_id"] = dish_id
    # Calculate nutrition from ingredients
    nutrition = await _calculate_nutrition(data.get("ingredients", []))
    data.update(nutrition)
    await db.save_dish(dish_id, data)
    return {"dish_id": dish_id, **data}


@router.get("/{dish_id}")
async def get_dish(dish_id: str):
    db = get_db()
    dish = await db.get_dish(dish_id)
    if not dish:
        raise HTTPException(status_code=404, detail="Dish not found")
    return dish


@router.put("/{dish_id}")
async def update_dish(dish_id: str, dish: DishCreate):
    db = get_db()
    existing = await db.get_dish(dish_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Dish not found")
    data = dish.model_dump()
    data["dish_id"] = dish_id
    # Recalculate nutrition
    nutrition = await _calculate_nutrition(data.get("ingredients", []))
    data.update(nutrition)
    await db.save_dish(dish_id, data)
    return data


@router.delete("/{dish_id}")
async def delete_dish(dish_id: str):
    db = get_db()
    await db.delete_dish(dish_id)
    return {"deleted": dish_id}


@router.post("/{dish_id}/recalculate-nutrition")
async def recalculate_dish_nutrition(dish_id: str):
    """Recalculate nutrition for a dish based on current inventory data."""
    db = get_db()
    dish = await db.get_dish(dish_id)
    if not dish:
        raise HTTPException(status_code=404, detail="Dish not found")
    nutrition = await _calculate_nutrition(dish.get("ingredients", []))
    dish.update(nutrition)
    await db.save_dish(dish_id, dish)
    return {**dish, **nutrition}
