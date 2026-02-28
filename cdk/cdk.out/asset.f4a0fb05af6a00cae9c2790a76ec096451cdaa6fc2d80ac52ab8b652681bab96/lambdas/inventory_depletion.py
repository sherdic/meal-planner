"""
Inventory Depletion Lambda Handler
Triggered by EventBridge daily at 11:00 PM ET.
"""
import json
import logging

logger = logging.getLogger(__name__)


def handler(event: dict, context) -> dict:
    import asyncio
    logger.info("Inventory depletion triggered")
    result = asyncio.get_event_loop().run_until_complete(_deplete())
    return result


async def _deplete() -> dict:
    from app.services.inventory import deplete_prior_day_meals
    try:
        await deplete_prior_day_meals()
        return {"statusCode": 200, "body": json.dumps({"status": "complete"})}
    except Exception as e:
        logger.error(f"Inventory depletion failed: {e}")
        return {"statusCode": 500, "body": json.dumps({"error": str(e)})}
