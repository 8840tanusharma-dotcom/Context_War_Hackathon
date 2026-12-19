"""HTTP route definitions for the ProofIQ API."""

import json
import logging
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.responses import JSONResponse
from pydantic import ValidationError

from app.core.config import Settings, get_settings
from app.models.schemas import (
    ContextWarRequest,
    ContextWarResponse,
    ExtractDocumentsResponse,
    ExtractedDocumentSchema,
    FileExtractionErrorItem,
    HealthResponse,
    MAX_DOCUMENTS_PER_CASE,
)
from app.services.decision_engine import DecisionEngine
from app.services.file_extractor import (
    FileExtractionError,
    FileExtractionService,
    sanitize_filename,
)
from app.services.ocr_service import OcrService, get_ocr_status

logger = logging.getLogger("proofiq.routes")

router = APIRouter()


def get_decision_engine() -> DecisionEngine:
    """Provide a DecisionEngine instance for request handling."""
    return DecisionEngine()


def get_file_extraction_service(
    settings: Settings = Depends(get_settings),
) -> FileExtractionService:
    """Provide a configured FileExtractionService instance."""
    ocr_service = OcrService(
        tesseract_cmd=settings.tesseract_cmd,
        max_pages=settings.max_ocr_pages,
        timeout_seconds=settings.ocr_timeout_seconds,
        dpi=settings.ocr_dpi,
        tesseract_config=settings.ocr_tesseract_config,
    )
    return FileExtractionService(
        max_file_size_bytes=settings.max_file_size_bytes,
        max_pdf_pages=settings.max_pdf_pages,
        max_documents=settings.max_documents,
        ocr_service=ocr_service,
    )


def _parse_json_form_field(raw: Optional[str], field_name: str, expected_type: type):
    """Safely parse optional JSON string form fields with clear 400 error details."""
    if raw is None or not raw.strip():
        return None
    try:
        parsed = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid JSON in form field '{field_name}': {exc.msg}.",
        ) from exc
    if not isinstance(parsed, expected_type):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Form field '{field_name}' must be a JSON {expected_type.__name__}.",
        )
    return parsed


@router.get(
    "/health",
    response_model=HealthResponse,
    status_code=status.HTTP_200_OK,
    tags=["Health"],
    summary="Health check",
)
def health_check(settings: Settings = Depends(get_settings)) -> HealthResponse:
    """Return service health status and project name."""
    return HealthResponse(
        status="healthy",
        project=settings.project_name,
    )


@router.get(
    "/api/documents/ocr-status",
    status_code=status.HTTP_200_OK,
    tags=["Documents"],
    summary="Check OCR engine (PyMuPDF + Tesseract) availability",
)
def ocr_status(settings: Settings = Depends(get_settings)) -> dict:
    """Report real runtime availability of OCR dependencies and Tesseract executable."""
    return get_ocr_status(settings.tesseract_cmd)


@router.post(
    "/api/context-war",
    response_model=ContextWarResponse,
    status_code=status.HTTP_200_OK,
    tags=["Cases"],
    summary="Evaluate placement eligibility for a case",
)
def evaluate_context_war(
    payload: ContextWarRequest,
    engine: DecisionEngine = Depends(get_decision_engine),
) -> ContextWarResponse:
    """Evaluate student eligibility from submitted case documents."""
    return engine.evaluate(payload)


