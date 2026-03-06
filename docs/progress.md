# Remy — Build Progress Log

## SESSION RECOVERY INSTRUCTIONS

**If you are a new Claude Code session resuming this project:**

1. Read `docs/original-prompt.md` first — it contains the complete specification
2. Read this file to find the most recently completed phase
3. Continue with the next phase autonomously — do not re-do completed work
4. Ask no clarifying questions — make the best engineering decisions and document them here

**Current status:** Session 9 COMPLETE (2026-03-05). Frontend visual & functional improvements: code splitting, skeleton loading, animations, stackable toasts, accessibility, bundle optimization. Branch: `feature/skill-improvements`. Session 8: Backend code quality with claude-developer-platform skill. Session 7: Kroger search + images, Garmin weight sync, barcode scan.

---

## Phase 1: Foundation ✅ COMPLETE

**Completed:** 2026-02-28

### What was built

1. **docs/original-prompt.md** — Complete verbatim copy of the build specification

2. **CDK Infrastructure** (`cdk/`)
   - `database_stack.py` — DynamoDB single-table (`remy-main`) with GSI1 (meal_type + last_used_date) and GSI2 (rating + meal_type), TTL enabled. S3 assets bucket.
   - `compute_stack.py` — 7 Lambda functions: main (FastAPI/Mangum 512MB), weekly_planner, hellofresh_selector, kroger_cart, garmin_sync, inventory_depletion, reminder_sender. All share a common IAM role pattern with DynamoDB + Secrets Manager + S3 access.
   - `api_stack.py` — API Gateway HTTP API with Cognito JWT authorizer. Slack routes (`/api/slack/*`) bypass JWT auth (use HMAC signing). Single pre-provisioned Cognito user pool with no self-registration.
   - `frontend_stack.py` — S3 static site + CloudFront distribution with OAC, SPA routing (404→index.html), HTTPS redirect, PriceClass100.
   - `scheduler_stack.py` — EventBridge Schedulers for all 5 cron jobs (ET timezone). Reminder schedules are created dynamically by the reminder config API.
   - `app.py` — CDK app entry point wiring all 5 stacks with correct dependency order.
   - `requirements.txt` — CDK Python dependencies.

3. **FastAPI Backend** (`backend/`)
   - `app/main.py` — FastAPI app with Mangum adapter, CORS middleware, global exception handler, all routers registered
   - `app/config.py` — Settings class with lazy-loading from Secrets Manager (local env fallback for development)
   - `app/db/client.py` — Full DynamoDB single-table access layer with all entity CRUD operations. Handles Decimal ↔ float conversion. `get_db()` cached per Lambda cold start.
   - `app/models/meal.py` — Pydantic models for MealDefinition, MealPlanEntry, BreakfastOption, Ingredient
   - **Routers:**
     - `auth.py` — Cognito callback, Kroger OAuth flow, Garmin MFA
     - `meals.py` — Meal CRUD, meal plan CRUD, breakfast options CRUD
     - `schedule.py` — Weekly schedule + default schedule management
     - `inventory.py` — Inventory CRUD, quantity adjustment, pantry staple toggle
     - `health.py` — Health goals, weight logging, Garmin status/sync/credentials
     - `slack.py` — Slack events, slash commands, interactive components (HMAC verified)
     - `preferences.py` — User preferences (cuisine/protein sliders), meal ratings
     - `reminders.py` — Reminder CRUD + EventBridge Scheduler sync
     - `replan.py` — On-demand replanning endpoint (async background task)
   - **Services:**
     - `claude_client.py` — Anthropic wrapper with Haiku/Sonnet routing, JSON call with auto-retry on parse failure, tenacity retry for connection errors
     - `slack_client.py` — Full Block Kit message templates (7a weekly plan, 7b HelloFresh confirm, 7c Kroger cart, 7e dinner reminder, 7h replan confirm, rating prompt) + all slash command handlers
     - `planner.py` — Claude Sonnet meal planning with full context (goals, inventory, history, ratings, preferences), replan logic with scope handling (single/day/remainder/full_week), leftover tracking
     - `garmin.py` — Garmin Connect auth with session caching, daily activity sync, calorie adjustment calculation
     - `kroger.py` — Kroger OAuth 2.0 (client_credentials + authorization_code), product search with best-match scoring, cart add
     - `hellofresh.py` — Playwright scraping with cookie-based auth, Claude Sonnet meal selection, Slack manual fallback
     - `edamam.py` — Recipe Analysis API with USDA FoodData Central fallback, DynamoDB result caching
     - `inventory.py` — Nightly auto-depletion service, rating prompt trigger
   - **Lambda Handlers** (`lambdas/`):
     - `weekly_planner.py` — Calls generate_meal_plan, sends Slack notification
     - `hellofresh_selector.py` — Calls HelloFresh automation
     - `kroger_cart.py` — Full cart building logic (aggregate ingredients, cross-ref inventory, search Kroger, add to cart, treat item, Slack summary)
     - `garmin_sync.py` — Daily activity sync + calorie adjustment notification
     - `inventory_depletion.py` — Nightly depletion + rating prompts
     - `reminder_sender.py` — Receives EventBridge payload, sends Slack message
   - `requirements.txt` — All Python dependencies

4. **React PWA Frontend** (`frontend/`)
   - `package.json` — React 18, TypeScript, Tailwind CSS, Vite PWA plugin, AWS Amplify v6, React Query v5, Zustand, Lucide icons, date-fns, react-router-dom
   - `vite.config.ts` — Vite config with PWA plugin (manifest inline, service worker, runtime caching for API calls)
   - `tsconfig.json` / `tsconfig.node.json` — TypeScript config
   - `tailwind.config.js` / `postcss.config.js` — Tailwind with custom remy green brand colors
   - `index.html` — PWA meta tags for iOS (apple-mobile-web-app-capable, apple-touch-icon, theme-color)
   - `src/main.tsx` — App entry with Amplify config, React Query client, BrowserRouter
   - `src/index.css` — Tailwind base + component utility classes (btn-primary, btn-secondary, card, input, meal-slot-*)
   - `src/App.tsx` — Amplify Authenticator wrapper (hideSignUp=true), route definitions
   - **Components:**
     - `Layout.tsx` — Sidebar nav (desktop) + bottom tab bar (mobile), sign-out button
     - `MealSlot.tsx` — Meal card with source-based color coding (HF green, home blue, leftover gray), three-dot menu (View Recipe, Mark Cooked, Replan, Skip), nutrition mini-bar
     - `NutritionBar.tsx` — Progress bar for calories/protein vs target (turns orange when over)
     - `ReplanModal.tsx` — Scope selector with reason picker, posts to /api/replan/, shows confirmation
   - **Pages:**
     - `Calendar.tsx` — Full week calendar with desktop 7-column grid + mobile stacked day cards, week navigation, generate plan button, daily nutrition bars, replan actions
     - `HealthGoals.tsx` — Goals form, weight log input + 30-day history, Garmin connection status + sync button
     - `Breakfasts.tsx` — Weekday/Weekend lists with add/edit/delete modal, active toggle
     - `Inventory.tsx` — Search/filter inventory, +/- quantity buttons, pantry staple toggle
     - `Preferences.tsx` — Cuisine + protein preference sliders (1-5), spice tolerance
     - `Ratings.tsx` — Meal rating history with star display
     - `Settings.tsx` — Garmin credentials form, reminder enable/disable toggles (expanded in Phase 2 — see below)
   - **API hooks** (`src/api/`):
     - `client.ts` — Axios instance with Cognito JWT interceptor, 401 redirect
     - `meals.ts` — useMealPlan, useGenerateMealPlan, useUpdateMealSlot, useMeals, useBreakfasts, useCreateBreakfast, useUpdateBreakfast, useDeleteBreakfast, currentWeekId()
     - `health.ts` — useHealthGoals, useUpdateHealthGoals, useWeightHistory, useLogWeight, useGarminStatus, useTriggerGarminSync
     - `inventory.ts` — useInventory, useAddInventoryItem, useAdjustInventory, useTogglePantryStaple
   - **State** (`src/store/`):
     - `weekStore.ts` — Zustand store for current week navigation (next/prev/today)

5. **Scripts** (`scripts/`)
   - `bootstrap.sh` — Interactive secrets setup (prompts for all API keys, creates in Secrets Manager, handles create-or-update)
   - `seed_db.py` — Seeds user profile, health goals, preferences, 5 weekday breakfasts, 4 weekend breakfasts, 30+ pantry staples, 3 default reminders, default weekly schedule
   - `setup_slack.py` — Prints Slack app configuration instructions with URLs

6. **Documentation** (`docs/`)
   - `original-prompt.md` — Verbatim copy of full specification
   - `setup.md` — Step-by-step deployment guide (prerequisites, all 10 setup phases, troubleshooting, maintenance)
   - `README.md` — Architecture diagram, tech stack table, quick start guide

### Architecture Decisions (deviations/extensions from spec)

1. **CDK `compute_stack.py` uses zip deployment for all Lambdas including HelloFresh** — The spec calls for a Docker container image for HelloFresh (due to Playwright size). For Phase 1, we use a regular zip deployment as a placeholder. Phase 4 should convert `hellofresh_fn` to a container image Lambda. The service code is complete and ready; only the CDK deployment mode needs updating.

2. **AWS Amplify v6 for Cognito** — Used `@aws-amplify/ui-react` Authenticator component with `hideSignUp=true` for the single-user login flow. This is the most robust approach for Cognito Hosted UI integration with React.

3. **`get_db()` returns synchronous DynamoDB client** — The spec doesn't specify async DynamoDB, and `boto3` DynamoDB resource is synchronous. All database operations use `await db.method()` syntax in async routers, but internally the DynamoDB calls are synchronous. This is fine for Lambda — the event loop isn't blocked because Lambda runs each invocation sequentially. In Phase 2, we could optionally use `aioboto3` for true async, but it adds complexity for minimal benefit.

