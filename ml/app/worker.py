import logging

from celery import Celery
from celery.schedules import crontab

from .config import get_settings
from .events import publish
from .llm import generate_reply
from .presence import decode_data_url, detect_presence
from .retention import purge_expired
from .schemas import ChatRequest

settings = get_settings()
log = logging.getLogger(__name__)

celery_app = Celery("fitcheck", broker=settings.redis_url, backend=settings.redis_url)
celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    result_expires=600,
    task_acks_late=True,
    worker_prefetch_multiplier=1,
    task_routes={"fitcheck.presence": {"queue": "presence"}, "fitcheck.chat": {"queue": "chat"}},
    beat_schedule={
        "purge-expired-data": {"task": "fitcheck.purge", "schedule": crontab(hour=3, minute=0)},
    },
    timezone="UTC",
)


@celery_app.task(name="fitcheck.chat", ignore_result=True, time_limit=60)
def chat_task(payload: dict) -> None:
    req = ChatRequest.model_validate(payload)
    try:
        reply = generate_reply(settings, req)
        publish({"type": "chat.reply", "user_id": req.user_id, "content": reply})
    except Exception:
        log.exception("Chat generation failed")
        publish({"type": "chat.error", "user_id": req.user_id, "error": "I couldn't come up with a reply right now. Please try again."})


@celery_app.task(name="fitcheck.presence", ignore_result=True, time_limit=10, expires=15)
def presence_task(user_id: str, session_id: str | None, image: str) -> None:
    try:
        present = detect_presence(decode_data_url(image))
    except ValueError:
        return
    finally:
        image = ""
    publish({"type": "presence", "user_id": user_id, "session_id": session_id, "present": present})


@celery_app.task(name="fitcheck.purge")
def purge_task() -> dict[str, int]:
    result = purge_expired(settings)
    log.info("Retention purge: %s", result)
    return result
