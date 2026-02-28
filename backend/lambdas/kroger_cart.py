"""
Kroger Cart Builder Lambda Handler
Triggered by EventBridge every Thursday at 8:00 PM ET.
"""
import json
import logging
from datetime import date

logger = logging.getLogger(__name__)


def handler(event: dict, context) -> dict:
    import asyncio
    logger.info("Kroger cart builder triggered")

    today = date.today()
    year, week, _ = today.isocalendar()
    week_id = f"{year}-W{week:02d}"

    result = asyncio.get_event_loop().run_until_complete(
        _build_kroger_cart(week_id)
    )
    return result


async def _build_kroger_cart(week_id: str) -> dict:
    from app.db.client import get_db
    from app.services.kroger import search_product, add_to_cart
    from app.services.slack_client import send_message, kroger_cart_message

    db = get_db()
    plan = await db.get_meal_plan(week_id)
    if not plan:
        logger.warning(f"No meal plan found for {week_id}")
        return {"statusCode": 404, "body": json.dumps({"error": "No plan found"})}

    inventory = {i.get("name", "").lower(): i for i in await db.list_inventory()}
    pantry = {p.get("name", "").lower() for p in await db.list_pantry_staples()}

    # Aggregate needed ingredients
    needed: dict[str, dict] = {}  # name -> {quantity, unit, meal_names}
    for day, day_meals in plan.get("days", {}).items():
        for slot, meal_data in day_meals.items():
            if not meal_data or meal_data.get("source") in ("leftover", "skip", "breakfast_list"):
                continue
            meal_id = meal_data.get("meal_id")
            if not meal_id:
                continue
            meal = await db.get_meal(meal_id)
            if not meal:
                continue
            for ing in meal.get("ingredients", []):
                ing_name = ing.get("name", "").lower()
                if ing_name in pantry:
                    continue
                if ing_name not in needed:
                    needed[ing_name] = {"name": ing.get("name"), "quantity": 0,
                                        "unit": ing.get("unit"), "meals": []}
                # Subtract what we have on hand
                on_hand = inventory.get(ing_name, {}).get("quantity", 0)
                needed_qty = max(0, ing.get("quantity", 0) - on_hand)
                needed[ing_name]["quantity"] += needed_qty
                needed[ing_name]["meals"].append(meal.get("name", "?"))

    # Get weekly treat
    treat = await db.get_treat_rotation(week_id) or {
        "suggestion": "Dark chocolate bark", "category": "dessert"
    }
    treat_query = treat.get("kroger_search_query", treat.get("suggestion", ""))

    # Search Kroger for each ingredient
    cart_items = []
    total_estimate = 0.0

    for ing_name, ing_data in needed.items():
        if ing_data["quantity"] <= 0:
            continue
        product = await search_product(ing_data["name"])
        if product:
            cart_items.append({
                "upc": product["upc"],
                "quantity": 1,
                "name": product["name"],
                "price": product.get("price", 0),
            })
            total_estimate += product.get("price", 0) or 0

    # Add treat
    treat_product = await search_product(treat_query)
    if treat_product:
        treat["price"] = treat_product.get("price", 0)
        if treat_product.get("price", 0) > 15:
            await send_message(
                f"⚠️ Weekly treat '{treat.get('suggestion')}' costs ${treat_product['price']:.2f} "
                f"(over $15 budget). Check Kroger for a better option."
            )
        cart_items.append({
            "upc": treat_product["upc"],
            "quantity": 1,
            "name": treat_product["name"],
            "price": treat_product.get("price", 0),
        })
        total_estimate += treat_product.get("price", 0) or 0

    # Add to Kroger cart
    if cart_items:
        await add_to_cart(cart_items)

    # Send Slack summary
    text, blocks = kroger_cart_message(len(cart_items), treat, total_estimate)
    await send_message(text, blocks)

    logger.info(f"Kroger cart built: {len(cart_items)} items, ~${total_estimate:.2f}")
    return {
        "statusCode": 200,
        "body": json.dumps({"items_added": len(cart_items), "total": total_estimate}),
    }
