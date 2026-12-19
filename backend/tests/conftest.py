"""Pytest configuration and shared fixtures for ProofIQ backend tests."""

import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

# Ensure the `backend` directory is on sys.path whether invoked via `pytest` or `python -m pytest`.
BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.main import app  # noqa: E402


@pytest.fixture
def client() -> TestClient:
    """Provide a FastAPI TestClient for endpoint tests."""
    return TestClient(app)
