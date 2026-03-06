"""
Kroger API client — Product search and cart management.

OAuth 2.0 flow:
  - client_credentials: for product search (no user)
  - authorization_code: for cart operations (user OAuth)
"""
import base64
import json
import logging
from typing import Optional
from urllib.parse import urlencode

import httpx

from app.config import get_settings

logger = logging.getLogger(__name__)

KROGER_BASE_URL = "https://api.kroger.com/v1"
REDIRECT_URI = "https://we4lru4mb9.execute-api.us-east-1.amazonaws.com/api/auth/kroger/callback"


def _get_app_token() -> str:
    """Get app-level access token via client_credentials."""
    settings = get_settings()
    creds = f"{settings.kroger_client_id}:{settings.kroger_client_secret}"
    encoded = base64.b64encode(creds.encode()).decode()

    with httpx.Client() as client:
        resp = client.post(
            f"{KROGER_BASE_URL}/connect/oauth2/token",
            headers={
                "Authorization": f"Basic {encoded}",
                "Content-Type": "application/x-www-form-urlencoded",
            },
            data={
                "grant_type": "client_credentials",
                "scope": "product.compact",
            },
        )
        resp.raise_for_status()
        return resp.json()["access_token"]


def _get_user_token() -> str:
    """Get user-level access token, refreshing if needed."""
    settings = get_settings()
    refresh_token = settings.kroger_user_refresh_token
    if not refresh_token:
        raise ValueError("Kroger user not authenticated. Visit /api/auth/kroger to connect.")

    creds = f"{settings.kroger_client_id}:{settings.kroger_client_secret}"
    encoded = base64.b64encode(creds.encode()).decode()

    with httpx.Client() as client:
        resp = client.post(
            f"{KROGER_BASE_URL}/connect/oauth2/token",
            headers={
                "Authorization": f"Basic {encoded}",
                "Content-Type": "application/x-www-form-urlencoded",
            },
            data={
                "grant_type": "refresh_token",
                "refresh_token": refresh_token,
            },
        )
        resp.raise_for_status()
        data = resp.json()

        # Update user_refresh_token key in remy/kroger secret
        import boto3
        aws_client = boto3.client("secretsmanager", region_name=settings.aws_region)
        current = json.loads(aws_client.get_secret_value(SecretId="remy/kroger")["SecretString"])
        current["user_refresh_token"] = data["refresh_token"]
        aws_client.update_secret(SecretId="remy/kroger", SecretString=json.dumps(current))
        return data["access_token"]


def get_kroger_auth_url() -> str:
    """Generate Kroger OAuth authorization URL."""
    settings = get_settings()
    params = {
        "response_type": "code",
        "client_id": settings.kroger_client_id,
        "redirect_uri": REDIRECT_URI,
        "scope": "profile.compact cart.basic:write",
    }
    return f"{KROGER_BASE_URL}/connect/oauth2/authorize?{urlencode(params)}"


async def exchange_kroger_code(code: str):
    """Exchange authorization code for tokens."""
    settings = get_settings()
    creds = f"{settings.kroger_client_id}:{settings.kroger_client_secret}"
    encoded = base64.b64encode(creds.encode()).decode()

    async with httpx.AsyncClient() as client:
        resp = await client.post(
            f"{KROGER_BASE_URL}/connect/oauth2/token",
            headers={
                "Authorization": f"Basic {encoded}",
                "Content-Type": "application/x-www-form-urlencoded",
            },
            data={
                "grant_type": "authorization_code",
                "code": code,
                "redirect_uri": REDIRECT_URI,
            },
        )
        resp.raise_for_status()
        data = resp.json()

    # Update user_refresh_token key in remy/kroger secret
    import boto3
    aws_client = boto3.client("secretsmanager", region_name=settings.aws_region)
    current = json.loads(aws_client.get_secret_value(SecretId="remy/kroger")["SecretString"])
    current["user_refresh_token"] = data["refresh_token"]
    aws_client.update_secret(SecretId="remy/kroger", SecretString=json.dumps(current))
    logger.info("Kroger refresh token saved")


def _extract_image_url(product: dict, size: str = "thumbnail") -> Optional[str]:
    """Extract a product image URL from the images array."""
    images = product.get("images", [])
    # Prefer the default front image
    for img in images:
        if img.get("default") or img.get("perspective") == "front":
            for s in img.get("sizes", []):
                if s.get("size") == size:
                    return s.get("url")
    # Fall back to any image
    for img in images:
        for s in img.get("sizes", []):
            if s.get("size") == size:
                return s.get("url")
    return None