4. **Replan service uses background FastAPI tasks** — The `/api/replan/` endpoint returns immediately with a "processing" status and runs the actual replan as a FastAPI BackgroundTask. This avoids Slack's 3-second timeout issue for interactive buttons.

5. **`hmac.new()` → `hmac.HMAC()` fix needed** — The `slack.py` router uses `hmac.new()` which should be `hmac.HMAC()`. Minor typo to fix in Phase 4 when testing Slack integration.

### Known Issues / TODOs for Future Phases

- [ ] HelloFresh Lambda should be converted to container image (CDK compute_stack.py)
- [ ] `WeeklySchedule.tsx` component — could add per-week schedule override UI on Calendar page
- [x] ~~`RecipeCard.tsx` not yet created~~ — done in Phase 2
- [x] ~~`manifest.json` in `public/` not yet created~~ — present (created in Phase 1)
- [x] ~~PWA icons need to be generated~~ — done in Phase 2 (remy.png copied to all icon sizes)
- [x] ~~`frontend/src/api/schedule.ts` not yet created~~ — done in Phase 2
- [x] ~~`hmac.new()` in `slack.py`~~ — not a real bug; real issue was challenge check order (fixed in deployment session)
- [x] ~~Kroger OAuth redirect URI hardcodes `remy-app.example.com`~~ — updated to actual API Gateway URL

### Files Created in Phase 1

**CDK:**
- `cdk/app.py`
- `cdk/requirements.txt`
- `cdk/stacks/__init__.py`
- `cdk/stacks/database_stack.py`
- `cdk/stacks/compute_stack.py`
- `cdk/stacks/api_stack.py`
- `cdk/stacks/frontend_stack.py`
- `cdk/stacks/scheduler_stack.py`

**Backend:**
- `backend/requirements.txt`
- `backend/app/__init__.py`
- `backend/app/main.py`
- `backend/app/config.py`
- `backend/app/db/__init__.py`
- `backend/app/db/client.py`
- `backend/app/models/__init__.py`
- `backend/app/models/meal.py`
- `backend/app/routers/__init__.py`
- `backend/app/routers/auth.py`
- `backend/app/routers/meals.py`
- `backend/app/routers/schedule.py`
- `backend/app/routers/inventory.py`
- `backend/app/routers/health.py`
- `backend/app/routers/slack.py`
- `backend/app/routers/preferences.py`
- `backend/app/routers/reminders.py`
- `backend/app/routers/replan.py`
- `backend/app/services/__init__.py`
- `backend/app/services/claude_client.py`
- `backend/app/services/slack_client.py`
- `backend/app/services/planner.py`
- `backend/app/services/garmin.py`
- `backend/app/services/kroger.py`
- `backend/app/services/hellofresh.py`
- `backend/app/services/edamam.py`
- `backend/app/services/inventory.py`
- `backend/lambdas/__init__.py`
- `backend/lambdas/weekly_planner.py`
- `backend/lambdas/hellofresh_selector.py`
- `backend/lambdas/kroger_cart.py`
- `backend/lambdas/garmin_sync.py`
- `backend/lambdas/inventory_depletion.py`
- `backend/lambdas/reminder_sender.py`

**Frontend:**
- `frontend/package.json`
- `frontend/vite.config.ts`
- `frontend/tsconfig.json`
- `frontend/tsconfig.node.json`
- `frontend/tailwind.config.js`
- `frontend/postcss.config.js`
- `frontend/index.html`
- `frontend/src/main.tsx`
- `frontend/src/index.css`
- `frontend/src/App.tsx`
- `frontend/src/store/weekStore.ts`
- `frontend/src/components/Layout.tsx`
- `frontend/src/components/MealSlot.tsx`
- `frontend/src/components/NutritionBar.tsx`
- `frontend/src/components/ReplanModal.tsx`
- `frontend/src/api/client.ts`
- `frontend/src/api/meals.ts`
- `frontend/src/api/health.ts`
- `frontend/src/api/inventory.ts`
- `frontend/src/pages/Calendar.tsx`
- `frontend/src/pages/HealthGoals.tsx`
- `frontend/src/pages/Breakfasts.tsx`
- `frontend/src/pages/Inventory.tsx`
- `frontend/src/pages/Preferences.tsx`
- `frontend/src/pages/Ratings.tsx`
- `frontend/src/pages/Settings.tsx`

**Scripts & Docs:**
- `scripts/bootstrap.sh`
- `scripts/seed_db.py`
- `scripts/setup_slack.py`
- `docs/original-prompt.md`
- `docs/setup.md`
- `docs/progress.md` (this file)
- `README.md`

---

## Post-Phase-1 Fixes (2026-02-28)

### Secrets consolidated to one-per-service

Reduced AWS Secrets Manager from 14 individual secrets to 6 grouped JSON secrets
to cut cost from ~$5.60/month to ~$2.40/month.

**New secret layout:**

| Secret | Keys |
|--------|------|
| `remy/anthropic` | `api_key` |
| `remy/slack` | `bot_token`, `signing_secret`, `user_id` |
| `remy/edamam` | `app_id`, `app_key` |
| `remy/kroger` | `client_id`, `client_secret`, `store_id`, `user_refresh_token` |
| `remy/garmin` | `email`, `password`, `session_token` |
| `remy/hellofresh` | `email`, `password`, `session_cookies` |

**Files changed:**
- `backend/app/config.py` — refactored to load one dict per service; public properties unchanged
- `backend/app/services/garmin.py` — `_save_session_token` does read-modify-write on `remy/garmin`
- `backend/app/services/kroger.py` — both token-save calls do read-modify-write on `remy/kroger`
- `backend/app/services/hellofresh.py` — `_save_hellofresh_cookies` does read-modify-write on `remy/hellofresh`
- `backend/app/routers/health.py` — `save_garmin_credentials` does read-modify-write on `remy/garmin`
- `scripts/bootstrap.sh` — creates 6 JSON secrets instead of 14 plain strings
- `cdk/stacks/database_stack.py` — updated `_secret_names` list
- `docs/setup.md` — updated Phase 3 to document new secret layout

### Other fixes
- Added `cdk/cdk.json` with `{"app": "python app.py"}` — was missing, caused `--app is required` error on deploy
- Fixed `S3OriginAccessControl` in `frontend_stack.py` — removed `signing_behavior` / `signing_protocol` args not supported in aws-cdk-lib 2.240.0
- Fixed empty-string placeholder secrets in `bootstrap.sh` (AWS requires min length 1) — now uses `"PENDING"`
- Added required-field validation to `read_secret()` in `bootstrap.sh` — loops until non-empty input

---

## Deployment Session Fixes (2026-02-28)

Infrastructure deployed successfully. The following bugs were found and fixed during live testing.

### 1. Slack URL Verification Challenge Failure

**Symptom:** Slack Event Subscriptions showed "Your URL didn't respond with the value of the challenge parameter."

**Root cause:** `backend/app/routers/slack.py` called `_get_verified_body()` (HMAC signature check) *before* checking for the `url_verification` challenge type. During initial Slack verification, the signing secret may not yet be loaded, causing a 403 before the challenge response could be returned.

**Fix:** Moved the `url_verification` check to the top of the handler, before any signature verification. The Slack challenge is now returned immediately; all real events are verified normally afterward.

```python
@router.post("/events")
async def slack_events(request: Request, background_tasks: BackgroundTasks):
    body = await request.body()
    payload = json.loads(body)
    # URL verification challenge — respond BEFORE signature check
    if payload.get("type") == "url_verification":
        return JSONResponse({"challenge": payload["challenge"]})
    # Verify HMAC for all real events
    if not _verify_slack_signature(body, timestamp, signature):
        raise HTTPException(status_code=403, detail="Invalid Slack signature")
    ...
```

**File:** `backend/app/routers/slack.py`

---

### 2. Lambda `No module named 'fastapi'` — Missing pip install in CDK

**Symptom:** Every Lambda invocation returned HTTP 500 with `No module named 'fastapi'` in CloudWatch.

**Root cause:** `lambda_.Code.from_asset("../backend")` only zips the source directory; it never runs `pip install`, so no third-party dependencies were included.

**Fix:** Added a `_backend_code()` helper in `compute_stack.py` using CDK `BundlingOptions` to run `pip install` inside the official Lambda Docker image before packaging:

```python
def _backend_code() -> lambda_.AssetCode:
    return lambda_.Code.from_asset(
        _BACKEND_DIR,
        bundling=cdk.BundlingOptions(
            image=lambda_.Runtime.PYTHON_3_12.bundling_image,
            user="root",
            command=[
                "bash", "-c",
                "pip install -r requirements.txt -t /asset-output --quiet"
                " --retries 5 --timeout 60"
                " && cp -au . /asset-output",
            ],
        ),
    )
```

All 7 Lambda functions now use `code=_backend_code()`.

**File:** `cdk/stacks/compute_stack.py`

---

### 3. Docker SSL Bundling Failures (Windows Workaround)

**Symptom:** CDK bundling intermittently failed with `ssl.SSLError: [SSL] record layer failure (_ssl.c:2580)` during `pip install` inside Docker Desktop on Windows.

**Workaround (when Docker SSL fails):** Download the existing Lambda zip, patch files, re-zip, upload to S3, update Lambda directly:

```bash
# Download current zip
aws lambda get-function --function-name remy-main \
  --query 'Code.Location' --output text | xargs curl -o /tmp/lambda.zip

# Extract, patch files, re-zip
cd /tmp && mkdir lambda_patch && cd lambda_patch
unzip ../lambda.zip
# Edit files as needed...
zip -r ../lambda_patched.zip .

# Upload via S3 (zip is ~94MB, over Lambda's 50MB direct limit)
aws s3 cp /tmp/lambda_patched.zip s3://remy-frontend-777952611262/lambda-patch.zip
aws lambda update-function-code \
  --function-name remy-main \
  --s3-bucket remy-frontend-777952611262 \
  --s3-key lambda-patch.zip
```

Note: Must also re-zip with the Lambda Python venv's `zipfile` module if the system Python is 3.14+ (some dependencies require Rust to compile natively).

