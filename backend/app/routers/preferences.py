"""
Preferences router — User cuisine/protein preferences and meal ratings.
"""
from typing import Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.db.client import get_db

router = APIRouter()


class CuisinePreferences(BaseModel):
    italian: int = Field(3, ge=1, le=5)
    asian: int = Field(3, ge=1, le=5)
    mexican: int = Field(3, ge=1, le=5)
    mediterranean: int = Field(3, ge=1, le=5)
    american: int = Field(3, ge=1, le=5)
    middle_eastern: int = Field(3, ge=1, le=5)


class ProteinPreferences(BaseModel):
    chicken: int = Field(4, ge=1, le=5)
    beef: int = Field(3, ge=1, le=5)
    pork: int = Field(3, ge=1, le=5)
    fish: int = Field(4, ge=1, le=5)
    plant_based: int = Field(3, ge=1, le=5)


class UserPreferences(BaseModel):
    cuisine: CuisinePreferences = CuisinePreferences()
    protein: ProteinPreferences = ProteinPreferences()
    spice_tolerance: str = "medium"   # mild | medium | hot
    cooking_styles: list[str] = ["grilled", "roasted", "stir-fry"]
    excluded_foods: list[str] = []


class MealRating(BaseModel):
    rating: int = Field(..., ge=1, le=5)
    notes: Optional[str] = None
    date: Optional[str] = None
    meal_name: Optional[str] = None  # stored for display purposes


@router.get("/")
async def get_preferences():
    db = get_db()
    prefs = await db.get_user_preferences()
    return prefs or UserPreferences().model_dump()


@router.put("/")
async def update_preferences(prefs: UserPreferences):
    db = get_db()
    await db.save_user_preferences(prefs.model_dump())
    return prefs


@router.get("/ratings")
async def list_ratings(
    source: Optional[str] = None,    # hellofresh | home_cooked
    cuisine: Optional[str] = None,
    min_rating: Optional[int] = None,
    limit: int = 50,
):
    db = get_db()
    ratings = await db.list_meal_ratings(
        source=source, cuisine=cuisine, min_rating=min_rating, limit=limit
    )
    return {"ratings": ratings}


@router.post("/ratings/{meal_id}")
async def rate_meal(meal_id: str, rating: MealRating):
    from datetime import date
    db = get_db()
    rating_date = rating.date or date.today().isoformat()
    data = rating.model_dump()
    data["meal_id"] = meal_id
    data["date"] = rating_date
    # If meal_name not provided, try to look it up
    if not data.get("meal_name"):
        meal = await db.get_meal(meal_id)
        if meal:
            data["meal_name"] = meal.get("name", meal_id)
    await db.save_meal_rating(meal_id, rating_date, data)
    return data
