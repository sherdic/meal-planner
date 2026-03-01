"""
Inventory router — Ingredient inventory management.
"""
import uuid
from typing import Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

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
