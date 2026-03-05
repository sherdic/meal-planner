"""
DynamoDB single-table access layer for Remy.

Entity PK/SK patterns:
  User profile        : PK=USER#scott            SK=PROFILE
  Health goals        : PK=USER#scott            SK=GOALS
  User preferences    : PK=USER#scott            SK=PREFERENCES
  Week schedule       : PK=SCHEDULE#{week_id}    SK=USER#scott
  Default schedule    : PK=USER#scott            SK=DEFAULT_SCHEDULE
  Meal plan entry     : PK=MEALPLAN#{week_id}    SK=DAY#{day}#MEAL#{slot}
  Meal definition     : PK=MEAL#{uuid}           SK=META
  Meal rating         : PK=MEAL#{uuid}           SK=RATING#{date}
  Ingredient/Inventory: PK=INVENTORY#{id}        SK=USER#scott
  Pantry staple       : PK=PANTRY#{id}           SK=ALWAYS_STOCK
  HelloFresh meal     : PK=HF#{hf_id}            SK=META
  Garmin sync         : PK=GARMIN#{date}         SK=SUMMARY
  Weight log          : PK=WEIGHT#{date}         SK=USER#scott
  Treat rotation      : PK=TREAT#{week}          SK=USER#scott
  Reminder config     : PK=REMINDER#{name}       SK=USER#scott
  Breakfast option    : PK=BREAKFAST#{uuid}      SK=WEEKDAY | WEEKEND
  Replan status       : PK=REPLAN#{week_id}      SK=STATUS
  Food log entry      : PK=FOODLOG#{date}        SK=ENTRY#{uuid}
"""
import os
from datetime import datetime, date, timedelta
from decimal import Decimal
from functools import lru_cache
from typing import Any, Optional

import boto3
from boto3.dynamodb.conditions import Key, Attr
from botocore.exceptions import ClientError

TABLE_NAME = os.environ.get("DYNAMODB_TABLE_NAME", "remy-main")
REGION = os.environ.get("AWS_REGION_NAME", "us-east-1")
USER_ID = "scott"


def _deserialize(item: dict) -> dict:
    """Convert DynamoDB Decimal types to float/int for JSON serialization."""
    if not item:
        return item
    result = {}
    for k, v in item.items():
        if isinstance(v, Decimal):
            result[k] = float(v) if v % 1 else int(v)
        elif isinstance(v, dict):
            result[k] = _deserialize(v)
        elif isinstance(v, list):
            result[k] = [_deserialize(i) if isinstance(i, dict) else i for i in v]
        else:
            result[k] = v
    return result


