"""
Slack client — Block Kit message templates and command handlers for Remy.
"""
import json
import logging
from typing import Optional

import httpx
from slack_sdk import WebClient
from slack_sdk.errors import SlackApiError

from app.config import get_settings

logger = logging.getLogger(__name__)


def _get_client() -> WebClient:
    settings = get_settings()
    return WebClient(token=settings.slack_bot_token)


def _get_user_id() -> str:
    settings = get_settings()
    return settings.slack_user_id


async def send_message(text: str, blocks: Optional[list] = None):
    """Send a DM to Scott."""
    client = _get_client()
    user_id = _get_user_id()
    try:
        kwargs = {"channel": user_id, "text": text}
        if blocks:
            kwargs["blocks"] = blocks
        client.chat_postMessage(**kwargs)
    except SlackApiError as e:
        logger.error(f"Slack send_message failed: {e}")


async def send_response_url(response_url: str, text: str, blocks: Optional[list] = None):
    """Post to a Slack response_url (for slash command follow-ups)."""
    payload = {"text": text, "response_type": "ephemeral"}
    if blocks:
        payload["blocks"] = blocks
    async with httpx.AsyncClient() as client:
        await client.post(response_url, json=payload, timeout=10)


# ── Block Kit Message Templates ────────────────────────────────────────────

def weekly_plan_message(plan: dict, estimated_cost: float) -> tuple[str, list]:
    """7a. Weekly Plan Notification."""
    week_id = plan.get("week_id", "")
    days = plan.get("days", {})
    nutrition = plan.get("nutrition_summary", {})

    source_emoji = {"hellofresh": "🟢", "home_cooked": "🍳",
                    "leftover": "♻️", "skip": "⬜"}

    # Build compact meal grid
    grid_lines = []
    day_order = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
    for day in day_order:
        if day not in days:
            continue
        day_meals = days[day]
        b = day_meals.get("breakfast", {})
        l = day_meals.get("lunch", {})
        d = day_meals.get("dinner", {})
        b_emoji = source_emoji.get(b.get("source", ""), "")
        l_emoji = source_emoji.get(l.get("source", ""), "")
        d_emoji = source_emoji.get(d.get("source", ""), "")
        grid_lines.append(
            f"*{day.capitalize()[:3]}*: "
            f"{b_emoji}{b.get('meal_name', '—')} | "
            f"{l_emoji}{l.get('meal_name', '—')} | "
            f"{d_emoji}{d.get('meal_name', '—')}"
        )

    grid_text = "\n".join(grid_lines)
    avg_cal = nutrition.get("estimated_daily_avg_calories", 2100)
    avg_protein = nutrition.get("estimated_daily_avg_protein", 140)

    blocks = [
        {
            "type": "header",
            "text": {"type": "plain_text", "text": f"🗓️ Your meal plan for {week_id} is ready!"},
        },
        {
            "type": "section",
            "text": {"type": "mrkdwn", "text": grid_text},
        },
        {"type": "divider"},
        {
            "type": "section",
            "fields": [
                {"type": "mrkdwn", "text": f"📊 *Nutrition:* ~{avg_cal} cal/day | ~{avg_protein}g protein/day"},
                {"type": "mrkdwn", "text": f"💰 *Est. grocery cost:* ${estimated_cost:.2f}"},
            ],
        },
        {
            "type": "actions",
            "elements": [
                {"type": "button", "text": {"type": "plain_text", "text": "View Full Plan"},
                 "action_id": "view_full_plan", "value": week_id},
                {"type": "button", "text": {"type": "plain_text", "text": "Swap a Meal"},
                 "action_id": "swap_meal_prompt", "value": week_id},
                {"type": "button", "text": {"type": "plain_text", "text": "Approve & Continue"},
                 "action_id": "approve_plan", "value": week_id,
                 "style": "primary"},
            ],
        },
    ]
    return f"Your meal plan for {week_id} is ready!", blocks


