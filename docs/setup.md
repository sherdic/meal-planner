# Remy — Detailed Setup Guide

Complete step-by-step instructions for deploying Remy from scratch.

## Prerequisites

| Tool | Version | Notes |
|------|---------|-------|
| AWS CLI | v2+ | `aws --version` |
| AWS Account | — | Admin access required |
| Node.js | 18+ | `node --version` |
| Python | 3.12+ | `python --version` |
| CDK CLI | 2.100+ | `npm install -g aws-cdk` |
| Git | Any | For cloning |

## External Accounts Needed

Before you begin, create accounts (all free tiers available):

1. **Anthropic** — https://console.anthropic.com/
   - Create an API key
   - Note: claude-haiku-3-5 and claude-sonnet-4-5 are used

2. **Slack** — https://api.slack.com/apps
   - Create a new Slack App
   - Enable Bot features
   - Add Bot Token Scopes: `chat:write`, `commands`, `im:write`, `users:read`
   - Under App Home → enable "Allow users to send Slash commands and messages from the messages tab"

3. **Edamam** — https://developer.edamam.com/
   - Create a "Recipe Analysis" API account (free tier: 10k calls/month)
   - Note App ID and App Key

4. **Kroger Developer** — https://developer.kroger.com/
   - Create an account and register a new app
   - Set redirect URI to: `https://we4lru4mb9.execute-api.us-east-1.amazonaws.com/api/auth/kroger/callback`
   - Add scopes: `profile.compact` and `cart.basic:write` (Cart Public product)
   - Note Client ID and Client Secret

5. **Garmin Connect** — Use your existing Garmin Connect account
   - No developer account needed — uses unofficial garminconnect library
   - Just your email/password

6. **HelloFresh** — Use your existing HelloFresh account
   - Just your email/password

## Step-by-Step Deployment

### Phase 1: AWS Setup ✅

```bash
# Configure AWS CLI
aws configure
# Enter: Access Key ID, Secret Access Key, Region (us-east-1 recommended), json

# Bootstrap CDK (one-time per account/region)
cd meal-planner/cdk
python -m venv ../.venv
source ../.venv/bin/activate  # Windows: ..\.venv\Scripts\activate
pip install -r requirements.txt
cdk bootstrap aws://777952611262/us-east-1
```

### Phase 2: Deploy Infrastructure ✅

```bash
cd meal-planner/cdk
cdk deploy --all --require-approval never

# This deploys 5 stacks. Note these outputs:
# RemyDatabaseStack.TableName
# RemyDatabaseStack.AssetsBucketName
# RemyApiStack.ApiUrl
# RemyApiStack.UserPoolId
# RemyApiStack.UserPoolClientId
# RemyFrontendStack.CloudFrontUrl
# RemyFrontendStack.WebsiteBucketName
# RemyFrontendStack.DistributionId
```

> **Note:** CDK bundles Lambda dependencies using Docker. If you see SSL errors during pip
> install inside Docker (intermittent on Windows), see the Docker SSL workaround in Troubleshooting.

### Phase 3: Create Secrets ✅

```bash
chmod +x scripts/bootstrap.sh
bash scripts/bootstrap.sh
```

Enter each credential when prompted. All values are stored in AWS Secrets Manager as
**6 grouped JSON secrets** (one per service) to minimise cost (~$2.40/month vs $5.60
for 14 individual secrets):

| Secret | Contents |
|--------|----------|
| `remy/anthropic` | `api_key` |
| `remy/slack` | `bot_token`, `signing_secret`, `user_id` |
| `remy/edamam` | `app_id`, `app_key` |
| `remy/kroger` | `client_id`, `client_secret`, `store_id`, `user_refresh_token` |
| `remy/garmin` | `email`, `password`, `session_token` |
| `remy/hellofresh` | `email`, `password`, `session_cookies` |

`user_refresh_token`, `session_token`, and `session_cookies` start as placeholders
and are auto-populated at runtime after OAuth / first login.

### Phase 4: Create Cognito User ✅

```bash
# Replace <UserPoolId> with output from CDK
aws cognito-idp admin-create-user \
  --user-pool-id us-east-1_x5wW2beN4 \
  --username scott \
  --user-attributes Name=email,Value=scott.herdic@gmail.com \
  --temporary-password 'TempPass123!'

# Set permanent password
aws cognito-idp admin-set-user-password \
  --user-pool-id us-east-1_x5wW2beN4 \
  --username scott \
  --password '<your-permanent-password>' \
  --permanent
```

### Phase 5: Update Cognito Callback URLs ✅

After deploying CloudFront, update the Cognito App Client with the real domain:

```bash
# Get your CloudFront URL from CDK output
CF_URL="https://d1t0hzpuy75st9.cloudfront.net"

aws cognito-idp update-user-pool-client \
  --user-pool-id us-east-1_x5wW2beN4 \
  --client-id 3sisgckvfjteggsvcjkrmoan6j \
  --callback-urls "$CF_URL/callback" "http://localhost:5173/callback" \
  --logout-urls "$CF_URL" "http://localhost:5173"
```

