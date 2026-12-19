"""Pydantic request and response schemas for ProofIQ."""

from typing import Literal, Optional
from pydantic import BaseModel, ConfigDict, Field, StrictStr, field_validator, model_validator


MAX_DOCUMENTS_PER_CASE = 30
MAX_EVIDENCE_IDS = 5

DecisionType = Literal["eligible", "ineligible", "insufficient_info"]


def _validate_non_empty_text(value: str, field_name: str) -> str:
    """Strip surrounding whitespace and reject blank strings."""
    cleaned = value.strip()
    if not cleaned:
        raise ValueError(f"{field_name} must not be empty.")
    return cleaned


class DocumentInput(BaseModel):
    """Single source document submitted as part of a placement eligibility case."""

    id: StrictStr = Field(..., description="Unique string identifier for the document (e.g., 'D1').")
    content: StrictStr = Field(..., description="Text content of the document.")
    document_type: StrictStr = Field(
        default="policy",
        description="Category of the document (e.g., 'policy', 'record', 'correction', 'message').",
    )
    status: StrictStr = Field(
        default="final",
        description="Lifecycle status of the document (e.g., 'final', 'draft').",
    )
    authority: StrictStr = Field(
        default="official",
        description="Authority level of the document (e.g., 'official', 'student', 'unofficial').",
    )
    supersedes: Optional[StrictStr] = Field(
        default=None,
        description="Optional ID of an earlier document that this document supersedes.",
    )

    @field_validator("id")
    @classmethod
    def validate_id(cls, value: str) -> str:
        """Ensure document ID is a non-empty string."""
        return _validate_non_empty_text(value, "Document id")

    @field_validator("content")
    @classmethod
    def validate_content(cls, value: str) -> str:
        """Ensure document content is non-empty."""
        return _validate_non_empty_text(value, "Document content")

    @field_validator("document_type", "status", "authority")
    @classmethod
    def validate_metadata_fields(cls, value: str, info) -> str:
        """Ensure document metadata strings are not blank when provided."""
        return _validate_non_empty_text(value, info.field_name)

    @field_validator("supersedes")
    @classmethod
    def validate_supersedes(cls, value: Optional[str]) -> Optional[str]:
        """Allow None or a non-empty document ID string for supersedes."""
        if value is None:
            return None
        return _validate_non_empty_text(value, "supersedes")


class ContextWarRequest(BaseModel):
    """Incoming payload for evaluating a student's placement eligibility."""

    case_id: StrictStr = Field(..., description="Unique identifier for the placement case.")
    question: StrictStr = Field(..., description="Eligibility question to evaluate.")
    documents: list[DocumentInput] = Field(
        default_factory=list,
        description=f"Supporting documents for the case (maximum {MAX_DOCUMENTS_PER_CASE}).",
    )

    @field_validator("case_id")
    @classmethod
    def validate_case_id(cls, value: str) -> str:
        """Ensure case_id is not empty or whitespace-only."""
        return _validate_non_empty_text(value, "case_id")

    @field_validator("question")
    @classmethod
    def validate_question(cls, value: str) -> str:
        """Ensure question is not empty or whitespace-only."""
        return _validate_non_empty_text(value, "question")

    @field_validator("documents")
    @classmethod
    def validate_document_count(cls, value: list[DocumentInput]) -> list[DocumentInput]:
        """Enforce the maximum limit of 30 documents per request."""
        if len(value) > MAX_DOCUMENTS_PER_CASE:
            raise ValueError(
                f"A maximum of {MAX_DOCUMENTS_PER_CASE} documents is allowed per case "
                f"(received {len(value)})."
            )
        return value

    @model_validator(mode="after")
    def validate_unique_document_ids(self) -> "ContextWarRequest":
        """Ensure every document in the request has a unique ID."""
        seen_ids: set[str] = set()
        duplicate_ids: list[str] = []

        for doc in self.documents:
            if doc.id in seen_ids and doc.id not in duplicate_ids:
                duplicate_ids.append(doc.id)
            seen_ids.add(doc.id)

        if duplicate_ids:
            joined = ", ".join(duplicate_ids)
            raise ValueError(
                f"Duplicate document IDs found: {joined}. Every document must have a unique ID."
            )

        return self


class HealthResponse(BaseModel):
    """Health check response schema."""

    status: str
    project: str


class ContextWarResponse(BaseModel):
    """Final strict output schema for POST /api/context-war (no extra fields allowed)."""

    model_config = ConfigDict(extra="forbid")

    case_id: str
    decision: DecisionType
    evidence: list[str]

    @field_validator("evidence")
    @classmethod
    def validate_evidence_list(cls, value: list[str]) -> list[str]:
        """Ensure evidence IDs are distinct and do not exceed 5."""
        if len(value) > MAX_EVIDENCE_IDS:
            raise ValueError(f"Evidence cannot contain more than {MAX_EVIDENCE_IDS} document IDs.")
        if len(set(value)) != len(value):
            raise ValueError("Evidence document IDs must be distinct.")
        return value

    @model_validator(mode="after")
    def validate_decision_evidence_contract(self) -> "ContextWarResponse":
        """Require 1-5 evidence IDs for proven decisions; 0-5 for insufficient_info."""
        if self.decision in ("eligible", "ineligible") and not self.evidence:
            raise ValueError(
                f"Decision '{self.decision}' requires at least 1 supporting evidence document ID."
            )
        return self


def validate_evidence_ids_exist(evidence: list[str], submitted_ids: set[str]) -> list[str]:
    """Verify every returned evidence ID exists in the submitted documents."""
    unknown = [doc_id for doc_id in evidence if doc_id not in submitted_ids]
    if unknown:
        raise ValueError(f"Evidence contains unknown document IDs: {', '.join(unknown)}")
    return evidence


class ExtractedDocumentSchema(BaseModel):
    """Real extracted document payload returned by POST /api/documents/extract."""

    id: str
    filename: str
    content: str
    document_type: str = "record"
    status: str = "final"
    authority: str = "official"
    supersedes: Optional[str] = None
    file_type: Literal["pdf", "txt"]
    mime_type: str
    size_bytes: int
    char_count: int
    page_count: Optional[int] = None
    encoding: Optional[str] = None
    extraction_method: Literal["pypdf", "ocr", "text"] = "text"
    ocr_used: bool = False
    classification: Optional[str] = None


class FileExtractionErrorItem(BaseModel):
    """Per-file failure detail when an uploaded file cannot be validated or extracted."""

    filename: str
    code: str
    message: str
    status_code: int


class ExtractDocumentsResponse(BaseModel):
    """Response schema for POST /api/documents/extract."""

    documents: list[ExtractedDocumentSchema] = Field(default_factory=list)
    errors: list[FileExtractionErrorItem] = Field(default_factory=list)
