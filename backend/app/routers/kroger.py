"""
Kroger router — Cart management and product search.

Requires the user to have completed the Kroger OAuth flow at /api/auth/kroger.
Cart items added by Remy are logged in DynamoDB so they can be viewed later.

Note: Kroger's API does not provide a cart-read endpoint in the cart.basic:write
scope, so only Remy-added items are visible in our log.
"""
import uuid
import logging
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel

from app.db.client import get_db
from app.services.kroger import search_product, add_to_cart, _get_user_token, KROGER_BASE_URL
from app.config import get_settings

router = APIRouter()
logger = logging.getLogger(__name__)


# ── Cart log DynamoDB helpers ──────────────────────────────────────────────
# PK=KROGER_CART#{date}  SK=ITEM#{uuid}

async def _save_cart_item(item_data: dict):
    db = get_db()
    today = datetime.utcnow().strftime("%Y-%m-%d")
    item_id = str(uuid.uuid4())
    db._put(f"KROGER_CART#{today}", f"ITEM#{item_id}", item_data)


async def _list_recent_cart_items(days: int = 14) -> list[dict]:
    from boto3.dynamodb.conditions import Attr
    from datetime import date, timedelta
    db = get_db()
    cutoff = (date.today() - timedelta(days=days)).isoformat()
    resp = db._table.scan(
        FilterExpression=(
            Attr("PK").begins_with("KROGER_CART#")
            & Attr("SK").begins_with("ITEM#")
            & Attr("added_date").gte(cutoff)
        )
    )
    from app.db.client import _deserialize
    return sorted(
        [_deserialize(i) for i in resp.get("Items", [])],
        key=lambda x: x.get("added_date", ""),
        reverse=True,
    )


# ── Endpoints ──────────────────────────────────────────────────────────────

@router.get("/status")
async def kroger_status():
    """Check if user has connected their Kroger account."""
    settings = get_settings()
    connected = bool(settings.kroger_user_refresh_token)
    return {"connected": connected}


@router.get("/cart/items")
async def list_cart_items(days: int = Query(14, le=30)):
    """Return Remy-added Kroger cart items from the last N days."""
    items = await _list_recent_cart_items(days)
    return {"items": items, "note": "Only items added by Remy are shown (Kroger API does not support cart-read)"}


@router.delete("/cart/items")
async def clear_cart_log():
    """Clear the Remy cart log (does NOT remove items from your actual Kroger cart)."""
    from boto3.dynamodb.conditions import Attr
    db = get_db()
    resp = db._table.scan(
        FilterExpression=Attr("PK").begins_with("KROGER_CART#") & Attr("SK").begins_with("ITEM#")
    )
    with db._table.batch_writer() as batch:
        for item in resp.get("Items", []):
            batch.delete_item(Key={"PK": item["PK"], "SK": item["SK"]})
    return {"cleared": len(resp.get("Items", []))}


class CartAddRequest(BaseModel):
    ingredients: list[dict]  # [{name, quantity, unit, upc?}]
    week_id: Optional[str] = None


@router.post("/cart/add")
async def add_ingredients_to_cart(req: CartAddRequest):
    """
    Search Kroger for each ingredient and add to cart.
    Uses preferred_kroger_upc from inventory if available, otherwise searches.
    """
    settings = get_settings()
    if not settings.kroger_user_refresh_token:
        raise HTTPException(
            status_code=400,
            detail="Kroger not connected. Visit /api/auth/kroger to connect."
        )

    db = get_db()
    # Build inventory UPC map (preferred_kroger_upc by ingredient name)
    inv_items = await db.list_inventory()
    inv_upc_map = {
        i.get("name", "").lower(): i.get("preferred_kroger_upc")
        for i in inv_items
        if i.get("preferred_kroger_upc")
    }
    inv_size_map = {
        i.get("name", "").lower(): i.get("preferred_size")
        for i in inv_items
        if i.get("preferred_size")
    }

    today = datetime.utcnow().strftime("%Y-%m-%d")
    cart_items = []
    not_found = []

    for ing in req.ingredients:
        name = ing.get("name", "")
        qty = ing.get("quantity", 1)
        upc = ing.get("upc")

        # Check inventory UPC first
        if not upc:
            upc = inv_upc_map.get(name.lower())

        if not upc:
            # Search Kroger product catalog
            preferred_size = inv_size_map.get(name.lower())
            query = f"{name} {preferred_size}" if preferred_size else name
            try:
                product = await search_product(query)
                if product:
                    upc = product.get("upc")
                    ing = {**ing, "kroger_name": product.get("name"), "kroger_price": product.get("price")}
            except Exception as e:
                logger.warning(f"Kroger search failed for '{name}': {e}")

        if upc:
            cart_items.append({"upc": upc, "quantity": max(1, int(qty))})
            # Log to DynamoDB
            await _save_cart_item({
                "name": name,
                "quantity": qty,
                "unit": ing.get("unit", ""),
                "upc": upc,
                "kroger_name": ing.get("kroger_name"),
                "kroger_price": ing.get("kroger_price"),
                "week_id": req.week_id,
                "added_date": today,
            })
        else:
            not_found.append(name)

    # Add to Kroger cart
    added = 0
    if cart_items:
        try:
            result = await add_to_cart(cart_items)
            added = result.get("added", len(cart_items))
        except Exception as e:
            raise HTTPException(status_code=502, detail=f"Kroger cart error: {e}")

    return {
        "added": added,
        "not_found": not_found,
        "message": f"Added {added} items to Kroger cart" + (
            f". {len(not_found)} items not found: {', '.join(not_found)}" if not_found else "."
        ),
    }


