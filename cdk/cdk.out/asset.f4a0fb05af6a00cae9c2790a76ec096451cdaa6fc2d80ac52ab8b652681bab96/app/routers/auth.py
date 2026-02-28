"""
Auth router — Cognito OAuth callback handlers and Garmin/Kroger auth flows.
"""
from fastapi import APIRouter, Request
from fastapi.responses import RedirectResponse, JSONResponse

router = APIRouter()


@router.get("/callback")
async def cognito_callback(code: str, state: str | None = None):
    """
    Cognito Hosted UI callback. The React SPA handles this directly via
    the Amplify/Cognito JS SDK, but this endpoint exists as a fallback.
    """
    return JSONResponse({"message": "Use the React app to complete login."})


@router.get("/kroger")
async def kroger_auth_start():
    """Initiate Kroger OAuth 2.0 authorization_code flow for cart access."""
    from app.services.kroger import get_kroger_auth_url
    auth_url = get_kroger_auth_url()
    return RedirectResponse(url=auth_url)


@router.get("/kroger/callback")
async def kroger_auth_callback(code: str, state: str | None = None):
    """Exchange Kroger auth code for tokens and store in Secrets Manager."""
    from app.services.kroger import exchange_kroger_code
    await exchange_kroger_code(code)
    return JSONResponse({"message": "Kroger connected successfully."})


@router.post("/garmin/mfa")
async def garmin_mfa(request: Request):
    """Accept Garmin MFA code and complete authentication."""
    body = await request.json()
    mfa_code = body.get("mfa_code", "")
    from app.services.garmin import complete_garmin_mfa
    await complete_garmin_mfa(mfa_code)
    return JSONResponse({"message": "Garmin MFA completed."})
