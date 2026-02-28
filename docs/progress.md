# Remy — Build Progress Log

## SESSION RECOVERY INSTRUCTIONS

**If you are a new Claude Code session resuming this project:**

1. Read `docs/original-prompt.md` first — it contains the complete specification
2. Read this file to find the most recently completed phase
3. Continue with the next phase autonomously — do not re-do completed work
4. Ask no clarifying questions — make the best engineering decisions and document them here

**Current status:** Phase 1 complete. Begin Phase 2 next.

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
     - `Settings.tsx` — Garmin credentials form, reminder enable/disable toggles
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
- [ ] `hmac.new()` in `slack.py` line ~36 should be `hmac.HMAC()` or `hmac.new()` (Python stdlib)
- [ ] `RecipeCard.tsx` and `WeeklySchedule.tsx` components referenced in spec but not yet created (Phase 3)
- [ ] `manifest.json` in `public/` not yet created (handled by Vite PWA plugin inline, but a fallback file should exist)
- [ ] PWA icons (192x192, 512x512, apple-touch-icon) need to be generated and placed in `frontend/public/icons/`
- [ ] No `.env.example` file yet for frontend
- [ ] `frontend/src/api/schedule.ts` not yet created (needed for Phase 3 calendar schedule UI)
- [ ] Kronos OAuth redirect URI in `kroger.py` hardcodes `remy-app.example.com` — must be updated after deploy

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

## Phase 2: Core Data Layer — NOT YET STARTED

**When starting Phase 2, do:**

1. Test CDK synthesis: `cd cdk && cdk synth --all` — fix any import errors
2. Fix the `hmac.new()` bug in `backend/app/routers/slack.py` (line ~36)
3. Complete DynamoDB access layer testing (the `db/client.py` is complete but untested)
4. Add `frontend/src/api/schedule.ts` for weekly schedule API hooks
5. Verify `scripts/seed_db.py` runs without errors against a live DynamoDB table
6. Add Pydantic models for inventory items, schedule, health goals
7. Add `RecipeCard.tsx` component
8. Add `frontend/public/manifest.json` fallback + generate icon placeholder files
9. Create `.env.example` for frontend

**Phase 2 spec tasks:**
1. DynamoDB access layer (all entity CRUD operations) — largely done in Phase 1; needs testing
2. User profile and health goals API + UI — API done; UI done (HealthGoals.tsx)
3. Breakfast options management API + UI — API done; UI done (Breakfasts.tsx)
4. Ingredient/inventory database and API — done; needs testing
5. Seed script with initial data — done (seed_db.py)
6. Update docs/progress.md with Phase 2 summary

---

## Phase 3: Meal Planning — NOT YET STARTED

Tasks:
1. Meal definition data model and CRUD (routers/meals.py exists; needs testing)
2. Weekly schedule API + calendar UI (schedule.py exists; Calendar.tsx exists)
3. Claude meal planning service (planner.py complete)
4. Edamam nutrition integration (edamam.py complete)
5. Manual meal plan creation/editing in UI
6. Weekly automated planner Lambda (weekly_planner.py complete)
7. On-demand replanning (replan.py + ReplanModal complete)
8. Update docs/progress.md

---

## Phase 4: Integrations — NOT YET STARTED

Tasks:
1. Slack bot setup and all message templates (slack_client.py complete; needs live testing)
2. Garmin integration and daily sync Lambda (garmin.py + garmin_sync.py complete)
3. Kroger API client and cart builder (kroger.py + kroger_cart.py complete)
4. HelloFresh Playwright automation + **convert to container image Lambda**
5. All EventBridge schedulers (scheduler_stack.py complete)
6. Update docs/progress.md

---

## Phase 5: Learning & Polish — NOT YET STARTED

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
