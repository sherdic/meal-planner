"""
Anthropic Claude API wrapper for Remy.

Model routing:
  - Haiku (claude-haiku-3-5-20241022): routine tasks — nutrition lookups,
    inventory queries, simple Slack responses
  - Sonnet (claude-sonnet-4-5): meal planning, HelloFresh selection,
    preference analysis
"""
import json
import logging
from typing import Any

import anthropic
from tenacity import retry, stop_after_attempt, wait_exponential, retry_if_exception_type

from app.config import get_settings

logger = logging.getLogger(__name__)

HAIKU_MODEL = "claude-haiku-3-5-20241022"
SONNET_MODEL = "claude-sonnet-4-5"


def _get_client() -> anthropic.Anthropic:
    settings = get_settings()
    return anthropic.Anthropic(api_key=settings.anthropic_api_key)


@retry(
    stop=stop_after_attempt(3),
    wait=wait_exponential(multiplier=1, min=2, max=10),
    retry=retry_if_exception_type((anthropic.APIConnectionError, anthropic.RateLimitError)),
)
async def call_claude(
    prompt: str,
    system: str = "",
    model: str = HAIKU_MODEL,
    max_tokens: int = 4096,
    temperature: float = 0.7,
) -> str:
    """Call Claude and return the text response."""
    client = _get_client()
    messages = [{"role": "user", "content": prompt}]

    response = client.messages.create(
        model=model,
        max_tokens=max_tokens,
        temperature=temperature,
        system=system or "You are Remy, a helpful meal planning assistant.",
        messages=messages,
    )
    return response.content[0].text


@retry(
    stop=stop_after_attempt(2),
    wait=wait_exponential(multiplier=1, min=2, max=5),
)
async def call_claude_json(
    prompt: str,
    system: str = "",
    model: str = SONNET_MODEL,
    max_tokens: int = 8192,
    schema_hint: str = "",
) -> dict:
    """
    Call Claude and parse the response as JSON.
    Retries once with an error message if JSON parsing fails.
    """
    json_system = (
        (system or "You are Remy, a helpful meal planning assistant.")
        + " You MUST respond with valid JSON only — no markdown, no prose, "
        "no code fences. Return only the JSON object."
    )
    if schema_hint:
        json_system += f" Expected schema: {schema_hint}"

    client = _get_client()
    messages = [{"role": "user", "content": prompt}]

    response = client.messages.create(
        model=model,
        max_tokens=max_tokens,
        temperature=0.3,  # Lower temp for structured output
        system=json_system,
        messages=messages,
    )
    text = response.content[0].text.strip()

    # Strip code fences if Claude added them despite instructions
    if text.startswith("```"):
        text = text.split("```")[1]
        if text.startswith("json"):
            text = text[4:]
        text = text.strip()

    try:
        return json.loads(text)
    except json.JSONDecodeError as e:
        logger.warning(f"JSON parse failed, retrying with error context: {e}")
        # Retry with error context
        retry_messages = [
            {"role": "user", "content": prompt},
            {"role": "assistant", "content": text},
            {
                "role": "user",
                "content": f"That response was not valid JSON. Parse error: {e}. "
                "Please return ONLY valid JSON with no other text.",
            },
        ]
        retry_response = client.messages.create(
            model=model,
            max_tokens=max_tokens,
            temperature=0.1,
            system=json_system,
            messages=retry_messages,
        )
        retry_text = retry_response.content[0].text.strip()
        return json.loads(retry_text)


async def call_haiku(prompt: str, system: str = "", max_tokens: int = 2048) -> str:
    """Shortcut for Haiku model calls (routine tasks)."""
    return await call_claude(prompt, system=system, model=HAIKU_MODEL, max_tokens=max_tokens)


async def call_sonnet(prompt: str, system: str = "", max_tokens: int = 8192) -> str:
    """Shortcut for Sonnet model calls (complex reasoning)."""
    return await call_claude(prompt, system=system, model=SONNET_MODEL, max_tokens=max_tokens)


async def call_sonnet_json(
    prompt: str, system: str = "", max_tokens: int = 8192, schema_hint: str = ""
) -> dict:
    """Shortcut for Sonnet JSON calls (meal planning)."""
    return await call_claude_json(
        prompt, system=system, model=SONNET_MODEL,
        max_tokens=max_tokens, schema_hint=schema_hint
    )
