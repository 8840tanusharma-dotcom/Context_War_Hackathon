"""Application configuration loaded from environment variables."""

from functools import lru_cache
from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


DEFAULT_LOCAL_CORS_ORIGINS: tuple[str, ...] = (
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4173",
    "http://127.0.0.1:4173",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
)


def parse_cors_origins(raw_origins: str) -> list[str]:
    """Parse comma-separated CORS origins, trimming whitespace/slashes and rejecting wildcards."""
    parsed: list[str] = []
    for item in (raw_origins or "").split(","):
        cleaned = item.strip().rstrip("/")
        if not cleaned or cleaned == "*":
            continue
        if cleaned not in parsed:
            parsed.append(cleaned)
    return parsed


class Settings(BaseSettings):
    """Centralized configuration for the ProofIQ backend.

    Values are loaded from environment variables or a local `.env` file.
    Sensitive credentials (such as `gemini_api_key`) are wrapped in `SecretStr`
    so they are masked in logs and string representations.
    """

    project_name: str = "ProofIQ"
    api_prefix: str = "/api"
    max_documents: int = 30
    max_file_size_bytes: int = 5 * 1024 * 1024  # 5 MB per uploaded file
    max_pdf_pages: int = 50

    # Additional allowed frontend origins (comma-separated, e.g., Vercel production/preview URLs).
    cors_origins: str = ""

    # Scanned PDF OCR configuration (PyMuPDF + Tesseract via pytesseract).
    tesseract_cmd: str = r"C:\Program Files\Tesseract-OCR\tesseract.exe"
    max_ocr_pages: int = 15
    ocr_timeout_seconds: float = 120.0
    ocr_dpi: int = 200
    ocr_tesseract_config: str = "--oem 1 --psm 3"

    # Placeholder credentials / database settings for upcoming phases.
    gemini_api_key: SecretStr = SecretStr("")
    database_url: str = "sqlite:///./proofiq.db"

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    def get_allowed_cors_origins(self) -> list[str]:
        """Return deduplicated local dev origins combined with configured CORS_ORIGINS."""
        combined: list[str] = list(DEFAULT_LOCAL_CORS_ORIGINS)
        for origin in parse_cors_origins(self.cors_origins):
            if origin not in combined:
                combined.append(origin)
        return combined


@lru_cache
def get_settings() -> Settings:
    """Return a cached Settings instance."""
    return Settings()
