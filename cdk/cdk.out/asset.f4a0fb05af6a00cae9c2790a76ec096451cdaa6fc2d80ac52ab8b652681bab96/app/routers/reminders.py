"""
Reminders router — Configurable EventBridge-backed Slack reminder management.
"""
from typing import Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from app.db.client import get_db

router = APIRouter()


class ReminderConfig(BaseModel):
    name: str
    message: str
    cron_expression: str   # EventBridge cron format: cron(min hr day mon dow yr)
    timezone: str = "America/New_York"
    enabled: bool = True
    slack_blocks: Optional[list[dict]] = None  # Optional Block Kit blocks


@router.get("/")
async def list_reminders():
    db = get_db()
    reminders = await db.list_reminders()
    return {"reminders": reminders}


@router.get("/{name}")
async def get_reminder(name: str):
    db = get_db()
    reminder = await db.get_reminder(name)
    if not reminder:
        raise HTTPException(status_code=404, detail="Reminder not found")
    return reminder


@router.post("/")
async def create_reminder(reminder: ReminderConfig):
    db = get_db()
    data = reminder.model_dump()
    await db.save_reminder(reminder.name, data)
    # Create/update EventBridge schedule
    await _sync_eventbridge_schedule(reminder)
    return data


@router.put("/{name}")
async def update_reminder(name: str, reminder: ReminderConfig):
    db = get_db()
    existing = await db.get_reminder(name)
    if not existing:
        raise HTTPException(status_code=404, detail="Reminder not found")
    data = reminder.model_dump()
    await db.save_reminder(name, data)
    await _sync_eventbridge_schedule(reminder)
    return data


@router.patch("/{name}/toggle")
async def toggle_reminder(name: str):
    db = get_db()
    reminder = await db.get_reminder(name)
    if not reminder:
        raise HTTPException(status_code=404, detail="Reminder not found")
    reminder["enabled"] = not reminder.get("enabled", True)
    await db.save_reminder(name, reminder)
    await _sync_eventbridge_schedule_from_dict(reminder)
    return {"name": name, "enabled": reminder["enabled"]}


@router.delete("/{name}")
async def delete_reminder(name: str):
    db = get_db()
    await db.delete_reminder(name)
    await _delete_eventbridge_schedule(name)
    return {"deleted": name}


async def _sync_eventbridge_schedule(reminder: ReminderConfig):
    """Create or update an EventBridge Scheduler for this reminder."""
    import boto3
    import json
    from app.config import get_settings

    settings = get_settings()
    client = boto3.client("scheduler", region_name=settings.aws_region)
    schedule_name = f"remy-reminder-{reminder.name.lower().replace(' ', '-')}"

    target_arn = f"arn:aws:lambda:{settings.aws_region}:{_get_account_id()}:function:remy-reminder-sender"
    role_arn = f"arn:aws:iam::{_get_account_id()}:role/remy-scheduler-role"

    payload = {
        "reminder_name": reminder.name,
        "message": reminder.message,
        "slack_blocks": reminder.slack_blocks,
    }

    try:
        client.update_schedule(
            Name=schedule_name,
            ScheduleExpression=reminder.cron_expression,
            ScheduleExpressionTimezone=reminder.timezone,
            State="ENABLED" if reminder.enabled else "DISABLED",
            FlexibleTimeWindow={"Mode": "OFF"},
            Target={
                "Arn": target_arn,
                "RoleArn": role_arn,
                "Input": json.dumps(payload),
            },
        )
    except client.exceptions.ResourceNotFoundException:
        client.create_schedule(
            Name=schedule_name,
            ScheduleExpression=reminder.cron_expression,
            ScheduleExpressionTimezone=reminder.timezone,
            State="ENABLED" if reminder.enabled else "DISABLED",
            FlexibleTimeWindow={"Mode": "OFF"},
            Target={
                "Arn": target_arn,
                "RoleArn": role_arn,
                "Input": json.dumps(payload),
            },
        )


async def _sync_eventbridge_schedule_from_dict(reminder_dict: dict):
    """Sync EventBridge from a dict representation."""
    config = ReminderConfig(**reminder_dict)
    await _sync_eventbridge_schedule(config)


async def _delete_eventbridge_schedule(name: str):
    """Delete an EventBridge schedule for a reminder."""
    import boto3
    from app.config import get_settings

    settings = get_settings()
    client = boto3.client("scheduler", region_name=settings.aws_region)
    schedule_name = f"remy-reminder-{name.lower().replace(' ', '-')}"
    try:
        client.delete_schedule(Name=schedule_name)
    except Exception:
        pass  # If it doesn't exist, that's fine


def _get_account_id() -> str:
    import boto3
    return boto3.client("sts").get_caller_identity()["Account"]
