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

3. **Edamam** — https://developer.edamam.com/
   - Create a "Recipe Analysis" API account (free tier: 10k calls/month)
   - Note App ID and App Key

4. **Kroger Developer** — https://developer.kroger.com/
   - Create an account and register a new app
   - Set redirect URI to: `https://<your-cloudfront-domain>/api/auth/kroger/callback`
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

### Phase 3: Create Secrets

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

### Phase 4: Create Cognito User

```bash
# Replace <UserPoolId> with output from CDK
aws cognito-idp admin-create-user \
  --user-pool-id <UserPoolId> \
  --username scott \
  --user-attributes Name=email,Value=<your-email-address> \
  --temporary-password 'TempPass123!'

# Set permanent password
aws cognito-idp admin-set-user-password \
  --user-pool-id <UserPoolId> \
  --username scott \
  --password '<your-permanent-password>' \
  --permanent
```

### Phase 5: Update Cognito Callback URLs

After deploying CloudFront, update the Cognito App Client with the real domain:

```bash
# Get your CloudFront URL from CDK output
CF_URL="https://<distribution>.cloudfront.net"

aws cognito-idp update-user-pool-client \
  --user-pool-id <UserPoolId> \
  --client-id <UserPoolClientId> \
  --callback-urls "$CF_URL/callback" "http://localhost:5173/callback" \
  --logout-urls "$CF_URL" "http://localhost:5173"
```

### Phase 6: Seed Database

```bash
cd meal-planner
pip install boto3
DYNAMODB_TABLE_NAME=remy-main \
AWS_DEFAULT_REGION=us-east-1 \
python scripts/seed_db.py
```

### Phase 7: Deploy Frontend

```bash
cd meal-planner/frontend
npm install

# Create environment config
cat > .env.production << EOF
VITE_API_URL=<ApiUrl from CDK output>
VITE_COGNITO_USER_POOL_ID=<UserPoolId>
VITE_COGNITO_CLIENT_ID=<UserPoolClientId>
VITE_COGNITO_DOMAIN=remy-app.auth.us-east-1.amazoncognito.com
EOF

npm run build

# Upload to S3
aws s3 sync dist/ s3://<WebsiteBucketName>/ --delete \
  --cache-control "public, max-age=31536000" \
  --exclude "index.html"

aws s3 cp dist/index.html s3://<WebsiteBucketName>/index.html \
  --cache-control "no-cache"

# Invalidate CloudFront
aws cloudfront create-invalidation \
  --distribution-id <DistributionId> \
  --paths "/*"
```

### Phase 8: Configure Slack App

1. Go to https://api.slack.com/apps → select your app
2. **Event Subscriptions**: URL = `<ApiUrl>/api/slack/events`
3. **Interactivity**: Request URL = `<ApiUrl>/api/slack/interactive`
4. **Slash Commands** — create each with URL = `<ApiUrl>/api/slack/commands`:
   - `/plan`, `/dinner`, `/replan`, `/swap`, `/inventory`, `/log-weight`, `/recipe`
5. Run `python scripts/setup_slack.py` for exact configuration values

### Phase 9: Connect Kroger

1. Open Remy at `https://<CloudFrontUrl>`
2. Log in with your Cognito credentials
3. In a browser, navigate to `<ApiUrl>/api/auth/kroger`
4. Complete the Kroger OAuth flow
5. The refresh token will be automatically saved to Secrets Manager

### Phase 10: Test Everything

```bash
# Test health check
curl <ApiUrl>/health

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

**DynamoDB access denied** — Ensure Lambda IAM role has `dynamodb:*` permissions on the main table.

**Garmin auth fails** — Garmin may require MFA. Follow the Garmin MFA Handling section above.

## Maintenance

**Update backend code:**
```bash
cd cdk && cdk deploy RemyComputeStack
```

**Update frontend:**
```bash
cd frontend && npm run build
aws s3 sync dist/ s3://<bucket>/ --delete
aws cloudfront create-invalidation --distribution-id <id> --paths "/*"
```

**View Lambda logs:**
```bash
aws logs tail /aws/lambda/remy-main --follow
```
