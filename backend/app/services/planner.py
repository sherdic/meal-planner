"""
Meal planning service — Claude Sonnet-powered weekly meal plan generation
and on-demand replanning.
"""
import json
import logging
from datetime import date, timedelta
from typing import Optional

from app.db.client import get_db
from app.services.claude_client import call_sonnet_json

logger = logging.getLogger(__name__)

MEAL_PLAN_SCHEMA = """
{
  "week": "YYYY-Wnn",
  "days": {
    "monday": {
      "breakfast": {"meal_id": "uuid|null", "meal_name": "string", "source": "breakfast_list|home_cooked|skip", "calories": number, "protein_g": number},
      "lunch": {"meal_id": "uuid|null", "meal_name": "string", "source": "leftover|home_cooked|skip", "calories": number, "protein_g": number},
      "dinner": {"meal_id": "uuid|null", "meal_name": "string", "source": "hellofresh|home_cooked|skip", "calories": number, "protein_g": number}
    },
    ... (all 7 days)
  },
  "nutrition_summary": {
    "estimated_weekly_calories": number,
    "estimated_daily_avg_calories": number,
    "estimated_weekly_protein": number,
    "estimated_daily_avg_protein": number
  },
  "shopping_needed": [
    {"ingredient_name": "string", "amount": number, "unit": "string", "have_on_hand": number}
  ],
  "weekly_treat": {
    "category": "dessert|savory_snack|specialty_beverage|specialty_ingredient|fresh_treat",
    "suggestion": "string",
    "kroger_search_query": "string"
  }
}
"""

TREAT_CATEGORIES = [
    "dessert", "savory_snack", "specialty_beverage", "specialty_ingredient", "fresh_treat"
]


