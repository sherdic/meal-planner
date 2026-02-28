"""
Inventory management service — auto-depletion logic.
"""
import logging
from datetime import date, timedelta

from app.db.client import get_db

logger = logging.getLogger(__name__)


async def deplete_prior_day_meals():
    """
    Auto-depletion: deduct ingredients used in yesterday's meals from inventory.
    Called nightly at 11 PM ET by EventBridge.
    """
    db = get_db()
    yesterday = date.today() - timedelta(days=1)
    year = yesterday.isocalendar()[0]
    week = yesterday.isocalendar()[1]
    week_id = f"{year}-W{week:02d}"
    day_name = yesterday.strftime("%A").lower()

    logger.info(f"Depleting inventory for {day_name} ({week_id})")

    for slot in ["breakfast", "lunch", "dinner"]:
        meal_slot = await db.get_meal_plan_slot(week_id, day_name, slot)
        if not meal_slot:
            continue
        if meal_slot.get("is_depleted"):
            continue
        if meal_slot.get("is_skipped"):
            continue

        meal_id = meal_slot.get("meal_id")
        if not meal_id:
            continue

        meal = await db.get_meal(meal_id)
        if not meal:
            continue

        ingredients = meal.get("ingredients", [])
        for ingredient in ingredients:
            ing_id = ingredient.get("ingredient_id")
            if not ing_id:
                # Try to find by name
                all_inv = await db.list_inventory()
                matches = [i for i in all_inv if i.get("name", "").lower() == ingredient.get("name", "").lower()]
                if matches:
                    ing_id = matches[0].get("ingredient_id")

            if ing_id:
                inv_item = await db.get_inventory_item(ing_id)
                if inv_item and not inv_item.get("is_pantry_staple"):
                    current_qty = inv_item.get("quantity", 0)
                    used_qty = ingredient.get("quantity", 0)
                    new_qty = max(0.0, current_qty - used_qty)
                    if new_qty != current_qty:
                        await db.update_inventory_quantity(
                            ing_id, new_qty, f"auto-depleted from {day_name} {slot}"
                        )
                        if current_qty > 0 and new_qty == 0:
                            logger.info(f"Ingredient {ing_id} depleted to 0")

        # Mark slot as depleted
        meal_slot["is_depleted"] = True
        await db.save_meal_plan_slot(week_id, day_name, slot, meal_slot)

        # Queue rating prompt for next morning
        await _queue_rating_prompt(meal_id, meal.get("name", ""), day_name)

    logger.info(f"Inventory depletion complete for {day_name}")


async def _queue_rating_prompt(meal_id: str, meal_name: str, day: str):
    """
    Send a meal rating prompt via Slack (called after depletion).
    In production, this would be queued to send next morning.
    """
    try:
        from app.services.slack_client import send_message, meal_rating_prompt
        text, blocks = meal_rating_prompt(meal_id, meal_name)
        await send_message(text, blocks)
    except Exception as e:
        logger.warning(f"Failed to send rating prompt for {meal_name}: {e}")
