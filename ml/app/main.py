from fastapi import Depends, FastAPI, Header, HTTPException

from .config import get_settings
from .schemas import ChatRequest, PresenceRequest, TaskAccepted
from .worker import chat_task, presence_task

app = FastAPI(title="FitCheck ML Service", version="1.0.0")


def require_internal(x_internal_token: str = Header(default="")) -> None:
    if x_internal_token != get_settings().internal_service_token:
        raise HTTPException(status_code=403, detail="Forbidden")


@app.get("/health")
def health() -> dict[str, object]:
    return {"status": "ok", "llm": get_settings().llm_enabled}


@app.post("/chat", response_model=TaskAccepted, status_code=202, dependencies=[Depends(require_internal)])
def enqueue_chat(req: ChatRequest) -> TaskAccepted:
    result = chat_task.delay(req.model_dump())
    return TaskAccepted(task_id=result.id)


@app.post("/presence", response_model=TaskAccepted, status_code=202, dependencies=[Depends(require_internal)])
def enqueue_presence(req: PresenceRequest) -> TaskAccepted:
    if not req.image.startswith("data:image/"):
        raise HTTPException(status_code=422, detail="Expected an image data URL")
    result = presence_task.delay(req.user_id, req.session_id, req.image)
    return TaskAccepted(task_id=result.id)