async def generate_meal_plan(week_id: str) -> dict:
    """
    Generate a full weekly meal plan using Claude Sonnet.
    Saves to DynamoDB and sends Slack notification.
    """
    db = get_db()
    logger.info(f"Generating meal plan for {week_id}")

    # Gather context
    profile = await db.get_user_profile() or {}
    goals = await db.get_health_goals() or {}
    prefs = await db.get_user_preferences() or {}
    schedule_days = await db.get_week_schedule(week_id) or await db.get_default_schedule() or {}
    inventory = await db.list_inventory()
    pantry = await db.list_pantry_staples()
    recent_meals = await _get_recent_meal_history(db, weeks=4)
    ratings = await db.list_meal_ratings(limit=100)
    breakfasts_weekday = await db.list_breakfasts(schedule_type="WEEKDAY")
    breakfasts_weekend = await db.list_breakfasts(schedule_type="WEEKEND")
    meal_library = await db.list_meals(limit=100)
    treat_history = await db.get_last_n_treats(10)
    current_weight = goals.get("current_weight_lbs", 175)
    goal_weight = goals.get("goal_weight_lbs", 165)
    servings = profile.get("servings", 2)
    goal_type = goals.get("goal_type", "lose_weight")
    use_all_perishables = goals.get("use_all_perishables", False)

    # Determine treat category for this week
    last_treat = treat_history[0] if treat_history else None
    last_category = last_treat.get("category", "fresh_treat") if last_treat else "fresh_treat"
    last_idx = TREAT_CATEGORIES.index(last_category) if last_category in TREAT_CATEGORIES else -1
    next_category = TREAT_CATEGORIES[(last_idx + 1) % len(TREAT_CATEGORIES)]

    goal_descriptions = {
        "lose_weight": "calorie deficit — prioritize volume, fiber, high protein to stay full",
        "maintain": "balanced macros at TDEE — sustainable, nutritious variety",
        "build_muscle": "slight calorie surplus — maximize protein, strength-supporting meals",
    }
    goal_desc = goal_descriptions.get(goal_type, goal_descriptions["lose_weight"])

    prompt = f"""
You are Remy, a meal planning assistant for Scott. Generate a complete weekly meal plan for {week_id}.

## Scott's Profile
- Cooking for: {servings} people
- Current weight: {current_weight} lbs | Goal weight: {goal_weight} lbs
- Primary goal: {goal_type} — {goal_desc}
- Daily calorie target: {goals.get('daily_calorie_target', 2100)} net calories
- Protein target: {goals.get('protein_min_g', 127)}-{goals.get('protein_max_g', 175)}g/day
- Carb/fat split: {goals.get('carb_pct', 40)}% carbs, {goals.get('fat_pct', 30)}% fat (protein priority)
- Avoid: highly processed foods (artificial colors/preservatives, ultra-processed snacks)
- Weeknight prep: target 20-30 min, hard max 45 min
- Weekend prep: up to 60-90 min OK
- Cooking enjoyment: High
{"- IMPORTANT: Prioritize meals that use the perishable inventory items listed below." if use_all_perishables else ""}

## Weekly Schedule
{json.dumps(schedule_days, indent=2)}

Note: Only plan meals for days/slots where Scott is home (home_for_dinner=true, etc.)

## Current Inventory
{json.dumps([{
    'name': i.get('name'), 'qty': i.get('quantity'), 'unit': i.get('unit')
} for i in inventory[:30]], indent=2)}

## Pantry Staples (always available)
{', '.join(p.get('name', '') for p in pantry[:20])}

## Meal Library (home-cooked dinners available — prefer these for home-cooked slots)
{json.dumps([{
    'id': m.get('meal_id'), 'name': m.get('name'),
    'cuisine': m.get('cuisine'), 'prep_time': m.get('prep_time_minutes'),
    'calories_per_serving': m.get('calories_per_serving'), 'protein_g': m.get('protein_g'),
    'servings': m.get('servings'),
} for m in meal_library], indent=2)}

## Breakfast Options
Weekday: {json.dumps([{
    'id': b.get('breakfast_id'), 'name': b.get('name'),
    'calories': b.get('calories'), 'protein_g': b.get('protein_g'),
    'last_used': b.get('last_used_date')
} for b in breakfasts_weekday if b.get('is_active')], indent=2)}

Weekend: {json.dumps([{
    'id': b.get('breakfast_id'), 'name': b.get('name'),
    'calories': b.get('calories'), 'protein_g': b.get('protein_g'),
    'last_used': b.get('last_used_date')
} for b in breakfasts_weekend if b.get('is_active')], indent=2)}

## Recent Meal History (last 4 weeks — avoid repeating)
{json.dumps(recent_meals, indent=2)}

## Rating History (prefer 4+ stars, avoid 1-2 stars)
{json.dumps([{
    'meal_id': r.get('meal_id'), 'rating': r.get('rating'), 'notes': r.get('notes')
} for r in ratings[:30]], indent=2)}

## User Preferences
{json.dumps(prefs, indent=2)}

## HelloFresh Box
- 3 meals / 2 servings each, delivered Monday
- Cook one serving night-of, reheat second serving next night (auto-leftover)
- Map HelloFresh meals to: Monday dinner, Wednesday dinner, Friday dinner (or as best fits schedule)
- If no HelloFresh meals are in the library yet, choose 3 home-cooked dinners for those slots instead

## Diversity Rules (ENFORCE THESE)
- No protein source (chicken/beef/pork/fish/plant) used more than 3x per week
- No exact meal repeated within 4 weeks
- Aim for 3+ different cuisines: Italian, Asian, Mexican, Mediterranean, American, Middle Eastern
- At least 1 fish/seafood meal per week

## Leftover Logic
- HelloFresh: dinner night-of → leftover next dinner
- Home-cooked 4+ servings: next-day lunch = leftover

## Weekly Treat
This week's treat category: {next_category}
Treat history to avoid: {json.dumps([t.get('suggestion') for t in treat_history], indent=2)}
Budget: ~$12, flag if over $15

Return ONLY valid JSON matching this exact schema:
{MEAL_PLAN_SCHEMA}
"""

    plan = await call_sonnet_json(prompt, schema_hint=MEAL_PLAN_SCHEMA)

    # Save to DynamoDB
    days = plan.get("days", {})
    for day, meals in days.items():
        for slot, meal_data in meals.items():
            if meal_data:
                await db.save_meal_plan_slot(week_id, day, slot, {
                    **meal_data,
                    "week_id": week_id,
                    "day": day,
                    "meal_slot": slot,
                    "is_cooked": False,
                    "is_depleted": False,
                })

    # Save treat rotation
    treat = plan.get("weekly_treat", {})
    if treat:
        treat["category"] = next_category
        await db.save_treat_rotation(week_id, treat)

    # Update breakfast last_used_date
    for day, meals in days.items():
        breakfast = meals.get("breakfast", {})
        if breakfast.get("source") == "breakfast_list" and breakfast.get("meal_id"):
            b_item = await db.get_breakfast(breakfast["meal_id"])
            if b_item:
                b_item["last_used_date"] = _day_to_date(week_id, day).isoformat()
                await db.save_breakfast(breakfast["meal_id"], b_item)

    # Tag plan with week_id before sending Slack notification
    plan["week_id"] = week_id

    # Send Slack notification
    try:
        from app.services.slack_client import send_message, weekly_plan_message
        text_out, blocks = weekly_plan_message(plan, 0)  # Cost estimated separately
        await send_message(text_out, blocks)
    except Exception as e:
        logger.error(f"Failed to send Slack notification: {e}")

    logger.info(f"Meal plan generated for {week_id}")
    return plan


