"""
Garmin Sync Lambda Handler
Triggered by EventBridge daily at 6:00 AM ET.
"""
import json
import logging
from datetime import date, datetime, timedelta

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

        # Store activity summary in DynamoDB
        await db.save_garmin_summary(summary["date"], summary)

        # If weight was synced, save to weight history too
        weight_kg = summary.get("weight_kg")
        if weight_kg:
            weight_lbs = round(weight_kg * 2.20462, 1)
            await db.save_weight_entry(summary["date"], {
                "weight_lbs": weight_lbs,
                "weight_kg": weight_kg,
                "date": summary["date"],
                "source": "garmin",
                "logged_at": datetime.utcnow().isoformat(),
            })
            logger.info(f"Saved Garmin weight: {weight_lbs} lbs for {summary['date']}")

        # Update calorie target if significant burn
        goals = await db.get_health_goals() or {}
        base_target = goals.get("daily_calorie_target", 2100)
        active_cal = summary.get("active_calories", 0)

        if active_cal > 300:
            adjustment = (active_cal - 300) * 0.5
            adjusted = round(base_target + adjustment)
            if adjustment > 200:
                await send_message(
                    f"\U0001f525 You burned extra calories yesterday ({active_cal} active cal)! "
                    f"Your calorie target for today is adjusted to *{adjusted} cal*."
                )

        logger.info(f"Garmin sync complete for {summary['date']}")
        return {"statusCode": 200, "body": json.dumps(summary)}

    except Exception as e:
        logger.error(f"Garmin sync failed: {e}")
        try:
            from app.services.slack_client import send_message
            await send_message(f"\u26a0\ufe0f Garmin sync failed: {str(e)[:200]}")
        except Exception:
            pass
        return {"statusCode": 500, "body": json.dumps({"error": str(e)})}
