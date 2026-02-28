"""
Pydantic models for meal-related entities.
"""
from datetime import date
from typing import Optional
from pydantic import BaseModel, Field


class Ingredient(BaseModel):
    name: str
    quantity: float
    unit: str
    is_pantry_staple: bool = False


class MealDefinition(BaseModel):
    meal_id: str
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
    ingredients: list[Ingredient] = []
    recipe_steps: list[str] = []
    recipe_tips: Optional[str] = None
    notes: Optional[str] = None
    avg_rating: Optional[float] = None
    last_used_date: Optional[str] = None
    complexity: Optional[str] = None  # simple | moderate | complex


class MealPlanEntry(BaseModel):
    week_id: str
    day: str
    meal_slot: str  # breakfast | lunch | dinner
    meal_id: Optional[str] = None
    meal_name: Optional[str] = None
    source: Optional[str] = None  # hellofresh | home_cooked | leftover | skip
    is_cooked: bool = False
    is_depleted: bool = False
    guest_count: int = 0
    notes: Optional[str] = None


class BreakfastOption(BaseModel):
    breakfast_id: str
    name: str
    schedule_type: str  # WEEKDAY | WEEKEND
    calories: int
    protein_g: float
    prep_time_minutes: int
    notes: Optional[str] = None
    is_active: bool = True
    last_used_date: Optional[str] = None