async def replan_meals(
    week_id: str,
    scope: str,  # single | day | remainder | full_week
    day: Optional[str] = None,
    meal_slot: Optional[str] = None,
    reason: Optional[str] = None,
    reason_category: Optional[str] = None,
) -> dict:
    """
    On-demand replanning for a specified scope.
    Preserves already-cooked meals. Only modifies meals in scope.
    """
    db = get_db()
    logger.info(f"Replanning {scope} for {week_id} (day={day}, slot={meal_slot})")

    await db.save_replan_status(week_id, "in_progress")

    try:
        current_plan = await db.get_meal_plan(week_id) or {"days": {}}
        goals = await db.get_health_goals() or {}
        prefs = await db.get_user_preferences() or {}
        inventory = await db.list_inventory()

        # Identify which slots are in scope
        in_scope = _get_in_scope_slots(current_plan, scope, day, meal_slot)
        locked_slots = _get_locked_slots(current_plan, in_scope)

        reason_text = ""
        if reason:
            reason_text = f"Reason for replan: {reason_category or ''}: {reason}"

        prompt = f"""
You are Remy, a meal planning assistant. Scott has requested a meal plan update for {week_id}.

## Replan Scope: {scope}
{f"Day: {day}" if day else ""}
{f"Slot: {meal_slot}" if meal_slot else ""}
{reason_text}

## Already Committed Meals (DO NOT CHANGE THESE)
{json.dumps(locked_slots, indent=2)}

## Meals to Replan (ONLY update these slots)
{json.dumps(in_scope, indent=2)}

## Goals
- Calorie target: {goals.get('daily_calorie_target', 2100)}/day
- Protein target: {goals.get('protein_min_g', 127)}-{goals.get('protein_max_g', 175)}g/day
- Preferences: {json.dumps(prefs, indent=2)}

## Current Inventory
{json.dumps([{'name': i.get('name'), 'qty': i.get('quantity')} for i in inventory[:20]], indent=2)}

Return ONLY valid JSON with the updated slots (same schema as full plan but only the days/slots being changed).
{MEAL_PLAN_SCHEMA}
"""

        updated = await call_sonnet_json(prompt, schema_hint=MEAL_PLAN_SCHEMA)

        # Apply updates to in-scope slots only
        changes = []
        new_days = updated.get("days", {})
        for upd_day, day_meals in new_days.items():
            for upd_slot, new_meal in day_meals.items():
                old_slot = (current_plan.get("days", {}).get(upd_day, {}).get(upd_slot, {}))
                if new_meal and (upd_day, upd_slot) in [(s["day"], s["slot"]) for s in in_scope]:
                    await db.save_meal_plan_slot(week_id, upd_day, upd_slot, {
                        **new_meal,
                        "week_id": week_id,
                        "day": upd_day,
                        "meal_slot": upd_slot,
                        "is_cooked": False,
                        "is_depleted": False,
                    })
                    changes.append({
                        "day": upd_day,
                        "slot": upd_slot,
                        "old_meal_name": old_slot.get("meal_name", "—"),
                        "new_meal_name": new_meal.get("meal_name", "—"),
                        "calories": new_meal.get("calories"),
                        "protein_g": new_meal.get("protein_g"),
                        "prep_time_minutes": new_meal.get("prep_time_minutes"),
                    })

        nutrition = updated.get("nutrition_summary", {})

        # Send Slack confirmation
        try:
            from app.services.slack_client import send_message, replan_confirmation_message
            text_out, blocks = replan_confirmation_message(changes, nutrition)
            await send_message(text_out, blocks)
        except Exception as e:
            logger.error(f"Failed to send replan Slack notification: {e}")

        await db.save_replan_status(week_id, "complete", {"changes": changes})
        return {"changes": changes, "nutrition": nutrition}

    except Exception as e:
        logger.error(f"Replan failed: {e}")
        await db.save_replan_status(week_id, "failed", {"error": str(e)})
        raise