@router.post(
    "/api/documents/extract",
    response_model=ExtractDocumentsResponse,
    status_code=status.HTTP_200_OK,
    tags=["Documents"],
    summary="Extract actual text from uploaded PDF or TXT documents",
)
async def extract_documents(
    files: Optional[list[UploadFile]] = File(default=None, description="One or more PDF or TXT files."),
    file: Optional[UploadFile] = File(default=None, description="Single PDF or TXT file alias."),
    existing_ids: Optional[str] = Form(
        default=None,
        description="Optional JSON array of document IDs already present in the case.",
    ),
    document_metadata: Optional[str] = Form(
        default=None,
        description="Optional JSON array of per-file metadata overrides.",
    ),
    extractor: FileExtractionService = Depends(get_file_extraction_service),
):
    """Validate and extract real text from uploaded PDF and TXT files."""
    uploads: list[UploadFile] = list(files or [])
    if file is not None:
        uploads.append(file)

    if not uploads:
        raise FileExtractionError(
            "No files were uploaded. Attach at least one PDF or TXT file using form field 'files' (or 'file').",
            status_code=400,
            code="no_files",
        )

    parsed_existing = _parse_json_form_field(existing_ids, "existing_ids", list) or []
    used_ids: set[str] = {
        str(doc_id).strip() for doc_id in parsed_existing if str(doc_id).strip()
    }

    if len(used_ids) + len(uploads) > MAX_DOCUMENTS_PER_CASE:
        raise FileExtractionError(
            f"A maximum of {MAX_DOCUMENTS_PER_CASE} documents is allowed per case "
            f"(existing: {len(used_ids)}, uploaded: {len(uploads)}).",
            status_code=400,
            code="too_many_documents",
        )

    metadata_list = _parse_json_form_field(document_metadata, "document_metadata", list) or []

    extracted_docs: list[ExtractedDocumentSchema] = []
    errors: list[FileExtractionErrorItem] = []

    for index, upload in enumerate(uploads):
        safe_name = sanitize_filename(upload.filename)
        meta = metadata_list[index] if index < len(metadata_list) and isinstance(metadata_list[index], dict) else {}

        try:
            # Read at most max_file_size_bytes + 1 so oversized payloads fail quickly.
            raw_bytes = await upload.read(extractor.max_file_size_bytes + 1)
            logger.info(
                "Received upload [%d/%d]: filename=%s mime=%s bytes=%d",
                index + 1,
                len(uploads),
                safe_name,
                upload.content_type,
                len(raw_bytes),
            )
            extracted_items = extractor.extract_documents_from_bytes(
                data=raw_bytes,
                filename=safe_name,
                mime_type=upload.content_type,
                doc_id=str(meta.get("id")).strip() if meta.get("id") else None,
                used_ids=used_ids,
                document_type=str(meta.get("document_type")).strip() if meta.get("document_type") else None,
                status=str(meta.get("status")).strip() if meta.get("status") else None,
                authority=str(meta.get("authority")).strip() if meta.get("authority") else None,
                supersedes=str(meta.get("supersedes")).strip() if meta.get("supersedes") else None,
            )
            for extracted in extracted_items:
                extracted_docs.append(
                    ExtractedDocumentSchema(
                        id=extracted.id,
                        filename=extracted.filename,
                        content=extracted.content,
                        document_type=extracted.document_type,
                        status=extracted.status,
                        authority=extracted.authority,
                        supersedes=extracted.supersedes,
                        file_type=extracted.file_type,
                        mime_type=extracted.mime_type,
                        size_bytes=extracted.size_bytes,
                        char_count=extracted.char_count,
                        page_count=extracted.page_count,
                        encoding=extracted.encoding,
                        extraction_method=extracted.extraction_method,
                        ocr_used=extracted.ocr_used,
                        classification=extracted.classification,
                    )
                )
        except FileExtractionError as exc:
            errors.append(
                FileExtractionErrorItem(
                    filename=exc.filename or safe_name,
                    code=exc.code,
                    message=exc.message,
                    status_code=exc.status_code,
                )
            )
        finally:
            await upload.close()

    # If every uploaded file failed, return the primary failure HTTP status cleanly.
    if not extracted_docs and errors:
        primary = errors[0]
        return JSONResponse(
            status_code=primary.status_code,
            content={
                "error": "File Extraction Error",
                "code": primary.code,
                "message": primary.message,
                "documents": [],
                "errors": [err.model_dump() for err in errors],
            },
        )

    return ExtractDocumentsResponse(documents=extracted_docs, errors=errors)


@router.post(
    "/api/context-war/upload",
    response_model=ContextWarResponse,
    status_code=status.HTTP_200_OK,
    tags=["Cases"],
    summary="Extract uploaded PDF/TXT files and evaluate eligibility",
)
async def evaluate_context_war_upload(
    case_id: str = Form(..., description="Unique identifier for the placement case."),
    question: str = Form(..., description="Eligibility question to evaluate."),
    files: list[UploadFile] = File(..., description="One or more PDF or TXT documents."),
    document_metadata: Optional[str] = Form(
        default=None,
        description="Optional JSON array of per-file metadata (id, document_type, status, authority, supersedes).",
    ),
    extractor: FileExtractionService = Depends(get_file_extraction_service),
    engine: DecisionEngine = Depends(get_decision_engine),
) -> ContextWarResponse:
    """Extract PDF/TXT files into DocumentInput and run the existing DecisionEngine."""
    if not files:
        raise FileExtractionError(
            "No files were uploaded. Please attach at least one PDF or TXT file.",
            status_code=400,
            code="no_files",
        )

    if len(files) > MAX_DOCUMENTS_PER_CASE:
        raise FileExtractionError(
            f"A maximum of {MAX_DOCUMENTS_PER_CASE} documents is allowed per case "
            f"(received {len(files)}).",
            status_code=400,
            code="too_many_documents",
        )

    metadata_list = _parse_json_form_field(document_metadata, "document_metadata", list) or []
    used_ids: set[str] = set()
    documents = []

    for index, upload in enumerate(files):
        safe_name = sanitize_filename(upload.filename)
        meta = metadata_list[index] if index < len(metadata_list) and isinstance(metadata_list[index], dict) else {}
        try:
            raw_bytes = await upload.read(extractor.max_file_size_bytes + 1)
            extracted_items = extractor.extract_documents_from_bytes(
                data=raw_bytes,
                filename=safe_name,
                mime_type=upload.content_type,
                doc_id=str(meta.get("id")).strip() if meta.get("id") else None,
                used_ids=used_ids,
                document_type=str(meta.get("document_type")).strip() if meta.get("document_type") else None,
                status=str(meta.get("status")).strip() if meta.get("status") else None,
                authority=str(meta.get("authority")).strip() if meta.get("authority") else None,
                supersedes=str(meta.get("supersedes")).strip() if meta.get("supersedes") else None,
            )
            for extracted in extracted_items:
                documents.append(extracted.to_document_input())
        finally:
            await upload.close()

    try:
        payload = ContextWarRequest(
            case_id=case_id,
            question=question,
            documents=documents,
        )
    except ValidationError as exc:
        formatted_errors = [
            {
                "field": ".".join(str(p) for p in err.get("loc", [])) or "request",
                "message": err.get("msg", "Invalid value."),
                "type": err.get("type", "validation_error"),
            }
            for err in exc.errors()
        ]
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            content={
                "error": "Validation Error",
                "message": "Request validation failed. Please check the submitted fields.",
                "detail": formatted_errors,
            },
        )

    return engine.evaluate(payload)