**Alternative:** Deploy only the API stack (no bundling): `cdk deploy RemyApiStack --require-approval never --exclusively`

---

### 4. Kroger OAuth Returns 401 — Route Protected by Cognito

**Symptom:** Navigating to `/api/auth/kroger` returned `{"message":"Unauthorized"}`.

**Root cause:** The catch-all `/api/{proxy+}` route in `api_stack.py` has a Cognito JWT authorizer. The Kroger OAuth flow is a browser redirect (no JWT), so it was being rejected.

**Fix:** Added explicit unauthenticated routes for the Kroger OAuth endpoints *before* the catch-all:

```python
# Kroger OAuth redirect endpoints — no JWT (browser redirect flow)
self.http_api.add_routes(
    path="/api/auth/kroger",
    methods=[apigwv2.HttpMethod.GET],
    integration=lambda_integration,
)
self.http_api.add_routes(
    path="/api/auth/kroger/callback",
    methods=[apigwv2.HttpMethod.GET],
    integration=lambda_integration,
)
```

**File:** `cdk/stacks/api_stack.py`

---

### 5. Kroger OAuth — REDIRECT_URI and Scope

**Issues fixed in `backend/app/services/kroger.py`:**

1. **REDIRECT_URI** — Updated from placeholder `remy-app.example.com` to actual API Gateway URL:
   ```python
   REDIRECT_URI = "https://we4lru4mb9.execute-api.us-east-1.amazonaws.com/api/auth/kroger/callback"
   ```
   This value must also be registered exactly in the Kroger Developer Portal under "Redirect URIs".

2. **OAuth scope** — `product.compact cart.basic:write` caused Kroger's OAuth UI to show "technical difficulties". Root cause: Kroger's OAuth flow requires `profile.compact` to identify the user during authorization, even if you only need cart access. Working scope:
   ```python
   "scope": "profile.compact cart.basic:write"
   ```

**Status:** Kroger OAuth completes successfully. Refresh token is saved to `remy/kroger` Secrets Manager secret and auto-populates on future cart builds.

---

### 6. Slack App Home — "Sending messages to this app has been turned off"

**Fix:** No code change. In the Slack App settings → App Home → enable **"Allow users to send Slash commands and messages from the messages tab"**. This enables DM-style messaging with the bot.

---

### Deployed Resource IDs (for reference)

| Resource | Value |
|----------|-------|
| API Gateway URL | `https://we4lru4mb9.execute-api.us-east-1.amazonaws.com` |
| CloudFront URL | `https://d1t0hzpuy75st9.cloudfront.net` |
| CloudFront Distribution ID | `E1O4DGLSFOW17V` |
| S3 Website Bucket | `remy-frontend-777952611262` |
| Cognito User Pool ID | `us-east-1_x5wW2beN4` |
| Cognito App Client ID | `3sisgckvfjteggsvcjkrmoan6j` |
| Cognito Domain | `remy-app.auth.us-east-1.amazoncognito.com` |
| DynamoDB Table | `remy-main` |

---

## Phase 2: Core Data Layer ✅ COMPLETE

**Completed:** 2026-02-28

### What was built / changed

1. **remy.png as PWA favicon and app icons**
   - `docs/remy.png` copied to `frontend/public/icons/icon-192.png`, `icon-512.png`, `apple-touch-icon.png`
   - `frontend/index.html` — added `<link rel="shortcut icon">` for browser tab icon
   - `frontend/src/App.tsx` — Authenticator login header now shows remy.png image instead of "R" letter initial

2. **`frontend/src/api/schedule.ts`** (new)
   - React Query hooks for the schedule API: `useWeekSchedule`, `useUpdateWeekSchedule`, `useUpdateDaySchedule`, `useDefaultSchedule`, `useUpdateDefaultSchedule`
   - Exports `DaySchedule` and `WeekSchedule` TypeScript interfaces

3. **`frontend/src/components/RecipeCard.tsx`** (new)
   - Modal component showing full recipe details for any meal plan slot
   - Fetches meal plan data then optionally loads full meal definition for recipe steps
   - Shows: source badge, cuisine, nutrition pills (cal/protein/carbs/fat), quick stats (prep time, servings), ingredients list, numbered step-by-step instructions, tips box, notes
   - Empty state when no recipe data exists (with HF-specific message to check the app)
   - Wired up in `Calendar.tsx` — "View Recipe" in MealSlot three-dot menu now opens RecipeCard

4. **`frontend/src/pages/Calendar.tsx`** (updated)
   - Added `RecipeCard` import
   - Added `RecipeState` interface and `recipe` state
   - Added `openRecipe()` handler
   - Passes `onViewRecipe={openRecipe}` to both desktop and mobile `MealSlot` components
   - Renders `RecipeCard` modal when `recipe.open` is true

