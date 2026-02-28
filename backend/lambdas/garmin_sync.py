"""
Garmin Sync Lambda Handler
Triggered by EventBridge daily at 6:00 AM ET.
"""
import json
import logging
from datetime import date, timedelta

logger = logging.getLogger(__name__)


def handler(event: dict, context) -> dict:
    import asyncio
    logger.info("Garmin sync triggered")
    result = asyncio.get_event_loop().run_until_complete(_sync())
    return result


async def _sync() -> dict:
    from app.services.garmin import sync_daily_activity
    from app.db.client import get_db
    from app.services.slack_client import send_message

    db = get_db()
    yesterday = date.today() - timedelta(days=1)

    try:
        summary = await sync_daily_activity(yesterday)

        # Store in DynamoDB
        await db.save_garmin_summary(summary["date"], summary)

        # Update calorie target if significant burn
        goals = await db.get_health_goals() or {}
        base_target = goals.get("daily_calorie_target", 2100)
        active_cal = summary.get("active_calories", 0)

        if active_cal > 300:
            adjustment = (active_cal - 300) * 0.5
            adjusted = round(base_target + adjustment)
            if adjustment > 200:
                await send_message(
                    f"🔥 You burned extra calories yesterday ({active_cal} active cal)! "
                    f"Your calorie target for today is adjusted to *{adjusted} cal*."
                )

        logger.info(f"Garmin sync complete for {summary['date']}")
        return {"statusCode": 200, "body": json.dumps(summary)}

    except Exception as e:
        logger.error(f"Garmin sync failed: {e}")
        try:
            from app.services.slack_client import send_message
            await send_message(f"⚠️ Garmin sync failed: {str(e)[:200]}")
        except Exception:
            pass
        return {"statusCode": 500, "body": json.dumps({"error": str(e)})}
