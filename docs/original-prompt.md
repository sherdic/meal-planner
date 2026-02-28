You are building a full-stack AI-powered meal planning and grocery ordering web application called Remy. This is a personal productivity tool for a single user — not a SaaS product. The name "Remy" should appear as the app name throughout the UI, in the PWA manifest, in browser tab titles, and as the Slack bot display name. Build it completely, autonomously, and with production quality. Do not ask for clarification on architecture decisions — make the best engineering choices and document them. When you encounter ambiguity, choose the simpler, more maintainable path.
PROJECT OVERVIEW
Build a secure, mobile-optimized Progressive Web App (PWA) that:
1. Plans weekly meals (breakfast, lunch, dinner) based on health goals, schedule, and preferences
2. Automates HelloFresh meal selection (browser automation with manual fallback)
3. Populates a Kroger grocery cart with needed ingredients
4. Communicates via Slack with rich interactive messages
5. Tracks nutrition against daily calorie and macro goals
6. Maintains an ingredient inventory that auto-depletes as meals are made
7. Learns from meal ratings and history over time
8. Integrates with Garmin for calorie burn data
USER PROFILE (encode these as defaults in the database seed)
* Name: Scott
* Current weight: 175 lbs (79.5 kg)
* Goal weight: 165 lbs (74.8 kg)
* Daily calorie target: 2,100 net calories (2,600 TDEE minus ~500 deficit for weight loss)
* Calorie adjustment: Sync with Garmin daily — if Garmin shows >300 calories burned in exercise, add 50% of the excess burn to the daily target (partial compensation)
* Protein target: 127–175g/day (1.6–2.2g per kg of current body weight)
* Carb/fat split: Moderate carb (40%), moderate fat (30%), with protein taking priority
* Dietary restrictions: No major restrictions. Avoid highly processed foods (defined as: artificial colors/preservatives as primary ingredients, ultra-processed snacks, fast food-style items)
* Cooking enjoyment: High — Scott enjoys cooking
* Weeknight meal prep time: Target 20-30 minutes, hard max 45 minutes
* Weekend meals: More elaborate meals acceptable, up to 60-90 minutes prep
* HelloFresh box: 3 meals / 2 servings per meal, delivered Mondays
* HelloFresh eating pattern: Cook one serving night-of, reheat second serving next night
* Weekly schedule defaults: Set via the web UI after first launch. No hardcoded schedule.
TECHNOLOGY STACK
Frontend
* Framework: React 18 with TypeScript
* Styling: Tailwind CSS
* PWA: Vite PWA plugin with service worker, manifest for iPhone home screen bookmarking
* Calendar: React Big Calendar or FullCalendar (open source)
* State: Zustand for local state, React Query for server state
* Hosting: AWS S3 + CloudFront with HTTPS
Backend
* Runtime: Python 3.12
* Framework: FastAPI
* Deployment: AWS Lambda (via Mangum adapter) + API Gateway HTTP API
* Database: Amazon DynamoDB (single-table design for cost efficiency)
* Scheduler: Amazon EventBridge Scheduler for all cron jobs
* Secrets: AWS Secrets Manager for all API keys and credentials
* Browser Automation: Playwright (Chromium) running in AWS Lambda via a Lambda layer or container image
* Auth: Amazon Cognito User Pool with a single pre-provisioned user (Scott). Use Cognito Hosted UI for login. Return JWT tokens. The app is single-user — no registration flow needed.
AI / ML
* Primary: Anthropic Claude API (claude-haiku-3-5 for routine tasks, claude-sonnet-4-5 for meal planning and complex reasoning)
* Model routing rule: Use Haiku for: nutrition lookups, inventory queries, simple Slack responses. Use Sonnet for: weekly meal plan generation, HelloFresh meal selection logic, learning/preference analysis.
External APIs
* Nutrition: Edamam Recipe Analysis API (primary), USDA FoodData Central (fallback for raw ingredients)
* Groceries: Kroger API (OAuth 2.0)
* Health data: Garmin Connect via the garminconnect Python library (unofficial reverse-engineered library — no developer account or API approval required; authenticates with Garmin Connect email/password)
* Meal kits: HelloFresh (Playwright browser automation, with Slack-guided manual fallback)
* Communication: Slack API (Bot with Block Kit interactive messages)
AWS ARCHITECTURE
Build all infrastructure as code using AWS CDK (Python). Create a cdk/ directory with the full stack definition.
Infrastructure Components
┌─────────────────────────────────────────────────────┐ │                    CloudFront CDN                     │ │              (S3 Origin: React PWA)                   │ └────────────────────────┬────────────────────────────┘                          │ ┌────────────────────────▼────────────────────────────┐ │              API Gateway HTTP API                     │ │         (JWT Authorizer → Cognito)                    │ └────────────────────────┬────────────────────────────┘                          │ ┌────────────────────────▼────────────────────────────┐ │              FastAPI Lambda Function                  │ │         (Mangum adapter, 512MB, 30s timeout)          │ └──┬──────────────┬──────────────┬────────────────────┘    │              │              │    ▼              ▼              ▼ DynamoDB    Secrets Manager   EventBridge (single      (all creds)      (schedulers)  table)    │    └──► S3 Bucket (meal images, recipe cache, exports)  EventBridge Schedulers → separate Lambda functions:   - weekly-planner (Wednesday 6pm ET)   - hellofresh-selector (Wednesday 7pm ET)   - kroger-cart-builder (Thursday 8pm ET)   - garmin-sync (daily 6am ET — uses garminconnect library)   - meal-reminder (configurable)   - inventory-depletion (daily 11pm ET — auto-deplete planned meals from prior day)
DynamoDB Single-Table Design
Use the following PK/SK patterns:
Entity PK SK User profile USER#scott PROFILE Health goals USER#scott GOALS Week schedule SCHEDULE#2025-W01 USER#scott Meal plan MEALPLAN#2025-W01 DAY#monday#MEAL#dinner Meal definition MEAL#<uuid> META Meal rating MEAL#<uuid> RATING#<date> Ingredient INGREDIENT#<uuid> META Inventory item INVENTORY#<ingredient_id> USER#scott Pantry staple flag PANTRY#<ingredient_id> ALWAYS_STOCK HelloFresh meal HF#<hf_meal_id> META Garmin sync GARMIN#<date> SUMMARY Weight log WEIGHT#<date> USER#scott Treat rotation TREAT#<week> USER#scott Reminder config REMINDER#<name> USER#scott Breakfast option BREAKFAST#<uuid> WEEKDAY or WEEKEND
Add GSI1 on meal_type + last_used_date for diversity queries. Add GSI2 on rating + meal_type for preference-weighted selection.
FEATURE SPECIFICATIONS
1. MEAL CALENDAR (Web UI)
Build a full-week calendar view (Mon–Sun) showing breakfast, lunch, and dinner slots for each day.
Features:
* Click any meal slot to: view planned meal, swap it, mark as skipped, or flag an exception
* "Home for lunch" and "Home for dinner" toggles per day (stored in weekly schedule)
* Guest count input per meal slot (integer, defaults to 0 extra guests = just Scott)
* Weekly default schedule (e.g., "never home for lunch on Tuesdays") — set once in Settings, applied automatically each week, overridable per-week
* Color coding: HelloFresh meals (green), home-cooked (blue), leftovers/reheat (gray), skipped (light gray)
* Nutrition summary sidebar: daily calorie total vs. target, protein vs. target, displayed as progress bars
* Week navigation (prev/next week)
* Mobile-first layout: on iPhone, the calendar stacks vertically as a day-by-day list view
2. HEALTH GOALS (Web UI)
Settings page section with editable fields:
* Current weight (lbs) — with date stamp, feeds into weekly chart
* Goal weight (lbs)
* Daily calorie target (net, auto-calculated as TDEE minus deficit, or manual override)
* Calorie deficit target (lbs/week loss goal — app converts to daily deficit automatically: 1 lb/week = 500 cal/day deficit)
* Protein target range (g/day min and max)
* Garmin Connect credentials input (email + password) — stored in Secrets Manager. Display sync status (last successful sync timestamp) and a "Test Connection" button that calls garmin_sync Lambda on-demand.
* Weight log: simple table showing last 30 days of weight entries with a trend line chart
3. BREAKFAST OPTIONS (Web UI)
Separate management page for breakfast options:
* Two lists: Weekday Breakfasts and Weekend Breakfasts
* Each item: name, estimated calories, estimated protein (g), approximate prep time (minutes), notes
* Add/edit/delete/reorder within each list
* Mark items as "active" or "inactive" (inactive items won't be selected by the planner)
* The planner rotates through active items, tracking last_used_date to avoid repetition
* Seed with these defaults:
   * Weekday: Greek yogurt with berries and granola (350 cal, 20g protein), Protein smoothie with banana and peanut butter (400 cal, 30g protein), Overnight oats with protein powder (380 cal, 28g protein), Eggs and turkey bacon with toast (420 cal, 32g protein), Cottage cheese with fruit (300 cal, 24g protein)
   * Weekend: Veggie omelette with whole wheat toast (480 cal, 35g protein), Protein pancakes with maple syrup (520 cal, 38g protein), Avocado toast with poached eggs (450 cal, 22g protein), Breakfast burrito with eggs, beans, and salsa (550 cal, 30g protein)
4. WEEKLY MEAL PLANNING (Automated)
Trigger: EventBridge → Wednesday 6:00 PM ET
Planning Algorithm (implement as Claude Sonnet API call with structured output):
Build a prompt that includes:
* Scott's nutrition goals for the week (adjusted for any Garmin data from prior week trend)
* Current weight vs. goal weight progress
* Weekly schedule (which meals are needed, guest counts)
* Full ingredient inventory (what's already on hand)
* Pantry staples list (always available)
* Meal history for last 4 weeks (avoid repeating exact meals)
* Rating history for all meals (prefer 4+ star meals, deprioritize 1-2 star)
* Cuisine diversity tracker (aim for at least 3 different cuisine types per week)
* The 3 HelloFresh meals already selected for the week (or to-be-selected)
* Breakfast rotation state (what was used recently)
* Lunch options: prefer leftovers from prior dinner when available, otherwise simple quick meals
Output schema (JSON):
{   "week": "2025-W01",   "days": {     "monday": {       "breakfast": {"meal_id": "...", "source": "breakfast_list"},       "lunch": {"meal_id": "...", "source": "leftover|home_cooked|hellofresh_leftover|skip"},       "dinner": {"meal_id": "...", "source": "hellofresh|home_cooked|skip"}     }     // ... all 7 days   },   "nutrition_summary": {     "estimated_weekly_calories": 14700,     "estimated_daily_avg_calories": 2100,     "estimated_weekly_protein": 980,     "estimated_daily_avg_protein": 140   },   "shopping_needed": [     {"ingredient_id": "...", "amount": 1.5, "unit": "lbs", "have_on_hand": 0}   ],   "weekly_treat": {     "category": "dessert",     "suggestion": "Dark chocolate bark with almonds",     "kroger_search_query": "dark chocolate bark"   } }
After plan generation:
1. Save to DynamoDB
2. Send Slack message to Scott with the week's plan (see Slack spec)
3. Trigger HelloFresh selection process
Diversity rules (enforce in prompt):
* No protein source (chicken, beef, pork, fish, plant) used more than 3x per week across all meals
* No exact meal repeated within 4 weeks
* Cuisine variety: Italian, Asian, Mexican, Mediterranean, American, Middle Eastern — aim for 3+ per week
* At least 1 fish/seafood meal per week unless rated poorly by Scott
Leftover logic:
* HelloFresh: Monday dinner → Tuesday dinner (reheat), track this automatically
* Home-cooked meals that yield 4+ servings: flag next-day lunch as "leftover from [meal name]"
4b. ON-DEMAND REPLANNING
Scott can trigger a replan at any time via the web UI or Slack. Replanning respects the scope he specifies — it does not blow away the entire week unless he asks it to. Completed meals (already cooked, already depleted from inventory) are never replanned.
Replan scopes:
Scope What it replans What it preserves Single meal One specific meal slot (e.g., "Tuesday dinner") Everything else Full day All uncooked meals on a given day All other days Remainder of week All uncooked meals from today forward Past meals already cooked Full week Entire upcoming week Nothing (full redo)
Trigger points:
Web UI:
* Each meal slot on the calendar has a "↺ Replan" button (three-dot menu or long-press on mobile)
* Each day header has a "Replan Day" option
* The week header has a "Replan Remainder of Week" and "Replan Full Week" option
* A modal appears asking: "Why are you replanning?" with options: Schedule changed, Don't want this meal, Ingredient unavailable, Guests added/removed, Other — this reason is passed to Claude to inform the new selection
Slack:
* /replan tonight — replans tonight's dinner
* /replan [day] — replans all uncooked meals on that day (e.g., /replan tuesday)
* /replan week — replans all remaining uncooked meals this week
* /swap [meal slot] — alias for single-meal replan (e.g., /swap wednesday dinner)
Replan process (same Claude Sonnet call as weekly planning, with reduced scope):
1. Identify which meal slots are in scope and not yet cooked
2. Lock all out-of-scope meals and already-cooked meals — pass these as "already committed" context to Claude so it doesn't repeat them
3. Pass the replan reason as additional context: "Scott changed his schedule — he won't be home Tuesday dinner, please replan Wednesday and Thursday to absorb the HelloFresh meal that was planned for Tuesday"
4. Re-run nutrition balancing across the remaining uncooked meals only
5. Update DynamoDB with new meal assignments for replanned slots only
6. Re-evaluate whether shopping list needs to change:
   * If a replanned meal needs new ingredients not already in cart/inventory → send Slack alert: "Replan requires [X, Y, Z] that aren't in your Kroger cart yet. Add them? [Yes] [No]"
   * If a replanned meal drops ingredients that were already ordered → note them as "bonus inventory" on hand
7. Send Slack confirmation showing only the changed slots with before/after comparison
Schedule-change replanning (most common case): When Scott marks a day as "not home for dinner" on a day that already has a meal planned:
* Automatically trigger a single-day replan prompt in Slack: "You've removed Tuesday dinner from your schedule. Want me to replan the rest of the week to fit that HelloFresh meal on another night? [Yes, replan] [No, just drop it]"
* If Yes: replan the remainder of the week with the displaced meal folded in
* If No: mark the slot as skipped, adjust weekly nutrition summary
Guest count change replanning: When Scott increases guest count on a day:
* First check if the planned meal can simply be scaled up (most home-cooked meals can)
* If the meal scales cleanly: update ingredient quantities in shopping list only, no full replan needed
* If the meal doesn't scale well (e.g., HelloFresh 2-serving box): suggest swapping to a home-cooked meal that serves the larger group, via Slack prompt
Trigger: EventBridge → Wednesday 7:00 PM ET (1 hour after plan generation)
Primary approach: Playwright browser automation
# Implement in a dedicated Lambda function with Playwright layer # Store session cookies in Secrets Manager after first login # Cookie refresh: attempt cookie-based auth first, fall back to email/password  async def select_hellofresh_meals(target_meal_ids: list[str]):     async with async_playwright() as p:         browser = await p.chromium.launch()         # 1. Navigate to hellofresh.com/my-account/deliveries         # 2. Authenticate (cookie first, then credentials)         # 3. Find the upcoming Monday delivery         # 4. Scrape available meals: name, calories, protein, prep time, cuisine         # 5. Send scraped options + meal plan preferences to Claude Sonnet         # 6. Claude returns top 3 selections ranked by: protein content,          #    cuisine diversity, prep time, user rating history         # 7. Click to select each meal         # 8. Confirm order         # 9. Return selected meals with full nutrition data
Selection criteria passed to Claude:
* Prefer meals with >30g protein per serving
* Prefer meals <40 minutes prep time
* Match requested cuisine diversity for the week
* Avoid meals rated 1-2 stars historically
* Avoid repeating a HelloFresh meal used in the last 6 weeks
Fallback: Slack manual selection If Playwright fails (site change, CAPTCHA, etc.):
1. Send Slack message with scraped meal options as interactive buttons (or if scraping fails, a direct link)
2. Message: "HelloFresh automation failed. Here are this week's available meals. Please select 3:" with Block Kit buttons
3. Scott taps 3 meals in Slack → app records selections and builds shopping list
After selection:
* Store selected HelloFresh meals with full nutrition data in DynamoDB
* Update meal plan to map HelloFresh meals to the correct dinner slots
* Send Slack confirmation
6. KROGER GROCERY CART
Trigger: EventBridge → Thursday 8:00 PM ET
Process:
1. Pull finalized meal plan for the week
2. Aggregate all ingredients needed across all home-cooked meals
3. Cross-reference against current inventory — only add what's needed
4. Consolidate quantities (if two meals need chicken breast, combine into one cart item)
5. Skip pantry staples (marked as always-on-hand)
6. Add weekly treat item (Kroger search for suggested treat)
7. Authenticate with Kroger API (OAuth 2.0 client credentials + user OAuth)
8. Search Kroger product catalog for each ingredient, select best match by: relevance, lowest unit price, non-processed formulation
9. Add all items to cart
10. Send Slack message with cart summary (see Slack spec)
Kroger API endpoints to use:
* GET /v1/products — search products
* POST /v1/cart/add — add to cart
* GET /v1/locations — confirm store
Treat rotation logic:
* Categories rotate weekly in order: dessert → snack → specialty_beverage → specialty_ingredient → dessert...
* Store current category position in DynamoDB
* Claude suggests specific item within category based on season and recent choices
* Cap treat at $12 estimated price
7. SLACK INTEGRATION
Create a Slack Bot with the following messages and interactions. Use Block Kit for all non-trivial messages.
7a. Weekly Plan Notification (Wednesday ~6:30 PM)
🗓️ *Your meal plan for the week of [date]* is ready!  [Compact 7-day grid showing meal names, with emoji icons for HF=🟢, home=🍳, leftover=♻️]  📊 *Nutrition targets:* ~2,100 cal/day | ~140g protein/day 💰 *Estimated grocery cost:* $[X]  [Button: View Full Plan] [Button: Swap a Meal] [Button: Approve & Continue]
7b. HelloFresh Confirmation
✅ HelloFresh meals selected for Monday delivery: • [Meal 1] — [X] cal, [X]g protein, [X] min • [Meal 2] — [X] cal, [X]g protein, [X] min   • [Meal 3] — [X] cal, [X]g protein, [X] min  [Button: Looks Good] [Button: Change Selections]
7c. Kroger Cart Summary (Thursday ~8:15 PM)
🛒 *Kroger cart updated!* [X] items added.  *This week's treat:* 🍫 [Treat item] (~$[X]) *Estimated total:* $[X]  [Button: Review Cart on Kroger] [Button: Add an Item] [Button: Remove an Item]
7d. Ingredient Check (ad-hoc, when planning) When the planner is unsure if an ingredient is on hand:
Quick question — do you have [ingredient] on hand? [Button: Yes, have it] [Button: No, add to cart] [Button: Have some, add [X] more]
7e. Daily Dinner Reminder (configurable time)
🍽️ Tonight's dinner: *[Meal Name]* ⏱️ Prep time: [X] minutes | 🔥 [X] cal | 💪 [X]g protein  [Button: Show Recipe] [Button: Already Ate] [Button: Changed Plans]
7f. Weekly Nutrition Summary (Sunday evening)
📈 *Week in Review* Avg calories: [X]/2,100 | Avg protein: [X]g/140g Weight logged: [X] lbs (↓/↑ [X] from last week) Meals cooked: [X]/[X] planned  [Button: Log This Week's Weight]
7h. Replan Confirmation (after any replan)
↺ *Remy updated your meal plan*  Changed slots: • Tuesday dinner: ~~Lemon Herb Chicken~~ → **Sheet Pan Salmon & Veggies** (480 cal, 42g protein, 25 min) • Wednesday dinner: ~~Sheet Pan Salmon~~ → **Thai Basil Beef** (520 cal, 38g protein, 30 min)  📊 Week nutrition still on track: ~2,090 cal/day avg | ~138g protein/day avg 🛒 No new shopping needed — ingredients already on hand or in cart.  [Button: Looks Good] [Button: Replan Again] [Button: View Full Week]
* /dinner — What's for dinner tonight + recipe
* /swap [meal slot] — Replan a single meal (e.g., /swap wednesday dinner)
* /replan tonight — Replan tonight's dinner
* /replan [day] — Replan all uncooked meals on a given day (e.g., /replan tuesday)
* /replan week — Replan all remaining uncooked meals this week
* /log-weight [lbs] — Log weight entry
* /inventory — Show current inventory summary
* /plan — Show this week's plan
* /recipe [meal name] — Show recipe for any meal
Slack interactive payloads: Route all button interactions to POST /api/slack/interactive on the FastAPI backend. Verify Slack signing secret on every request.
8. INGREDIENT INVENTORY
Data model per inventory item:
* ingredient_id, name, quantity, unit, expiration_date (optional), is_pantry_staple, always_stock_flag, last_updated
Auto-depletion logic:
* EventBridge runs nightly at 11 PM ET
* Checks meal plan for "yesterday's" meals
* Deducts ingredient quantities used in those meals from inventory
* If inventory goes negative (used more than tracked), set to 0 and flag for restock
* Exception flagging: Scott can tap "Exception" on any Slack meal confirmation to prevent depletion for that meal
Pantry staples management (Web UI):
* Page listing all ingredients in the database
* Toggle "Always Stocked" for any item — these are never added to Kroger cart
* Toggle "Track Inventory" — some items Scott wants tracked, others not
* Examples of always-stocked staples: olive oil, kosher salt, black pepper, garlic, onions, common spices
Inventory adjustment:
* Web UI page to manually adjust quantities (e.g., "I bought extra chicken at Costco")
* Slack command: /inventory shows current levels, /inventory add [item] [qty] [unit] to add
9. TREAT FOOD FEATURE
* Weekly rotating categories: ["dessert", "savory_snack", "specialty_beverage", "specialty_ingredient", "fresh_treat"]
* Each Wednesday, Claude suggests a specific item in the current category
* Examples by category:
   * dessert: dark chocolate bark, pint of quality ice cream, macarons
   * savory_snack: specialty nuts, artisan crackers with cheese, charcuterie item
   * specialty_beverage: sparkling water variety pack, specialty coffee, kombucha
   * specialty_ingredient: truffle oil, specialty pasta, interesting hot sauce
   * fresh_treat: specialty fruit (dragon fruit, starfruit), artisan bread
* Store treat history to avoid repeats within 10 weeks
* Budget cap: $12 suggested, flag if Kroger price exceeds $15
10. RECIPE DISPLAY
Trigger: "Show Recipe" button in Slack, or recipe tab in web UI
For HelloFresh meals:
* HelloFresh provides recipe cards. Scrape or link to the recipe.
For home-cooked meals:
* Store recipe as structured JSON: ingredients (with quantities), steps (numbered), tips
* Display in web UI as a clean, large-text mobile-friendly recipe card
* Slack version: send abbreviated recipe (ingredient list + numbered steps as text blocks)
Recipe complexity indicator:
* Simple (< 20 min, < 8 ingredients)
* Moderate (20-35 min, 8-12 ingredients)
* Complex (35-45 min, 12+ ingredients)
* Flag any weeknight meal that Claude classifies as Complex and ask Scott to confirm inclusion
11. GARMIN INTEGRATION
OAuth flow:
* Web UI Settings page: "Connect Garmin" button initiates OAuth 2.0 flow
* Store access_token and refresh_token in Secrets Manager
* Auto-refresh tokens before expiry
Daily sync (6 AM ET via EventBridge):
* Pull prior day's summary: total_calories_burned, active_calories, steps, distance
* Pull weight if using Garmin Index scale (Scott uses manual entry, but build the field anyway)
* Store in DynamoDB GARMIN#{date} record
* If active_calories > 300 for the day, calculate adjusted calorie target: adjusted_target = base_target + (active_calories - 300) * 0.5
* Update the day's meal plan nutrition target accordingly
* If adjustment > 200 calories, send Slack notification: "You burned extra today 🔥 Your calorie target is adjusted to [X]"
Manual weight entry:
* Web UI: weight input on Health Goals page with date picker
* Slack: /log-weight 174.5 command
* Store in WEIGHT#{date} with source: "manual" or "garmin"
12. PREFERENCES & RATINGS (Web UI)
Meal ratings page:
* List of all meals in history, filterable by: source (HF/home-cooked), cuisine, rating, date range
* Star rating (1-5) with optional text note
* Meals without a rating show "Rate this meal" prompt
* After a meal is cooked (auto-depleted), send Slack message next morning: "How was [meal name] last night? [⭐][⭐⭐][⭐⭐⭐][⭐⭐⭐⭐][⭐⭐⭐⭐⭐]"
Preference settings (Web UI):
* Cuisine preferences (1-5 slider per cuisine type)
* Protein type preferences (chicken, beef, pork, fish, plant-based — 1-5 slider)
* Spice tolerance (mild/medium/hot)
* Cooking style preferences (grilled, roasted, stir-fry, braised, etc.)
* Foods to exclude (free text with autocomplete against ingredient database)
Learning loop: The weekly meal planning prompt includes:
* Full rating history with meal attributes
* Cuisine preference sliders
* Protein preferences
* Last 4 weeks of what was actually cooked vs. planned (compliance rate)
* Claude infers implicit preferences from patterns and adjusts selection probability weights
13. REMINDER SYSTEM
Reminder configuration UI:
* List of configurable reminders with: name, message, day of week, time, enabled toggle
* Uses EventBridge Scheduler with cron expressions — update EventBridge when config changes
Default reminders (configurable):
Name Default Schedule Default Message HelloFresh Review Wednesday 7:00 PM ET "Time to review your HelloFresh selections for next week! [Button: Review Now]" Kroger Order Thursday 8:00 PM ET "Your Kroger cart is ready to review and submit. [Button: Open Kroger Cart]" Weekly Plan Review Wednesday 6:30 PM ET Sent automatically with plan Weight Log Sunday 8:00 AM ET "Don't forget to log your weight this week! [Button: Log Weight]" Dinner Tonight Daily 4:30 PM ET Tonight's dinner reminder (only on days with planned dinners)
COST ESTIMATES (Monthly)
Build a cost monitoring Lambda that runs weekly and sends a Slack summary if spend exceeds thresholds.
Service Usage Est. Monthly Cost AWS Lambda ~200 invocations/month, avg 2s ~$0.00 (free tier) API Gateway ~1,000 requests/month ~$0.01 DynamoDB ~1GB storage, ~50k reads/writes ~$0.50 S3 React app + recipe images ~500MB ~$0.02 CloudFront ~5GB transfer ~$0.50 Cognito 1 user Free EventBridge ~50 scheduled events/month ~$0.00 Secrets Manager ~10 secrets ~$0.40 CloudWatch Logs Standard logging ~$0.50 AWS Total ~$2–5/month Anthropic Claude API Haiku: ~50k tokens/week (routine tasks); Sonnet: ~20k tokens/week (meal planning) ~$8–15/month Edamam API Free tier (10k calls/month) $0 Slack Free tier $0 Total Estimated ~$10–20/month
Note: Playwright Lambda function may require a container image Lambda (up to 10GB) rather than a standard zip deployment, which may add marginal costs for ECR storage (~$0.10/month).
SECURITY REQUIREMENTS
* All API keys stored in AWS Secrets Manager — never in environment variables or code
* FastAPI backend validates Cognito JWT on every request via JWT authorizer in API Gateway
* Slack webhook requests verified via HMAC signature (Slack signing secret)
* Kroger OAuth tokens stored in Secrets Manager, rotated automatically on refresh
* Garmin OAuth tokens stored in Secrets Manager
* HelloFresh credentials stored in Secrets Manager
* HTTPS enforced everywhere via CloudFront + ACM certificate
* DynamoDB accessed only from Lambda (IAM role, no public access)
* CORS configured to allow only the CloudFront domain
PROJECT STRUCTURE
meal-planner/ ├── cdk/                          # AWS CDK infrastructure (Python) │   ├── app.py │   ├── stacks/ │   │   ├── database_stack.py     # DynamoDB │   │   ├── compute_stack.py      # Lambda functions │   │   ├── api_stack.py          # API Gateway + Cognito │   │   ├── frontend_stack.py     # S3 + CloudFront │   │   └── scheduler_stack.py    # EventBridge │   └── requirements.txt ├── backend/ │   ├── app/ │   │   ├── main.py               # FastAPI app entry point │   │   ├── routers/ │   │   │   ├── meals.py          # Meal CRUD, meal plan │   │   │   ├── schedule.py       # Weekly schedule │   │   │   ├── inventory.py      # Ingredient inventory │   │   │   ├── health.py         # Goals, weight, Garmin │   │   │   ├── slack.py          # Slack events + interactive │   │   │   ├── preferences.py    # User preferences, ratings │   │   │   ├── reminders.py      # Reminder config │   │   │   └── replan.py         # On-demand replanning (single meal / day / week remainder) │   │   ├── services/ │   │   │   ├── planner.py        # Claude-powered meal planning │   │   │   ├── hellofresh.py     # Playwright automation │   │   │   ├── kroger.py         # Kroger API client │   │   │   ├── slack_client.py   # Slack Block Kit messages │   │   │   ├── garmin.py         # Garmin API client │   │   │   ├── edamam.py         # Nutrition API client │   │   │   ├── inventory.py      # Inventory management │   │   │   └── claude_client.py  # Anthropic API wrapper │   │   ├── models/               # Pydantic models │   │   ├── db/                   # DynamoDB access layer │   │   └── config.py             # Settings from Secrets Manager │   ├── lambdas/                  # Standalone Lambda handlers │   │   ├── weekly_planner.py │   │   ├── hellofresh_selector.py │   │   ├── kroger_cart.py │   │   ├── garmin_sync.py │   │   ├── inventory_depletion.py │   │   └── reminder_sender.py │   └── requirements.txt ├── frontend/ │   ├── src/ │   │   ├── pages/ │   │   │   ├── Calendar.tsx       # Main meal calendar │   │   │   ├── HealthGoals.tsx │   │   │   ├── Breakfasts.tsx │   │   │   ├── Inventory.tsx │   │   │   ├── Preferences.tsx │   │   │   ├── Ratings.tsx │   │   │   └── Settings.tsx │   │   ├── components/ │   │   │   ├── MealSlot.tsx          # Includes ↺ Replan button and three-dot menu │   │   │   ├── ReplanModal.tsx       # Scope selector + reason picker for replanning │   │   │   ├── NutritionBar.tsx │   │   │   ├── RecipeCard.tsx │   │   │   └── WeeklySchedule.tsx │   │   ├── api/                   # React Query hooks │   │   └── store/                 # Zustand stores │   ├── public/ │   │   ├── manifest.json          # PWA manifest (iPhone bookmarking) │   │   └── icons/                 # App icons (192x192, 512x512) │   ├── vite.config.ts │   └── package.json ├── scripts/ │   ├── seed_db.py                 # Seed initial data (breakfasts, user profile) │   ├── setup_slack.py             # Configure Slack app │   └── bootstrap.sh               # First-run setup script ├── docs/ │   ├── setup.md                   # Step-by-step setup guide │   ├── original-prompt.md         # Full Claude Code prompt stored verbatim for session recovery │   └── progress.md                # Updated at end of each phase: what was built, decisions made, next steps └── README.md
BUILD SEQUENCE
Build in this order to enable incremental testing.
At the start of Phase 1 only: Copy this entire prompt verbatim into docs/original-prompt.md. This file serves as a recovery document if a future Claude Code session needs to understand the full project intent without re-reading all source code.
At the end of every phase: Update docs/progress.md with a new section covering: (1) what was built in this phase, (2) any architecture decisions made that deviated from or extended the spec, (3) any known issues or TODOs left for later phases, (4) the exact files created or modified. This file is the primary recovery document for new Claude Code sessions — it should always be accurate enough that a fresh session could read it and docs/original-prompt.md and know exactly where to resume without reading all source files.
Session recovery instructions (include at top of progress.md):
If you are a new Claude Code session resuming this project, read this file and docs/original-prompt.md first. Then check the most recently completed phase below and continue with the next phase. Do not re-do completed work. Ask no clarifying questions — resume autonomously.
Phase 1: Foundation (do this first)
1. CDK infrastructure (DynamoDB, Secrets Manager placeholders, Lambda, API Gateway, Cognito)
2. FastAPI skeleton with health check endpoint
3. Cognito single-user setup
4. React PWA shell with login flow
5. Deploy to AWS and confirm login works
6. Write docs/original-prompt.md (copy of this prompt) and initialize docs/progress.md
Phase 2: Core Data Layer
1. DynamoDB access layer (all entity CRUD operations)
2. User profile and health goals API + UI
3. Breakfast options management API + UI
4. Ingredient/inventory database and API
5. Seed script with initial data
6. Update docs/progress.md with Phase 2 summary
Phase 3: Meal Planning
1. Meal definition data model and CRUD
2. Weekly schedule API + calendar UI
3. Claude meal planning service (planner.py)
4. Edamam nutrition integration
5. Manual meal plan creation/editing in UI
6. Weekly automated planner Lambda
7. On-demand replanning (replan.py service + ReplanModal UI + Slack slash commands)
8. Update docs/progress.md with Phase 3 summary
Phase 4: Integrations
1. Slack bot setup and message templates
2. Garmin garminconnect library integration and daily sync Lambda
3. Kroger API client and cart builder
4. HelloFresh Playwright automation
5. All EventBridge schedulers
6. Update docs/progress.md with Phase 4 summary
Phase 5: Learning & Polish
1. Ratings system (UI + Slack prompts)
2. Preferences page and Claude learning loop
3. Reminder configuration UI
4. Inventory depletion automation
5. Weekly nutrition summary reports
6. Cost monitoring Lambda
7. PWA manifest and icons for iPhone bookmarking
8. Update docs/progress.md with Phase 5 summary and mark project complete
IMPLEMENTATION NOTES FOR CLAUDE CODE
* For the Playwright Lambda: Use a Docker container image Lambda (not a zip deployment) because Playwright + Chromium exceeds the 250MB Lambda zip limit. Use playwright/python:v1.40.0-jammy as the base image. Store the image in ECR.
* For Garmin integration: Use the garminconnect Python library (pip install garminconnect). This is an unofficial library that reverse-engineers the Garmin Connect web API — no developer account or approval process required. Authenticate with Scott's Garmin Connect email and password stored in Secrets Manager. Key methods: client.get_stats(date) for daily activity summary (calories burned, steps), client.get_body_composition(date) for weight if using a Garmin scale. Handle GarminConnectAuthenticationError by sending a Slack alert asking Scott to verify credentials. The library may require a one-time MFA challenge on first use — build a /auth/garmin/mfa endpoint that accepts the code from a Slack prompt and completes authentication. Cache the session token in Secrets Manager as remy/garmin-session-token to avoid re-authenticating on every sync.
* For Cognito single-user setup: After CDK deployment, use AWS CLI to create Scott's user: aws cognito-idp admin-create-user --user-pool-id [id] --username scott --temporary-password [temp]. Force password change on first login.
* For the Edamam Recipe Analysis API: When analyzing a home-cooked meal, send the full ingredient list with quantities. The API returns per-serving macros. Cache results in DynamoDB to avoid redundant API calls.
* For Kroger OAuth: Kroger uses a two-step OAuth: first client_credentials for product search (app-level), then authorization_code for cart operations (user-level). Store the user-level refresh token in Secrets Manager. Build a /auth/kroger endpoint that initiates the user OAuth flow.
* For the Claude meal planning prompt: Include a JSON schema in the prompt with strict typing and ask Claude to return ONLY valid JSON. Parse with Pydantic. If parsing fails, retry once with an error message in the prompt.
* For diversity tracking: Store a cuisine_history JSON field on the weekly plan record showing the last 8 weeks of cuisine types used. Pass this array in the planning prompt.
* For Slack interactivity: All Slack button interactions return a payload JSON to your /api/slack/interactive endpoint. Parse the action_id to route to the correct handler. Always respond within 3 seconds (Slack requirement) — use background tasks in FastAPI for any slow operations.
* iPhone PWA bookmarking: In manifest.json, set "display": "standalone", "background_color": "#ffffff", and include apple-touch-icon meta tags in index.html. This enables "Add to Home Screen" on Safari.
* Python virtual environments: Use a root-level .venv for CDK and development scripts (cdk/, scripts/), and a separate backend/.venv for the FastAPI application and all Lambda function dependencies. Document the setup commands for both in docs/setup.md. Lambda packaging is handled by CDK — do not create venvs inside individual Lambda function directories.
* Error handling philosophy: All external API calls should: catch exceptions, log to CloudWatch, send a Slack alert if the failure affects the weekly workflow (e.g., HelloFresh automation failed), and fall back gracefully (e.g., show manual selection UI).
SECRETS MANAGER STRUCTURE
Create these secrets at setup time. Claude Code should generate a scripts/bootstrap.sh that prompts for values and creates them:
remy/anthropic-api-key remy/kroger-client-id remy/kroger-client-secret remy/kroger-user-refresh-token        (populated after first OAuth) remy/garmin-credentials               ({"email": "", "password": ""}) remy/garmin-session-token             (populated after first successful auth, refreshed automatically) remy/hellofresh-credentials           ({"email": "", "password": ""}) remy/hellofresh-session-cookies       (populated after first login) remy/slack-bot-token remy/slack-signing-secret remy/slack-user-id                    (Scott's personal Slack user ID) remy/edamam-app-id remy/edamam-app-key remy/kroger-store-id
FINAL DELIVERABLES
When complete, provide:
1. All source code in the structure above
2. README.md with: architecture diagram, setup steps, first-run instructions
3. docs/setup.md with detailed step-by-step setup (AWS account, all API keys, first deploy)
4. docs/original-prompt.md — verbatim copy of this prompt, written at the start of Phase 1
5. docs/progress.md — complete phase-by-phase build log, updated after every phase
6. scripts/bootstrap.sh — interactive setup script
7. A working deployment with Scott able to log in, see the calendar, and trigger a test meal plan via /plan Slack command
Begin with Phase 1. Proceed autonomously through all phases without waiting for approval. After each phase, update docs/progress.md before moving to the next phase — this is not optional. If this session ends before all phases are complete, the next session must be able to resume solely from docs/original-prompt.md and docs/progress.md.
