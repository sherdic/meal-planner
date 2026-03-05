"""
Inventory router — Ingredient inventory management.
"""
import base64
import json
import re
import uuid
from typing import Optional

import anthropic
from fastapi import APIRouter, HTTPException, UploadFile, File
from pydantic import BaseModel

from app.config import get_settings
from app.db.client import get_db

router = APIRouter()


class InventoryItemCreate(BaseModel):
    name: str
    quantity: float
    unit: str
    is_pantry_staple: bool = False
    always_stock: bool = False
    track_inventory: bool = True
    expiration_date: Optional[str] = None  # ISO date string
    notes: Optional[str] = None
    # Nutritional info (per serving)
    serving_size: Optional[str] = None       # e.g. "1 cup", "100g"
    calories_per_serving: Optional[float] = None
    protein_g: Optional[float] = None
    carbs_g: Optional[float] = None
    fat_g: Optional[float] = None
    # Preferred purchase info
    preferred_brand: Optional[str] = None    # e.g. "Kroger Simple Truth"
    preferred_size: Optional[str] = None     # e.g. "32 oz", "2 lbs"
    preferred_kroger_upc: Optional[str] = None  # UPC for direct cart add


class InventoryAdjust(BaseModel):
    quantity_delta: float  # positive = add, negative = remove
    reason: Optional[str] = None


@router.get("/")
async def list_inventory(
    pantry_only: bool = False,
    low_stock: bool = False,
):
    db = get_db()
    items = await db.list_inventory(pantry_only=pantry_only, low_stock=low_stock)
    return {"items": items}


@router.get("/{ingredient_id}")
async def get_inventory_item(ingredient_id: str):
    db = get_db()
    item = await db.get_inventory_item(ingredient_id)
    if not item:
        raise HTTPException(status_code=404, detail="Ingredient not found")
    return item


@router.post("/")
async def add_inventory_item(item: InventoryItemCreate):
    db = get_db()
    ingredient_id = str(uuid.uuid4())
    data = item.model_dump()
    data["ingredient_id"] = ingredient_id
    await db.save_inventory_item(ingredient_id, data)
    return {"ingredient_id": ingredient_id, **data}


