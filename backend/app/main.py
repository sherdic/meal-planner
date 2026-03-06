"""
Remy Meal Planner — FastAPI Application Entry Point

Deployed as AWS Lambda via Mangum adapter.
All routes are prefixed with /api/ (except /health).
JWT authentication is enforced by API Gateway for /api/* routes.
Slack routes (/api/slack/*) use HMAC signing instead of JWT.
"""
import logging
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from mangum import Mangum

from app.routers import (
    meals,
    schedule,
    inventory,
    health as health_router,
    slack,
    preferences,
    reminders,
    replan,
    auth,
    profile,
    hellofresh,
    dishes,
    kroger,
)

# ── Logging ────────────────────────────────────────────────────────────────
logging.basicConfig(
    level=os.environ.get("LOG_LEVEL", "INFO"),
    format="%(asctime)s %(name)s %(levelname)s %(message)s",
)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application lifespan — runs on Lambda cold start."""
    logger.info("Remy API starting up")
    yield
    logger.info("Remy API shutting down")


# ── App ────────────────────────────────────────────────────────────────────
app = FastAPI(
    title="Remy API",
    description="AI-powered meal planning and grocery ordering",
    version="1.0.0",
    lifespan=lifespan,
    # Disable docs in production (Cognito JWT not compatible with Swagger UI auth)
    docs_url="/api/docs" if os.environ.get("ENVIRONMENT") != "production" else None,
    redoc_url=None,
)

# ── CORS ───────────────────────────────────────────────────────────────────
# Specific origins are also enforced at API Gateway level.
# These permissive settings allow local development.
allowed_origins = [
    "http://localhost:5173",
    "https://localhost:5173",
    "http://localhost:3000",
]
# In production, also allow the CloudFront domain
cloudfront_domain = os.environ.get("CLOUDFRONT_DOMAIN", "")
if cloudfront_domain:
    allowed_origins.append(f"https://{cloudfront_domain}")

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── Global exception handler ───────────────────────────────────────────────
@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    logger.exception(f"Unhandled exception: {exc}")
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error"},
    )


# ── Health check (no auth) ─────────────────────────────────────────────────
@app.get("/health")
async def health_check():
    return {
        "status": "healthy",
        "service": "remy-api",
        "version": "1.0.0",
    }


# ── Routers ────────────────────────────────────────────────────────────────
app.include_router(auth.router, prefix="/api/auth", tags=["auth"])
app.include_router(meals.router, prefix="/api/meals", tags=["meals"])
app.include_router(schedule.router, prefix="/api/schedule", tags=["schedule"])
app.include_router(inventory.router, prefix="/api/inventory", tags=["inventory"])
app.include_router(health_router.router, prefix="/api/health", tags=["health"])
app.include_router(slack.router, prefix="/api/slack", tags=["slack"])
app.include_router(preferences.router, prefix="/api/preferences", tags=["preferences"])
app.include_router(reminders.router, prefix="/api/reminders", tags=["reminders"])
app.include_router(replan.router, prefix="/api/replan", tags=["replan"])
app.include_router(profile.router, prefix="/api/profile", tags=["profile"])
app.include_router(hellofresh.router, prefix="/api/hellofresh", tags=["hellofresh"])
app.include_router(dishes.router, prefix="/api/dishes", tags=["dishes"])
app.include_router(kroger.router, prefix="/api/kroger", tags=["kroger"])


# ── Lambda Handler ─────────────────────────────────────────────────────────
# Mangum wraps the ASGI app for Lambda + API Gateway HTTP API
_mangum_handler = Mangum(app, lifespan="off")


def handler(event, context):
    """Lambda entry point — handles HTTP API (via Mangum) and background jobs.

    Background jobs are invoked asynchronously via boto3 Lambda.invoke with
    InvocationType='Event' so the HTTP path can return 202 immediately without
    hitting the 29-second API Gateway timeout.
    """
    import asyncio

    # Python 3.12+: asyncio.get_event_loop() no longer auto-creates a loop.
    # After asyncio.run() (used in background jobs) the loop is closed, so
    # subsequent invocations on the same warm container have no valid loop.
    # Mangum calls asyncio.get_event_loop() internally → RuntimeError → 500.
    # Ensure a fresh, running event loop exists on every invocation.
    try:
        loop = asyncio.get_event_loop()
        if loop.is_closed():
            raise RuntimeError("closed")
    except RuntimeError:
        asyncio.set_event_loop(asyncio.new_event_loop())

    # Background job: generate meal plan
    if event.get("background_action") == "generate_meal_plan":
        from app.services.planner import generate_meal_plan
        week_id = event["week_id"]
        logger.info(f"Background job: generating meal plan for {week_id}")
        asyncio.run(generate_meal_plan(week_id))
        return {"status": "done", "week_id": week_id}

    # Normal HTTP request — delegate to Mangum
    return _mangum_handler(event, context)
