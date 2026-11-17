from pydantic import BaseModel, Field


class PresenceRequest(BaseModel):
    user_id: str
    session_id: str | None = None
    image: str = Field(max_length=600_000)


class TaskAccepted(BaseModel):
    task_id: str
