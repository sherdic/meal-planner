"""
Configuration for Remy backend.

All secrets are loaded from AWS Secrets Manager at runtime, grouped by service
(one JSON secret per service, 6 total). Environment variables (set by Lambda)
provide non-secret config.

Secret layout:
  remy/anthropic  — {api_key}
  remy/slack      — {bot_token, signing_secret, user_id}
  remy/edamam     — {app_id, app_key}
  remy/kroger     — {client_id, client_secret, store_id, user_refresh_token}
  remy/garmin     — {email, password, session_token}
  remy/hellofresh — {email, password, session_cookies}
"""
import json
import os
import logging
from typing import Optional

import boto3
from botocore.exceptions import ClientError

logger = logging.getLogger(__name__)


def _get_secret(secret_name: str) -> dict:
    """Fetch a JSON secret from AWS Secrets Manager and return as dict."""
    client = boto3.client("secretsmanager", region_name=os.environ.get("AWS_REGION_NAME", "us-east-1"))
    try:
        response = client.get_secret_value(SecretId=secret_name)
        return json.loads(response["SecretString"])
    except ClientError as e:
        logger.error(f"Failed to fetch secret {secret_name}: {e}")
        raise


class Settings:
    """Application settings — loaded once per Lambda cold start."""

    # ── From environment variables (set by CDK) ───────────────────────────
    dynamodb_table_name: str = os.environ.get("DYNAMODB_TABLE_NAME", "remy-main")
    assets_bucket_name: str = os.environ.get("ASSETS_BUCKET_NAME", "")
    aws_region: str = os.environ.get("AWS_REGION_NAME", "us-east-1")
    log_level: str = os.environ.get("LOG_LEVEL", "INFO")
    environment: str = os.environ.get("ENVIRONMENT", "production")

    # ── Service-level secret caches (one dict per service) ────────────────
    _anthropic_secret: Optional[dict] = None
    _slack_secret: Optional[dict] = None
    _edamam_secret: Optional[dict] = None
    _kroger_secret: Optional[dict] = None
    _garmin_secret: Optional[dict] = None
    _hellofresh_secret: Optional[dict] = None

    def _is_local(self) -> bool:
        """Return True if running locally (not in Lambda)."""
        return os.environ.get("AWS_LAMBDA_FUNCTION_NAME") is None

    # ── Secret loaders (one per service) ─────────────────────────────────

    def _load_anthropic(self) -> dict:
        if self._anthropic_secret is None:
            if self._is_local():
                self._anthropic_secret = {"api_key": os.environ.get("ANTHROPIC_API_KEY", "")}
            else:
                self._anthropic_secret = _get_secret("remy/anthropic")
        return self._anthropic_secret

    def _load_slack(self) -> dict:
        if self._slack_secret is None:
            if self._is_local():
                self._slack_secret = {
                    "bot_token": os.environ.get("SLACK_BOT_TOKEN", ""),
                    "signing_secret": os.environ.get("SLACK_SIGNING_SECRET", ""),
                    "user_id": os.environ.get("SLACK_USER_ID", ""),
                }
            else:
                self._slack_secret = _get_secret("remy/slack")
        return self._slack_secret

    def _load_edamam(self) -> dict:
        if self._edamam_secret is None:
            if self._is_local():
                self._edamam_secret = {
                    "app_id": os.environ.get("EDAMAM_APP_ID", ""),
                    "app_key": os.environ.get("EDAMAM_APP_KEY", ""),
                }
            else:
                self._edamam_secret = _get_secret("remy/edamam")
        return self._edamam_secret

    def _load_kroger(self) -> dict:
        if self._kroger_secret is None:
            if self._is_local():
                self._kroger_secret = {
                    "client_id": os.environ.get("KROGER_CLIENT_ID", ""),
                    "client_secret": os.environ.get("KROGER_CLIENT_SECRET", ""),
                    "store_id": os.environ.get("KROGER_STORE_ID", ""),
                    "user_refresh_token": os.environ.get("KROGER_USER_REFRESH_TOKEN", ""),
                }
            else:
                self._kroger_secret = _get_secret("remy/kroger")
        return self._kroger_secret

    def _load_garmin(self) -> dict:
        if self._garmin_secret is None:
            if self._is_local():
                self._garmin_secret = {
                    "email": os.environ.get("GARMIN_EMAIL", ""),
                    "password": os.environ.get("GARMIN_PASSWORD", ""),
                    "session_token": "",
                }
            else:
                self._garmin_secret = _get_secret("remy/garmin")
        return self._garmin_secret

    def _load_hellofresh(self) -> dict:
        if self._hellofresh_secret is None:
            if self._is_local():
                self._hellofresh_secret = {
                    "email": os.environ.get("HELLOFRESH_EMAIL", ""),
                    "password": os.environ.get("HELLOFRESH_PASSWORD", ""),
                    "session_cookies": {},
                }
            else:
                self._hellofresh_secret = _get_secret("remy/hellofresh")
        return self._hellofresh_secret

    # ── Public properties ─────────────────────────────────────────────────

    @property
    def anthropic_api_key(self) -> str:
        return self._load_anthropic()["api_key"]

    @property
    def slack_bot_token(self) -> str:
        return self._load_slack()["bot_token"]

    @property
    def slack_signing_secret(self) -> str:
        return self._load_slack()["signing_secret"]

    @property
    def slack_user_id(self) -> str:
        return self._load_slack()["user_id"]

    @property
    def edamam_app_id(self) -> str:
        return self._load_edamam()["app_id"]

    @property
    def edamam_app_key(self) -> str:
        return self._load_edamam()["app_key"]

    @property
    def kroger_client_id(self) -> str:
        return self._load_kroger()["client_id"]

    @property
    def kroger_client_secret(self) -> str:
        return self._load_kroger()["client_secret"]

    @property
    def kroger_store_id(self) -> str:
        return self._load_kroger()["store_id"]

    @property
    def kroger_user_refresh_token(self) -> str:
        token = self._load_kroger()["user_refresh_token"]
        return "" if token == "PENDING" else token

    @property
    def garmin_credentials(self) -> dict:
        secret = self._load_garmin()
        return {"email": secret["email"], "password": secret["password"]}

    @property
    def garmin_session_token(self) -> str:
        token = self._load_garmin().get("session_token", "")
        return "" if token == "PENDING" else token

    @property
    def hellofresh_credentials(self) -> dict:
        secret = self._load_hellofresh()
        return {"email": secret["email"], "password": secret["password"]}

    @property
    def hellofresh_session_cookies(self) -> dict:
        cookies = self._load_hellofresh().get("session_cookies", {})
        return cookies if isinstance(cookies, dict) else {}


from functools import lru_cache

@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return a cached Settings instance (one per Lambda cold start)."""
    return Settings()
