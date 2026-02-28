"""
Reminder Sender Lambda Handler
Triggered by dynamically-created EventBridge Scheduler schedules.
Each reminder has its own schedule that invokes this function with
a payload containing the reminder config.
"""
import json
import logging

logger = logging.getLogger(__name__)


def handler(event: dict, context) -> dict:
    import asyncio
    logger.info(f"Reminder triggered: {json.dumps(event)}")
    result = asyncio.get_event_loop().run_until_complete(_send_reminder(event))
    return result


async def _send_reminder(event: dict) -> dict:
    from app.services.slack_client import send_message

    reminder_name = event.get("reminder_name", "Unknown")
    message = event.get("message", "Reminder from Remy")
    slack_blocks = event.get("slack_blocks")

    try:
        await send_message(message, slack_blocks)
        logger.info(f"Reminder sent: {reminder_name}")
        return {"statusCode": 200, "body": json.dumps({"sent": reminder_name})}
    except Exception as e:
        logger.error(f"Reminder send failed: {e}")
        return {"statusCode": 500, "body": json.dumps({"error": str(e)})}
