import logging
import random

import httpx

from .config import Settings
from .schemas import ChatRequest
from .tips import CRISIS_REPLY, build_system_prompt, is_crisis, rule_based_reply, tip_instruction

log = logging.getLogger(__name__)


def build_messages(req: ChatRequest) -> list[dict[str, str]]:
    messages = [{"role": "system", "content": build_system_prompt(req.context)}]
    for item in req.history[-10:]:
        messages.append({"role": item.role, "content": item.content})
    user_text = req.message if req.mode == "chat" and req.message else tip_instruction(req.reason)
    messages.append({"role": "user", "content": user_text})
    return messages


def call_llm(settings: Settings, messages: list[dict[str, str]], client: httpx.Client | None = None) -> str:
    headers = {"content-type": "application/json", "authorization": f"Bearer {settings.llm_api_key}"}
    payload: dict[str, object] = {"model": settings.llm_model, "messages": messages, "max_tokens": settings.llm_max_tokens, "temperature": 0.6}
    if settings.llm_reasoning_effort:
        payload["reasoning_effort"] = settings.llm_reasoning_effort
    owns = client is None
    client = client or httpx.Client(timeout=settings.llm_timeout_seconds)
    try:
        response = client.post(f"{settings.llm_base_url.rstrip('/')}/chat/completions", json=payload, headers=headers)
        response.raise_for_status()
        content = response.json()["choices"][0]["message"]["content"]
    finally:
        if owns:
            client.close()
    text = (content or "").strip()
    if not text:
        raise ValueError("Empty completion")
    return text[:2000]


def generate_reply(settings: Settings, req: ChatRequest, client: httpx.Client | None = None, rng: random.Random | None = None) -> str:
    if req.mode == "chat" and is_crisis(req.message):
        return CRISIS_REPLY
    if settings.llm_enabled:
        try:
            return call_llm(settings, build_messages(req), client)
        except httpx.HTTPStatusError as exc:
            log.warning("Language model returned HTTP %s, using built-in tips: %s", exc.response.status_code, exc.response.text[:200])
        except (httpx.HTTPError, KeyError, IndexError, ValueError, TypeError) as exc:
            log.warning("Language model unavailable, using built-in tips: %s", type(exc).__name__)
    return rule_based_reply(req, rng)
