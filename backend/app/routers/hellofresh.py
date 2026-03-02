"""
HelloFresh box tracking router.

Tracks upcoming and past HF deliveries so the planner can use actual meal names.
Each box has a delivery_date and a list of meals (with name, status, and optionally a meal_id
linking to the meal library).

Free item: HF includes a weekly free gift (breakfast, snack, dessert, etc.) — tracked as
free_item with a meal_type designation so the planner can include it.
"""
import base64
import json
import re
from typing import Optional
from datetime import date, timedelta

from fastapi import APIRouter, HTTPException, UploadFile, File
from pydantic import BaseModel

from app.db.client import get_db

router = APIRouter()


class HFMeal(BaseModel):
    name: str
    meal_id: Optional[str] = None   # links to meal library if it exists
    status: str = "pending"         # pending | cooked | skipped


class HFFreeItem(BaseModel):
    name: str
    meal_type: str = "snack"        # breakfast | snack | dessert | lunch | other
    status: str = "pending"         # pending | used | skipped


class HFBox(BaseModel):
    delivery_date: str              # YYYY-MM-DD
    status: str = "upcoming"        # upcoming | delivered | done
    meals: list[HFMeal] = []
    free_item: Optional[HFFreeItem] = None
    notes: Optional[str] = None


class HFMealStatusUpdate(BaseModel):
    status: str                     # pending | cooked | skipped


@router.get("/boxes")
async def list_hf_boxes():
    """List recent and upcoming HelloFresh boxes."""
    db = get_db()
    boxes = await db.list_hf_boxes(limit=12)
    # Annotate each box with counts
    result = []
    for box in boxes:
        meals = box.get("meals", [])
        box["pending_count"] = sum(1 for m in meals if m.get("status") == "pending")
        box["cooked_count"] = sum(1 for m in meals if m.get("status") == "cooked")
        result.append(box)
    return {"boxes": result}


@router.post("/boxes")
async def create_hf_box(box: HFBox):
    """Create a new HelloFresh delivery box."""
    db = get_db()
    existing = await db.get_hf_box(box.delivery_date)
    if existing:
        raise HTTPException(status_code=409, detail=f"Box for {box.delivery_date} already exists")
    data = box.model_dump()
    data["meals"] = [m.model_dump() for m in box.meals]
    await db.save_hf_box(box.delivery_date, data)
    return data


@router.get("/boxes/{delivery_date}")
async def get_hf_box(delivery_date: str):
    db = get_db()
    box = await db.get_hf_box(delivery_date)
    if not box:
        raise HTTPException(status_code=404, detail="Box not found")
    return box


@router.put("/boxes/{delivery_date}")
async def update_hf_box(delivery_date: str, box: HFBox):
    """Replace a box (update meals, status, etc)."""
    db = get_db()
    data = box.model_dump()
    data["meals"] = [m.model_dump() for m in box.meals]
    data["delivery_date"] = delivery_date
    await db.save_hf_box(delivery_date, data)
    return data


@router.patch("/boxes/{delivery_date}/status")
async def update_box_status(delivery_date: str, body: dict):
    """Update the box delivery status (upcoming → delivered → done)."""
    db = get_db()
    box = await db.get_hf_box(delivery_date)
    if not box:
        raise HTTPException(status_code=404, detail="Box not found")
    box["status"] = body.get("status", box["status"])
    await db.save_hf_box(delivery_date, box)
    return box


@router.patch("/boxes/{delivery_date}/meals/{meal_index}")
async def update_hf_meal_status(delivery_date: str, meal_index: int, update: HFMealStatusUpdate):
    """Mark a specific meal in a box as cooked or skipped."""
    db = get_db()
    box = await db.get_hf_box(delivery_date)
    if not box:
        raise HTTPException(status_code=404, detail="Box not found")
    meals = box.get("meals", [])
    if meal_index < 0 or meal_index >= len(meals):
        raise HTTPException(status_code=404, detail="Meal index out of range")
    meals[meal_index]["status"] = update.status
    box["meals"] = meals
    # Auto-mark box done if all meals cooked/skipped
    if all(m.get("status") in ("cooked", "skipped") for m in meals):
        box["status"] = "done"
    await db.save_hf_box(delivery_date, box)
    return box


