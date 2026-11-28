from fastapi.testclient import TestClient

from app.config import settings
from app.main import app

client = TestClient(app)


def test_validate_documents_rejects_oversized_body(monkeypatch):
    monkeypatch.setattr(settings, "max_chars_total", 50)
    r = client.post(
        "/api/projects/validate-documents",
        json={
            "documents": [
                {"name": "big.pdf", "pages": [{"page": 1, "text": "x" * 100}]}
            ]
        },
    )
    assert r.status_code == 400
    assert "exceeds" in r.json()["detail"].lower()


def test_validate_documents_missing_name():
    r = client.post(
        "/api/projects/validate-documents",
        json={"documents": [{"pages": [{"page": 1, "text": "ok"}]}]},
    )
    assert r.status_code == 422


def test_validate_documents_preserves_names_in_response():
    r = client.post(
        "/api/projects/validate-documents",
        json={
            "project_id": "proj-abc",
            "documents": [
                {
                    "name": "engineering-estimate.pdf",
                    "pages": [
                        {"page": 1, "text": "14 engineering-weeks"},
                        {"page": 2, "text": "Week 6 demo"},
                    ],
                }
            ],
        },
    )
    assert r.status_code == 200
    body = r.json()
    assert body["document_count"] == 1
    assert body["total_characters"] > 0
    assert "no AI" in body["message"]