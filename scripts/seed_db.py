#!/usr/bin/env python3
"""
Remy Database Seed Script

Seeds initial data into DynamoDB:
  - User profile (Scott)
  - Health goals (Scott's defaults)
  - Weekday breakfast options (5)
  - Weekend breakfast options (4)
  - Default pantry staples
  - Default reminders
  - User preferences

Run after first CDK deployment and Cognito user creation:
  python scripts/seed_db.py
"""
import json
import os
import sys
import uuid
from decimal import Decimal

import boto3

TABLE_NAME = os.environ.get("DYNAMODB_TABLE_NAME", "remy-main")
REGION = os.environ.get("AWS_DEFAULT_REGION", "us-east-1")
USER_ID = "scott"


def serialize_floats(obj):
    if isinstance(obj, float):
        return Decimal(str(obj))
    if isinstance(obj, dict):
        return {k: serialize_floats(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [serialize_floats(i) for i in obj]
    return obj


def put_item(table, pk: str, sk: str, item: dict):
    data = {"PK": pk, "SK": sk, **item}
    table.put_item(Item=serialize_floats(data))
    print(f"  ✓ {pk} / {sk}")


def main():
    print("━" * 60)
    print("  Remy — Seeding DynamoDB")
    print(f"  Table: {TABLE_NAME} | Region: {REGION}")
    print("━" * 60)

    dynamodb = boto3.resource("dynamodb", region_name=REGION)
    table = dynamodb.Table(TABLE_NAME)

    # ── User Profile ───────────────────────────────────────────────
    print("\n[ User Profile ]")
    put_item(table, f"USER#{USER_ID}", "PROFILE", {
        "user_id": USER_ID,
        "name": "Scott",
        "email": "",
        "timezone": "America/New_York",
    })

    # ── Health Goals ───────────────────────────────────────────────
    print("\n[ Health Goals ]")
    put_item(table, f"USER#{USER_ID}", "GOALS", {
        "current_weight_lbs": 175.0,
        "goal_weight_lbs": 165.0,
        "daily_calorie_target": 2100,
        "calorie_deficit_target": 500,
        "protein_min_g": 127.0,
        "protein_max_g": 175.0,
        "carb_pct": 40,
        "fat_pct": 30,
        "tdee": 2600,
    })

    # ── User Preferences ───────────────────────────────────────────
    print("\n[ User Preferences ]")
    put_item(table, f"USER#{USER_ID}", "PREFERENCES", {
        "cuisine": {
            "italian": 4,
            "asian": 4,
            "mexican": 4,
            "mediterranean": 4,
            "american": 3,
            "middle_eastern": 3,
        },
        "protein": {
            "chicken": 4,
            "beef": 3,
            "pork": 3,
            "fish": 4,
            "plant_based": 3,
        },
        "spice_tolerance": "medium",
        "cooking_styles": ["grilled", "roasted", "stir-fry", "braised"],
        "excluded_foods": [],
    })

    # ── Weekday Breakfasts ─────────────────────────────────────────
    print("\n[ Weekday Breakfasts ]")
    weekday_breakfasts = [
        {
            "name": "Greek yogurt with berries and granola",
            "calories": 350, "protein_g": 20.0,
            "prep_time_minutes": 5, "is_active": True,
        },
        {
            "name": "Protein smoothie with banana and peanut butter",
            "calories": 400, "protein_g": 30.0,
            "prep_time_minutes": 5, "is_active": True,
        },
        {
            "name": "Overnight oats with protein powder",
            "calories": 380, "protein_g": 28.0,
            "prep_time_minutes": 5, "is_active": True,  # Prep night before
        },
        {
            "name": "Eggs and turkey bacon with toast",
            "calories": 420, "protein_g": 32.0,
            "prep_time_minutes": 15, "is_active": True,
        },
        {
            "name": "Cottage cheese with fruit",
            "calories": 300, "protein_g": 24.0,
            "prep_time_minutes": 3, "is_active": True,
        },
    ]
    for b in weekday_breakfasts:
        bid = str(uuid.uuid4())
        put_item(table, f"BREAKFAST#{bid}", "WEEKDAY", {
            "breakfast_id": bid,
            "schedule_type": "WEEKDAY",
            **b,
        })

    # ── Weekend Breakfasts ─────────────────────────────────────────
    print("\n[ Weekend Breakfasts ]")
    weekend_breakfasts = [
        {
            "name": "Veggie omelette with whole wheat toast",
            "calories": 480, "protein_g": 35.0,
            "prep_time_minutes": 20, "is_active": True,
        },
        {
            "name": "Protein pancakes with maple syrup",
            "calories": 520, "protein_g": 38.0,
            "prep_time_minutes": 25, "is_active": True,
        },
        {
            "name": "Avocado toast with poached eggs",
            "calories": 450, "protein_g": 22.0,
            "prep_time_minutes": 20, "is_active": True,
        },
        {
            "name": "Breakfast burrito with eggs, beans, and salsa",
            "calories": 550, "protein_g": 30.0,
            "prep_time_minutes": 25, "is_active": True,
        },
    ]
    for b in weekend_breakfasts:
        bid = str(uuid.uuid4())
        put_item(table, f"BREAKFAST#{bid}", "WEEKEND", {
            "breakfast_id": bid,
            "schedule_type": "WEEKEND",
            **b,
        })

    # ── Pantry Staples ─────────────────────────────────────────────
    print("\n[ Pantry Staples ]")
    staples = [
        "Olive oil", "Kosher salt", "Black pepper", "Garlic",
        "Onions", "Butter", "All-purpose flour", "Baking soda",
        "Baking powder", "Sugar", "Brown sugar", "Soy sauce",
        "Worcestershire sauce", "Hot sauce", "Dijon mustard",
        "Apple cider vinegar", "Chicken broth", "Canned tomatoes",
        "Tomato paste", "Dried oregano", "Dried thyme", "Cumin",
        "Paprika", "Chili powder", "Red pepper flakes", "Bay leaves",
        "Honey", "Rice", "Pasta", "Canned chickpeas", "Canned black beans",
    ]
    for s in staples:
        iid = str(uuid.uuid4())
        put_item(table, f"INVENTORY#{iid}", f"USER#{USER_ID}", {
            "ingredient_id": iid,
            "name": s,
            "quantity": 1.0,
            "unit": "unit",
            "is_pantry_staple": True,
            "always_stock": True,
            "track_inventory": False,
        })

    # ── Default Reminders ──────────────────────────────────────────
    print("\n[ Default Reminders ]")
    reminders = [
        {
            "name": "HelloFresh Review",
            "message": "Time to review your HelloFresh selections for next week! 🥗",
            "cron_expression": "cron(0 19 ? * WED *)",
            "timezone": "America/New_York",
            "enabled": True,
        },
        {
            "name": "Kroger Order",
            "message": "Your Kroger cart is ready to review and submit. 🛒",
            "cron_expression": "cron(0 20 ? * THU *)",
            "timezone": "America/New_York",
            "enabled": True,
        },
        {
            "name": "Weight Log",
            "message": "Don't forget to log your weight this week! ⚖️",
            "cron_expression": "cron(0 8 ? * SUN *)",
            "timezone": "America/New_York",
            "enabled": True,
        },
    ]
    for r in reminders:
        put_item(table, f"REMINDER#{r['name']}", f"USER#{USER_ID}", r)

    # ── Default Weekly Schedule ────────────────────────────────────
    print("\n[ Default Weekly Schedule ]")
    default_schedule = {
        "monday": {"home_for_lunch": False, "home_for_dinner": True, "lunch_guest_count": 0, "dinner_guest_count": 0},
        "tuesday": {"home_for_lunch": False, "home_for_dinner": True, "lunch_guest_count": 0, "dinner_guest_count": 0},
        "wednesday": {"home_for_lunch": False, "home_for_dinner": True, "lunch_guest_count": 0, "dinner_guest_count": 0},
        "thursday": {"home_for_lunch": False, "home_for_dinner": True, "lunch_guest_count": 0, "dinner_guest_count": 0},
        "friday": {"home_for_lunch": False, "home_for_dinner": True, "lunch_guest_count": 0, "dinner_guest_count": 0},
        "saturday": {"home_for_lunch": True, "home_for_dinner": True, "lunch_guest_count": 0, "dinner_guest_count": 0},
        "sunday": {"home_for_lunch": True, "home_for_dinner": True, "lunch_guest_count": 0, "dinner_guest_count": 0},
    }
    put_item(table, f"USER#{USER_ID}", "DEFAULT_SCHEDULE", {"days": default_schedule})

    print("\n" + "━" * 60)
    print("  ✅ Database seeded successfully!")
    print("━" * 60)
    print("\nNext: Deploy the app and log in at the CloudFront URL.")
    print("")


if __name__ == "__main__":
    main()
