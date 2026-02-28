# Remy — AI-Powered Meal Planner

Remy is a personal AI-powered meal planning and grocery ordering Progressive Web App (PWA). It plans weekly meals, automates HelloFresh selection, builds a Kroger grocery cart, and communicates via Slack.

## Architecture

```
                    ┌────────────────────────────────────────┐
                    │            CloudFront CDN               │
                    │        (React PWA, HTTPS, S3)           │
                    └──────────────────┬─────────────────────┘
                                       │
                    ┌──────────────────▼─────────────────────┐
                    │         API Gateway HTTP API            │
                    │     (JWT Authorizer → Cognito)          │
                    └──────────────────┬─────────────────────┘
                                       │
                    ┌──────────────────▼─────────────────────┐
                    │         FastAPI Lambda (Mangum)          │
                    │         512MB, 30s timeout               │
                    └──────┬──────────┬──────────┬────────────┘
                           │          │          │
                     ┌─────▼──┐  ┌───▼──┐  ┌──▼──────────┐
                     │DynamoDB│  │ S3   │  │  Secrets     │
                     │(single │  │(imgs)│  │  Manager     │
                     │ table) │  └──────┘  └─────────────-┘
                     └────────┘
                    EventBridge Schedulers:
                      Wed 6PM  → weekly-planner Lambda
                      Wed 7PM  → hellofresh-selector Lambda
                      Thu 8PM  → kroger-cart Lambda
                      Daily 6AM → garmin-sync Lambda
                      Daily 11PM → inventory-depletion Lambda
```

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 18 + TypeScript + Tailwind CSS |
| PWA | Vite PWA Plugin (service worker, manifest) |
| Backend | FastAPI + Python 3.12 (Lambda via Mangum) |
| Database | Amazon DynamoDB (single-table design) |
| Auth | Amazon Cognito (single user) |
| AI | Anthropic Claude (Haiku + Sonnet) |
| Nutrition | Edamam Recipe Analysis API |
| Grocery | Kroger API (OAuth 2.0) |
| Fitness | Garmin Connect (garminconnect library) |
| Meal Kit | HelloFresh (Playwright automation) |
| Alerts | Slack Bot (Block Kit) |
| IaC | AWS CDK (Python) |

## First-Run Setup

**Prerequisites:**
- AWS CLI configured with admin permissions
- Node.js 18+ and npm
- Python 3.12+ and pip
- CDK CLI: `npm install -g aws-cdk`

### Step 1: Bootstrap AWS CDK

```bash
cd meal-planner
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate
pip install -r cdk/requirements.txt
cd cdk
cdk bootstrap
```

### Step 2: Deploy Infrastructure

```bash
cd cdk
cdk deploy --all
# Note the CDK outputs — you'll need UserPoolId, ApiUrl, CloudFrontUrl
```

### Step 3: Create Secrets

```bash
bash scripts/bootstrap.sh
```

This prompts for all API keys (Anthropic, Slack, Edamam, Kroger, Garmin, HelloFresh) and stores them in Secrets Manager.

### Step 4: Create Cognito User

```bash
aws cognito-idp admin-create-user \
  --user-pool-id <UserPoolId from CDK output> \
  --username scott \
  --user-attributes Name=email,Value=your@email.com \
  --temporary-password 'TempPass123!'
```

### Step 5: Seed the Database

```bash
cd meal-planner
pip install boto3
DYNAMODB_TABLE_NAME=remy-main python scripts/seed_db.py
```

### Step 6: Build & Deploy Frontend

```bash
cd frontend
npm install
# Create .env.local with values from CDK output:
cat > .env.local << EOF
VITE_API_URL=https://<ApiId>.execute-api.us-east-1.amazonaws.com
VITE_COGNITO_USER_POOL_ID=<UserPoolId>
VITE_COGNITO_CLIENT_ID=<UserPoolClientId>
VITE_COGNITO_DOMAIN=remy-app.auth.us-east-1.amazoncognito.com
EOF

npm run build

# Upload to S3
aws s3 sync dist/ s3://remy-frontend-<account>/ --delete

# Invalidate CloudFront cache
aws cloudfront create-invalidation --distribution-id <DistributionId> --paths "/*"
```

### Step 7: Configure Slack

```bash
python scripts/setup_slack.py
# Follow the printed instructions at api.slack.com/apps
```

### Step 8: Connect Kroger

Open Remy at the CloudFront URL, log in, then visit:
```
https://<ApiUrl>/api/auth/kroger
```
Complete the OAuth flow to connect your Kroger account.

### Step 9: Verify Everything

```bash
# Send a Slack DM: /plan
# This should respond with this week's meal plan
```

## Project Structure

```
meal-planner/
├── cdk/                    # AWS CDK infrastructure (Python)
├── backend/
│   ├── app/
│   │   ├── main.py         # FastAPI app entry point (Mangum)
│   │   ├── routers/        # API route handlers
│   │   ├── services/       # Business logic + external API clients
│   │   ├── models/         # Pydantic models
│   │   └── db/             # DynamoDB access layer
│   ├── lambdas/            # Standalone Lambda handlers (cron jobs)
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── pages/          # React page components
│   │   ├── components/     # Shared UI components
│   │   ├── api/            # React Query hooks
│   │   └── store/          # Zustand state stores
│   └── package.json
├── scripts/
│   ├── bootstrap.sh        # Secrets setup
│   ├── seed_db.py          # Database seeding
│   └── setup_slack.py      # Slack configuration helper
└── docs/
    ├── setup.md            # Detailed setup guide
    ├── original-prompt.md  # Full specification
    └── progress.md         # Build log
```

## Development (Local)

```bash
# Backend
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000

# Frontend (separate terminal)
cd frontend
npm install
npm run dev
# Opens at http://localhost:5173
```

For local development, set these env vars:
```bash
export DYNAMODB_TABLE_NAME=remy-main
export ANTHROPIC_API_KEY=sk-ant-...
export SLACK_BOT_TOKEN=xoxb-...
export SLACK_SIGNING_SECRET=...
export SLACK_USER_ID=U...
```

## Cost

Estimated monthly: **$10–20/month**
- AWS: ~$2–5/month (Lambda, DynamoDB, S3, CloudFront)
- Anthropic Claude API: ~$8–15/month
- All external APIs: Free tier

## Build Status

See [docs/progress.md](docs/progress.md) for phase-by-phase build log.
