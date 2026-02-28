"""
HelloFresh Playwright automation service.

Scrapes available meals from HelloFresh, uses Claude Sonnet to select
the best 3 based on nutrition goals and preferences, then automates
the selection on the HelloFresh website.

Fallback: If Playwright fails, sends Slack interactive message for manual selection.
"""
import json
import logging
from typing import Optional

from app.config import get_settings

logger = logging.getLogger(__name__)


async def scrape_and_select_meals(week_id: str) -> list[dict]:
    """
    Main entry point: scrape HelloFresh, select 3 meals, confirm order.
    Returns list of selected meal dicts.
    """
    try:
        available_meals = await _scrape_available_meals()
        selected = await _select_meals_with_claude(available_meals, week_id)
        await _automate_selection(selected)
        await _store_selected_meals(selected, week_id)
        await _send_confirmation(selected)
        return selected
    except Exception as e:
        logger.error(f"HelloFresh automation failed: {e}")
        await _send_manual_fallback(week_id, str(e))
        return []


async def _scrape_available_meals() -> list[dict]:
    """Use Playwright to scrape available HelloFresh meals."""
    from playwright.async_api import async_playwright

    settings = get_settings()
    creds = settings.hellofresh_credentials
    cookies = settings.hellofresh_session_cookies

    async with async_playwright() as p:
        browser = await p.chromium.launch(
            headless=True,
            args=["--no-sandbox", "--disable-dev-shm-usage"],  # Required for Lambda
        )
        context = await browser.new_context(
            user_agent="Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36",
        )

        # Restore session cookies if available
        if cookies:
            await context.add_cookies([
                {"name": k, "value": v, "domain": ".hellofresh.com", "path": "/"}
                for k, v in cookies.items()
            ])

        page = await context.new_page()

        # Navigate to deliveries page
        await page.goto("https://www.hellofresh.com/my-account/deliveries")
        await page.wait_for_load_state("networkidle")

        # Check if logged in
        if "login" in page.url:
            await _login_hellofresh(page, creds)
            # Save session cookies
            new_cookies = await context.cookies()
            _save_hellofresh_cookies({c["name"]: c["value"] for c in new_cookies})

        # Find upcoming delivery and scrape meals
        meals = await _extract_available_meals(page)
        await browser.close()

    return meals


async def _login_hellofresh(page, creds: dict):
    """Log in to HelloFresh with email/password."""
    await page.goto("https://www.hellofresh.com/login")
    await page.wait_for_load_state("networkidle")
    await page.fill('[name="email"]', creds.get("email", ""))
    await page.fill('[name="password"]', creds.get("password", ""))
    await page.click('[type="submit"]')
    await page.wait_for_load_state("networkidle")


async def _extract_available_meals(page) -> list[dict]:
    """Extract meal info from the HelloFresh deliveries page."""
    meals = []

    # Wait for meal cards to load
    await page.wait_for_selector('[data-test-id="recipe-card"]', timeout=10000)
    meal_cards = await page.query_selector_all('[data-test-id="recipe-card"]')

    for card in meal_cards:
        try:
            name = await card.query_selector('[data-test-id="recipe-card-name"]')
            name_text = await name.inner_text() if name else "Unknown"

            cal_el = await card.query_selector('[data-test-id="recipe-card-calories"]')
            cal_text = await cal_el.inner_text() if cal_el else "0"

            prep_el = await card.query_selector('[data-test-id="recipe-card-prep-time"]')
            prep_text = await prep_el.inner_text() if prep_el else "30"

            # Extract numeric values
            cal = int("".join(filter(str.isdigit, cal_text)) or "0")
            prep = int("".join(filter(str.isdigit, prep_text)) or "30")

            # Try to get meal ID from card href or data attribute
            link = await card.query_selector("a")
            href = await link.get_attribute("href") if link else ""
            hf_id = href.split("/")[-1] if href else name_text.lower().replace(" ", "-")

            meals.append({
                "hf_id": hf_id,
                "name": name_text,
                "calories_per_serving": cal,
                "prep_time_minutes": prep,
                "source": "hellofresh",
            })
        except Exception as e:
            logger.warning(f"Failed to parse meal card: {e}")
            continue

    return meals