@router.put("/{ingredient_id}")
async def update_inventory_item(ingredient_id: str, item: InventoryItemCreate):
    db = get_db()
    existing = await db.get_inventory_item(ingredient_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Ingredient not found")
    data = item.model_dump()
    data["ingredient_id"] = ingredient_id
    await db.save_inventory_item(ingredient_id, data)
    return data


@router.patch("/{ingredient_id}/adjust")
async def adjust_inventory(ingredient_id: str, adjustment: InventoryAdjust):
    db = get_db()
    item = await db.get_inventory_item(ingredient_id)
    if not item:
        raise HTTPException(status_code=404, detail="Ingredient not found")
    new_qty = max(0.0, item.get("quantity", 0) + adjustment.quantity_delta)
    await db.update_inventory_quantity(ingredient_id, new_qty, adjustment.reason)
    return {"ingredient_id": ingredient_id, "new_quantity": new_qty}


@router.delete("/{ingredient_id}")
async def delete_inventory_item(ingredient_id: str):
    db = get_db()
    await db.delete_inventory_item(ingredient_id)
    return {"deleted": ingredient_id}


@router.get("/pantry/staples")
async def list_pantry_staples():
    db = get_db()
    items = await db.list_pantry_staples()
    return {"staples": items}


@router.patch("/{ingredient_id}/toggle-staple")
async def toggle_pantry_staple(ingredient_id: str):
    db = get_db()
    item = await db.get_inventory_item(ingredient_id)
    if not item:
        raise HTTPException(status_code=404, detail="Ingredient not found")
    new_val = not item.get("is_pantry_staple", False)
    await db.update_inventory_field(ingredient_id, "is_pantry_staple", new_val)
    return {"ingredient_id": ingredient_id, "is_pantry_staple": new_val}


@router.patch("/{ingredient_id}/toggle-always-stock")
async def toggle_always_stock(ingredient_id: str):
    """Toggle whether an item is always stocked (skips Kroger cart)."""
    db = get_db()
    item = await db.get_inventory_item(ingredient_id)
    if not item:
        raise HTTPException(status_code=404, detail="Ingredient not found")
    new_val = not item.get("always_stock", False)
    await db.update_inventory_field(ingredient_id, "always_stock", new_val)
    return {"ingredient_id": ingredient_id, "always_stock": new_val}


@router.post("/receipt")
async def parse_receipt(file: UploadFile = File(...)):
    """Upload a grocery receipt image or PDF; Claude extracts items for inventory."""
    file_bytes = await file.read()
    if not file_bytes:
        raise HTTPException(status_code=400, detail="Empty file")

    # Determine if PDF or image
    fname = (file.filename or "").lower()
    declared_ct = (file.content_type or "").lower()
    is_pdf = declared_ct == "application/pdf" or fname.endswith(".pdf")

    if is_pdf:
        # Claude natively reads PDFs as document blocks
        b64_data = base64.standard_b64encode(file_bytes).decode()
        file_block = {
            "type": "document",
            "source": {
                "type": "base64",
                "media_type": "application/pdf",
                "data": b64_data,
            },
        }
    else:
        # Image: infer media type
        if declared_ct in ("image/jpeg", "image/png", "image/gif", "image/webp"):
            media_type = declared_ct
        elif fname.endswith(".png"):
            media_type = "image/png"
        elif fname.endswith(".webp"):
            media_type = "image/webp"
        elif fname.endswith(".gif"):
            media_type = "image/gif"
        else:
            media_type = "image/jpeg"

        b64_data = base64.standard_b64encode(file_bytes).decode()
        file_block = {
            "type": "image",
            "source": {
                "type": "base64",
                "media_type": media_type,
                "data": b64_data,
            },
        }

    settings = get_settings()
    ai_client = anthropic.Anthropic(api_key=settings.anthropic_api_key)

    prompt_text = (
        "This is a grocery store receipt. Extract all food/grocery items purchased. "
        "Return JSON only — an array of objects with keys: "
        "name (string), quantity (number, default 1), unit (string, e.g. 'lbs', 'oz', 'count', 'pkg'), "
        "price (number or null). "
        "Only include actual food/grocery items, skip fees, taxes, subtotals, store services. "
        "Example: [{\"name\": \"chicken breast\", \"quantity\": 2.5, \"unit\": \"lbs\", \"price\": 8.99}]"
    )

    try:
        msg = ai_client.messages.create(
            model="claude-sonnet-4-6",
            max_tokens=2048,
            messages=[{
                "role": "user",
                "content": [file_block, {"type": "text", "text": prompt_text}],
            }],
        )
    except anthropic.BadRequestError as e:
        raise HTTPException(status_code=400, detail=f"Claude could not process file: {e}")

    content = msg.content[0].text.strip()
    # Strip markdown code fences
    content = re.sub(r'^```(?:json)?\s*', '', content)
    content = re.sub(r'\s*```$', '', content)
    content = content.strip()

    # If Claude wrapped JSON in text, try to extract the array
    if not content.startswith('['):
        import re as _re
        m = _re.search(r'\[.*\]', content, _re.DOTALL)
        if m:
            content = m.group(0)

    try:
        items = json.loads(content)
    except json.JSONDecodeError:
        # Return a clearer error with a hint about what went wrong
        preview = content[:200] if content else "(empty response)"
        raise HTTPException(
            status_code=422,
            detail=f"Could not read the receipt — try a clearer photo or a different angle. (Claude returned: {preview})"
        )

    return {"items": items, "count": len(items)}


class ReceiptItem(BaseModel):
    name: str
    quantity: float = 1.0
    unit: str = "count"


@router.post("/receipt/confirm")
async def confirm_receipt_items(items: list[ReceiptItem]):
    """Bulk-add confirmed receipt items to inventory."""
    db = get_db()
    added = []
    for item in items:
        ingredient_id = str(uuid.uuid4())
        data = {
            "ingredient_id": ingredient_id,
            "name": item.name,
            "quantity": item.quantity,
            "unit": item.unit,
            "is_pantry_staple": False,
            "always_stock": False,
            "track_inventory": True,
            "source": "receipt",
        }
        await db.save_inventory_item(ingredient_id, data)
        added.append(ingredient_id)
    return {"added": len(added), "ingredient_ids": added}