def hellofresh_confirmation_message(meals: list[dict]) -> tuple[str, list]:
    """7b. HelloFresh meal confirmation."""
    meal_lines = []
    for meal in meals:
        cal = meal.get("calories_per_serving", "?")
        prot = meal.get("protein_g", "?")
        prep = meal.get("prep_time_minutes", "?")
        meal_lines.append(
            f"• *{meal.get('name', 'Unknown')}* — {cal} cal, {prot}g protein, {prep} min"
        )

    blocks = [
        {
            "type": "section",
            "text": {
                "type": "mrkdwn",
                "text": "✅ *HelloFresh meals selected for Monday delivery:*\n" + "\n".join(meal_lines),
            },
        },
        {
            "type": "actions",
            "elements": [
                {"type": "button", "text": {"type": "plain_text", "text": "Looks Good"},
                 "action_id": "hellofresh_confirm", "style": "primary"},
                {"type": "button", "text": {"type": "plain_text", "text": "Change Selections"},
                 "action_id": "hellofresh_change"},
            ],
        },
    ]
    return "HelloFresh meals selected.", blocks


def kroger_cart_message(item_count: int, treat: dict, estimated_total: float) -> tuple[str, list]:
    """7c. Kroger cart summary."""
    treat_name = treat.get("suggestion", "Unknown")
    treat_price = treat.get("price", 0)

    blocks = [
        {
            "type": "section",
            "text": {
                "type": "mrkdwn",
                "text": f"🛒 *Kroger cart updated!* {item_count} items added.\n\n"
                        f"*This week's treat:* 🍫 {treat_name} (~${treat_price:.2f})\n"
                        f"*Estimated total:* ${estimated_total:.2f}",
            },
        },
        {
            "type": "actions",
            "elements": [
                {"type": "button", "text": {"type": "plain_text", "text": "Review Cart on Kroger"},
                 "action_id": "open_kroger", "style": "primary"},
                {"type": "button", "text": {"type": "plain_text", "text": "Add an Item"},
                 "action_id": "kroger_add_item"},
                {"type": "button", "text": {"type": "plain_text", "text": "Remove an Item"},
                 "action_id": "kroger_remove_item"},
            ],
        },
    ]
    return f"Kroger cart updated with {item_count} items.", blocks


def dinner_reminder_message(meal: dict) -> tuple[str, list]:
    """7e. Daily dinner reminder."""
    name = meal.get("name", "Unknown")
    prep = meal.get("prep_time_minutes", "?")
    calories = meal.get("calories_per_serving", "?")
    protein = meal.get("protein_g", "?")
    meal_id = meal.get("meal_id", "")

    blocks = [
        {
            "type": "section",
            "text": {
                "type": "mrkdwn",
                "text": f"🍽️ Tonight's dinner: *{name}*\n"
                        f"⏱️ Prep time: {prep} min | 🔥 {calories} cal | 💪 {protein}g protein",
            },
        },
        {
            "type": "actions",
            "elements": [
                {"type": "button", "text": {"type": "plain_text", "text": "Show Recipe"},
                 "action_id": "show_recipe", "value": meal_id},
                {"type": "button", "text": {"type": "plain_text", "text": "Already Ate"},
                 "action_id": "mark_cooked", "value": meal_id, "style": "primary"},
                {"type": "button", "text": {"type": "plain_text", "text": "Changed Plans"},
                 "action_id": "skip_dinner", "value": meal_id},
            ],
        },
    ]
    return f"Tonight's dinner: {name}", blocks


def replan_confirmation_message(changes: list[dict], nutrition_summary: dict) -> tuple[str, list]:
    """7h. Replan confirmation."""
    change_lines = []
    for change in changes:
        old = change.get("old_meal_name", "—")
        new = change.get("new_meal_name", "—")
        cal = change.get("calories", "?")
        prot = change.get("protein_g", "?")
        prep = change.get("prep_time_minutes", "?")
        day = change.get("day", "").capitalize()
        slot = change.get("slot", "")
        change_lines.append(
            f"• *{day} {slot}:* ~~{old}~~ → *{new}* ({cal} cal, {prot}g protein, {prep} min)"
        )

    avg_cal = nutrition_summary.get("estimated_daily_avg_calories", 2100)
    avg_prot = nutrition_summary.get("estimated_daily_avg_protein", 140)

    blocks = [
        {
            "type": "section",
            "text": {
                "type": "mrkdwn",
                "text": "↺ *Remy updated your meal plan*\n\n"
                        "*Changed slots:*\n" + "\n".join(change_lines),
            },
        },
        {
            "type": "section",
            "text": {
                "type": "mrkdwn",
                "text": f"📊 Week nutrition on track: ~{avg_cal} cal/day avg | ~{avg_prot}g protein/day avg",
            },
        },
        {
            "type": "actions",
            "elements": [
                {"type": "button", "text": {"type": "plain_text", "text": "Looks Good"},
                 "action_id": "replan_confirm", "style": "primary"},
                {"type": "button", "text": {"type": "plain_text", "text": "Replan Again"},
                 "action_id": "replan_again"},
                {"type": "button", "text": {"type": "plain_text", "text": "View Full Week"},
                 "action_id": "view_full_plan"},
            ],
        },
    ]
    return "Remy updated your meal plan.", blocks