def _get_in_scope_slots(plan: dict, scope: str, day: Optional[str], meal_slot: Optional[str]) -> list[dict]:
    """Return list of {day, slot} dicts that are in scope for replanning."""
    days_order = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
    today_name = date.today().strftime("%A").lower()

    in_scope = []
    for d in days_order:
        day_meals = plan.get("days", {}).get(d, {})
        for slot in ["breakfast", "lunch", "dinner"]:
            meal = day_meals.get(slot, {})
            if meal.get("is_cooked"):
                continue  # Never replan cooked meals

            include = False
            if scope == "full_week":
                include = True
            elif scope == "remainder":
                if days_order.index(d) >= days_order.index(today_name):
                    include = True
            elif scope == "day" and d == day:
                include = True
            elif scope == "single" and d == day and slot == meal_slot:
                include = True

            if include:
                in_scope.append({
                    "day": d, "slot": slot,
                    "current_meal": meal.get("meal_name", "—"),
                })

    return in_scope


def _get_locked_slots(plan: dict, in_scope: list[dict]) -> list[dict]:
    """Return all slots NOT in scope (committed meals)."""
    scope_set = {(s["day"], s["slot"]) for s in in_scope}
    locked = []
    for d, day_meals in plan.get("days", {}).items():
        for slot, meal in day_meals.items():
            if (d, slot) not in scope_set and meal:
                locked.append({
                    "day": d, "slot": slot,
                    "meal_name": meal.get("meal_name", "—"),
                })
    return locked


def _day_to_date(week_id: str, day_name: str) -> date:
    """Convert ISO week + day name to a date object."""
    days = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
    year, week_str = week_id.split("-W")
    week_num = int(week_str)
    jan4 = date(int(year), 1, 4)
    monday = jan4 - timedelta(days=jan4.weekday()) + timedelta(weeks=week_num - 1)
    offset = days.index(day_name.lower()) if day_name.lower() in days else 0
    return monday + timedelta(days=offset)


async def _get_recent_meal_history(db, weeks: int = 4) -> list[dict]:
    """Get list of meals used in the last N weeks."""
    from datetime import date
    today = date.today()
    history = []
    for i in range(weeks):
        check_date = today - timedelta(weeks=i)
        year = check_date.isocalendar()[0]
        week = check_date.isocalendar()[1]
        week_id = f"{year}-W{week:02d}"
        plan = await db.get_meal_plan(week_id)
        if plan:
            for d, day_meals in plan.get("days", {}).items():
                for slot, meal in day_meals.items():
                    if meal and meal.get("meal_name"):
                        history.append({
                            "week": week_id, "day": d, "slot": slot,
                            "meal_name": meal.get("meal_name"),
                            "source": meal.get("source"),
                        })
    return history
