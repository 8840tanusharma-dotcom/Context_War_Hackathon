"""Tests for configurable CORS origins combining localhost dev and production URLs."""

from fastapi.testclient import TestClient

from app.core.config import DEFAULT_LOCAL_CORS_ORIGINS, Settings, get_settings, parse_cors_origins
from app.main import create_app


def _build_client_with_cors(monkeypatch, raw_cors_origins: str) -> TestClient:
    """Create a fresh TestClient with CORS_ORIGINS loaded from environment."""
    monkeypatch.setenv("CORS_ORIGINS", raw_cors_origins)
    get_settings.cache_clear()
    try:
        app = create_app()
        return TestClient(app)
    finally:
        get_settings.cache_clear()


def test_parse_cors_origins_trims_slashes_whitespace_and_rejects_wildcard() -> None:
    """Comma-separated origins are cleaned, deduplicated, and wildcard '*' is rejected."""
    raw = " https://proofiq.vercel.app/ , *,  https://proofiq-staging.vercel.app/// , https://proofiq.vercel.app,  "
    assert parse_cors_origins(raw) == [
        "https://proofiq.vercel.app",
        "https://proofiq-staging.vercel.app",
    ]


def test_localhost_dev_origins_remain_allowed(monkeypatch) -> None:
    """Existing localhost development origins stay allowed even when CORS_ORIGINS is empty."""
    client = _build_client_with_cors(monkeypatch, "")

    for origin in DEFAULT_LOCAL_CORS_ORIGINS:
        preflight = client.options(
            "/api/context-war",
            headers={
                "Origin": origin,
                "Access-Control-Request-Method": "POST",
            },
        )
        assert preflight.status_code == 200
        assert preflight.headers.get("access-control-allow-origin") == origin
        assert preflight.headers.get("access-control-allow-credentials") is None


def test_configured_vercel_origin_allowed_and_unconfigured_external_blocked(monkeypatch) -> None:
    """Configured Vercel origin succeeds; unconfigured external origins and '*' are blocked."""
    client = _build_client_with_cors(
        monkeypatch,
        " https://proofiq-demo.vercel.app/ , * , https://proofiq-preview.vercel.app ",
    )

    # Configured Vercel production origin is allowed.
    ok_resp = client.options(
        "/api/documents/extract",
        headers={
            "Origin": "https://proofiq-demo.vercel.app",
            "Access-Control-Request-Method": "POST",
        },
    )
    assert ok_resp.status_code == 200
    assert ok_resp.headers.get("access-control-allow-origin") == "https://proofiq-demo.vercel.app"
    assert ok_resp.headers.get("access-control-allow-credentials") is None

    # Regular GET /health also carries matching ACAO header.
    health_resp = client.get(
        "/health",
        headers={"Origin": "https://proofiq-preview.vercel.app"},
    )
    assert health_resp.status_code == 200
    assert health_resp.headers.get("access-control-allow-origin") == "https://proofiq-preview.vercel.app"

    # Unconfigured external origin must NOT be allowed (and '*' must never bypass this).
    blocked_preflight = client.options(
        "/api/documents/extract",
        headers={
            "Origin": "https://evil.example.com",
            "Access-Control-Request-Method": "POST",
        },
    )
    assert blocked_preflight.headers.get("access-control-allow-origin") is None

    blocked_get = client.get(
        "/health",
        headers={"Origin": "https://untrusted-site.example"},
    )
    assert blocked_get.status_code == 200
    assert blocked_get.headers.get("access-control-allow-origin") is None
    assert Settings(cors_origins="*").get_allowed_cors_origins() == list(DEFAULT_LOCAL_CORS_ORIGINS)
