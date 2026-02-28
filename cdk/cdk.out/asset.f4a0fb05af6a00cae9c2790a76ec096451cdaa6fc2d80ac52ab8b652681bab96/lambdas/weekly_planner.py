"""
Weekly Planner Lambda Handler
Triggered by EventBridge every Wednesday at 6:00 PM ET.
"""
import json
import logging
from datetime import date

logger = logging.getLogger(__name__)


def handler(event: dict, context) -> dict:
    """Generate the weekly meal plan."""
    import asyncio

    logger.info(f"Weekly planner triggered: {json.dumps(event)}")

    # Determine current week ID
    today = date.today()
    year, week, _ = today.isocalendar()
    week_id = f"{year}-W{week:02d}"

    # Run async function
    result = asyncio.get_event_loop().run_until_complete(
        _run_planner(week_id)
    )
    return result


async def _run_planner(week_id: str) -> dict:
    from app.services.planner import generate_meal_plan
    try:
        plan = await generate_meal_plan(week_id)
        logger.info(f"Meal plan generated for {week_id}")
        return {"statusCode": 200, "body": json.dumps({"week_id": week_id, "status": "complete"})}
    except Exception as e:
        logger.error(f"Meal planning failed: {e}")
        try:
            from app.services.slack_client import send_message
            await send_message(f"⚠️ Weekly meal planning failed: {str(e)[:200]}")
        except Exception:
            pass
        return {"statusCode": 500, "body": json.dumps({"error": str(e)})}
