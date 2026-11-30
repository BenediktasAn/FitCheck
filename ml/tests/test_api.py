from fastapi.testclient import TestClient

from app.config import get_settings
from app.main import app

client = TestClient(app)


def test_health():
    assert client.get("/health").json()["status"] == "ok"


def test_requires_internal_token():
    assert client.post("/presence", json={"user_id": "u", "image": "data:image/jpeg;base64,AA"}).status_code == 403


def test_validates_payload():
    token = get_settings().internal_service_token
    response = client.post("/presence", json={"user_id": "u", "image": "nope"}, headers={"x-internal-token": token})
    assert response.status_code == 422


def test_chat_requires_internal_token():
    assert client.post("/chat", json={"user_id": "u"}).status_code == 403
