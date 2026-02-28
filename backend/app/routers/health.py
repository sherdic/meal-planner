"""
Health router — User health goals, weight logs, Garmin integration.
"""
from datetime import date, datetime
from typing import Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from app.db.client import get_db

router = APIRouter()


class HealthGoals(BaseModel):
    current_weight_lbs: float = 175.0
    goal_weight_lbs: float = 165.0
    daily_calorie_target: int = 2100
    calorie_deficit_target: int = 500   # cal/day deficit
    protein_min_g: float = 127.0
    protein_max_g: float = 175.0
    carb_pct: int = 40
    fat_pct: int = 30
    tdee: int = 2600


class WeightEntry(BaseModel):
    weight_lbs: float
    date: Optional[str] = None  # ISO date; defaults to today
    source: str = "manual"  # manual | garmin
    notes: Optional[str] = None


class GarminCredentials(BaseModel):
    email: str
    password: str


@router.get("/goals")
async def get_health_goals():
    db = get_db()
    goals = await db.get_health_goals()
    if not goals:
        # Return Scott's default goals
        return HealthGoals().model_dump()
    return goals


@router.put("/goals")
async def update_health_goals(goals: HealthGoals):
    db = get_db()
    await db.save_health_goals(goals.model_dump())
    return goals


@router.post("/weight")
async def log_weight(entry: WeightEntry):
    db = get_db()
    entry_date = entry.date or date.today().isoformat()
    data = entry.model_dump()
    data["date"] = entry_date
    data["logged_at"] = datetime.utcnow().isoformat()
    await db.save_weight_entry(entry_date, data)
    return {"date": entry_date, **data}


@router.get("/weight")
async def get_weight_history(days: int = 30):
    db = get_db()
    entries = await db.get_weight_history(days=days)
    return {"entries": entries}


@router.get("/garmin/status")
async def get_garmin_status():
    db = get_db()
    status = await db.get_garmin_status()
    return status or {"connected": False, "last_sync": None}


@router.post("/garmin/credentials")
async def save_garmin_credentials(creds: GarminCredentials):
    """Store Garmin credentials in Secrets Manager."""
    import json
    import boto3
    from app.config import get_settings

    settings = get_settings()
    client = boto3.client("secretsmanager", region_name=settings.aws_region)
    current = json.loads(client.get_secret_value(SecretId="remy/garmin")["SecretString"])
    current["email"] = creds.email
    current["password"] = creds.password
    client.update_secret(SecretId="remy/garmin", SecretString=json.dumps(current))
    return {"message": "Garmin credentials saved."}


@router.post("/garmin/sync")
async def trigger_garmin_sync():
    """Manually trigger a Garmin sync."""
    import boto3
    from app.config import get_settings

    settings = get_settings()
    client = boto3.client("lambda", region_name=settings.aws_region)
    client.invoke(
        FunctionName="remy-garmin-sync",
        InvocationType="Event",  # Async
        Payload=b"{}",
    )
    return {"message": "Garmin sync triggered."}


@router.get("/garmin/{sync_date}")
async def get_garmin_day(sync_date: str):
    db = get_db()
    data = await db.get_garmin_summary(sync_date)
    if not data:
        raise HTTPException(status_code=404, detail="No Garmin data for this date")
    return data