def _serialize_floats(obj: Any) -> Any:
    """Convert Python floats to Decimal for DynamoDB storage."""
    if isinstance(obj, float):
        return Decimal(str(obj))
    if isinstance(obj, dict):
        return {k: _serialize_floats(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_serialize_floats(i) for i in obj]
    return obj


class DynamoDBClient:
    """Single-table DynamoDB access layer."""

    def __init__(self):
        self._resource = boto3.resource("dynamodb", region_name=REGION)
        self._table = self._resource.Table(TABLE_NAME)

    def _put(self, pk: str, sk: str, item: dict, **extra):
        """Put an item, merging PK/SK with item data."""
        data = {
            "PK": pk,
            "SK": sk,
            "updated_at": datetime.utcnow().isoformat(),
            **{k: v for k, v in item.items() if k not in ("PK", "SK")},
            **extra,
        }
        self._table.put_item(Item=_serialize_floats(data))
        return _deserialize(data)

    def _get(self, pk: str, sk: str) -> Optional[dict]:
        resp = self._table.get_item(Key={"PK": pk, "SK": sk})
        item = resp.get("Item")
        return _deserialize(item) if item else None

    def _delete(self, pk: str, sk: str):
        self._table.delete_item(Key={"PK": pk, "SK": sk})

    def _query(self, pk: str, sk_prefix: Optional[str] = None, **kwargs) -> list[dict]:
        cond = Key("PK").eq(pk)
        if sk_prefix:
            cond = cond & Key("SK").begins_with(sk_prefix)
        resp = self._table.query(KeyConditionExpression=cond, **kwargs)
        return [_deserialize(item) for item in resp.get("Items", [])]

    # ── User Profile ───────────────────────────────────────────────────────

    async def get_user_profile(self) -> Optional[dict]:
        return self._get(f"USER#{USER_ID}", "PROFILE")

    async def save_user_profile(self, data: dict):
        return self._put(f"USER#{USER_ID}", "PROFILE", data)

    # ── Health Goals ───────────────────────────────────────────────────────

    async def get_health_goals(self) -> Optional[dict]:
        return self._get(f"USER#{USER_ID}", "GOALS")

    async def save_health_goals(self, data: dict):
        return self._put(f"USER#{USER_ID}", "GOALS", data)

    # ── User Preferences ───────────────────────────────────────────────────

    async def get_user_preferences(self) -> Optional[dict]:
        return self._get(f"USER#{USER_ID}", "PREFERENCES")

    async def save_user_preferences(self, data: dict):
        return self._put(f"USER#{USER_ID}", "PREFERENCES", data)

    # ── Weekly Schedule ────────────────────────────────────────────────────

    async def get_week_schedule(self, week_id: str) -> Optional[dict]:
        item = self._get(f"SCHEDULE#{week_id}", f"USER#{USER_ID}")
        return item.get("days") if item else None

    async def save_week_schedule(self, week_id: str, days: dict):
        self._put(f"SCHEDULE#{week_id}", f"USER#{USER_ID}", {"days": days})

    async def update_day_in_schedule(self, week_id: str, day: str, day_data: dict):
        schedule = await self.get_week_schedule(week_id) or {}
        schedule[day] = day_data
        await self.save_week_schedule(week_id, schedule)

    async def get_default_schedule(self) -> Optional[dict]:
        item = self._get(f"USER#{USER_ID}", "DEFAULT_SCHEDULE")
        return item.get("days") if item else None

    async def save_default_schedule(self, days: dict):
        self._put(f"USER#{USER_ID}", "DEFAULT_SCHEDULE", {"days": days})

    # ── Meal Plan ──────────────────────────────────────────────────────────

    async def get_meal_plan(self, week_id: str) -> Optional[dict]:
        items = self._query(f"MEALPLAN#{week_id}", sk_prefix="DAY#")
        if not items:
            return None
        plan = {"week_id": week_id, "days": {}}
        for item in items:
            # SK format: DAY#{day}#MEAL#{slot}
            sk_parts = item["SK"].split("#")
            if len(sk_parts) >= 4:
                day = sk_parts[1]
                slot = sk_parts[3]
                if day not in plan["days"]:
                    plan["days"][day] = {}
                plan["days"][day][slot] = item
        return plan

    async def save_meal_plan_slot(self, week_id: str, day: str, slot: str, data: dict):
        self._put(f"MEALPLAN#{week_id}", f"DAY#{day}#MEAL#{slot}", data)

    async def update_meal_slot(self, week_id: str, day: str, slot: str, data: dict):
        """Merge data into existing slot (preserves meal_name, etc. on partial patches)."""
        existing = await self.get_meal_plan_slot(week_id, day, slot) or {}
        merged = {**existing, **data}
        await self.save_meal_plan_slot(week_id, day, slot, merged)

    async def get_meal_plan_slot(self, week_id: str, day: str, slot: str) -> Optional[dict]:
        return self._get(f"MEALPLAN#{week_id}", f"DAY#{day}#MEAL#{slot}")

    # ── Meal Definitions ───────────────────────────────────────────────────

    async def get_meal(self, meal_id: str) -> Optional[dict]:
        return self._get(f"MEAL#{meal_id}", "META")

    async def save_meal(self, meal_id: str, data: dict):
        # GSI1: meal_type#last_used_date for diversity queries
        meal_type = data.get("meal_type", "dinner")
        last_used = data.get("last_used_date", "")
        # GSI2: rating#meal_type for preference queries
        avg_rating = data.get("avg_rating", "0")
        gsi_data = {
            "GSI1PK": f"MEAL_TYPE#{meal_type}",
            "GSI1SK": f"LAST_USED#{last_used}",
            "GSI2PK": f"RATING#{avg_rating}",
            "GSI2SK": f"MEAL_TYPE#{meal_type}",
        }
        self._put(f"MEAL#{meal_id}", "META", {**data, **gsi_data})

    async def delete_meal(self, meal_id: str):
        self._delete(f"MEAL#{meal_id}", "META")

    async def list_meals(
        self,
        meal_type: Optional[str] = None,
        cuisine: Optional[str] = None,
        limit: int = 50,
    ) -> list[dict]:
        if meal_type:
            resp = self._table.query(
                IndexName="GSI1",
                KeyConditionExpression=Key("GSI1PK").eq(f"MEAL_TYPE#{meal_type}"),
                Limit=limit,
            )
            items = [_deserialize(i) for i in resp.get("Items", [])]
        else:
            # Scan with filter — paginate to ensure all meals are returned
            filter_expr = Attr("SK").eq("META") & Attr("PK").begins_with("MEAL#")
            if cuisine:
                filter_expr = filter_expr & Attr("cuisine").eq(cuisine)
            items = []
            scan_kwargs: dict = {"FilterExpression": filter_expr}
            while True:
                resp = self._table.scan(**scan_kwargs)
                items.extend(_deserialize(i) for i in resp.get("Items", []))
                if len(items) >= limit:
                    items = items[:limit]
                    break
                last_key = resp.get("LastEvaluatedKey")
                if not last_key:
                    break
                scan_kwargs["ExclusiveStartKey"] = last_key
        return items

    # ── Meal Ratings ───────────────────────────────────────────────────────

    async def save_meal_rating(self, meal_id: str, rating_date: str, data: dict):
        self._put(f"MEAL#{meal_id}", f"RATING#{rating_date}", data)
        # Update avg_rating on meal definition
        ratings = await self.list_meal_ratings_for_meal(meal_id)
        if ratings:
            avg = sum(r.get("rating", 0) for r in ratings) / len(ratings)
            meal = await self.get_meal(meal_id)
            if meal:
                meal["avg_rating"] = str(round(avg, 1))
                await self.save_meal(meal_id, meal)

    async def list_meal_ratings_for_meal(self, meal_id: str) -> list[dict]:
        return self._query(f"MEAL#{meal_id}", sk_prefix="RATING#")

    async def list_meal_ratings(
        self,
        source: Optional[str] = None,
        cuisine: Optional[str] = None,
        min_rating: Optional[int] = None,
        limit: int = 50,
    ) -> list[dict]:
        filter_expr = Attr("SK").begins_with("RATING#")
        if source:
            filter_expr = filter_expr & Attr("source").eq(source)
        if cuisine:
            filter_expr = filter_expr & Attr("cuisine").eq(cuisine)
        if min_rating:
            filter_expr = filter_expr & Attr("rating").gte(min_rating)
        resp = self._table.scan(FilterExpression=filter_expr, Limit=limit)
        return [_deserialize(i) for i in resp.get("Items", [])]

    # ── Breakfast Options ──────────────────────────────────────────────────

    async def get_breakfast(self, breakfast_id: str) -> Optional[dict]:
        # Try both SK variants
        item = self._get(f"BREAKFAST#{breakfast_id}", "WEEKDAY")
        if not item:
            item = self._get(f"BREAKFAST#{breakfast_id}", "WEEKEND")
        return item

    async def save_breakfast(self, breakfast_id: str, data: dict):
        sk = "WEEKDAY" if data.get("schedule_type", "WEEKDAY") == "WEEKDAY" else "WEEKEND"
        self._put(f"BREAKFAST#{breakfast_id}", sk, data)

    async def delete_breakfast(self, breakfast_id: str):
        self._delete(f"BREAKFAST#{breakfast_id}", "WEEKDAY")
        self._delete(f"BREAKFAST#{breakfast_id}", "WEEKEND")

    async def list_breakfasts(self, schedule_type: Optional[str] = None) -> list[dict]:
        filter_expr = Attr("PK").begins_with("BREAKFAST#")
        if schedule_type:
            filter_expr = filter_expr & Attr("SK").eq(schedule_type.upper())
        resp = self._table.scan(FilterExpression=filter_expr)
        return [_deserialize(i) for i in resp.get("Items", [])]

    # ── Inventory ──────────────────────────────────────────────────────────

    async def get_inventory_item(self, ingredient_id: str) -> Optional[dict]:
        return self._get(f"INVENTORY#{ingredient_id}", f"USER#{USER_ID}")

    async def save_inventory_item(self, ingredient_id: str, data: dict):
        self._put(f"INVENTORY#{ingredient_id}", f"USER#{USER_ID}", data)

    async def delete_inventory_item(self, ingredient_id: str):
        self._delete(f"INVENTORY#{ingredient_id}", f"USER#{USER_ID}")

    async def update_inventory_quantity(self, ingredient_id: str, new_qty: float, reason: str = None):
        item = await self.get_inventory_item(ingredient_id) or {}
        item["quantity"] = new_qty
        if reason:
            item["last_adjustment_reason"] = reason
        await self.save_inventory_item(ingredient_id, item)

    async def update_inventory_field(self, ingredient_id: str, field: str, value: Any):
        item = await self.get_inventory_item(ingredient_id) or {}
        item[field] = value
        await self.save_inventory_item(ingredient_id, item)

    async def list_inventory(
        self, pantry_only: bool = False, low_stock: bool = False
    ) -> list[dict]:
        filter_expr = Attr("PK").begins_with("INVENTORY#") & Attr("SK").eq(f"USER#{USER_ID}")
        if pantry_only:
            filter_expr = filter_expr & Attr("is_pantry_staple").eq(True)
        resp = self._table.scan(FilterExpression=filter_expr)
        items = [_deserialize(i) for i in resp.get("Items", [])]
        if low_stock:
            items = [i for i in items if i.get("quantity", 0) < 1.0]
        return items

    async def list_pantry_staples(self) -> list[dict]:
        return await self.list_inventory(pantry_only=True)

    # ── Food Log ───────────────────────────────────────────────────────────

    async def save_food_log_entry(self, log_date: str, entry_id: str, data: dict):
        """Save a food log entry. PK=FOODLOG#{date}, SK=ENTRY#{uuid}"""
        self._put(f"FOODLOG#{log_date}", f"ENTRY#{entry_id}", data)

    async def list_food_log(self, log_date: str) -> list[dict]:
        """List all food log entries for a given date."""
        return self._query(f"FOODLOG#{log_date}", sk_prefix="ENTRY#")

    async def delete_food_log_entry(self, log_date: str, entry_id: str):
        self._delete(f"FOODLOG#{log_date}", f"ENTRY#{entry_id}")

    # ── Weight Log ─────────────────────────────────────────────────────────

    async def save_weight_entry(self, entry_date: str, data: dict):
        self._put(f"WEIGHT#{entry_date}", f"USER#{USER_ID}", data)

    async def get_weight_history(self, days: int = 30) -> list[dict]:
        cutoff = (date.today() - timedelta(days=days)).isoformat()
        filter_expr = (
            Attr("PK").begins_with("WEIGHT#")
            & Attr("SK").eq(f"USER#{USER_ID}")
            & Attr("date").gte(cutoff)
        )
        resp = self._table.scan(FilterExpression=filter_expr)
        items = [_deserialize(i) for i in resp.get("Items", [])]
        return sorted(items, key=lambda x: x.get("date", ""))

    # ── Garmin ─────────────────────────────────────────────────────────────

    async def save_garmin_summary(self, sync_date: str, data: dict):
        self._put(f"GARMIN#{sync_date}", "SUMMARY", data)

    async def get_garmin_summary(self, sync_date: str) -> Optional[dict]:
        return self._get(f"GARMIN#{sync_date}", "SUMMARY")

    async def save_garmin_creds_flag(self):
        """Record that Garmin credentials have been saved."""
        self._put(f"USER#{USER_ID}", "GARMIN_CREDS_SAVED", {"credentials_saved": True})

    async def get_garmin_status(self) -> Optional[dict]:
        # Check if credentials have been saved
        creds_item = self._get(f"USER#{USER_ID}", "GARMIN_CREDS_SAVED")
        credentials_saved = bool(creds_item and creds_item.get("credentials_saved"))

        # Get most recent Garmin sync
        resp = self._table.scan(
            FilterExpression=Attr("PK").begins_with("GARMIN#") & Attr("SK").eq("SUMMARY"),
            Limit=1,
        )
        items = resp.get("Items", [])
        if not items:
            return {"connected": False, "credentials_saved": credentials_saved, "last_sync": None}
        latest = max(items, key=lambda x: x.get("PK", ""))
        return {"connected": True, "credentials_saved": credentials_saved, "last_sync": latest.get("updated_at")}

    # ── Reminders ──────────────────────────────────────────────────────────

    async def get_reminder(self, name: str) -> Optional[dict]:
        return self._get(f"REMINDER#{name}", f"USER#{USER_ID}")

    async def save_reminder(self, name: str, data: dict):
        self._put(f"REMINDER#{name}", f"USER#{USER_ID}", data)

    async def delete_reminder(self, name: str):
        self._delete(f"REMINDER#{name}", f"USER#{USER_ID}")

    async def list_reminders(self) -> list[dict]:
        filter_expr = (
            Attr("PK").begins_with("REMINDER#")
            & Attr("SK").eq(f"USER#{USER_ID}")
        )
        resp = self._table.scan(FilterExpression=filter_expr)
        return [_deserialize(i) for i in resp.get("Items", [])]

    # ── Treat Rotation ─────────────────────────────────────────────────────

    async def get_treat_rotation(self, week_id: str) -> Optional[dict]:
        return self._get(f"TREAT#{week_id}", f"USER#{USER_ID}")

    async def save_treat_rotation(self, week_id: str, data: dict):
        self._put(f"TREAT#{week_id}", f"USER#{USER_ID}", data)

    async def get_last_n_treats(self, n: int = 10) -> list[dict]:
        filter_expr = (
            Attr("PK").begins_with("TREAT#")
            & Attr("SK").eq(f"USER#{USER_ID}")
        )
        resp = self._table.scan(FilterExpression=filter_expr)
        items = [_deserialize(i) for i in resp.get("Items", [])]
        return sorted(items, key=lambda x: x.get("PK", ""), reverse=True)[:n]

    # ── HelloFresh Meals ───────────────────────────────────────────────────

    async def get_hellofresh_meal(self, hf_id: str) -> Optional[dict]:
        return self._get(f"HF#{hf_id}", "META")

    async def save_hellofresh_meal(self, hf_id: str, data: dict):
        self._put(f"HF#{hf_id}", "META", data)

    # ── HelloFresh Boxes ───────────────────────────────────────────────────
    # PK=HFBOX#{delivery_date}  SK=USER#scott
    # Stores: delivery_date, status (upcoming|delivered|done), meals[]

    async def list_hf_boxes(self, limit: int = 10) -> list[dict]:
        """Return recent + upcoming HF boxes sorted by delivery_date desc."""
        resp = self._table.scan(
            FilterExpression=Attr("PK").begins_with("HFBOX#"),
        )
        boxes = resp.get("Items", [])
        return sorted(boxes, key=lambda x: x.get("delivery_date", ""), reverse=True)[:limit]

    async def get_hf_box(self, delivery_date: str) -> Optional[dict]:
        return self._get(f"HFBOX#{delivery_date}", f"USER#{USER_ID}")

    async def save_hf_box(self, delivery_date: str, data: dict):
        self._put(f"HFBOX#{delivery_date}", f"USER#{USER_ID}", data)

    async def delete_hf_box(self, delivery_date: str):
        self._delete(f"HFBOX#{delivery_date}", f"USER#{USER_ID}")

    # ── Dishes ─────────────────────────────────────────────────────────────
    # PK=DISH#{uuid}  SK=META

    async def get_dish(self, dish_id: str) -> Optional[dict]:
        return self._get(f"DISH#{dish_id}", "META")

    async def save_dish(self, dish_id: str, data: dict):
        self._put(f"DISH#{dish_id}", "META", data)

    async def delete_dish(self, dish_id: str):
        self._delete(f"DISH#{dish_id}", "META")

    async def list_dishes(self, cuisine: Optional[str] = None) -> list[dict]:
        filter_expr = Attr("PK").begins_with("DISH#") & Attr("SK").eq("META")
        if cuisine:
            filter_expr = filter_expr & Attr("cuisine").eq(cuisine)
        resp = self._table.scan(FilterExpression=filter_expr)
        return [_deserialize(i) for i in resp.get("Items", [])]

    # ── Replan Status ──────────────────────────────────────────────────────

    async def get_replan_status(self, week_id: str) -> Optional[dict]:
        return self._get(f"REPLAN#{week_id}", "STATUS")

    async def save_replan_status(self, week_id: str, status: str, details: dict = None):
        self._put(f"REPLAN#{week_id}", "STATUS", {"status": status, **(details or {})})


@lru_cache(maxsize=1)
def get_db() -> DynamoDBClient:
    """Return a cached DynamoDB client (one per Lambda cold start)."""
    return DynamoDBClient()