### Phase 6: Seed Database ✅

```bash
cd meal-planner
pip install boto3
DYNAMODB_TABLE_NAME=remy-main \
AWS_DEFAULT_REGION=us-east-1 \
python scripts/seed_db.py
```

### Phase 7: Deploy Frontend ✅

```bash
cd meal-planner/frontend
npm install

# Create environment config
cat > .env.production << EOF
VITE_API_URL=https://we4lru4mb9.execute-api.us-east-1.amazonaws.com
VITE_COGNITO_USER_POOL_ID=us-east-1_x5wW2beN4
VITE_COGNITO_CLIENT_ID=3sisgckvfjteggsvcjkrmoan6j
VITE_COGNITO_DOMAIN=remy-app.auth.us-east-1.amazoncognito.com
EOF

npm run build

# Upload to S3
aws s3 sync dist/ s3://remy-frontend-777952611262/ --delete \
  --cache-control "public, max-age=31536000" \
  --exclude "index.html"

aws s3 cp dist/index.html s3://remy-frontend-777952611262/index.html \
  --cache-control "no-cache"

# Invalidate CloudFront
aws cloudfront create-invalidation \
  --distribution-id E1O4DGLSFOW17V \
  --paths "/*"
```

### Phase 8: Configure Slack App ✅

1. Go to https://api.slack.com/apps → select your app
2. **Event Subscriptions**: URL = `https://we4lru4mb9.execute-api.us-east-1.amazonaws.com/api/slack/events`
3. **Interactivity**: Request URL = `https://we4lru4mb9.execute-api.us-east-1.amazonaws.com/api/slack/interactive`
4. **Slash Commands** — create each with URL = `https://we4lru4mb9.execute-api.us-east-1.amazonaws.com/api/slack/commands`:

| Command | Short Description | Usage Hint |
|---------|-------------------|------------|
| `/plan` | Show this week's meal plan | `/plan` |
| `/dinner` | Ask what's for dinner tonight | `/dinner` |
| `/replan` | Replan one or more meals | `/replan [tonight\|day\|week]` |
| `/swap` | Swap a specific meal | `/swap [meal name]` |
| `/inventory` | Check pantry inventory | `/inventory [item name]` |
| `/log-weight` | Log your weight | `/log-weight 175` |
| `/recipe` | Get a recipe for a meal | `/recipe [meal name]` |

5. **App Home**: Enable "Allow users to send Slash commands and messages from the messages tab"
6. Run `python scripts/setup_slack.py` for exact configuration values

### Phase 9: Connect Kroger ✅

1. Open Remy at `https://d1t0hzpuy75st9.cloudfront.net`
2. Log in with your Cognito credentials
3. In a browser, navigate to `https://we4lru4mb9.execute-api.us-east-1.amazonaws.com/api/auth/kroger`
4. Complete the Kroger OAuth flow (sign in with your Kroger account and accept permissions)
5. You should see: `{"message":"Kroger connected successfully."}`
6. The refresh token will be automatically saved to `remy/kroger` in Secrets Manager

> **Note:** The OAuth scope must include `profile.compact` in addition to `cart.basic:write`.
> Without `profile.compact`, Kroger's OAuth UI will show "technical difficulties" after login.
> The Kroger app in the Developer Portal must have the "Cart (Public)" product enabled.

### Phase 10: Test Everything

```bash
# Test health check
curl https://we4lru4mb9.execute-api.us-east-1.amazonaws.com/health

# In Slack, send:
/plan           # Should show this week's plan (or "no plan yet")
/log-weight 175 # Should confirm weight logged

# Manually trigger a meal plan (via API or Slack)
# Send /plan in Slack to see the calendar
```

## Garmin MFA Handling

If Garmin requires MFA on first login:
1. The garmin_sync Lambda will send you a Slack message asking for the MFA code
2. Respond in Slack or POST to `<ApiUrl>/api/auth/garmin/mfa` with `{"mfa_code": "123456"}`
3. The session token will be cached in Secrets Manager for future syncs

## Local Development

```bash
# Backend
cd meal-planner/backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# Set local env vars
export DYNAMODB_TABLE_NAME=remy-main
export AWS_DEFAULT_REGION=us-east-1
export ANTHROPIC_API_KEY=sk-ant-...
export SLACK_BOT_TOKEN=xoxb-...
export SLACK_SIGNING_SECRET=...
export SLACK_USER_ID=U...

uvicorn app.main:app --reload --port 8000

# Frontend (separate terminal)
cd meal-planner/frontend
npm install
npm run dev
# Accessible at http://localhost:5173
```

## Troubleshooting

**"No module named 'app'"** — Lambda can't find backend modules. Ensure CDK code asset path points to `../backend`.

**CloudFront returns 403** — Wait 5-10 minutes after deploy for distribution to propagate.

