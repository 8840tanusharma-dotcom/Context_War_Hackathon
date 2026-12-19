"""Tests for the ProofIQ health check endpoint."""

from fastapi.testclient import TestClient


def test_health_endpoint(client: TestClient) -> None:
    """GET /health should return healthy status and ProofIQ project name."""
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {
        "status": "healthy",
        "project": "ProofIQ",
    }