5. **`backend/app/routers/profile.py`** (new)
   - `GET /api/profile/` — returns user profile (name, email, timezone)
   - `PUT /api/profile/` — saves user profile to DynamoDB (USER#scott / PROFILE)
   - Returns defaults (Scott, America/New_York) if no profile exists yet

6. **`backend/app/main.py`** (updated)
   - Imports and registers `profile` router with prefix `/api/profile`

7. **`frontend/src/pages/Settings.tsx`** (expanded)
   - Added **Profile section**: name, timezone (dropdown), email; save via `PUT /api/profile/`
   - Added **Default Weekly Schedule section**: per-day lunch/dinner toggle switches, saved via `PUT /api/schedule/defaults/`; uses `useDefaultSchedule` + `useUpdateDefaultSchedule` hooks
   - Reminders section now shows reminder message text instead of cron expression (more readable)
   - All save buttons show a "Saved!" confirmation state for 2 seconds

8. **`backend/app/services/garmin.py`** (minor)
   - Updated docstring to correctly reference `remy/garmin` JSON secret (was incorrectly referencing old individual secret names)

### Verification

- All three services (garmin.py, kroger.py, hellofresh.py) confirmed to use read-modify-write on grouped JSON secrets
- `config.py` loads all 6 grouped secrets correctly (done in post-Phase-1 fixes)
- `db/client.py` covers all entity types including profile, health goals, inventory, breakfasts, schedule, meals, ratings, weight, Garmin, reminders, treats, HelloFresh, replan
- `seed_db.py` seeds user profile, health goals, preferences, 5 weekday + 4 weekend breakfasts, 30+ pantry staples, 3 reminders, default weekly schedule

### Files changed in Phase 2

**New files:**
- `frontend/public/icons/icon-192.png` (remy.png copy)
- `frontend/public/icons/icon-512.png` (remy.png copy)
- `frontend/public/icons/apple-touch-icon.png` (remy.png copy)
- `frontend/src/api/schedule.ts`
- `frontend/src/components/RecipeCard.tsx`
- `backend/app/routers/profile.py`

**Modified files:**
- `frontend/index.html` — added shortcut icon link
- `frontend/src/App.tsx` — login header shows remy.png
- `frontend/src/pages/Calendar.tsx` — RecipeCard modal wired up
- `frontend/src/pages/Settings.tsx` — Profile + Default Schedule sections added
- `backend/app/main.py` — profile router registered
- `backend/app/services/garmin.py` — docstring fix

---

## Post-Phase-2 Deployment Fixes (2026-03-01)

Production verification session found and resolved three layered issues that caused all API calls to fail silently. The app now fully works in production.

### 1. API Gateway CORS OPTIONS Preflight → 401 (Root Cause)

**Symptom:** `fetch()` from the browser threw `TypeError: Failed to fetch` for all API calls. Looked like a network error, not an auth error.

**Root cause:** HTTP API Gateway routes defined as `ANY /api/{proxy+}` with a JWT authorizer intercept OPTIONS requests too. When a browser makes a cross-origin request with an `Authorization` header, it first sends an OPTIONS preflight. API Gateway ran the JWT authorizer on the preflight, returning 401. The browser then blocked the actual request entirely.

**Diagnosis:** `curl -X OPTIONS` revealed `HTTP/2 401` even though the CORS headers were present. The CORS headers being returned by a 401 is misleading — the browser still blocks the request.

**Fix:** Added an explicit `OPTIONS /api/{proxy+}` route with `authorization_type=NONE` before the `ANY` catch-all route. HTTP API matches the most specific method first, so OPTIONS requests bypass JWT auth.

Applied live via:
```bash
aws apigatewayv2 create-route \
  --api-id we4lru4mb9 \
  --route-key "OPTIONS /api/{proxy+}" \
  --target "integrations/1rvm5kr" \
  --authorization-type NONE
```

**CDK fix:** `cdk/stacks/api_stack.py` — added explicit OPTIONS route before the JWT-authorized ANY route.

---

### 2. Service Worker Intercepting API Calls → 503

**Symptom:** Even after CORS was fixed, performance API showed API calls completing in ~82ms but with `transferSize: 0`. Some returned 503.

**Root cause:** `vite.config.ts` had a Workbox `runtimeCaching` rule for all `execute-api.amazonaws.com` URLs using the `NetworkFirst` strategy. When the Workbox service worker intercepted JWT-authenticated requests and encountered an error (the CORS preflight failure above was also causing SW errors), `NetworkFirst` fell back to the empty cache and returned a synthetic 503.

**Fix:** Removed the `runtimeCaching` entry entirely from `vite.config.ts`. API calls with JWT tokens must never go through a service worker cache — the SW has no auth context and caching JWT-authenticated responses is a security risk.

```typescript
workbox: {
  globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
  // API calls carry JWT tokens and must never be served from SW cache.
  runtimeCaching: [],
},
```

Cleared the old SW from the browser manually, rebuilt frontend, redeployed.

**CDK/build fix:** `frontend/vite.config.ts` — `runtimeCaching: []`.

---

### 3. CloudFront Missing /api/* Behavior (Discovered Along the Way)

**Symptom:** Direct fetch to `https://d1t0hzpuy75st9.cloudfront.net/api/profile` returned 200 but with `<!doctype html>` body — the S3 index.html.

**Root cause:** The app's `VITE_API_URL` is the API Gateway URL (direct), so this wasn't the primary failure mode. But it meant any relative `/api/*` URL would hit S3 via CloudFront and get `index.html` served back (due to the 404→200 error response config), making debugging extremely confusing.

**Fix:** Added an API Gateway origin and `/api/*` cache behavior to CloudFront:
- `CachingDisabled` policy — API responses must never be cached at the edge
- `AllViewerExceptHostHeader` origin request policy — forwards Authorization header, not the CloudFront hostname
- All HTTP methods allowed

Applied live via `aws cloudfront update-distribution`.

**CDK fix:** `cdk/stacks/frontend_stack.py` — added `api_origin` (HttpOrigin) and `additional_behaviors={"/api/*": ...}`. Used `cdk.Fn.select(2, cdk.Fn.split("/", api_url))` to extract the domain from the CFN token URL.

---

### CORS Configuration Also Updated

Previously, `api_stack.py` was missing the CloudFront origin in `allow_origins`. This was fixed in the previous deployment session (via `aws apigatewayv2 update-api`). The CDK code already reflects this (cloudfront_domain parameter flows through).

### Live Changes Applied This Session

| Change | Method |
|--------|--------|
| Added `OPTIONS /api/{proxy+}` route (no auth) | `aws apigatewayv2 create-route` |
| Removed SW API caching, rebuilt frontend | `npm run build` + `aws s3 sync` + CloudFront invalidation |
| Added CloudFront `/api/*` → API Gateway behavior | `aws cloudfront update-distribution` |
| Lambda env var `CLOUDFRONT_DOMAIN` set | `aws lambda update-function-configuration` |

### Verified Working in Production

- ✅ Profile (Name, Timezone) loads and persists
- ✅ Default Weekly Schedule loads and persists
- ✅ Calendar shows meal plan for Week of Feb 23, 2026 (2026-W09)
- ✅ Reminders show: Kroger Order, HelloFresh Review, Weight Log

---

## Phase 3: Meal Library ✅ COMPLETE

**Completed:** 2026-03-01

### What was built

1. **Meal Library CRUD page** (`frontend/src/pages/Meals.tsx`) — full CRUD UI with search, cuisine filter, add/edit/delete modal
2. **15 home-cooked dinners seeded** to DynamoDB with correct key structure (SK=META, GSI1PK=MEAL_TYPE#dinner)
3. **goal_type + use_all_perishables** fields added to HealthGoals
4. **servings field** added to Profile/Settings (1-6 people)
5. **planner.py updated** to pull from meal library and use servings/goal_type/use_all_perishables in Claude prompt
6. **db/client.py paginated scan fix** — list_meals now paginates instead of using Limit=50 evaluated
7. **App icons replaced** with remy_claude.png

### Known Blocker
Generate Plan fails because Anthropic API credit balance is $0. Top up at console.anthropic.com.

---

## Phase 4: Slack Integration ✅ COMPLETE

**Completed:** 2026-03-01

### What was built

1. **Slack user_id fixed** — was stored as username "scott.herdic"; corrected to real User ID `U0AHVTP7TU4` in remy/slack Secrets Manager secret. DMs now work.

2. **`/log-food` command** (`slack.py` + `slack_client.py`)
   - Usage: `/log-food pizza slice 285 12` (name, optional calories, optional protein)
   - Saves to DynamoDB: `PK=FOODLOG#{date}` `SK=ENTRY#{uuid}`
   - `db/client.py` — `save_food_log_entry`, `list_food_log`, `delete_food_log_entry` added

3. **Recipe URL parsing via Slack** (`slack_client.py` `handle_event`)
   - Handles `app_mention` and `message` events containing URLs
   - Fetches URL, strips HTML, sends to Claude to extract recipe JSON
   - Sends Block Kit prompt: "Add to Meal Library?" with Yes/Skip buttons
   - `add_recipe_from_url` interactive action saves meal to DynamoDB
   - Requires Anthropic API credits (graceful error message when unavailable)

4. **Kroger always_stock toggle** (Inventory page)
   - New `PATCH /inventory/{id}/toggle-always-stock` endpoint
   - `useToggleAlwaysStock` hook in `frontend/src/api/inventory.ts`
   - Shopping cart icon button per item in Inventory.tsx
   - "Kroger skip" badge shown on items with `always_stock=true`
   - These items are excluded from the Kroger cart builder

### Files changed in Phase 4

**Backend:**
- `backend/app/routers/slack.py` — added /log-food to ack_messages + handlers
- `backend/app/routers/inventory.py` — added toggle-always-stock endpoint
- `backend/app/services/slack_client.py` — handle_log_food_command, _extract_url, recipe_url_prompt_message, _parse_recipe_url, handle_event (URL detection), add_recipe_from_url interactive handler
- `backend/app/db/client.py` — save_food_log_entry, list_food_log, delete_food_log_entry

**Frontend:**
- `frontend/src/api/inventory.ts` — useToggleAlwaysStock hook
- `frontend/src/pages/Inventory.tsx` — shopping cart toggle button, always_stock badge, ShoppingCart icon import
- `frontend/src/pages/HealthGoals.tsx` — auto-fill current weight from last log, protein g/kg display

### Asana tasks checked off this session (8 of 13 total)

| Task | Status |
|------|--------|
| MOD: Use remy_claude.png as app icon | ✅ Done |
| FEATURE: Add goals (calorie deficit, use all perishables) | ✅ Done |
| FEATURE: Recipe URL via Slack → meal library | ✅ Done |
| FEATURE: Number of people for meal plan | ✅ Done |
| FEATURE: Ability to add staples to Kroger Order | ✅ Done |
| FEATURE: Log food/meal via Slack for calorie tracking | ✅ Done |
| MOD: Current weight uses last logged weight | ✅ Done |
| MOD: Protein displayed in g/kg body weight | ✅ Done |

**Remaining Asana tasks (open):**
- FEATURE: Get weight from Garmin (garmin.py ready; needs Garmin credentials) — deferred

**Asana tasks completed this session (3 more, total 11/13):**
| Task | Status |
|------|--------|
| FEATURE: Override default weekly schedule in calendar | ✅ Done |
| FEATURE: Upload grocery receipt → adjust inventory via Claude vision | ✅ Done |
| LOW PRIORITY: Ability to use Claude to interact with Remy conversationally | ✅ Done |

---

## Phase 5: Learning & Polish — PARTIAL (2026-03-01)

### Completed in this session

1. **Calendar per-week schedule overrides** — Coffee/UtensilsCrossed toggles per day; calls `PATCH /schedule/{week_id}/{day}`. Works on desktop grid and mobile day cards.

2. **Receipt photo → inventory (Claude Vision)** — `POST /inventory/receipt` accepts multipart image, calls Claude Sonnet with base64 image block, returns parsed items as JSON. `POST /inventory/receipt/confirm` bulk-saves selected items. Frontend: Receipt button in Inventory header, file input, parse state, confirmation modal with per-item checkboxes and editable quantity/unit.

3. **Conversational Claude via Slack DMs** — `handle_event` now detects when a DM has no URL and routes to `_chat_with_remy()`. Context includes today's date, calorie/protein goals, inventory list, and current week's meal plan. Replies using Claude Sonnet with 512 max tokens.

### Files changed in Phase 5

**Backend:**
- `backend/app/routers/inventory.py` — `POST /receipt`, `POST /receipt/confirm`
- `backend/app/routers/health.py` — `POST /nutrition-summary` (Slack weekly summary)
- `backend/app/routers/preferences.py` — `meal_name` stored in ratings
- `backend/app/services/slack_client.py` — `_chat_with_remy()`, updated `handle_event()` with DM conversation routing

**Frontend:**
- `frontend/src/pages/Calendar.tsx` — per-day schedule toggles; Mark Cooked / Skip / Rate handlers
- `frontend/src/pages/Inventory.tsx` — receipt upload button, confirmation modal, always_stock badge + toggle
- `frontend/src/pages/Settings.tsx` — reminder create/delete UI with time+day picker; weekly nutrition summary button
- `frontend/src/pages/Ratings.tsx` — display meal_name instead of meal_id
- `frontend/src/components/MealSlot.tsx` — Mark Cooked, Skip, inline star rating popup

---

## Phase 5 Remaining: Learning & Polish — NOT YET STARTED

Tasks:
1. Ratings system (UI done in Ratings.tsx; needs Slack prompts after depletion)
2. Preferences page and Claude learning loop (Preferences.tsx done)
3. Reminder configuration UI (Settings.tsx has toggle; needs full reminder management UI)
4. Inventory depletion automation (inventory.py + inventory_depletion.py complete)
5. Weekly nutrition summary reports (Slack 7f message template)
6. Cost monitoring Lambda
7. PWA icons for iPhone bookmarking
8. Final testing, bug fixes
9. Update docs/progress.md and mark complete

---

## Post-Phase-5 Bug Fixes & New Features (2026-03-02)

### Bug Fixes

#### 1. Lambda crash — `python_multipart` missing from zip

**Symptom:** All API endpoints returning 500. `python-multipart` import failing even though `multipart/` directory was in zip.

**Root cause:** `multipart/__init__.py` is a thin stub: `from python_multipart import *`. Only the stub was in the zip; the actual `python_multipart/` implementation package was missing.

**Fix:** Added `python_multipart/` to `EXTRA_DIRS` in `C:/tmp/patch_lambda.py` so both packages are included. Also fixed `PATCH_FILES` to include `hellofresh.py` and `main.py`.

**Impact:** Unblocked ALL endpoints simultaneously — Garmin save, calendar load, receipt upload, plan generation were all broken by this.

---

#### 2. Garmin session API changed in garminconnect 0.2.22

**Symptom:** `'Garmin' object has no attribute 'get_session_token'`

**Root cause:** `garminconnect==0.2.22` moved to `garth` backend. `get_session_token()` removed; session now serialized via `client.garth.dump()` (returns dict). `resume_login()` also removed; MFA now uses `return_on_mfa=True` constructor + `login(mfa_token=code)`.

**Fix in `backend/app/services/garmin.py`:**
- `client.login(session_token)` → `client.login(tokenstore=json.loads(session_data_str))`
- `client.get_session_token()` → `json.dumps(client.garth.dump())`
- `complete_garmin_mfa` rewritten to use `return_on_mfa=True` + `login(mfa_token=code)`

Deployed via separate `C:/tmp/patch_garmin_sync.py` targeting `remy-garmin-sync` Lambda.

---

#### 3. DynamoDB scan — wrong `FilterExpression` syntax

**Symptom:** "Failed to load HF boxes" immediately after HelloFresh feature deployed.

**Root cause:** `list_hf_boxes` used `FilterExpression="begins_with(PK, :prefix)"` (string form, DynamoDB query language syntax). The boto3 resource API requires condition expression objects.

**Fix in `backend/app/db/client.py`:**
```python
# Wrong:
FilterExpression="begins_with(PK, :prefix)"
# Correct:
FilterExpression=Attr("PK").begins_with("HFBOX#")
```

---

#### 4. Receipt parsing — Claude returns mixed text + JSON

**Symptom:** "Could not parse receipt. Try a clearer photo."

**Root cause:** Claude sometimes returns prose before the JSON array (e.g., "Here are the items I found: [...]"). `json.loads()` failed on the full response.

**Fix in `backend/app/routers/inventory.py`:** Added regex fallback to extract `[...]` array from mixed-text responses. Also improved error message to include a preview of Claude's actual response for easier debugging.

---

#### 5. Slack Interactivity not configured

**Symptom:** Slack buttons showed "This app is not configured to handle interactive responses."

**Fix:** Navigated to api.slack.com/apps/A0AHQ8CG0PQ/interactive-messages, toggled Interactivity ON, set Request URL to `https://we4lru4mb9.execute-api.us-east-1.amazonaws.com/slack/interactive`.

---

### New Features

#### 1. HelloFresh Box Tracker (new page)

Full delivery tracking with DynamoDB storage (`PK=HFBOX#{delivery_date}`, `SK=USER#scott`).

**Backend:**
- `backend/app/routers/hellofresh.py` — full CRUD: list, create, get, update, patch-status, patch-meal-status, patch-free-item-status, delete, pending-meals
- `backend/app/db/client.py` — `list_hf_boxes`, `get_hf_box`, `save_hf_box`, `delete_hf_box`
- `backend/app/main.py` — registered `/api/hellofresh` router

**Frontend:**
- `frontend/src/api/hellofresh.ts` — React Query hooks for all endpoints
- `frontend/src/pages/HelloFresh.tsx` — BoxCard, AddBoxForm, pending meals callout
- `frontend/src/App.tsx` — `/hellofresh` route added
- `frontend/src/components/Layout.tsx` — "HelloFresh" nav item with ShoppingBag icon

**Planner integration:** `planner.py` fetches pending HF meals by name and includes them in Claude's planning prompt. Uses exact meal names in plan output.

---

#### 2. Variable meal count per HF box

**Before:** Fixed 3 meal inputs in AddBoxForm.

**After:** Dynamic array starting at 3, with:
- **✕ button** next to each meal row to remove (minimum 1 kept)
- **"+ Add another meal"** button at the bottom to add more
- Supports 4, 5, or any number of meals per box

---

#### 3. Free item tracking per HF box

HF includes a free item each week (breakfast, snack, dessert, lunch, or other).

**Model added (`HFFreeItem`):**
```python
class HFFreeItem(BaseModel):
    name: str
    meal_type: str = "snack"   # breakfast | snack | dessert | lunch | other
    status: str = "pending"    # pending | used | skipped
```

**UI (AddBoxForm):** Checkbox "Include free item this week" → reveals name input + meal_type dropdown.

**UI (BoxCard):** Gift icon + color-coded type badge. "Mark Used" / "Skip" buttons appear once box is delivered.

**Endpoint:** `PATCH /api/hellofresh/boxes/{delivery_date}/free-item` — updates free item status.

**Planner integration:** `planner.py` collects pending free items separately and instructs Claude to schedule them in the appropriate slot based on `meal_type` (breakfast → morning, lunch → lunch slot, snack/dessert → treat or note).

---

#### 4. Default number of people in schedule settings

**Before:** "People to cook for" only in User Profile section.

**After:** Added "Cooking for X people" dropdown directly in the Default Weekly Schedule section of Settings.tsx. Saves to profile's `servings` field when changed alongside schedule save. Helps users update servings when adjusting the schedule context.

---

#### 5. App logo updated

Replaced the "R" letter square with `remy_claude.png` in both desktop sidebar and mobile header in `Layout.tsx`. Image copied to `frontend/public/remy_claude.png`.

---

### Asana MCP Configuration

Added Asana MCP server to `~/.claude.json` for bug tracking access:
```json
"mcpServers": {
  "asana": {
    "type": "http",
    "url": "https://mcp.asana.com",
    "headers": { "Authorization": "Bearer <PAT>" }
  }
}
```
Restart Claude Code to activate Asana tools in session.

---

### Deployment Notes

All changes deployed via `C:/tmp/patch_lambda.py`:
- Patches `remy-main` Lambda (FastAPI app)
- Also patches `remy-garmin-sync` Lambda via `C:/tmp/patch_garmin_sync.py`
- Frontend: `npm run build` → `aws s3 sync` → CloudFront invalidation

---

## Session 3 — 2026-03-02

### Bug Fixes

#### 1. Generate Plan — Lambda timeout + async fix

**Problem:** The "Generate Plan" button fired a POST but the plan never appeared. Root cause was two-layered:
1. Lambda timeout was 30 seconds — Claude's meal-plan generation takes ~30–60s.
2. Mangum (ASGI adapter) waits for FastAPI `BackgroundTasks` to complete before returning the HTTP response, so the API Gateway's 29s timeout was hit before the 202 was ever sent.

**Fix:**
- Increased Lambda timeout to 300s: `aws lambda update-function-configuration --function-name remy-main --timeout 300`
- Replaced `BackgroundTasks` with Lambda self-invocation using `InvocationType='Event'` (truly async — returns immediately).
- `meals.py` trigger endpoint now uses `boto3.client("lambda").invoke(InvocationType="Event", ...)` with `background_action: generate_meal_plan` payload.
- `main.py` handler wrapper checks for `background_action` events and dispatches directly to `planner.generate_meal_plan()` without going through Mangum/FastAPI.

**Files changed:** `backend/app/routers/meals.py`, `backend/app/main.py`

---

#### 2. HF Box Editing

Added inline edit form for HelloFresh delivery boxes. Pencil icon in `BoxCard` header opens `EditBoxForm` component allowing edit of meal names, free item details, and notes. Uses existing `PUT /hellofresh/boxes/{delivery_date}` endpoint.

**Files changed:** `frontend/src/pages/HelloFresh.tsx`

---

#### 3. Garmin Credentials Saved State UI

**Problem:** After saving Garmin credentials in Settings, the form would flash "Credentials saved" for 3 seconds then revert to the entry form. Page refresh always showed the entry form.

**Fix:** Persist a DynamoDB flag (`PK=USER#scott SK=GARMIN_CREDS_SAVED`) when credentials are saved to Secrets Manager. `GET /health/garmin/status` now returns `credentials_saved: bool`. Settings page queries this on mount — shows green "Credentials saved" box with last sync time, plus a "Re-enter credentials" button to toggle back to the form.

**Files changed:** `backend/app/db/client.py`, `backend/app/routers/health.py`, `frontend/src/pages/Settings.tsx`

---

#### 4. Reminder Edit + Schedule Display

- Added `parseCronSchedule()` helper that converts EventBridge cron expressions (e.g. `cron(30 18 ? * MON-FRI *)`) to human-readable strings (e.g. `🕐 Weekdays at 6:30 PM ET`).
- Each reminder now shows its schedule below the name.
- Pencil icon opens an inline edit form with fields for name, message, day pattern, time, timezone, and enabled toggle. Uses `PUT /reminders/{name}`.

**Files changed:** `frontend/src/pages/Settings.tsx`

---

### New Asana Tasks (queued for implementation)

Batch of 15+ tasks added covering:
- **Bugs:** Three-dot menu z-index (hidden behind dinner row), Garmin sync not working
- **Changes:** Show full meal name, larger 3-dot menu
- **Features:** Change servings from 3-dot menu, override home/away from 3-dot, confirm schedule before planning week, display API/Lambda errors, edit inventory items (name/unit), add items to Kroger cart, view Kroger cart, barcode scan for inventory, preferred brand/size per inventory item, build meals from ingredients+dishes, build dishes from ingredients, nutritional info per ingredient, calculate nutritional info from ingredients, meals page filter + ingredient count, scale servings on recipes, scaling alters Kroger cart, manually add meal/dish to meal period

---

### Session 3 (continued) — MealSlot + Calendar + Inventory

#### 1. MealSlot — z-index bug, full name, larger menu, servings, home/away

Multiple improvements to `MealSlot.tsx`:

- **Z-index fix (bug 1213495121950364):** The outer `<div>` now gets `style={{ zIndex: menuOpen || ratingOpen || servingsPicker ? 50 : undefined }}`. This creates a proper stacking context when the menu is open so dinner rows no longer paint over lunch/breakfast dropdowns.
- **Full meal name display (change 1213476413847550):** Removed `truncate` class; name now wraps via `leading-tight`. On desktop the card width is constrained so this is readable without overflow.
- **Larger menu (change 1213476413847554):** Menu width increased `w-40` → `w-52`, font `text-xs` → `text-sm`, padding `py-1.5 px-3` → `py-2 px-4`, icons `size={12}` → `size={14}`, button hit area increased (`p-1.5`).
- **Change Servings (feature 1213476413847562):** New `onChangeServings` prop + "Change Servings" menu item. Opens an inline servings picker (`−` / count / `+` / Save) within the card. Saves via `PATCH /meals/plan/{weekId}/{day}/{slot}` with `{servings: n}`.
- **Home/Away override (feature 1213476413847556):** New `daySched` and `onToggleSchedule` props. For lunch/dinner slots, menu shows "Mark Away for lunch" or "Mark Home for dinner". Toggling away→home also triggers the Replan modal for that slot.

**Files changed:** `frontend/src/components/MealSlot.tsx`

---

#### 2. Calendar — new MealSlot props + schedule confirmation modal

- All `<MealSlot>` renders (desktop grid + mobile cards) now pass `daySched`, `onChangeServings`, `onToggleSchedule`.
- `changeServings()` function: calls `apiClient.patch` then invalidates `['mealPlan', weekId]`.
- `handleToggleScheduleFromSlot()` function: calls `toggleDaySlot` + opens replan modal when switching away→home.
- `doGeneratePlan()` function: extracted the actual generate+poll logic from the button's onClick.
- **Pre-plan confirmation modal (feature 1213476413847560):** "Generate Plan" button now opens a modal (`showPlanConfirm` state) showing the full week schedule as a grid of togglable Coffee ☕ (lunch) / UtensilsCrossed 🍽️ (dinner) buttons per day. User can adjust toggles before confirming. "Generate Plan" in the modal calls `doGeneratePlan()`.

**Files changed:** `frontend/src/pages/Calendar.tsx`

---

#### 3. Inventory — inline edit for name and unit (feature 1213476413847536)

- Added `useUpdateInventoryItem` hook to `frontend/src/api/inventory.ts` — calls `PUT /inventory/{id}` with full item body.
- Added `editingId` + `editForm` state to `Inventory.tsx`.
- Each inventory item row now has a pencil (✏️) button that switches the row into inline edit mode: shows name input + unit input + green ✓ save button + grey ✗ cancel button.
- On save: calls `updateItem.mutateAsync()` with the updated name/unit merged onto the existing item data.

**Files changed:** `frontend/src/api/inventory.ts`, `frontend/src/pages/Inventory.tsx`

---

#### Deployment (2026-03-02)
- Lambda patched via `C:/tmp/patch_lambda.py`
- Frontend: `npm run build` → S3 sync → CloudFront invalidation `E1O4DGLSFOW17V`
- Asana tasks marked complete: 1213495121950364, 1213476413847550, 1213476413847554, 1213476413847562, 1213476413847556, 1213476413847536, 1213476413847560

---

### Session 4 — 2026-03-02 (continued)

#### Bug Fixes

**MealSlot menu semi-transparent (reported by user)**
Root cause: setting `z-index: 50` on the outer MealSlot card created a new stacking context that caused visual artefacts. Fixed by removing the outer div z-index entirely and instead using a proper layering pattern: the click-away backdrop uses `fixed inset-0 z-40` (covers all page content) and the dropdown uses `z-50` (above backdrop). The dinner-behind-lunch z-index bug is also fixed by this — z-40/z-50 are always above natural-flow elements at z-auto.

**MealSlot servings change shows "Planned" after saving**
Root cause: `db.update_meal_slot()` called `save_meal_plan_slot()` which did a full DynamoDB PUT (replace). Patching with just `{ servings: n }` replaced the entire slot record, wiping out `meal_name` and other fields. Fixed `update_meal_slot()` in `db/client.py` to merge with existing slot data before saving. Also fixed the `markCooked`/`skipSlot` query invalidation key from `['meal-plan', weekId]` → `['mealPlan', weekId]` (now correctly triggers cache refresh).

**Files changed:** `frontend/src/components/MealSlot.tsx`, `backend/app/db/client.py`, `frontend/src/pages/Calendar.tsx`

---

#### Features Implemented

**1213476413847566 — Global API error toast**
Added response interceptor in `api/client.ts` that dispatches a `remy-api-error` custom event on any non-401 API failure. Includes human-readable messages for 502 (Lambda cold start), 504 (timeout), 500 (server error), and FastAPI validation errors. `Layout.tsx` listens for the event and shows a red toast at the bottom of the screen with the error status, message, and URL. Auto-dismisses after 10 seconds.

**Files changed:** `frontend/src/api/client.ts`, `frontend/src/components/Layout.tsx`

---

**1213476413847568 — Meals page: meal_type + prep_time filters + ingredient count**
- Added meal type filter (All / Lunch / Dinner) and prep time filter (Any / ≤20 / ≤30 / ≤45 / ≤60 min) to the Meals page filter row.
- Added `useInventoryNames` hook and `countIngredientsOnHand()` helper. Each `MealCard` now shows an ingredient count badge (e.g. `📦 3/5`) in green when all ingredients are on hand, gray otherwise.

**Files changed:** `frontend/src/pages/Meals.tsx`

---

**1213476413847544 — Manually add meal to meal period**
Empty meal slots now show a `+` button. Clicking opens `PickMealModal` which:
- Fetches the meal library
- Provides search + meal_type filter
- On selection: `PATCH /meals/plan/{weekId}/{day}/{slot}` with full meal data (meal_id, meal_name, source, calories, protein_g, prep_time_minutes, servings)
- Invalidates `['mealPlan', weekId]` to update the calendar

**Files changed:** `frontend/src/components/MealSlot.tsx`, `frontend/src/pages/Calendar.tsx`

---

**1213476413847546 + 1213476413847576 — Nutritional info per inventory ingredient**
- `InventoryItemCreate` backend model gains 5 optional fields: `serving_size` (str), `calories_per_serving`, `protein_g`, `carbs_g`, `fat_g` (all Optional[float]).
- Inventory Add form gains a "Nutrition per serving (optional)" section with serving size input + 4 numeric fields.
- `InventoryItem` TypeScript type updated with the new fields.
- Inventory list rows show calorie info inline if present (e.g. "2 units · 120 cal/100g").

**Files changed:** `backend/app/routers/inventory.py`, `frontend/src/pages/Inventory.tsx`

---

#### Deployment (2026-03-02 session 4)
- Lambda patched via `C:/tmp/patch_lambda.py`
- Frontend: `npm run build` → S3 sync → CloudFront invalidation `E1O4DGLSFOW17V`
- Asana tasks marked complete: 1213476413847566, 1213476413847568, 1213476413847544, 1213476413847546, 1213476413847576

---

## Session 5 (2026-03-05) — Bugs + Feature Batch

### Bugs Fixed

**1213495121950368 — Lambda polling 404 toasts**
- Root cause: `apiClient.get()` during plan generation polling fired the error interceptor on expected 404 responses, showing "Not Found" toasts every 15s for up to 3 minutes.
- Fix: Used `validateStatus: (s) => s === 200 || s === 404` in `meals.ts` polling loop so 404 is treated as a non-error (plan not ready yet).
- **Files changed:** `frontend/src/api/meals.ts`

**1213485918237636 — Garmin sync not working**
- CloudWatch logs: `Client.dump() missing 1 required positional argument: 'dir_path'` — breaking change in garth library.
- Fix: Updated `garmin.py` to dump/load garth session via `/tmp/garmin_session` directory; reads file contents back as JSON dict for Secrets Manager storage. Added `SESSION_DIR`, `_write_session_files()`, `_read_session_files()` helpers.
- **Files changed:** `backend/app/services/garmin.py`
- Garmin sync Lambda (`remy-garmin-sync`) separately patched via `C:/tmp/patch_garmin_sync.py`

---

### Features Implemented

**1213476413847570 — Scale servings + nutrition on homemade recipes**
- `changeServings()` in `Calendar.tsx` now proportionally scales `calories` and `protein_g` when serving count changes.
- Formula: `newValue = (currentValue / originalServings) * newServings`
- **Files changed:** `frontend/src/pages/Calendar.tsx`

**1213476413847538 — Preferred brand/size per inventory item**
- Added `preferred_brand`, `preferred_size`, `preferred_kroger_upc` fields to `InventoryItemCreate` backend model.
- Frontend inventory page: Add form shows "Preferred purchase" section; inline edit form includes brand/size inputs; item rows display brand/size when set.
- **Files changed:** `backend/app/routers/inventory.py`, `frontend/src/pages/Inventory.tsx`

**1213476413847540 + 1213476413847548 — Build dishes from ingredients + nutritional info**
- New `dishes.py` router: CRUD for reusable recipe components (e.g. "Brown Rice", "Grilled Chicken").
- Nutrition auto-calculated from inventory: fuzzy-matches ingredient names to inventory items, sums `calories_per_serving × quantity` for all matched ingredients.
- DynamoDB pattern: `PK=DISH#{uuid}`, `SK=META`
- New Dishes page with search, cuisine filter, expandable cards, inline ingredient/instruction editors, nutrition display.
- New `/recalculate-nutrition` endpoint to refresh calculated values after inventory changes.
- **Files changed:** `backend/app/routers/dishes.py` (new), `backend/app/db/client.py`, `backend/app/main.py`, `frontend/src/api/dishes.ts` (new), `frontend/src/pages/Dishes.tsx` (new), `frontend/src/App.tsx`, `frontend/src/components/Layout.tsx`

**1213476413847542 — Build meals from dishes**
- Added `dish_ids: list[str] = []` to `MealCreate` backend model.
- Meals page form now includes a dish picker (checkboxes) showing all available dishes; selected dishes are saved as `dish_ids` on the meal.
- `MealCard` shows referenced dish names as colored tags below the meal info.
- **Files changed:** `backend/app/routers/meals.py`, `frontend/src/pages/Meals.tsx`

**1213476413847530 + 1213476413847532 + 1213476413847534 + 1213476413847572 — Kroger cart**
- New `kroger.py` router with endpoints:
  - `GET /kroger/status` — check if Kroger is connected (refresh token present)
  - `GET /kroger/cart/items` — view items Remy has added (DynamoDB log, last 14 days)
  - `DELETE /kroger/cart/items` — clear the log
  - `POST /kroger/cart/add` — search Kroger for ingredients (uses `preferred_kroger_upc` from inventory if available) and add to cart; logs each item to DynamoDB
  - `POST /kroger/cart/add-from-plan` — collects all uncooked meal ingredients for a week, skips pantry staples + always_stock inventory items, delegates to `/cart/add`
  - `GET /kroger/products/search` — search Kroger product catalog
- DynamoDB pattern: `PK=KROGER_CART#{date}`, `SK=ITEM#{uuid}`
- Note: Kroger API does not support cart-read with `cart.basic:write` scope; only Remy-added items are visible via the log.
- New Kroger page: connection status banner, "Add This Week's Shopping List" button, product search, cart log grouped by date.
- **Files changed:** `backend/app/routers/kroger.py` (new), `backend/app/main.py`, `frontend/src/pages/Kroger.tsx` (new), `frontend/src/App.tsx`, `frontend/src/components/Layout.tsx`

---

#### Deployment (2026-03-05 session 5)
- Lambda (`remy-main`) patched via `C:/tmp/patch_lambda.py` — includes `meals.py`, `dishes.py`, `kroger.py`, `garmin.py`, `db/client.py`, `main.py`
- Garmin Lambda (`remy-garmin-sync`) patched via `C:/tmp/patch_garmin_sync.py` — includes updated `garmin.py`
- Frontend: `npm run build` → S3 sync → CloudFront invalidation `E1O4DGLSFOW17V`
- Asana tasks marked complete: 1213495121950368, 1213485918237636, 1213476413847570, 1213476413847538, 1213476413847540, 1213476413847548, 1213476413847542, 1213476413847530, 1213476413847532, 1213476413847572

---

## Session 7 (2026-03-06) — Kroger Search Enhancement, Inventory Images, Garmin Weight, Barcode Scan

### Features Implemented

**1. Kroger Search: Add to Cart + Image + Nutrition**
- Added `_extract_image_url()` and `_extract_nutrition()` helpers to `kroger.py` service
- Nutrition uses `nutritionInformation` field already in product search response (no extra API call)
  - Structure: `nutritionInformation[0].nutrients[]` with codes: `ENER-` (cal), `PRO-` (protein), `CHO-` (carbs), `FAT` (fat)
  - Serving size from `nutritionInformation[0].servingSize.quantity + unitOfMeasure.abbreviation`
- `search_product()` now returns `image_url`, `size`, and `nutrition` in addition to previous fields
- Added `POST /kroger/cart/add-single` endpoint for adding a single searched item to cart
- Frontend: Search result card shows product thumbnail, nutrition strip (cal/protein/carbs/fat), "Add to Cart" button
- Fixed: `app/services/kroger.py` was missing from `patch_lambda.py` PATCH_FILES — added it

**2. Inventory Kroger Product Images**
- `Inventory.tsx`: If `preferred_kroger_upc` is set, shows `https://www.kroger.com/product/images/thumbnail/front/{upc}` as a 36×36 thumbnail
- Image `onError` handler hides it if unavailable (fresh produce, etc.)
- Pantry staple star moved next to image when both present

**3. Garmin Weight Sync Fix**
- Root cause: `body_comp.get("weight")` returned None because weight is nested under `dateWeightList[0].weight` (in grams) or `totalAverage.weight`
- Fix in `garmin.py`: Extract from `dateWeightList[0]` first, fallback to `totalAverage`, convert grams → kg
- Updated `lambdas/garmin_sync.py` handler: when `weight_kg` is found, saves a weight entry to DynamoDB weight history (`db.save_weight_entry()`) — this auto-populates `current_weight_lbs` in the Health Goals UI via the weight history `useEffect`
- Added `lambdas/garmin_sync.py` to `patch_garmin_sync.py` PATCH_FILES

**4. Barcode Scan to Inventory**
- New frontend component: `components/BarcodeScanner.tsx`
  - Uses native `BarcodeDetector` API (Chrome/Android; not available in Firefox/Safari)
  - Falls back to manual UPC text input if BarcodeDetector not available
  - Camera view with crosshair overlay, auto-detects on `requestAnimationFrame` loop
  - On detect: stops camera, calls `/kroger/products/barcode?upc={upc}`, shows product confirmation
- New backend endpoint: `GET /kroger/products/barcode?upc={upc}`
  - Uses `filter.term={upc}` (NOT `filter.upcs` — returns 400 in product.compact scope)
  - Returns product with image + nutrition (same structure as search)
- Inventory page: "Scan" button in header opens BarcodeScanner modal
- On scan → confirmation modal with: product image, name (editable), qty/unit fields
- Adds item to inventory with `preferred_kroger_upc` set + nutrition pre-filled from Kroger

### Technical Learnings
- `nutritionInformation` is at product level (not item level) in Kroger API — available in search
- Kroger `filter.upcs` returns 400 in product.compact scope; use `filter.term={upc}` instead
- `BarcodeDetector` formats: `ean_13`, `ean_8`, `upc_a`, `upc_e`, `code_128`, `code_39`
- Lambda patch script: always add new service files to `PATCH_FILES` in `patch_lambda.py`
- Garmin body comp: `dateWeightList[0].weight` is in grams (not kg); divide by 1000

### API Tests Passed
| Endpoint | Result |
|---|---|
| `GET /kroger/products/search?q=milk` | 200 ✅ — `found: true`, image + nutrition |
| `POST /kroger/cart/add-single` | 200 ✅ — `added: 1` |
| `GET /kroger/products/barcode?upc=0001111040101` | 200 ✅ — milk product with nutrition |

### Manual Testing Required
See bottom of file.

---

## Session 6 (2026-03-06) — Regression Testing + Bug Fixes

### Bugs Fixed

**Lambda Event Loop Bug (Python 3.12 + warm container)**
- Root cause: After a background plan generation job calls `asyncio.run()`, the event loop is closed. Subsequent HTTP requests on the same warm Lambda container call `asyncio.get_event_loop()` via Mangum → `RuntimeError: There is no current event loop`. Returns 500 to the client.
- Fix: Added event loop check/recreate at the top of `handler()` in `main.py`:
  ```python
  try:
      loop = asyncio.get_event_loop()
      if loop.is_closed():
          raise RuntimeError("closed")
  except RuntimeError:
      asyncio.set_event_loop(asyncio.new_event_loop())
  ```
- **Files changed:** `backend/app/main.py`

**Kroger Product Search 400 (invalid store_id)**
- Root cause: `remy/kroger` secret had `store_id: "00420"` — not a valid Kroger location ID format (should be 8-digit e.g. `01400943`). API returned 400 for all product searches.
- Fix: Made `filter.locationId` optional in `search_product()` — only included when `store_id` is a non-empty string. Cleared `store_id` in `remy/kroger` secret (set to empty string). Product search verified working without locationId.
- **Files changed:** `backend/app/services/kroger.py`

### Testing Results (all passed)

| Feature | Status | Notes |
|---|---|---|
| No 404 toasts during plan generation | PASS | Calendar loads cleanly, no error toasts |
| CORS fix (schedule PATCH) | PASS | No Network Errors on toggles |
| Servings scaling | PASS | 2→3 servings: 490→735 cal verified |
| Preferred brand/size inventory | PASS | API confirms preferred_brand/size stored |
| Dishes CRUD + nutrition | PASS | Create/list/delete + nutrition calc |
| Build meals from dishes | PASS | dish_ids stored and returned correctly |
| Kroger product search | PASS | "Simple Truth Boneless Skinless Chicken Breast Cutlets" returned |
| Kroger cart add | PASS | 1 item added, logged to DynamoDB, shown in UI |
| Garmin sync | PASS | Lambda returns 1811 cal, 4897 steps, adj target 2100 |
| Plan generation (event loop fix) | PASS | W13 plan generated; HTTP call after background job: 200 OK |

#### Deployment (2026-03-06 session 6)
- Lambda (`remy-main`) patched via `C:/tmp/patch_lambda.py` — includes `main.py` (event loop fix), `services/kroger.py` (store_id fix)
- `remy/kroger` secret updated: `store_id` cleared to empty string

### Learnings / Notes

- **Kroger location IDs are 8-digit numeric strings** (e.g. `01100002`). The `filter.locationId` param is optional for product search — omitting it returns generic national pricing. When you want store-specific pricing, call `GET /v1/locations?filter.zipCode=XXXXX` to find the correct ID and store it in `remy/kroger`.
- **Chrome extension focus conflict on Settings page** — Scrolling the Settings page sometimes opens a Chrome extension popup that steals focus, causing all subsequent `computer` / `javascript_exec` tool calls to fail with "Cannot access a chrome-extension:// URL of different extension". Workaround: create a new tab via `tabs_create_mcp` and navigate there, or navigate the conflicted tab to a non-Settings URL. The Settings page is specifically prone because it has many interactive form elements.
- **asyncio.run() is destructive on warm containers** — Python 3.12+ `asyncio.run()` both creates AND closes the event loop. This is a Lambda footgun when background jobs run on the same container as HTTP requests. The fix (event loop guard in `handler()`) must be kept in `main.py` permanently.
- **boto3 Lambda invoke FunctionError** — `resp.get('FunctionError')` returns the string `'none'` (not Python `None`) when there's no error. Use `resp.get('FunctionError') not in (None, 'none')` to check for real errors.

### Manual Testing Still Needed

These items were not fully exercised in browser during Session 6 due to the Settings page Chrome extension conflict:

| Item | Status | What to verify |
|------|--------|----------------|
| Settings → Garmin Connect section | Partially tested | ✅ "Credentials saved" state seen in screenshot. Need to scroll down to verify full layout (re-enter button, last sync time display) |
| Kroger "Add Week to Cart" UI button | API tested only | Click the green button in Kroger page, verify toast shows "Added N items", check Recently Added log populates |
| Kroger "Add to Cart" with preferred UPC | Not tested | Set `preferred_kroger_upc` on an inventory item, run cart add, verify it skips Kroger search and uses stored UPC |
| Garmin weight sync | Not tested | Settings → Garmin Connect → verify last sync time shows today's date after Lambda invocation |

---

## Open Asana Tasks (2 remaining)

### 1213476413847534 — FEATURE: Barcode scan to add inventory item

User can point camera at a product barcode and add the ingredient to inventory automatically.

**Implementation plan:**
- Frontend: Add a "Scan Barcode" button to the Inventory page. Use the browser's `BarcodeDetector` API (Chrome/Android) or a JS library like `quagga2` / `zxing-js` for broader compatibility. On iOS/Safari, fall back to a file input that accepts camera capture.
- Barcode gives UPC (12-digit) or EAN (13-digit).
- Backend: New `GET /inventory/barcode/{upc}` endpoint. Calls Kroger's `GET /v1/products?filter.fulfillmentMethods=&filter.upcs={upc}` with the app-level token to look up product name, brand, size.
- Returns `{name, brand, size, upc}` → pre-fills the Add Inventory form.
- User confirms/edits then saves normally.

**Complexity:** Medium. BarcodeDetector is not supported on Firefox; need a JS fallback library (~50KB).

---

### 1213478224252859 — FEATURE: Get weight from Garmin

Auto-populate current weight in Health Goals from Garmin Connect weigh-in data.

**Implementation plan:**
- `garmin.py` already has the Garmin client. Add `get_weight_today()` function using `client.get_body_composition(startdate, enddate)` from garminconnect.
- `remy-garmin-sync` Lambda: after fetching activity data, also fetch today's weight if available. Store as `weight_kg` in DynamoDB health log (`PK=HEALTH#scott SK=WEIGHT#{date}`).
- `GET /health/garmin/sync` (or cron job): trigger weight pull and update Health Goals `current_weight_lbs` automatically.
- `GET /health/garmin/status`: add `last_weight_date` and `last_weight_lbs` to response.
- Settings page: show "Last Garmin weight: 174.1 lbs (Feb 28)" next to the connected banner.

**Note:** Garmin's body composition API returns `weight` in grams. Convert: `weight_lbs = weight_grams / 453.592`.

**Current state:** The `remy-garmin-sync` Lambda already syncs calories/steps daily. Weight sync is a ~20-line addition to `garmin.py` + minor `health.py` update.

**Complexity:** Low. Most infrastructure is already in place.

---

## Manual Testing Checklist (Session 7)

### Kroger Search — Add to Cart + Image + Nutrition
- [ ] Go to Kroger page → Search "milk" → Confirm product image shows (gallon of milk photo)
- [ ] Confirm nutrition strip shows: `150 cal / 8 fl oz · Protein: 8g · Carbs: 12g · Fat: 8g`
- [ ] Click "Add to Cart" button → Check real Kroger cart shows milk added
- [ ] Check Recently Added log shows the new item
- [ ] Search "chicken breast" → image shows, nutrition may be null (fresh meat, expected)

### Inventory Kroger Product Images
- [ ] Go to Inventory → find an item with preferred_kroger_upc set
- [ ] Confirm product thumbnail appears (36×36) to the left of the item name
- [ ] Confirm items without UPC don't show a broken image icon

### Barcode Scan (Chrome/Android only)
- [ ] Click "Scan" button in Inventory header
- [ ] On Android Chrome: camera opens, point at a Kroger product barcode
- [ ] Confirm product auto-detected, lookup modal shows product image + name + nutrition
- [ ] Edit name if needed, set quantity/unit, click "Add to Inventory"
- [ ] Confirm item added with preferred_kroger_upc set and Kroger thumbnail visible in list
- [ ] On desktop Chrome: scanner opens, switch to "Type UPC", enter `0001111040101`, look up → Kroger Whole Milk
- [ ] Test with unknown UPC → "No Kroger product found" error shown

### Garmin Weight Sync
- [ ] Settings → Garmin Connect → enter credentials → Save
- [ ] Click "Sync Now" in Health Goals page
- [ ] Wait 30s, go to Health Goals → weight history should show yesterday's weight from Garmin
- [ ] Confirm "Current Weight (lbs)" auto-populated from Garmin weigh-in
- [ ] NOTE: Requires Garmin scale weigh-in data for yesterday. If no weigh-in, weight_kg stays null (expected).

---

## Session 9: Frontend Visual & Functional Improvements ✅ COMPLETE

**Date:** 2026-03-05
**Branch:** `feature/skill-improvements`

### What was done

Comprehensive frontend improvements targeting perceived performance, visual polish, accessibility, and bundle optimization.

### Changes Made

#### 1. Route-based Code Splitting (App.tsx)
- Converted all 11 page imports to `React.lazy()` with `Suspense`
- Each page now loads as a separate JS chunk (Calendar: 31KB, Meals: 16KB, Inventory: 22KB, etc.)
- Added `PageWrapper` component with `Suspense` fallback and page-enter animation
- Routes keyed on `location.pathname` for proper transition animation

#### 2. Skeleton Loading Components (components/Skeleton.tsx)
- New `Skeleton` base component with shimmer animation
- `PageSkeleton` — generic page skeleton for most routes
- `CalendarSkeleton` — specialized calendar-specific skeleton with desktop grid + mobile cards
- Skeletons have `role="status"` and `sr-only` labels for accessibility

#### 3. Page Transition Animations
- `page-enter` CSS class with `fade-in-up` animation (0.25s ease-out)
- Modal backdrop `fade-in` animation (0.15s)
- Modal panel `slide-up` animation on mobile, `scale-in` on desktop
- Dropdown menus use `scale-in` with `origin-top-right`
- Servings/rating popups use `slide-down` animation
- All animations use Tailwind keyframes in `tailwind.config.js`

#### 4. Stackable Toast Notification System (Layout.tsx)
- Replaced single error toast with a stackable toast system
- Supports 3 toast types: `error`, `success`, `info`
- Max 3 simultaneous toasts, auto-dismiss after 8 seconds
- Each toast has its own icon, color scheme, and dismiss button
- Listens for `remy-api-error` (errors) and `remy-success` (success) custom events
- Toast stack animates with `toast-in` keyframe
- Accessible with `role="alert"`, `aria-live="polite"`, and `aria-label="Notifications"`

#### 5. Visual Polish
- **Buttons**: Added `shadow-sm` and `hover:shadow-md` to primary/secondary buttons for depth
- **Cards**: Added `hover:shadow-md` transition for interactive cards, `card-static` variant for non-interactive
- **MealSlot**: Empty slots now have hover-reveal for add button, filled slots get subtle hover shadow
- **Empty states**: Gradient icon containers (e.g., `bg-gradient-to-br from-remy-100 to-remy-50`) instead of plain emoji/icon
- **Tabular nums**: Nutrition values use `tabular-nums` for aligned columns
- **NutritionBar**: Smoother animation (0.5s ease-out), `role="progressbar"` with proper aria values
- **Better modal styling**: Consistent `modal-backdrop` and `modal-panel` CSS classes across all modals
- **Badge utility classes**: `.badge`, `.badge-green`, `.badge-blue`, etc. for consistent badge styling
- **Scrollbar hiding**: `.scrollbar-none` utility for mobile nav

#### 6. Accessibility Improvements
- **ARIA roles**: `role="navigation"`, `role="main"`, `role="dialog"`, `role="menu"`, `role="menuitem"`, `role="article"`, `role="progressbar"`, `role="radiogroup"`, `role="alert"`
- **aria-labels**: Added to all interactive elements (buttons, links, modals, navigation regions)
- **aria-current="page"**: On active nav links (desktop and mobile)
- **aria-expanded**: On menu toggle buttons
- **aria-modal="true"**: On all dialog modals
- **sr-only labels**: Loading states have screen-reader text
- **Focus visible**: Global `:focus-visible` style with remy-500 outline
- **Icons marked aria-hidden**: Decorative icons use `aria-hidden="true"`

#### 7. Bundle Optimization (vite.config.ts)
- Added `manualChunks` to split vendor bundles:
  - `vendor-react`: React + Router (171KB)
  - `vendor-amplify`: AWS Amplify (493KB)
  - `vendor-query`: React Query (49KB)
  - `vendor-utils`: date-fns, lucide, axios, zustand, clsx (80KB)
- Eliminated Vite chunk size warnings (was 726KB single chunk)
- App shell (index) reduced to 14KB

### Files Modified
- `frontend/tailwind.config.js` — Added keyframes + animation utilities
- `frontend/src/index.css` — Skeleton shimmer, modal classes, badges, focus-visible, scrollbar-none
- `frontend/src/App.tsx` — React.lazy code splitting + PageWrapper with Suspense
- `frontend/src/components/Layout.tsx` — Stackable toast system, ARIA roles, improved nav
- `frontend/src/components/MealSlot.tsx` — Animations, ARIA, hover polish
- `frontend/src/components/NutritionBar.tsx` — progressbar role, smoother animation
- `frontend/src/components/RecipeCard.tsx` — modal-backdrop/modal-panel classes, ARIA
- `frontend/src/components/ReplanModal.tsx` — modal-backdrop/modal-panel classes, ARIA
- `frontend/src/components/Skeleton.tsx` — **NEW** skeleton loading components
- `frontend/src/pages/Calendar.tsx` — Empty state polish, modal ARIA, modal classes
- `frontend/src/pages/Meals.tsx` — Empty state polish, modal ARIA, card hover
- `frontend/vite.config.ts` — Manual chunk splitting

### Build Results
- `tsc --noEmit`: 0 errors
- `vite build`: Clean build, no warnings
- 33 separate chunks with proper code splitting
- PWA precache: 33 entries (2.4MB total)

### Learnings & Decisions
1. **Tailwind keyframes** — Define in `tailwind.config.js` under `theme.extend.keyframes` + `theme.extend.animation`. Reference as `animate-{name}` in classes.
2. **React.lazy + Routes** — Key routes on `location.pathname` for transitions; wrap lazy components in `<Suspense>` with skeleton fallback.
3. **Toast vs single error** — Stackable toasts are better UX; cap at 3 to avoid screen clutter; 8s auto-dismiss.
4. **modal-backdrop / modal-panel** — Shared CSS classes prevent duplicating animation styles across 5+ modals.
5. **card vs card-static** — Not all cards should have hover effects (e.g., form containers, static content).
6. **manualChunks** — Split vendor bundles by concern to improve caching. AWS Amplify alone is 493KB; nothing can be done about that.