@router.post("/cart/add-from-plan")
async def add_plan_to_cart(week_id: str):
    """
    Collect all pending (uncooked) meal ingredients for a week and add to Kroger cart.
    Skips pantry staples and always-stocked items.
    """
    db = get_db()
    plan = await db.get_meal_plan(week_id)
    if not plan:
        raise HTTPException(status_code=404, detail="No meal plan found for this week")

    # Collect all meal IDs from the plan
    ingredients_to_buy: dict[str, dict] = {}  # name.lower() -> {name, quantity, unit}

    for day, day_meals in plan.get("days", {}).items():
        for slot, meal in day_meals.items():
            if not meal or meal.get("is_cooked") or meal.get("is_skipped"):
                continue
            meal_id = meal.get("meal_id")
            if not meal_id:
                continue
            meal_def = await db.get_meal(meal_id)
            if not meal_def:
                continue
            for ing in meal_def.get("ingredients", []):
                if ing.get("is_pantry_staple"):
                    continue
                key = ing.get("name", "").lower()
                if key in ingredients_to_buy:
                    # Aggregate quantities (best-effort — same unit assumed)
                    ingredients_to_buy[key]["quantity"] += ing.get("quantity", 1)
                else:
                    ingredients_to_buy[key] = {
                        "name": ing.get("name"),
                        "quantity": ing.get("quantity", 1),
                        "unit": ing.get("unit", ""),
                    }

    # Remove always-stocked inventory items
    inv_items = await db.list_inventory()
    always_stock = {i.get("name", "").lower() for i in inv_items if i.get("always_stock")}
    shopping_list = [v for k, v in ingredients_to_buy.items() if k not in always_stock]

    if not shopping_list:
        return {"added": 0, "message": "No ingredients to buy (all on hand or pantry staples)."}

    # Delegate to add-ingredients endpoint
    req = CartAddRequest(ingredients=shopping_list, week_id=week_id)
    return await add_ingredients_to_cart(req)


@router.get("/products/search")
async def search_kroger_product(q: str):
    """Search Kroger product catalog for an ingredient (includes image + nutrition)."""
    try:
        product = await search_product(q)
        if not product:
            return {"found": False}
        return {"found": True, "product": product}
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))


@router.get("/products/barcode")
async def lookup_by_barcode(upc: str):
    """Look up a Kroger product by UPC/barcode (includes image + nutrition)."""
    from app.services.kroger import _get_app_token, _extract_image_url, _extract_nutrition
    import httpx

    token = _get_app_token()
    try:
        async with httpx.AsyncClient() as client:
            resp = await client.get(
                f"{KROGER_BASE_URL}/products",
                headers={"Authorization": f"Bearer {token}"},
                # filter.term with a UPC reliably returns the exact matching product
                params={"filter.term": upc, "filter.limit": 1},
            )
            resp.raise_for_status()
            data = resp.json()

        products = data.get("data", [])
        if not products:
            return {"found": False}

        product = products[0]
        items = product.get("items", [{}])
        price_info = items[0].get("price", {}) if items else {}

        result: dict = {
            "product_id": product.get("productId"),
            "name": product.get("description"),
            "brand": product.get("brand"),
            "price": price_info.get("regular"),
            "upc": product.get("upc") or upc,
            "image_url": _extract_image_url(product),
            "size": items[0].get("size") if items else None,
        }
        nutrition = _extract_nutrition(product)
        if nutrition:
            result["nutrition"] = nutrition

        return {"found": True, "product": result}
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))


class SingleCartAddRequest(BaseModel):
    upc: str
    name: str
    quantity: int = 1
    kroger_name: Optional[str] = None
    kroger_price: Optional[float] = None


@router.post("/cart/add-single")
async def add_single_item_to_cart(req: SingleCartAddRequest):
    """Add a single searched product to the Kroger cart."""
    settings = get_settings()
    if not settings.kroger_user_refresh_token:
        raise HTTPException(
            status_code=400,
            detail="Kroger not connected. Visit /api/auth/kroger to connect."
        )
    if not req.upc:
        raise HTTPException(status_code=400, detail="UPC is required")

    try:
        result = await add_to_cart([{"upc": req.upc, "quantity": req.quantity}])
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Kroger cart error: {e}")

    # Log to DynamoDB
    today = datetime.utcnow().strftime("%Y-%m-%d")
    await _save_cart_item({
        "name": req.name,
        "quantity": req.quantity,
        "unit": "",
        "upc": req.upc,
        "kroger_name": req.kroger_name or req.name,
        "kroger_price": req.kroger_price,
        "added_date": today,
    })

    return {
        "added": result.get("added", 1),
        "message": f"Added {req.kroger_name or req.name} to Kroger cart.",
    }
