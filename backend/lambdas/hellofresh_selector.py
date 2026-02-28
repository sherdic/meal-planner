"""
HelloFresh Selector Lambda Handler
Triggered by EventBridge every Wednesday at 7:00 PM ET (1hr after planner).
"""
import json
import logging
from datetime import date

logger = logging.getLogger(__name__)


def handler(event: dict, context) -> dict:
    import asyncio
    logger.info("HelloFresh selector triggered")

    today = date.today()
    year, week, _ = today.isocalendar()
    week_id = f"{year}-W{week:02d}"

    result = asyncio.get_event_loop().run_until_complete(
        _run_hellofresh_selector(week_id)
    )
    return result


async def _run_hellofresh_selector(week_id: str) -> dict:
    from app.services.hellofresh import scrape_and_select_meals
    try:
        meals = await scrape_and_select_meals(week_id)
        logger.info(f"HelloFresh: selected {len(meals)} meals")
        return {"statusCode": 200, "body": json.dumps({"selected": len(meals)})}
    except Exception as e:
        logger.error(f"HelloFresh selector failed: {e}")
        return {"statusCode": 500, "body": json.dumps({"error": str(e)})}