@router.patch("/boxes/{delivery_date}/free-item")
async def update_hf_free_item_status(delivery_date: str, update: HFMealStatusUpdate):
    """Mark the free item on a box as used or skipped."""
    db = get_db()
    box = await db.get_hf_box(delivery_date)
    if not box:
        raise HTTPException(status_code=404, detail="Box not found")
    if not box.get("free_item"):
        raise HTTPException(status_code=404, detail="No free item on this box")
    box["free_item"]["status"] = update.status
    await db.save_hf_box(delivery_date, box)
    return box


@router.delete("/boxes/{delivery_date}")
async def delete_hf_box(delivery_date: str):
    db = get_db()
    await db.delete_hf_box(delivery_date)
    return {"deleted": delivery_date}


@router.post("/import-from-screenshot")
async def import_hf_from_screenshot(image: UploadFile = File(...)):
    """Parse a HelloFresh delivery/order screenshot using Claude Vision.

    Returns parsed box data for user review — does NOT save automatically.
    User must confirm via POST /boxes.
    """
    import anthropic
    from app.config import get_settings

    image_bytes = await image.read()
    b64 = base64.b64encode(image_bytes).decode()
    media_type = image.content_type or "image/jpeg"

    settings = get_settings()
    client = anthropic.Anthropic(api_key=settings.anthropic_api_key)

    prompt = """This is a screenshot from the HelloFresh website or app showing an upcoming or recent delivery.

Extract:
1. The delivery date (YYYY-MM-DD format). If only month/day shown, assume the current or upcoming year.
2. All recipe/meal names exactly as shown.
3. Any free item or gift included (sometimes labeled "This week's free gift", "Free item", or similar).
   If present, identify its type: breakfast | lunch | snack | dessert | other.

Return ONLY a JSON object — no prose, no markdown:
{
  "delivery_date": "YYYY-MM-DD or null",
  "meals": ["Exact Meal Name 1", "Exact Meal Name 2", "Exact Meal Name 3"],
  "free_item": {"name": "Item name", "meal_type": "snack"} or null
}"""

    response = client.messages.create(
        model="claude-sonnet-4-5",
        max_tokens=1024,
        messages=[{
            "role": "user",
            "content": [
                {
                    "type": "image",
                    "source": {"type": "base64", "media_type": media_type, "data": b64},
                },
                {"type": "text", "text": prompt},
            ],
        }],
    )

    text = response.content[0].text.strip()
    if text.startswith("```"):
        text = re.sub(r"^```[a-z]*\n?", "", text)
        text = re.sub(r"\n?```$", "", text)
        text = text.strip()

    try:
        parsed = json.loads(text)
    except json.JSONDecodeError:
        m = re.search(r"\{.*\}", text, re.DOTALL)
        if m:
            try:
                parsed = json.loads(m.group(0))
            except json.JSONDecodeError:
                raise HTTPException(
                    status_code=422,
                    detail=f"Could not read the screenshot. Make sure it shows your HelloFresh delivery page. (Response: {text[:200]})"
                )
        else:
            raise HTTPException(
                status_code=422,
                detail=f"Could not read the screenshot. Make sure it shows your HelloFresh delivery page. (Response: {text[:200]})"
            )

    return {
        "delivery_date": parsed.get("delivery_date"),
        "meals": parsed.get("meals", []),
        "free_item": parsed.get("free_item"),
    }


@router.get("/pending-meals")
async def get_pending_hf_meals():
    """Return all HF meals that are still pending (not yet cooked), across all boxes."""
    db = get_db()
    boxes = await db.list_hf_boxes(limit=20)
    pending = []
    for box in boxes:
        if box.get("status") == "done":
            continue
        for i, meal in enumerate(box.get("meals", [])):
            if meal.get("status") == "pending":
                pending.append({
                    "delivery_date": box.get("delivery_date"),
                    "box_status": box.get("status"),
                    "meal_index": i,
                    "meal_name": meal.get("name"),
                    "meal_id": meal.get("meal_id"),
                })
    return {"pending_meals": pending}
