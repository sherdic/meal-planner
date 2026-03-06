"""
Garmin Connect integration using the garminconnect library.

Authentication: email/password stored in Secrets Manager under remy/garmin JSON secret.
Session caching: session_token field within remy/garmin secret — avoids re-auth on every sync.
"""
import json
import logging
from datetime import date, timedelta

from app.config import get_settings

logger = logging.getLogger(__name__)


SESSION_DIR = "/tmp/garmin_session"


def _write_session_files(session_files: dict):
    """Write session file dict back to /tmp for garth to load."""
    import json as _json, os
    os.makedirs(SESSION_DIR, exist_ok=True)
    for fname, content in session_files.items():
        with open(os.path.join(SESSION_DIR, fname), "w") as f:
            f.write(content if isinstance(content, str) else _json.dumps(content))


def _read_session_files() -> dict:
    """Read garth session files from /tmp into a serialisable dict."""
    import os
    session_files = {}
    if os.path.isdir(SESSION_DIR):
        for fname in os.listdir(SESSION_DIR):
            fpath = os.path.join(SESSION_DIR, fname)
            with open(fpath) as f:
                session_files[fname] = f.read()
    return session_files


def _get_garmin_client():
    """Authenticate with Garmin Connect and return a client.

    garminconnect >= 0.2.x uses garth under the hood.
    garth.Client.dump(dir_path) / garth.Client.load(dir_path) require a
    filesystem directory — /tmp is the only writable path in Lambda.
    Session files are persisted as a JSON dict in Secrets Manager so they
    survive across Lambda invocations without re-authenticating every call.
    """
    import json as _json, os
    from garminconnect import Garmin, GarminConnectAuthenticationError
    settings = get_settings()
    creds = settings.garmin_credentials

    client = Garmin(creds.get("email"), creds.get("password"))

    # Try cached session (stored as {filename: content} JSON in Secrets Manager)
    session_data_str = settings.garmin_session_token
    if session_data_str:
        try:
            session_files = _json.loads(session_data_str)
            _write_session_files(session_files)
            client.login(tokenstore=SESSION_DIR)
            logger.info("Garmin authenticated via cached session")
            return client
        except Exception as e:
            logger.info(f"Garmin session expired or invalid ({e}), re-authenticating")

    # Fall back to email/password
    try:
        client.login()
        # Cache new session — garth.dump() writes token files to a directory
        try:
            os.makedirs(SESSION_DIR, exist_ok=True)
            client.garth.dump(SESSION_DIR)
            _save_session_token(_json.dumps(_read_session_files()))
        except Exception as e:
            logger.warning(f"Could not cache Garmin session: {e}")
        return client
    except GarminConnectAuthenticationError as e:
        logger.error(f"Garmin auth failed: {e}")
        raise


def _save_session_token(token: str):
    """Update session_token key in the remy/garmin JSON secret."""
    import json, boto3
    from app.config import get_settings
    settings = get_settings()
    client = boto3.client("secretsmanager", region_name=settings.aws_region)
    try:
        current = json.loads(client.get_secret_value(SecretId="remy/garmin")["SecretString"])
        current["session_token"] = token
        client.update_secret(SecretId="remy/garmin", SecretString=json.dumps(current))
    except Exception as e:
        logger.warning(f"Could not save Garmin session token: {e}")


async def sync_daily_activity(sync_date: date = None) -> dict:
    """
    Sync prior day's activity summary from Garmin Connect.
    Returns dict with calories_burned, active_calories, steps, etc.
    """
    if sync_date is None:
        sync_date = date.today() - timedelta(days=1)

    date_str = sync_date.strftime("%Y-%m-%d")
    logger.info(f"Syncing Garmin activity for {date_str}")

    try:
        garmin = _get_garmin_client()
        stats = garmin.get_stats(date_str)
        weight_kg = None
        try:
            body_comp = garmin.get_body_composition(date_str) or {}
            # Weight is in grams, nested in dateWeightList or totalAverage
            weight_grams = None
            weight_list = body_comp.get("dateWeightList", [])
            if weight_list:
                weight_grams = weight_list[0].get("weight")
            if not weight_grams:
                weight_grams = body_comp.get("totalAverage", {}).get("weight")
            if weight_grams:
                weight_kg = round(weight_grams / 1000, 2)
                logger.info(f"Garmin weight: {weight_grams}g = {weight_kg}kg")
        except Exception as e:
            logger.info(f"Body composition unavailable: {e}")

        summary = {
            "date": date_str,
            "total_calories": stats.get("totalKilocalories", 0),
            "active_calories": stats.get("activeKilocalories", 0),
            "bmr_calories": stats.get("bmrKilocalories", 0),
            "steps": stats.get("totalSteps", 0),
            "distance_meters": stats.get("totalDistanceMeters", 0),
            "intensity_minutes": stats.get("moderateIntensityMinutes", 0),
            "weight_kg": weight_kg,
            "source": "garmin",
        }

        # Calculate adjusted calorie target
        base_target = 2100  # Default; read from goals in Lambda handler
        active_cal = summary["active_calories"]
        if active_cal > 300:
            adjustment = (active_cal - 300) * 0.5
            summary["calorie_adjustment"] = round(adjustment)
            summary["adjusted_calorie_target"] = round(base_target + adjustment)
        else:
            summary["calorie_adjustment"] = 0
            summary["adjusted_calorie_target"] = base_target

        return summary

    except Exception as e:
        logger.error(f"Garmin sync failed for {date_str}: {e}")
        raise


async def complete_garmin_mfa(mfa_code: str):
    """Complete Garmin MFA challenge (garminconnect 0.2.x)."""
    import json as _json, os
    from garminconnect import Garmin
    settings = get_settings()
    creds = settings.garmin_credentials
    # With return_on_mfa=True, login() pauses at MFA; second call with mfa_token completes it
    client = Garmin(creds.get("email"), creds.get("password"), return_on_mfa=True)
    client.login()  # Reaches MFA challenge
    client.login(mfa_token=mfa_code)  # Completes MFA
    try:
        os.makedirs(SESSION_DIR, exist_ok=True)
        client.garth.dump(SESSION_DIR)
        _save_session_token(_json.dumps(_read_session_files()))
    except Exception as e:
        logger.warning(f"Could not cache Garmin session after MFA: {e}")
    logger.info("Garmin MFA completed successfully")
