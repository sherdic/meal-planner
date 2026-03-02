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
    # Record credentials saved flag in DynamoDB so the UI can show connected state
    db = get_db()
    await db.save_garmin_creds_flag()
    return {"message": "Garmin credentials saved.", "credentials_saved": True}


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


@router.post("/nutrition-summary")
async def send_nutrition_summary():
    """Compute this week's nutrition totals and send a Slack summary."""
    from datetime import date
    from app.db.client import get_db
    from app.services.slack_client import send_message

    db = get_db()
    today = date.today()
    year, week, _ = today.isocalendar()
    week_id = f"{year}-W{week:02d}"

    plan = await db.get_meal_plan(week_id)
    goals = await db.get_health_goals() or {}
    cal_target = goals.get("daily_calorie_target", 2100)
    protein_min = goals.get("protein_min_g", 127)

    DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
    SLOTS = ["breakfast", "lunch", "dinner"]

    day_totals = []
    week_cal = 0
    week_prot = 0
    days_tracked = 0

    for day in DAYS:
        day_meals = plan.get("days", {}).get(day, {}) if plan else {}
        cal = prot = 0
        has_data = False
        for slot in SLOTS:
            meal = day_meals.get(slot)
            if meal and not meal.get("is_skipped"):
                cal += meal.get("calories", 0) or 0
                prot += meal.get("protein_g", 0) or 0
                has_data = True
        if has_data:
            day_totals.append((day[:3].title(), cal, prot))
            week_cal += cal
            week_prot += prot
            days_tracked += 1

    if not day_totals:
        await send_message(f"📊 No meal data found for week {week_id}. Generate a plan first!")
        return {"sent": False, "reason": "no data"}

    avg_cal = week_cal // days_tracked if days_tracked else 0
    avg_prot = week_prot // days_tracked if days_tracked else 0

    rows = "\n".join(
        f"  {d}: {c} cal / {p}g prot" for d, c, p in day_totals
    )
    cal_status = "✅" if avg_cal <= cal_target + 100 else "⚠️"
    prot_status = "✅" if avg_prot >= protein_min else "⚠️"

    text = (
        f"📊 *Week {week_id} Nutrition Summary*\n\n"
        f"{rows}\n\n"
        f"*Averages:*\n"
        f"  {cal_status} Calories: {avg_cal} / {cal_target} target\n"
        f"  {prot_status} Protein: {avg_prot}g / {protein_min}g min\n"
        f"  Days tracked: {days_tracked}/7"
    )

    await send_message(text)
    return {"sent": True, "week_id": week_id, "days_tracked": days_tracked}
