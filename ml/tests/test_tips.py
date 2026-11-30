import json
import random

import httpx

from app.config import Settings
from app.llm import build_messages, generate_reply
from app.schemas import ChatRequest, WellnessContext
from app.tips import BREAK_TIPS, CRISIS_REPLY, LOW_MOOD_TIPS, SLOUCH_TIPS, rule_based_reply


def make(mode="tip", reason=None, message=None, **ctx):
    return ChatRequest(user_id="u1", mode=mode, reason=reason, message=message, context=WellnessContext(**ctx))


def settings(**kw):
    base = {"llm_base_url": "http://llm/v1", "llm_model": "m", "llm_api_key": "", "_env_file": None}
    base.update(kw)
    return Settings(**base)


def test_slouch_reason_returns_posture_tip():
    assert rule_based_reply(make(reason="slouch"), random.Random(1)) in SLOUCH_TIPS


def test_frequent_slouching_overrides_other_signals():
    assert rule_based_reply(make(slouch_events_last_hour=4, mood_score=1), random.Random(1)) in SLOUCH_TIPS


def test_break_due_returns_break_tip():
    assert rule_based_reply(make(continuous_minutes_hint=60, work_minutes_setting=50), random.Random(1)) in BREAK_TIPS


def test_low_mood_tip():
    assert rule_based_reply(make(reason="mood", mood_score=1), random.Random(1)) in LOW_MOOD_TIPS


def test_keyword_answer():
    assert "neck" in rule_based_reply(make(mode="chat", message="my neck hurts")).lower()


def test_crisis_message_is_handled_without_llm():
    assert generate_reply(settings(llm_api_key="key"), make(mode="chat", message="I want to hurt myself")) == CRISIS_REPLY


def test_llm_disabled_without_key():
    assert settings().llm_enabled is False
    assert generate_reply(settings(), make(reason="slouch"), rng=random.Random(2)) in SLOUCH_TIPS


def test_uses_llm_when_configured():
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.path.endswith("/chat/completions")
        assert request.headers["authorization"] == "Bearer key"
        body = json.loads(request.content)
        assert body["reasoning_effort"] == "low" and body["max_tokens"] == 600
        return httpx.Response(200, json={"choices": [{"message": {"content": "  Stretch now.  "}}]})

    client = httpx.Client(transport=httpx.MockTransport(handler))
    assert generate_reply(settings(llm_api_key="key"), make(mode="chat", message="hello"), client=client) == "Stretch now."


def test_falls_back_when_llm_errors():
    client = httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(401)))
    assert generate_reply(settings(llm_api_key="bad"), make(reason="break"), client=client, rng=random.Random(3)) in BREAK_TIPS


def test_messages_include_context_and_history():
    req = ChatRequest(
        user_id="u1",
        mode="chat",
        message="any advice?",
        history=[{"role": "user", "content": "hi"}, {"role": "assistant", "content": "hello"}],
        context=WellnessContext(display_name="Ana", mood_score=2, mood_age_minutes=5, session_minutes=70),
    )
    messages = build_messages(req)
    assert messages[0]["role"] == "system"
    assert "Ana" in messages[0]["content"] and "2/5" in messages[0]["content"]
    assert messages[-1] == {"role": "user", "content": "any advice?"}
    assert len(messages) == 4


def test_greeting_knows_a_just_started_session():
    reply = rule_based_reply(make(mode="chat", message="hey", session_active=True, session_minutes=0), random.Random(1))
    assert "just started" in reply


def test_greeting_without_session():
    reply = rule_based_reply(make(mode="chat", message="hey"), random.Random(1))
    assert "don't have an active work session" in reply


def test_prompt_reports_session_state():
    from app.tips import build_system_prompt
    assert "none running" in build_system_prompt(WellnessContext())
    assert "active, 0 active minutes" in build_system_prompt(WellnessContext(session_active=True))
