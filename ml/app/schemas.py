from typing import Literal

from pydantic import BaseModel, Field


class WellnessContext(BaseModel):
    display_name: str = "there"
    mood_score: int | None = Field(default=None, ge=1, le=5)
    mood_age_minutes: int | None = None
    session_active: bool = False
    session_minutes: int = 0
    continuous_minutes_hint: int = 0
    slouch_events_last_hour: int = 0
    slouch_minutes_today: int = 0
    breaks_today: int = 0
    hydration_today: int = 0
    standing_today: int = 0
    work_minutes_setting: int = 50


class HistoryItem(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=4000)


class ChatRequest(BaseModel):
    user_id: str
    mode: Literal["chat", "tip"] = "chat"
    reason: Literal["break", "slouch", "mood", "manual"] | None = None
    message: str | None = Field(default=None, max_length=1000)
    history: list[HistoryItem] = Field(default_factory=list, max_length=20)
    context: WellnessContext = Field(default_factory=WellnessContext)


class PresenceRequest(BaseModel):
    user_id: str
    session_id: str | None = None
    image: str = Field(max_length=600_000)


class TaskAccepted(BaseModel):
    task_id: str
