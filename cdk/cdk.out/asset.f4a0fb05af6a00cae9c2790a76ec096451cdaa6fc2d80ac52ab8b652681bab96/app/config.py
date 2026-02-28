"""
Configuration for Remy backend.

All secrets are loaded from AWS Secrets Manager at runtime.
Environment variables (set by Lambda) provide non-secret config.
"""
import json
import os
import logging
from functools import lru_cache
from typing import Optional

import boto3
from botocore.exceptions import ClientError

logger = logging.getLogger(__name__)


def _get_secret(secret_name: str) -> str | dict:
    """Fetch a secret from AWS Secrets Manager. Returns str or parsed dict."""
    client = boto3.client("secretsmanager", region_name=os.environ.get("AWS_REGION_NAME", "us-east-1"))
    try:
        response = client.get_secret_value(SecretId=secret_name)
        secret = response.get("SecretString", "")
        try:
            return json.loads(secret)
        except (json.JSONDecodeError, TypeError):
            return secret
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

    # ── Secrets (loaded lazily) ────────────────────────────────────────────
    _anthropic_api_key: Optional[str] = None
    _slack_bot_token: Optional[str] = None
    _slack_signing_secret: Optional[str] = None
    _slack_user_id: Optional[str] = None
    _edamam_app_id: Optional[str] = None
    _edamam_app_key: Optional[str] = None
    _kroger_client_id: Optional[str] = None
    _kroger_client_secret: Optional[str] = None
    _kroger_user_refresh_token: Optional[str] = None
    _kroger_store_id: Optional[str] = None
    _garmin_credentials: Optional[dict] = None
    _garmin_session_token: Optional[str] = None
    _hellofresh_credentials: Optional[dict] = None
    _hellofresh_session_cookies: Optional[dict] = None

    def _is_local(self) -> bool:
        """Return True if running locally (not in Lambda)."""
        return os.environ.get("AWS_LAMBDA_FUNCTION_NAME") is None

    @property
    def anthropic_api_key(self) -> str:
        if self._anthropic_api_key is None:
            if self._is_local():
                self._anthropic_api_key = os.environ.get("ANTHROPIC_API_KEY", "")
            else:
                self._anthropic_api_key = _get_secret("remy/anthropic-api-key")
        return self._anthropic_api_key

    @property
    def slack_bot_token(self) -> str:
        if self._slack_bot_token is None:
            if self._is_local():
                self._slack_bot_token = os.environ.get("SLACK_BOT_TOKEN", "")
            else:
                self._slack_bot_token = _get_secret("remy/slack-bot-token")
        return self._slack_bot_token

    @property
    def slack_signing_secret(self) -> str:
        if self._slack_signing_secret is None:
            if self._is_local():
                self._slack_signing_secret = os.environ.get("SLACK_SIGNING_SECRET", "")
            else:
                self._slack_signing_secret = _get_secret("remy/slack-signing-secret")
        return self._slack_signing_secret

    @property
    def slack_user_id(self) -> str:
        if self._slack_user_id is None:
            if self._is_local():
                self._slack_user_id = os.environ.get("SLACK_USER_ID", "")
            else:
                self._slack_user_id = _get_secret("remy/slack-user-id")
        return self._slack_user_id

    @property
    def edamam_app_id(self) -> str:
        if self._edamam_app_id is None:
            if self._is_local():
                self._edamam_app_id = os.environ.get("EDAMAM_APP_ID", "")
            else:
                self._edamam_app_id = _get_secret("remy/edamam-app-id")
        return self._edamam_app_id

    @property
    def edamam_app_key(self) -> str:
        if self._edamam_app_key is None:
            if self._is_local():
                self._edamam_app_key = os.environ.get("EDAMAM_APP_KEY", "")
            else:
                self._edamam_app_key = _get_secret("remy/edamam-app-key")
        return self._edamam_app_key

    @property
    def kroger_client_id(self) -> str:
        if self._kroger_client_id is None:
            if self._is_local():
                self._kroger_client_id = os.environ.get("KROGER_CLIENT_ID", "")
            else:
                self._kroger_client_id = _get_secret("remy/kroger-client-id")
        return self._kroger_client_id

    @property
    def kroger_client_secret(self) -> str:
        if self._kroger_client_secret is None:
            if self._is_local():
                self._kroger_client_secret = os.environ.get("KROGER_CLIENT_SECRET", "")
            else:
                self._kroger_client_secret = _get_secret("remy/kroger-client-secret")
        return self._kroger_client_secret

    @property
    def kroger_user_refresh_token(self) -> str:
        if self._kroger_user_refresh_token is None:
            if self._is_local():
                self._kroger_user_refresh_token = os.environ.get("KROGER_USER_REFRESH_TOKEN", "")
            else:
                self._kroger_user_refresh_token = _get_secret("remy/kroger-user-refresh-token")
        return self._kroger_user_refresh_token

    @property
    def kroger_store_id(self) -> str:
        if self._kroger_store_id is None:
            if self._is_local():
                self._kroger_store_id = os.environ.get("KROGER_STORE_ID", "")
            else:
                self._kroger_store_id = _get_secret("remy/kroger-store-id")
        return self._kroger_store_id

    @property
    def garmin_credentials(self) -> dict:
        if self._garmin_credentials is None:
            if self._is_local():
                self._garmin_credentials = {
                    "email": os.environ.get("GARMIN_EMAIL", ""),
                    "password": os.environ.get("GARMIN_PASSWORD", ""),
                }
            else:
                self._garmin_credentials = _get_secret("remy/garmin-credentials")
        return self._garmin_credentials

    @property
    def garmin_session_token(self) -> str:
        if self._garmin_session_token is None:
            try:
                self._garmin_session_token = _get_secret("remy/garmin-session-token")
            except Exception:
                self._garmin_session_token = ""
        return self._garmin_session_token

    @property
    def hellofresh_credentials(self) -> dict:
        if self._hellofresh_credentials is None:
            if self._is_local():
                self._hellofresh_credentials = {
                    "email": os.environ.get("HELLOFRESH_EMAIL", ""),
                    "password": os.environ.get("HELLOFRESH_PASSWORD", ""),
                }
            else:
                self._hellofresh_credentials = _get_secret("remy/hellofresh-credentials")
        return self._hellofresh_credentials

    @property
    def hellofresh_session_cookies(self) -> dict:
        if self._hellofresh_session_cookies is None:
            try:
                self._hellofresh_session_cookies = _get_secret("remy/hellofresh-session-cookies")
            except Exception:
                self._hellofresh_session_cookies = {}
        return self._hellofresh_session_cookies


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return a cached Settings instance (one per Lambda cold start)."""
    return Settings()
