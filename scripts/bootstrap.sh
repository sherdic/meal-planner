#!/usr/bin/env bash
# ============================================================================
# Remy Meal Planner — Bootstrap Script
# Creates all required AWS Secrets Manager secrets with values you provide.
# Secrets are grouped by service (one JSON secret each) to minimize cost.
#
# Secret layout (6 secrets total):
#   remy/anthropic  — {api_key}
#   remy/slack      — {bot_token, signing_secret, user_id}
#   remy/edamam     — {app_id, app_key}
#   remy/kroger     — {client_id, client_secret, store_id, user_refresh_token}
#   remy/garmin     — {email, password, session_token}
#   remy/hellofresh — {email, password, session_cookies}
#
# Run once after first CDK deployment.
# ============================================================================
set -euo pipefail

REGION="${AWS_DEFAULT_REGION:-us-east-1}"
echo ""
echo "╔══════════════════════════════════════════════════════════════╗"
echo "║           Remy Meal Planner — First-Run Bootstrap            ║"
echo "╚══════════════════════════════════════════════════════════════╝"
echo ""
echo "AWS Region: $REGION"
echo ""
echo "This script will prompt you for all API keys and credentials,"
echo "then create them in AWS Secrets Manager under the 'remy/' prefix."
echo ""

# ── Helper functions ──────────────────────────────────────────────────────

create_or_update_secret() {
  local name="$1"
  local value="$2"
  local description="$3"

  if aws secretsmanager describe-secret --secret-id "$name" --region "$REGION" >/dev/null 2>&1; then
    echo "  Updating: $name"
    aws secretsmanager update-secret \
      --secret-id "$name" \
      --secret-string "$value" \
      --region "$REGION" \
      --output text >/dev/null
  else
    echo "  Creating: $name"
    aws secretsmanager create-secret \
      --name "$name" \
      --description "$description" \
      --secret-string "$value" \
      --region "$REGION" \
      --output text >/dev/null
  fi
}

read_secret() {
  local prompt="$1"
  local var_name="$2"
  local is_password="${3:-false}"
  local required="${4:-true}"

  while true; do
    if [ "$is_password" = "true" ]; then
      read -s -p "  $prompt: " "$var_name"
      echo ""
    else
      read -p "  $prompt: " "$var_name"
    fi

    # If value is non-empty, or this field is optional, accept it
    if [ -n "${!var_name}" ] || [ "$required" = "false" ]; then
      break
    fi
    echo "  ⚠️  Value cannot be empty. Please try again."
  done
}

# ── 1. Anthropic ──────────────────────────────────────────────────────────
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  1. Anthropic Claude API"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  Get your API key at: https://console.anthropic.com/"
echo ""
read_secret "Anthropic API Key (sk-ant-...)" ANTHROPIC_API_KEY true

ANTHROPIC_JSON=$(printf '{"api_key":"%s"}' "$ANTHROPIC_API_KEY")
create_or_update_secret "remy/anthropic" "$ANTHROPIC_JSON" "Anthropic Claude API credentials"

# ── 2. Slack ──────────────────────────────────────────────────────────────
echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  2. Slack Bot"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  Create a Slack app at: https://api.slack.com/apps"
echo "  Bot needs scopes: chat:write, commands, im:write"
echo ""
read_secret "Slack Bot Token (xoxb-...)" SLACK_BOT_TOKEN true
read_secret "Slack Signing Secret" SLACK_SIGNING_SECRET true
read_secret "Your Slack User ID (U...)" SLACK_USER_ID

SLACK_JSON=$(printf '{"bot_token":"%s","signing_secret":"%s","user_id":"%s"}' \
  "$SLACK_BOT_TOKEN" "$SLACK_SIGNING_SECRET" "$SLACK_USER_ID")
create_or_update_secret "remy/slack" "$SLACK_JSON" "Slack bot credentials"

# ── 3. Edamam ─────────────────────────────────────────────────────────────
echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  3. Edamam Nutrition API"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  Register at: https://developer.edamam.com/"
echo "  Use the 'Recipe Analysis' API (free tier: 10k calls/month)"
echo ""
read_secret "Edamam App ID" EDAMAM_APP_ID
read_secret "Edamam App Key" EDAMAM_APP_KEY true

EDAMAM_JSON=$(printf '{"app_id":"%s","app_key":"%s"}' "$EDAMAM_APP_ID" "$EDAMAM_APP_KEY")
create_or_update_secret "remy/edamam" "$EDAMAM_JSON" "Edamam Recipe Analysis API credentials"

# ── 4. Kroger ─────────────────────────────────────────────────────────────
echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  4. Kroger API"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  Register at: https://developer.kroger.com/"
echo ""
read_secret "Kroger Client ID" KROGER_CLIENT_ID
read_secret "Kroger Client Secret" KROGER_CLIENT_SECRET true
read_secret "Kroger Store ID (find at kroger.com/stores)" KROGER_STORE_ID

# user_refresh_token is populated after OAuth flow — placeholder for now
KROGER_JSON=$(printf '{"client_id":"%s","client_secret":"%s","store_id":"%s","user_refresh_token":"PENDING"}' \
  "$KROGER_CLIENT_ID" "$KROGER_CLIENT_SECRET" "$KROGER_STORE_ID")
create_or_update_secret "remy/kroger" "$KROGER_JSON" "Kroger API credentials (user_refresh_token auto-populated after OAuth)"

# ── 5. Garmin ─────────────────────────────────────────────────────────────
echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  5. Garmin Connect"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  Your regular Garmin Connect login credentials."
echo ""
read_secret "Garmin Email" GARMIN_EMAIL
read_secret "Garmin Password" GARMIN_PASSWORD true

# session_token is populated after first successful Garmin auth
GARMIN_JSON=$(printf '{"email":"%s","password":"%s","session_token":"PENDING"}' \
  "$GARMIN_EMAIL" "$GARMIN_PASSWORD")
create_or_update_secret "remy/garmin" "$GARMIN_JSON" "Garmin Connect credentials (session_token auto-populated)"

# ── 6. HelloFresh ─────────────────────────────────────────────────────────
echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  6. HelloFresh"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  Your regular HelloFresh login credentials."
echo ""
read_secret "HelloFresh Email" HF_EMAIL
read_secret "HelloFresh Password" HF_PASSWORD true

# session_cookies is populated after first successful HelloFresh login
HELLOFRESH_JSON=$(printf '{"email":"%s","password":"%s","session_cookies":{}}' \
  "$HF_EMAIL" "$HF_PASSWORD")
create_or_update_secret "remy/hellofresh" "$HELLOFRESH_JSON" "HelloFresh credentials (session_cookies auto-populated)"

echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  ✅ All secrets created in AWS Secrets Manager!"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo ""
echo "Next steps:"
echo "  1. Run CDK deploy: cd cdk && cdk deploy --all"
echo "  2. Create Cognito user:"
echo "     aws cognito-idp admin-create-user \\"
echo "       --user-pool-id <UserPoolId from CDK output> \\"
echo "       --username scott \\"
echo "       --user-attributes Name=email,Value=<your-email> \\"
echo "       --temporary-password 'TempPass123!'"
echo "  3. Seed the database: python scripts/seed_db.py"
echo "  4. Build and deploy frontend: cd frontend && npm install && npm run build"
echo "  5. Upload to S3:"
echo "     aws s3 sync frontend/dist/ s3://<WebsiteBucketName>/ --delete"
echo "  6. Connect Kroger: Open the app → Settings → Connect Kroger"
echo "  7. Test: Send '/plan' in Slack to trigger a test meal plan"
echo ""