async def _select_meals_with_claude(available: list[dict], week_id: str) -> list[dict]:
    """Use Claude Sonnet to select 3 meals from available options."""
    from app.services.claude_client import call_sonnet_json
    from app.db.client import get_db

    db = get_db()
    ratings = await db.list_meal_ratings(source="hellofresh", limit=50)
    prefs = await db.get_user_preferences() or {}
    goals = await db.get_health_goals() or {}

    # Get recent HelloFresh meal history (last 6 weeks)
    recent_hf = []
    from datetime import date, timedelta
    for i in range(6):
        check_date = date.today() - timedelta(weeks=i)
        wk = f"{check_date.year}-W{check_date.isocalendar()[1]:02d}"
        plan = await db.get_meal_plan(wk)
        if plan:
            for d, meals in plan.get("days", {}).items():
                for slot, meal in meals.items():
                    if meal.get("source") == "hellofresh":
                        recent_hf.append(meal.get("meal_name", ""))

    prompt = f"""
You are Remy. Select the best 3 HelloFresh meals from the available options for this week.

## Available Meals
{json.dumps(available, indent=2)}

## Selection Criteria (in priority order)
1. Protein: prefer >30g per serving
2. Prep time: prefer <40 minutes
3. Cuisine diversity: aim for 3 different cuisines
4. Rating history: avoid meals rated 1-2 stars
5. Variety: avoid repeating meals from last 6 weeks

## Rating History
{json.dumps([{
    'meal_id': r.get('meal_id'), 'rating': r.get('rating')
} for r in ratings[:20]], indent=2)}

## Recent HelloFresh Meals (last 6 weeks — avoid repeating)
{recent_hf}

## User Preferences
{json.dumps(prefs, indent=2)}
- Protein goal: {goals.get('protein_min_g', 127)}-{goals.get('protein_max_g', 175)}g/day

Return JSON array of exactly 3 selected meals (use the same meal objects from available list):
{{"selected": [meal1, meal2, meal3]}}
"""

    result = await call_sonnet_json(prompt)
    return result.get("selected", available[:3])


async def _automate_selection(meals: list[dict]):
    """Click to select the 3 chosen meals on HelloFresh."""
    logger.info(f"Automating HelloFresh selection for: {[m.get('name') for m in meals]}")
    # In production: re-open browser and click selection buttons
    # For Phase 1, log selection only
    pass


async def _store_selected_meals(meals: list[dict], week_id: str):
    """Store selected HF meals in DynamoDB."""
    from app.db.client import get_db
    db = get_db()

    for meal in meals:
        hf_id = meal.get("hf_id", meal.get("name", "").lower().replace(" ", "-"))
        await db.save_hellofresh_meal(hf_id, {**meal, "week_id": week_id, "selected": True})


async def _send_confirmation(meals: list[dict]):
    """Send HelloFresh selection confirmation via Slack."""
    from app.services.slack_client import send_message, hellofresh_confirmation_message
    text, blocks = hellofresh_confirmation_message(meals)
    await send_message(text, blocks)


async def _send_manual_fallback(week_id: str, error: str):
    """Send Slack message asking Scott to manually select HelloFresh meals."""
    from app.services.slack_client import send_message
    await send_message(
        f"⚠️ HelloFresh automation encountered an issue: {error[:100]}...\n"
        "Please manually select your 3 HelloFresh meals for this week:\n"
        "https://www.hellofresh.com/my-account/deliveries"
    )


def _save_hellofresh_cookies(cookies: dict):
    """Update session_cookies key in the remy/hellofresh JSON secret."""
    import json, boto3
    from app.config import get_settings
    settings = get_settings()
    client = boto3.client("secretsmanager", region_name=settings.aws_region)
    try:
        current = json.loads(client.get_secret_value(SecretId="remy/hellofresh")["SecretString"])
        current["session_cookies"] = cookies
        client.update_secret(SecretId="remy/hellofresh", SecretString=json.dumps(current))
    except Exception as e:
        logger.warning(f"Could not save HelloFresh cookies: {e}")