def meal_rating_prompt(meal_id: str, meal_name: str) -> tuple[str, list]:
    """Post-meal rating prompt."""
    stars = ["⭐", "⭐⭐", "⭐⭐⭐", "⭐⭐⭐⭐", "⭐⭐⭐⭐⭐"]
    elements = []
    for i, star in enumerate(stars, 1):
        elements.append({
            "type": "button",
            "text": {"type": "plain_text", "text": star},
            "action_id": f"rate_meal_{i}",
            "value": json.dumps({"meal_id": meal_id, "rating": i}),
        })

    blocks = [
        {
            "type": "section",
            "text": {
                "type": "mrkdwn",
                "text": f"How was *{meal_name}* last night?",
            },
        },
        {"type": "actions", "elements": elements},
    ]
    return f"How was {meal_name}?", blocks


# ── Slack Command Handlers ─────────────────────────────────────────────────

async def handle_plan_command(text: str, user_id: str, response_url: str):
    """Show this week's meal plan."""
    from datetime import date
    from app.db.client import get_db

    today = date.today()
    week_num = today.isocalendar()[1]
    year = today.year
    week_id = f"{year}-W{week_num:02d}"

    db = get_db()
    plan = await db.get_meal_plan(week_id)
    if not plan:
        await send_response_url(response_url, f"No meal plan found for {week_id}. Generate one first!")
        return

    text_out, blocks = weekly_plan_message(plan, 0)
    await send_response_url(response_url, text_out, blocks)


async def handle_dinner_command(text: str, user_id: str, response_url: str):
    """What's for dinner tonight."""
    from datetime import date
    from app.db.client import get_db

    today = date.today()
    week_num = today.isocalendar()[1]
    year = today.year
    week_id = f"{year}-W{week_num:02d}"
    day_name = today.strftime("%A").lower()

    db = get_db()
    slot = await db.get_meal_plan_slot(week_id, day_name, "dinner")
    if not slot:
        await send_response_url(response_url, "No dinner planned for tonight.")
        return

    meal_id = slot.get("meal_id")
    meal = await db.get_meal(meal_id) if meal_id else None
    if meal:
        text_out, blocks = dinner_reminder_message(meal)
        await send_response_url(response_url, text_out, blocks)
    else:
        await send_response_url(response_url, f"Tonight: {slot.get('meal_name', 'Unknown')}")


async def handle_inventory_command(text: str, user_id: str, response_url: str):
    """Show inventory summary or add item."""
    from app.db.client import get_db
    db = get_db()

    if text.startswith("add "):
        # Parse: add [item] [qty] [unit]
        parts = text[4:].split()
        if len(parts) >= 3:
            name = parts[0]
            try:
                qty = float(parts[1])
                unit = parts[2]
                import uuid
                item_id = str(uuid.uuid4())
                await db.save_inventory_item(item_id, {
                    "ingredient_id": item_id, "name": name,
                    "quantity": qty, "unit": unit,
                })
                await send_response_url(response_url, f"✅ Added {qty} {unit} of {name} to inventory.")
            except ValueError:
                await send_response_url(response_url, "Usage: /inventory add [item] [qty] [unit]")
        else:
            await send_response_url(response_url, "Usage: /inventory add [item] [qty] [unit]")
        return

    items = await db.list_inventory()
    if not items:
        await send_response_url(response_url, "Inventory is empty.")
        return

    lines = [f"• {i.get('name', '?')}: {i.get('quantity', 0)} {i.get('unit', '')}" for i in items[:20]]
    text_out = f"📦 *Inventory ({len(items)} items):*\n" + "\n".join(lines)
    if len(items) > 20:
        text_out += f"\n_...and {len(items) - 20} more_"
    await send_response_url(response_url, text_out)