**Slack signature verification fails** — Check that the Slack signing secret in Secrets Manager matches the one in your Slack app settings.

**Slack URL verification challenge fails** — The `/api/slack/events` endpoint must respond to the `url_verification` challenge before signature checking. If you see "Your URL didn't respond with the value of the challenge parameter", ensure the handler checks `payload.get("type") == "url_verification"` first and returns the challenge immediately.

**Slack "Sending messages to this app has been turned off"** — In Slack App settings → App Home, enable "Allow users to send Slash commands and messages from the messages tab".

**DynamoDB access denied** — Ensure Lambda IAM role has `dynamodb:*` permissions on the main table.

**Garmin auth fails** — Garmin may require MFA. Follow the Garmin MFA Handling section above.

**Kroger OAuth returns 401 (Unauthorized)** — The `/api/auth/kroger` route must not have a Cognito JWT authorizer. Check `api_stack.py` to ensure explicit unauthenticated routes are defined for the Kroger OAuth endpoints before the catch-all `/api/{proxy+}` route.

**Kroger OAuth "technical difficulties" or spins after login** — Ensure the OAuth scope includes `profile.compact`. The scope `cart.basic:write` alone is insufficient for Kroger's OAuth flow to identify the user.

**Kroger "invalid_request: redirect_uri did not match"** — The redirect URI registered in the Kroger Developer Portal must exactly match the value in `kroger.py`: `https://we4lru4mb9.execute-api.us-east-1.amazonaws.com/api/auth/kroger/callback`

**All API calls fail with "Failed to fetch" / no network error shown** — This is almost certainly a CORS preflight (OPTIONS) failure, not a network failure. The HTTP API Gateway `ANY /api/{proxy+}` route with a JWT authorizer intercepts OPTIONS preflight requests and returns 401, which the browser treats as a hard network error. Confirm with: `curl -v -X OPTIONS https://we4lru4mb9.execute-api.us-east-1.amazonaws.com/api/profile -H "Origin: https://d1t0hzpuy75st9.cloudfront.net" -H "Access-Control-Request-Method: GET" -H "Access-Control-Request-Headers: authorization"`. If you see `HTTP/2 401`, you need the explicit OPTIONS route:
```bash
aws apigatewayv2 create-route \
  --api-id we4lru4mb9 \
  --route-key "OPTIONS /api/{proxy+}" \
  --target "integrations/1rvm5kr" \
  --authorization-type NONE
```
(Get the integration ID via `aws apigatewayv2 get-integrations --api-id we4lru4mb9`.) The CDK code in `api_stack.py` already includes this fix.

**API calls return 503 or `transferSize: 0` in performance entries** — The Vite PWA service worker may be intercepting API calls. If `vite.config.ts` had a `runtimeCaching` rule for `execute-api.amazonaws.com`, the Workbox `NetworkFirst` handler can return synthetic 503s from an empty cache. Fix: remove all `runtimeCaching` entries for API URLs, rebuild the frontend (`npm run build`), redeploy, and clear the old SW in the browser: open DevTools → Application → Service Workers → Unregister.

**`/api/*` returns HTML (`<!doctype html>`) instead of JSON** — CloudFront is routing the request to S3 instead of API Gateway. The `FrontendStack` CDK code adds a `/api/*` behavior pointing to API Gateway, but if you deployed an older version, CloudFront only has the S3 origin. Fix: redeploy `RemyFrontendStack` or manually add the behavior via `aws cloudfront update-distribution`.

**Docker SSL error during CDK bundling** (`ssl.SSLError: [SSL] record layer failure`) — Intermittent Docker Desktop on Windows SSL failure during pip install. Workaround: download the existing Lambda zip, patch the changed files, and re-upload via S3:

```bash
# Download current zip
aws lambda get-function --function-name remy-main \
  --query 'Code.Location' --output text | xargs curl -o /tmp/lambda.zip

# Extract, edit files, re-zip
cd /tmp && mkdir lambda_patch && cd lambda_patch
unzip ../lambda.zip
# ...make your edits...
zip -r ../lambda_patched.zip .

# Upload via S3 (zip is ~94MB, over Lambda's 50MB direct limit)
aws s3 cp /tmp/lambda_patched.zip s3://remy-frontend-777952611262/lambda-patch.zip
aws lambda update-function-code \
  --function-name remy-main \
  --s3-bucket remy-frontend-777952611262 \
  --s3-key lambda-patch.zip

# To update only API routes without re-bundling Lambda:
cd cdk && cdk deploy RemyApiStack --require-approval never --exclusively
```

## Maintenance

**Update backend code:**
```bash
cd cdk && cdk deploy RemyComputeStack
```

**Update frontend:**
```bash
cd frontend && npm run build
aws s3 sync dist/ s3://remy-frontend-777952611262/ --delete
aws cloudfront create-invalidation --distribution-id E1O4DGLSFOW17V --paths "/*"
```

**View Lambda logs:**
```bash
aws logs tail /aws/lambda/remy-main --follow
```
