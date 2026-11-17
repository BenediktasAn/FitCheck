import json
from typing import Any

import redis

from .config import get_settings

EVENTS_CHANNEL = "fitcheck:events"

_client: redis.Redis | None = None


def _redis() -> redis.Redis:
    global _client
    if _client is None:
        _client = redis.Redis.from_url(get_settings().redis_url)
    return _client


def publish(event: dict[str, Any]) -> None:
    _redis().publish(EVENTS_CHANNEL, json.dumps(event))