async def handle_replan_command(text: str, user_id: str, response_url: str):
    """Handle /replan command."""
    from datetime import date
    today = date.today()
    week_num = today.isocalendar()[1]
    week_id = f"{today.year}-W{week_num:02d}"

    if text.lower() == "tonight":
        scope = "single"
        day = today.strftime("%A").lower()
        slot = "dinner"
    elif text.lower() == "week":
        scope = "remainder"
        day = None
        slot = None
    else:
        # /replan tuesday
        scope = "day"
        day = text.lower().strip()
        slot = None

    from app.services.planner import replan_meals
    await replan_meals(week_id=week_id, scope=scope, day=day, meal_slot=slot)
    await send_response_url(response_url, "↺ Replanning in progress. I'll DM you when done!")


async def handle_swap_command(text: str, user_id: str, response_url: str):
    """Handle /swap [day] [slot]."""
    from datetime import date
    today = date.today()
    week_num = today.isocalendar()[1]
    week_id = f"{today.year}-W{week_num:02d}"

    parts = text.lower().split()
    if len(parts) >= 2:
        day = parts[0]
        slot = parts[1]
    else:
        await send_response_url(response_url, "Usage: /swap [day] [dinner|lunch|breakfast]")
        return

    from app.services.planner import replan_meals
    await replan_meals(week_id=week_id, scope="single", day=day, meal_slot=slot)
    await send_response_url(response_url, f"↺ Swapping {day} {slot}. I'll DM you with the new meal!")


async def handle_log_weight_command(text: str, user_id: str, response_url: str):
    """Handle /log-weight [lbs]."""
    from datetime import date
    from app.db.client import get_db

    try:
        weight = float(text.strip())
    except ValueError:
        await send_response_url(response_url, "Usage: /log-weight 174.5")
        return

    db = get_db()
    today = date.today().isoformat()
    await db.save_weight_entry(today, {
        "weight_lbs": weight,
        "date": today,
        "source": "slack",
    })
    await send_response_url(response_url, f"⚖️ Logged weight: {weight} lbs for {today}")


async def handle_recipe_command(text: str, user_id: str, response_url: str):
    """Show recipe for a meal."""
    from app.db.client import get_db
    db = get_db()

    # Simple name search
    meals = await db.list_meals(limit=100)
    name_lower = text.lower()
    matches = [m for m in meals if name_lower in m.get("name", "").lower()]

    if not matches:
        await send_response_url(response_url, f"No meal found matching '{text}'")
        return

    meal = matches[0]
    name = meal.get("name", "Unknown")
    steps = meal.get("recipe_steps", [])
    ingredients = meal.get("ingredients", [])

    ing_text = "\n".join([
        f"• {i.get('quantity', '')} {i.get('unit', '')} {i.get('name', '')}"
        for i in ingredients
    ])
    steps_text = "\n".join([f"{i+1}. {s}" for i, s in enumerate(steps)])

    text_out = f"📋 *Recipe: {name}*\n\n*Ingredients:*\n{ing_text}\n\n*Steps:*\n{steps_text}"
    await send_response_url(response_url, text_out)


async def handle_event(payload: dict):
    """Handle Slack event subscriptions."""
    event = payload.get("event", {})
    event_type = event.get("type")
    logger.info(f"Slack event: {event_type}")
    # Add event handling as needed


async def handle_interactive_action(payload: dict):
    """Route Slack interactive actions."""
    actions = payload.get("actions", [])
    for action in actions:
        action_id = action.get("action_id", "")
        value = action.get("value", "")
        response_url = payload.get("response_url", "")

        if action_id.startswith("rate_meal_"):
            rating = int(action_id.split("_")[-1])
            data = json.loads(value) if value else {}
            from app.db.client import get_db
            from datetime import date
            db = get_db()
            await db.save_meal_rating(data["meal_id"], date.today().isoformat(),
                                      {"rating": rating, "meal_id": data["meal_id"]})
            await send_response_url(response_url, f"Thanks! Rated {'⭐' * rating}")

        elif action_id == "mark_cooked":
            from app.db.client import get_db
            from datetime import date
            db = get_db()
            # TODO: Mark meal as cooked in today's plan slot
            await send_response_url(response_url, "✅ Marked as cooked!")

        elif action_id == "skip_dinner":
            await send_response_url(response_url, "Dinner skipped. I'll note that.")

        elif action_id in ("approve_plan", "replan_confirm", "hellofresh_confirm"):
            await send_response_url(response_url, "👍 Got it!")

        elif action_id == "replan_again":
            await send_response_url(response_url, "Sure! Use /replan to specify scope.")

        elif action_id == "swap_meal_prompt":
            await send_response_url(response_url, "Use /swap [day] [dinner|lunch|breakfast] to swap a meal.")
