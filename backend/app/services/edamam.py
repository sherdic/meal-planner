"""
Edamam Recipe Analysis API client.

Used to get per-serving macro data for home-cooked meals.
Results are cached in DynamoDB to avoid redundant API calls.
"""
import hashlib
import json
import logging
from typing import Optional

import httpx

from app.config import get_settings

logger = logging.getLogger(__name__)

EDAMAM_NUTRITION_URL = "https://api.edamam.com/api/nutrition-details"


def _ingredients_cache_key(ingredients: list[dict]) -> str:
    """Generate a stable cache key for an ingredient list."""
    canonical = json.dumps(sorted(ingredients, key=lambda i: i.get("name", "")), sort_keys=True)
    return hashlib.md5(canonical.encode()).hexdigest()


async def analyze_recipe(
    title: str,
    ingredients: list[dict],
    servings: int = 2,
) -> Optional[dict]:
    """
    Analyze a recipe using Edamam Recipe Analysis API.
    ingredients: [{"quantity": 1.5, "unit": "cups", "name": "chicken breast"}]
    Returns per-serving macros dict.
    """
    settings = get_settings()
    cache_key = _ingredients_cache_key(ingredients)

    # Check DynamoDB cache
    from app.db.client import get_db
    db = get_db()
    cached = db._get(f"NUTRITION_CACHE#{cache_key}", "RESULT")
    if cached:
        logger.debug(f"Nutrition cache hit for {title}")
        return cached

    # Format ingredients as Edamam expects
    ingr_lines = [
        f"{i.get('quantity', 1)} {i.get('unit', '')} {i.get('name', '')}".strip()
        for i in ingredients
    ]

    async with httpx.AsyncClient() as client:
        resp = await client.post(
            EDAMAM_NUTRITION_URL,
            params={
                "app_id": settings.edamam_app_id,
                "app_key": settings.edamam_app_key,
            },
            json={
                "title": title,
                "ingr": ingr_lines,
                "yield": servings,
            },
            timeout=15,
        )

        if resp.status_code == 422:
            # Unprocessable — fall back to USDA
            logger.warning(f"Edamam could not analyze recipe: {title}")
            return await _usda_fallback(ingredients, servings)

        resp.raise_for_status()
        data = resp.json()

    total = data.get("totalNutrients", {})
    per_serving_divisor = servings or 1

    result = {
        "calories_per_serving": round(data.get("calories", 0) / per_serving_divisor),
        "protein_g": round(total.get("PROCNT", {}).get("quantity", 0) / per_serving_divisor, 1),
        "carbs_g": round(total.get("CHOCDF", {}).get("quantity", 0) / per_serving_divisor, 1),
        "fat_g": round(total.get("FAT", {}).get("quantity", 0) / per_serving_divisor, 1),
        "fiber_g": round(total.get("FIBTG", {}).get("quantity", 0) / per_serving_divisor, 1),
        "sodium_mg": round(total.get("NA", {}).get("quantity", 0) / per_serving_divisor),
        "source": "edamam",
    }

    # Cache in DynamoDB
    db._put(f"NUTRITION_CACHE#{cache_key}", "RESULT", result)
    return result


async def _usda_fallback(ingredients: list[dict], servings: int) -> Optional[dict]:
    """
    Fallback to USDA FoodData Central for raw ingredient lookup.
    Aggregates nutrition across all ingredients.
    """
    logger.info("Using USDA FoodData Central as nutrition fallback")
    total = {"calories": 0, "protein_g": 0, "carbs_g": 0, "fat_g": 0}

    async with httpx.AsyncClient() as client:
        for ing in ingredients:
            name = ing.get("name", "")
            resp = await client.get(
                "https://api.nal.usda.gov/fdc/v1/foods/search",
                params={"query": name, "pageSize": 1, "api_key": "DEMO_KEY"},
                timeout=10,
            )
            if resp.status_code == 200:
                foods = resp.json().get("foods", [])
                if foods:
                    nutrients = {n["nutrientName"]: n["value"] for n in foods[0].get("foodNutrients", [])}
                    total["calories"] += nutrients.get("Energy", 0)
                    total["protein_g"] += nutrients.get("Protein", 0)
                    total["carbs_g"] += nutrients.get("Carbohydrate, by difference", 0)
                    total["fat_g"] += nutrients.get("Total lipid (fat)", 0)

    per = servings or 1
    return {
        "calories_per_serving": round(total["calories"] / per),
        "protein_g": round(total["protein_g"] / per, 1),
        "carbs_g": round(total["carbs_g"] / per, 1),
        "fat_g": round(total["fat_g"] / per, 1),
        "source": "usda",
    }
