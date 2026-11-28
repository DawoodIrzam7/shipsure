import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.main import app

client = TestClient(app)


@pytest.fixture(autouse=True)
def ai_off(monkeypatch):
    monkeypatch.setattr(settings, "ai_enabled", False)


def test_health():
    r = client.get("/api/health")
    assert r.status_code == 200
    data = r.json()
    assert data["ok"] is True
    assert data["ai_enabled"] is False


def test_validate_documents():
    r = client.post(
        "/api/projects/validate-documents",
        json={
            "documents": [
                {"name": "a.pdf", "pages": [{"page": 1, "text": "Delivery in 12 weeks"}]}
            ]
        },
    )
    assert r.status_code == 200
    assert r.json()["ok"] is True


def test_analyze_returns_503_when_ai_off():
    r = client.post(
        "/api/projects/analyze",
        json={
            "project_id": "p1",
            "documents": [
                {"name": "a.pdf", "pages": [{"page": 1, "text": "text"}]}
            ],
        },
    )
    assert r.status_code == 503