def _extract_nutrition(product: dict) -> Optional[dict]:
    """
    Extract nutrition info from a Kroger product dict.

    Kroger returns nutritionInformation as a list at the product level.
    Each element has: servingSize (quantity+unitOfMeasure) and nutrients[].
    Key nutrient codes: ENER- (calories), PRO- (protein), CHO- (carbs), FAT (fat).
    """
    ni_list = product.get("nutritionInformation", [])
    if not ni_list:
        return None
    ni = ni_list[0]  # Use first (usually only) nutrition panel

    # Format serving size
    sv = ni.get("servingSize", {})
    qty = sv.get("quantity")
    uom = sv.get("unitOfMeasure", {}).get("abbreviation", "")
    serving_size = f"{qty} {uom}".strip() if qty else None

    # Build a lookup from nutrient code → quantity
    nutrient_map: dict = {}
    for n in ni.get("nutrients", []):
        code = n.get("code")
        val = n.get("quantity")
        if code and val is not None:
            nutrient_map[code] = val

    calories = nutrient_map.get("ENER-")
    if calories is None:
        return None  # Skip if no calorie info

    return {
        "calories": int(calories),
        "serving_size": serving_size,
        "protein_g": nutrient_map.get("PRO-"),
        "carbs_g": nutrient_map.get("CHO-"),
        "fat_g": nutrient_map.get("FAT"),
    }


async def get_product_nutrition(product_id: str) -> Optional[dict]:
    """Fetch nutrition info for a specific product via GET /products/{productId}."""
    token = _get_app_token()
    async with httpx.AsyncClient() as client:
        resp = await client.get(
            f"{KROGER_BASE_URL}/products/{product_id}",
            headers={"Authorization": f"Bearer {token}"},
        )
        if resp.status_code != 200:
            logger.warning(f"Kroger product detail returned {resp.status_code} for {product_id}")
            return None
        data = resp.json().get("data", {})

    return _extract_nutrition(data)


async def search_product(query: str, store_id: str = None) -> Optional[dict]:
    """
    Search Kroger product catalog for an ingredient.
    Returns the best match (lowest price, most relevant, non-processed).
    """
    settings = get_settings()
    token = _get_app_token()
    store_id = store_id or settings.kroger_store_id

    params: dict = {"filter.term": query, "filter.limit": 5}
    if store_id:
        params["filter.locationId"] = store_id

    async with httpx.AsyncClient() as client:
        resp = await client.get(
            f"{KROGER_BASE_URL}/products",
            headers={"Authorization": f"Bearer {token}"},
            params=params,
        )
        resp.raise_for_status()
        data = resp.json()

    products = data.get("data", [])
    if not products:
        return None

    # Select best match: prefer non-processed, sort by price
    def score(p: dict) -> float:
        price = p.get("items", [{}])[0].get("price", {}).get("regular", 999)
        name = p.get("description", "").lower()
        # Penalize overly processed variants
        penalty = sum(1 for word in ["flavored", "artificial", "imitation"] if word in name)
        return price + (penalty * 2)

    best = min(products, key=score)
    items = best.get("items", [{}])
    price_info = items[0].get("price", {}) if items else {}

    result: dict = {
        "product_id": best.get("productId"),
        "name": best.get("description"),
        "brand": best.get("brand"),
        "price": price_info.get("regular"),
        "upc": best.get("upc"),
        "image_url": _extract_image_url(best),
        "size": items[0].get("size") if items else None,
    }
    # Extract nutrition directly from search response (no extra API call needed)
    nutrition = _extract_nutrition(best)
    if nutrition:
        result["nutrition"] = nutrition
    return result


async def add_to_cart(items: list[dict]) -> dict:
    """
    Add items to Kroger cart.
    items: [{"upc": "...", "quantity": 1}, ...]
    """
    token = _get_user_token()

    cart_items = [
        {"upc": item["upc"], "quantity": item.get("quantity", 1)}
        for item in items
        if item.get("upc")
    ]

    async with httpx.AsyncClient() as client:
        resp = await client.put(
            f"{KROGER_BASE_URL}/cart/add",
            headers={
                "Authorization": f"Bearer {token}",
                "Content-Type": "application/json",
            },
            json={"items": cart_items},
        )
        resp.raise_for_status()

    logger.info(f"Added {len(cart_items)} items to Kroger cart")
    return {"added": len(cart_items)}
