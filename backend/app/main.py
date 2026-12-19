"""FastAPI application entry point for ProofIQ."""

import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.routes import router as api_router
from app.core.config import get_settings
from app.services.file_extractor import FileExtractionError

logger = logging.getLogger("proofiq.api")


def _configure_logging() -> None:
    """Ensure ProofIQ diagnostic logs are visible under uvicorn without leaking doc text."""
    pkg_logger = logging.getLogger("proofiq")
    if pkg_logger.handlers:
        return
    handler = logging.StreamHandler()
    handler.setFormatter(
        logging.Formatter("%(asctime)s | %(levelname)-7s | %(name)s | %(message)s")
    )
    pkg_logger.addHandler(handler)
    pkg_logger.setLevel(logging.INFO)
    pkg_logger.propagate = False


def create_app() -> FastAPI:
    """Build and configure the FastAPI application instance."""
    _configure_logging()
    settings = get_settings()

    application = FastAPI(
        title=settings.project_name,
        description="ProofIQ – AI Evidence & Decision Agent for campus placement eligibility.",
        version="0.1.0",
    )

    # Allow local frontend dev origins when calling the backend directly (outside Vite proxy).
    application.add_middleware(
        CORSMiddleware,
        allow_origins=[
            "http://localhost:5173",
            "http://127.0.0.1:5173",
            "http://localhost:4173",
            "http://127.0.0.1:4173",
            "http://localhost:3000",
            "http://127.0.0.1:3000",
        ],
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @application.exception_handler(RequestValidationError)
    async def validation_exception_handler(
        request: Request,
        exc: RequestValidationError,
    ) -> JSONResponse:
        """Format Pydantic/FastAPI validation errors with clear field-level details."""
        formatted_errors = []
        for error in exc.errors():
            # Build a readable dot-separated field path (e.g., "documents.0.content").
            loc_parts = [str(part) for part in error.get("loc", []) if part != "body"]
            field_path = ".".join(loc_parts) if loc_parts else "request"
            formatted_errors.append(
                {
                    "field": field_path,
                    "message": error.get("msg", "Invalid value."),
                    "type": error.get("type", "validation_error"),
                }
            )

        logger.warning(
            "Validation error on %s %s: %s",
            request.method,
            request.url.path,
            formatted_errors,
        )

        return JSONResponse(
            status_code=422,
            content={
                "error": "Validation Error",
                "message": "Request validation failed. Please check the submitted fields.",
                "detail": formatted_errors,
            },
        )

    @application.exception_handler(FileExtractionError)
    async def file_extraction_exception_handler(
        request: Request,
        exc: FileExtractionError,
    ) -> JSONResponse:
        """Format document validation/extraction errors with clear user-facing messages."""
        logger.warning(
            "File extraction error on %s %s [%s/%s] file=%s: %s",
            request.method,
            request.url.path,
            exc.status_code,
            exc.code,
            exc.filename,
            exc.message,
        )
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "error": "File Extraction Error",
                "code": exc.code,
                "message": exc.message,
                "filename": exc.filename,
            },
        )

    @application.exception_handler(Exception)
    async def unexpected_exception_handler(
        request: Request,
        exc: Exception,
    ) -> JSONResponse:
        """Return a safe 500 error while logging full traceback on the server."""
        logger.exception("Unhandled server error on %s %s", request.method, request.url.path)
        return JSONResponse(
            status_code=500,
            content={
                "error": "Internal Server Error",
                "message": "An unexpected server error occurred.",
            },
        )

    application.include_router(api_router)
    return application


app = create_app()
