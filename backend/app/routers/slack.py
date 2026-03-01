"""
Slack router — Event subscriptions, slash commands, and interactive components.

Slack routes do NOT use Cognito JWT auth. Instead, each request is verified
via HMAC-SHA256 signature using the Slack signing secret.
"""
import hashlib
import hmac
import json
import time
from typing import Any

from fastapi import APIRouter, Request, HTTPException, BackgroundTasks
from fastapi.responses import JSONResponse

from app.config import get_settings

router = APIRouter()


def _verify_slack_signature(request_body: bytes, timestamp: str, signature: str) -> bool:
    """Verify the Slack request signature (HMAC-SHA256)."""
    settings = get_settings()
    signing_secret = settings.slack_signing_secret
    if not signing_secret:
        return False

    # Reject if request is older than 5 minutes
    if abs(time.time() - int(timestamp)) > 300:
        return False

    sig_basestring = f"v0:{timestamp}:{request_body.decode('utf-8')}"
    expected = "v0=" + hmac.new(
        signing_secret.encode(),
        msg=sig_basestring.encode(),
        digestmod=hashlib.sha256,
    ).hexdigest()
    return hmac.compare_digest(expected, signature)


async def _get_verified_body(request: Request) -> bytes:
    """Read and verify Slack request body. Raise 403 if invalid."""
    body = await request.body()
    timestamp = request.headers.get("X-Slack-Request-Timestamp", "")
    signature = request.headers.get("X-Slack-Signature", "")
    if not _verify_slack_signature(body, timestamp, signature):
        raise HTTPException(status_code=403, detail="Invalid Slack signature")
    return body


# ── Event Subscriptions ────────────────────────────────────────────────────

@router.post("/events")
async def slack_events(request: Request, background_tasks: BackgroundTasks):
    """Handle Slack event subscriptions (URL verification + events)."""
    body = await request.body()
    payload = json.loads(body)

    # URL verification challenge — respond before signature check.
    # Slack sends this during initial app setup to prove URL ownership.
    if payload.get("type") == "url_verification":
        return JSONResponse({"challenge": payload["challenge"]})

    # Verify signature for all real events
    timestamp = request.headers.get("X-Slack-Request-Timestamp", "")
    signature = request.headers.get("X-Slack-Signature", "")
    if not _verify_slack_signature(body, timestamp, signature):
        raise HTTPException(status_code=403, detail="Invalid Slack signature")

    # Route events to background handler — must respond within 3 seconds
    background_tasks.add_task(_handle_slack_event, payload)
    return JSONResponse({"ok": True})


async def _handle_slack_event(payload: dict):
    """Background handler for Slack events."""
    from app.services.slack_client import handle_event
    await handle_event(payload)


# ── Slash Commands ─────────────────────────────────────────────────────────

@router.post("/commands")
async def slack_commands(request: Request, background_tasks: BackgroundTasks):
    """Handle Slack slash commands."""
    body = await _get_verified_body(request)

    # Slack sends commands as form-encoded
    from urllib.parse import parse_qs
    params = parse_qs(body.decode())
    command = params.get("command", [""])[0]
    text = params.get("text", [""])[0].strip()
    user_id = params.get("user_id", [""])[0]
    response_url = params.get("response_url", [""])[0]

    # Respond immediately with acknowledgment, process in background
    background_tasks.add_task(_handle_slash_command, command, text, user_id, response_url)

    ack_messages = {
        "/plan": "📅 Fetching your meal plan...",
        "/dinner": "🍽️ Looking up tonight's dinner...",
        "/inventory": "📦 Checking inventory...",
        "/replan": "↺ Replanning meals...",
        "/swap": "🔄 Swapping meal...",
        "/log-weight": "⚖️ Logging weight...",
        "/recipe": "📋 Fetching recipe...",
        "/log-food": "🍕 Logging food...",
    }
    ack = ack_messages.get(command, "Processing...")
    return JSONResponse({"response_type": "ephemeral", "text": ack})


async def _handle_slash_command(command: str, text: str, user_id: str, response_url: str):
    """Route slash commands to appropriate handlers."""
    from app.services.slack_client import (
        handle_plan_command,
        handle_dinner_command,
        handle_inventory_command,
        handle_replan_command,
        handle_swap_command,
        handle_log_weight_command,
        handle_recipe_command,
        handle_log_food_command,
    )
    handlers = {
        "/plan": handle_plan_command,
        "/dinner": handle_dinner_command,
        "/inventory": handle_inventory_command,
        "/replan": handle_replan_command,
        "/swap": handle_swap_command,
        "/log-weight": handle_log_weight_command,
        "/recipe": handle_recipe_command,
        "/log-food": handle_log_food_command,
    }
    handler = handlers.get(command)
    if handler:
        await handler(text=text, user_id=user_id, response_url=response_url)


# ── Interactive Components ─────────────────────────────────────────────────

@router.post("/interactive")
async def slack_interactive(request: Request, background_tasks: BackgroundTasks):
    """Handle Slack interactive component payloads (button clicks, etc.)."""
    body = await _get_verified_body(request)

    # Slack sends interactive payloads as URL-encoded `payload` field
    from urllib.parse import parse_qs
    params = parse_qs(body.decode())
    payload_str = params.get("payload", ["{}"])[0]
    payload = json.loads(payload_str)

    # Respond immediately (Slack requires < 3 seconds)
    background_tasks.add_task(_handle_interactive, payload)
    return JSONResponse({"ok": True})


async def _handle_interactive(payload: dict):
    """Route interactive actions to appropriate handlers."""
    from app.services.slack_client import handle_interactive_action
    await handle_interactive_action(payload)
