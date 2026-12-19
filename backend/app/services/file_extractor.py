"""Real PDF and TXT document extraction service for ProofIQ.

Validates file extension, MIME type, size, header signature, and readability.
Extracts actual text content using `pypdf` for PDFs and UTF-8 with safe
fallback encodings for TXT files. Never fabricates placeholder text.

Security note:
All extracted text is treated strictly as untrusted data placed inside
`DocumentInput.content`. Embedded instructions inside documents cannot modify
system behavior, API contracts, document metadata, or decision rules.
"""

from dataclasses import dataclass
from io import BytesIO
import logging
from pathlib import Path
import re
from typing import Optional

from pypdf import PdfReader
from pypdf.errors import DependencyError, EmptyFileError, PdfReadError, PdfStreamError

from app.models.schemas import DocumentInput, MAX_DOCUMENTS_PER_CASE
from app.services.document_classifier import DocumentClassifier
from app.services.document_segmenter import DocumentSegmenter
from app.services.ocr_service import OcrError, OcrService

logger = logging.getLogger("proofiq.file_extractor")


ALLOWED_EXTENSIONS = {".pdf", ".txt"}

ALLOWED_MIME_BY_EXTENSION: dict[str, set[str]] = {
    ".pdf": {
        "application/pdf",
        "application/x-pdf",
        "application/acrobat",
        "applications/vnd.pdf",
        "text/pdf",
        "text/x-pdf",
        "application/octet-stream",
        "binary/octet-stream",
        "application/download",
        "application/force-download",
        "application/x-download",
    },
    ".txt": {
        "text/plain",
        "text/x-plain",
        "application/octet-stream",
        "binary/octet-stream",
        "application/download",
        "application/force-download",
    },
}

DEFAULT_MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024  # 5 MB
DEFAULT_MAX_PDF_PAGES = 50

_PDF_MAGIC_PREFIX = b"%PDF-"
_CONTROL_CHARS_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
_ALNUM_RE = re.compile(r"[A-Za-z0-9]")

# Threshold for treating extracted text on a page that also contains images as
# potentially insufficient (e.g., watermarks like "CamScanner", page numbers, or noise).
MIN_PAGE_ALNUM_WITH_IMAGE = 40
# Threshold for treating overall PDF text as insufficient when visual content exists.
MIN_DOCUMENT_ALNUM = 10


def _alnum_count(text: str) -> int:
    """Count ASCII alphanumeric characters in extracted text."""
    return len(_ALNUM_RE.findall(text or ""))


class FileExtractionError(Exception):
    """Raised when an uploaded file fails validation or text extraction."""

    def __init__(
        self,
        message: str,
        *,
        filename: str = "",
        status_code: int = 400,
        code: str = "extraction_error",
    ) -> None:
        super().__init__(message)
        self.message = message
        self.filename = filename
        self.status_code = status_code
        self.code = code


@dataclass(frozen=True)
class ExtractedDocument:
    """Actual text and file metadata extracted from an uploaded document."""

    id: str
    filename: str
    content: str
    document_type: str
    status: str
    authority: str
    supersedes: Optional[str]
    file_type: str
    mime_type: str
    size_bytes: int
    char_count: int
    page_count: Optional[int] = None
    encoding: Optional[str] = None
    extraction_method: str = "text"
    ocr_used: bool = False
    classification: Optional[str] = None

    def to_document_input(self) -> DocumentInput:
        """Convert into the existing strict DocumentInput schema."""
        return DocumentInput(
            id=self.id,
            content=self.content,
            document_type=self.document_type,
            status=self.status,
            authority=self.authority,
            supersedes=self.supersedes,
        )


def sanitize_filename(raw_filename: Optional[str]) -> str:
    """Return a safe display basename without directory traversal or control chars."""
    cleaned = (raw_filename or "").replace("\\", "/").strip()
    basename = Path(cleaned).name if cleaned else ""
    basename = _CONTROL_CHARS_RE.sub("", basename).strip()
    return basename or "unnamed_file"


def normalize_extracted_text(text: str) -> str:
    """Normalize line endings and strip unsafe NUL/control bytes without altering meaning."""
    normalized = text.replace("\r\n", "\n").replace("\r", "\n")
    normalized = _CONTROL_CHARS_RE.sub("", normalized)
    # Collapse 3+ consecutive newlines down to 2 for clean previewing.
    normalized = re.sub(r"\n{3,}", "\n\n", normalized)
    return normalized.strip()


def _normalize_mime(raw_mime: Optional[str]) -> str:
    """Strip parameters (e.g. '; charset=utf-8') and lowercase MIME type."""
    if not raw_mime:
        return ""
    return raw_mime.split(";", 1)[0].strip().lower()


def _allocate_document_id(used_ids: set[str], preferred_id: Optional[str] = None) -> str:
    """Assign a unique document ID (e.g., 'D1', 'D2', ...) avoiding collisions."""
    if preferred_id:
        candidate = preferred_id.strip()
        if candidate and candidate not in used_ids:
            used_ids.add(candidate)
            return candidate

    index = 1
    while f"D{index}" in used_ids:
        index += 1
    doc_id = f"D{index}"
    used_ids.add(doc_id)
    return doc_id


class FileExtractionService:
    """Validates uploaded PDF/TXT files and extracts actual text content."""

    def __init__(
        self,
        max_file_size_bytes: int = DEFAULT_MAX_FILE_SIZE_BYTES,
        max_pdf_pages: int = DEFAULT_MAX_PDF_PAGES,
        max_documents: int = MAX_DOCUMENTS_PER_CASE,
        ocr_service: Optional[OcrService] = None,
        segmenter: Optional[DocumentSegmenter] = None,
        classifier: Optional[DocumentClassifier] = None,
    ) -> None:
        self.max_file_size_bytes = max_file_size_bytes
        self.max_pdf_pages = max_pdf_pages
        self.max_documents = max_documents
        self.ocr_service = ocr_service or OcrService()
        self.segmenter = segmenter or DocumentSegmenter()
        self.classifier = classifier or DocumentClassifier()

    def validate_upload_metadata(
        self,
        filename: str,
        mime_type: Optional[str],
        size_bytes: int,
    ) -> tuple[str, str]:
        """Validate extension, MIME type, and file size before extraction.

        Returns (extension, normalized_mime_type).
        """
        extension = Path(filename).suffix.lower()
        if extension not in ALLOWED_EXTENSIONS:
            supported = ", ".join(sorted(ALLOWED_EXTENSIONS))
            raise FileExtractionError(
                f"Unsupported file type '{extension or 'unknown'}' for '{filename}'. "
                f"Only {supported} files are supported.",
                filename=filename,
                status_code=415,
                code="unsupported_file_type",
            )

        normalized_mime = _normalize_mime(mime_type)
        allowed_mimes = ALLOWED_MIME_BY_EXTENSION[extension]
        if normalized_mime and normalized_mime not in allowed_mimes:
            raise FileExtractionError(
                f"Invalid MIME type '{normalized_mime}' for '{filename}'. "
                f"Expected one of: {', '.join(sorted(allowed_mimes))}.",
                filename=filename,
                status_code=415,
                code="invalid_mime_type",
            )

        if size_bytes <= 0:
            raise FileExtractionError(
                f"File '{filename}' is empty (0 bytes). Upload a non-empty PDF or TXT file.",
                filename=filename,
                status_code=400,
                code="empty_file",
            )

        if size_bytes > self.max_file_size_bytes:
            max_mb = self.max_file_size_bytes / (1024 * 1024)
            raise FileExtractionError(
                f"File '{filename}' exceeds the maximum allowed size of {max_mb:.1f} MB.",
                filename=filename,
                status_code=413,
                code="file_too_large",
            )

        return extension, normalized_mime or (
            "application/pdf" if extension == ".pdf" else "text/plain"
        )

    def extract_documents_from_bytes(
        self,
        *,
        data: bytes,
        filename: Optional[str],
        mime_type: Optional[str] = None,
        doc_id: Optional[str] = None,
        used_ids: Optional[set[str]] = None,
        document_type: Optional[str] = None,
        status: Optional[str] = None,
        authority: Optional[str] = None,
        supersedes: Optional[str] = None,
    ) -> list[ExtractedDocument]:
        """Run the separated pipeline: extract text -> segment records -> classify metadata.

        Returns one or more ExtractedDocument objects while preserving explicit source IDs
        (e.g., D1, D3, D5) even when multiple records appear on the same PDF page.
        """
        safe_name = sanitize_filename(filename)
        extension, normalized_mime = self.validate_upload_metadata(
            safe_name, mime_type, len(data)
        )

        # Stage 1: Real text / OCR extraction.
        page_count: Optional[int] = None
        encoding: Optional[str] = None
        extraction_method = "text"
        ocr_used = False

        if extension == ".pdf":
            text, page_count, extraction_method, ocr_used = self._extract_pdf_text(data, safe_name)
            file_type = "pdf"
        else:
            text, encoding = self._extract_txt_text(data, safe_name)
            file_type = "txt"
            extraction_method = "text"

        cleaned_text = normalize_extracted_text(text)
        if not cleaned_text:
            if extension == ".pdf":
                raise FileExtractionError(
                    f"No readable text could be extracted from '{safe_name}'. "
                    "The PDF may be empty or contain scanned images without a text layer.",
                    filename=safe_name,
                    status_code=422,
                    code="empty_extracted_text",
                )
            raise FileExtractionError(
                f"Text file '{safe_name}' contains only whitespace and no readable content.",
                filename=safe_name,
                status_code=400,
                code="empty_extracted_text",
            )

        # Stage 2: Document segmentation (separate from OCR and evaluation).
        segments = self.segmenter.segment(cleaned_text)
        if not segments:
            raise FileExtractionError(
                f"No valid document records could be segmented from '{safe_name}'.",
                filename=safe_name,
                status_code=422,
                code="empty_extracted_text",
            )

        id_pool = used_ids if used_ids is not None else set()
        if len(id_pool) + len(segments) > self.max_documents:
            raise FileExtractionError(
                f"Segmentation of '{safe_name}' produced {len(segments)} document(s), exceeding "
                f"the maximum of {self.max_documents} documents per case "
                f"(existing: {len(id_pool)}).",
                filename=safe_name,
                status_code=400,
                code="too_many_documents",
            )

        logger.info(
            "Segmented '%s' into %d document(s): ids=%s method=%s ocr=%s",
            safe_name,
            len(segments),
            [seg.explicit_id or "auto" for seg in segments],
            extraction_method,
            ocr_used,
        )

        # Stage 3: Document classification (explicit caller overrides win when provided).
        # Pass 1: reserve explicit IDs from the source document first so an unlabeled
        # preamble segment can never steal an explicit ID (e.g., turning real D1 into D2).
        apply_single_override = len(segments) == 1
        assigned_ids: list[Optional[str]] = [None] * len(segments)
        for idx, seg in enumerate(segments):
            preferred_id = (
                doc_id if (apply_single_override and doc_id) else seg.explicit_id
            )
            if preferred_id:
                assigned_ids[idx] = _allocate_document_id(id_pool, preferred_id=preferred_id)

        # Pass 2: assign auto-generated IDs only to segments that lacked an explicit ID.
        for idx in range(len(segments)):
            if assigned_ids[idx] is None:
                assigned_ids[idx] = _allocate_document_id(id_pool, preferred_id=None)

        results: list[ExtractedDocument] = []
        for idx, seg in enumerate(segments):
            assigned_id = assigned_ids[idx] or _allocate_document_id(id_pool, preferred_id=None)

            classified = self.classifier.classify(
                seg.content,
                document_type_override=document_type if apply_single_override else None,
                status_override=status if apply_single_override else None,
                authority_override=authority if apply_single_override else None,
                supersedes_override=supersedes if apply_single_override else None,
            )

            results.append(
                ExtractedDocument(
                    id=assigned_id,
                    filename=safe_name,
                    content=seg.content,
                    document_type=classified.document_type,
                    status=classified.status,
                    authority=classified.authority,
                    supersedes=classified.supersedes,
                    file_type=file_type,
                    mime_type=normalized_mime,
                    size_bytes=len(data),
                    char_count=len(seg.content),
                    page_count=page_count,
                    encoding=encoding,
                    extraction_method=extraction_method,
                    ocr_used=ocr_used,
                    classification=classified.classification,
                )
            )

        return results

    def extract_bytes(
        self,
        *,
        data: bytes,
        filename: Optional[str],
        mime_type: Optional[str] = None,
        doc_id: Optional[str] = None,
        used_ids: Optional[set[str]] = None,
        document_type: str = "record",
        status: str = "final",
        authority: str = "official",
        supersedes: Optional[str] = None,
    ) -> ExtractedDocument:
        """Validate raw uploaded bytes and extract real text into ExtractedDocument."""
        safe_name = sanitize_filename(filename)
        extension, normalized_mime = self.validate_upload_metadata(
            safe_name, mime_type, len(data)
        )

        page_count: Optional[int] = None
        encoding: Optional[str] = None
        extraction_method = "text"
        ocr_used = False

        if extension == ".pdf":
            text, page_count, extraction_method, ocr_used = self._extract_pdf_text(data, safe_name)
            file_type = "pdf"
        else:
            text, encoding = self._extract_txt_text(data, safe_name)
            file_type = "txt"
            extraction_method = "text"

        cleaned_text = normalize_extracted_text(text)
        if not cleaned_text:
            if extension == ".pdf":
                raise FileExtractionError(
                    f"No readable text could be extracted from '{safe_name}'. "
                    "The PDF may be empty or contain scanned images without a text layer.",
                    filename=safe_name,
                    status_code=422,
                    code="empty_extracted_text",
                )
            raise FileExtractionError(
                f"Text file '{safe_name}' contains only whitespace and no readable content.",
                filename=safe_name,
                status_code=400,
                code="empty_extracted_text",
            )

        id_pool = used_ids if used_ids is not None else set()
        assigned_id = _allocate_document_id(id_pool, preferred_id=doc_id)

        cleaned_type = (document_type or "record").strip() or "record"
        cleaned_status = (status or "final").strip() or "final"
        cleaned_authority = (authority or "official").strip() or "official"
        cleaned_supersedes = supersedes.strip() if supersedes and supersedes.strip() else None

        return ExtractedDocument(
            id=assigned_id,
            filename=safe_name,
            content=cleaned_text,
            document_type=cleaned_type,
            status=cleaned_status,
            authority=cleaned_authority,
            supersedes=cleaned_supersedes,
            file_type=file_type,
            mime_type=normalized_mime,
            size_bytes=len(data),
            char_count=len(cleaned_text),
            page_count=page_count,
            encoding=encoding,
            extraction_method=extraction_method,
            ocr_used=ocr_used,
        )

    def _extract_pdf_text(self, data: bytes, filename: str) -> tuple[str, int, str, bool]:
        """Extract actual text from every page of a PDF using pypdf."""
        # Allow minor leading preamble/BOM before PDF header and align stream to %PDF-
        # so xref byte offsets are parsed cleanly by PdfReader.
        pdf_offset = data[:1024].find(_PDF_MAGIC_PREFIX)
        if pdf_offset == -1:
            logger.warning(
                "PDF signature check FAILED: file=%s size=%d header=%r",
                filename,
                len(data),
                data[:8],
            )
            raise FileExtractionError(
                f"File '{filename}' is not a valid PDF document (missing PDF header signature).",
                filename=filename,
                status_code=400,
                code="corrupted_pdf",
            )
        logger.info(
            "PDF signature check OK: file=%s size=%d offset=%d",
            filename,
            len(data),
            pdf_offset,
        )
        if pdf_offset > 0:
            logger.info("Stripped %d leading bytes before %%PDF- header in '%s'", pdf_offset, filename)
            data = data[pdf_offset:]

        try:
            reader = PdfReader(BytesIO(data), strict=False)
        except (EmptyFileError, PdfReadError, PdfStreamError, ValueError, OSError) as exc:
            logger.exception("PDF parse failure for '%s' (%d bytes)", filename, len(data))
            raise FileExtractionError(
                f"PDF '{filename}' is corrupted or unreadable ({type(exc).__name__}: {exc}).",
                filename=filename,
                status_code=400,
                code="corrupted_pdf",
            ) from exc
        except Exception as exc:
            logger.exception("Unexpected error opening PDF '%s' (%d bytes)", filename, len(data))
            raise FileExtractionError(
                f"Unable to open PDF '{filename}' for text extraction ({type(exc).__name__}).",
                filename=filename,
                status_code=400,
                code="unreadable_pdf",
            ) from exc

        if reader.is_encrypted:
            # Allow owner-password-only PDFs that have an empty user password (supports AES with cryptography).
            try:
                decrypt_status = reader.decrypt("")
            except DependencyError as exc:
                logger.exception("PDF decryption missing dependency for '%s'", filename)
                raise FileExtractionError(
                    f"PDF '{filename}' uses encryption requiring an unsupported dependency: {exc}.",
                    filename=filename,
                    status_code=400,
                    code="unsupported_pdf_encryption",
                ) from exc
            except Exception as exc:
                logger.exception("PDF decryption error for '%s'", filename)
                raise FileExtractionError(
                    f"PDF '{filename}' is password-protected or uses unsupported encryption ({type(exc).__name__}).",
                    filename=filename,
                    status_code=400,
                    code="encrypted_pdf",
                ) from exc

            if not decrypt_status:
                logger.warning("PDF '%s' requires a user password to decrypt.", filename)
                raise FileExtractionError(
                    f"PDF '{filename}' is password-protected. "
                    "Please upload an unlocked PDF.",
                    filename=filename,
                    status_code=400,
                    code="encrypted_pdf",
                )

        try:
            page_count = len(reader.pages)
        except Exception as exc:
            logger.exception("Failed reading page table of PDF '%s'", filename)
            raise FileExtractionError(
                f"PDF '{filename}' has a corrupted page table ({type(exc).__name__}).",
                filename=filename,
                status_code=400,
                code="corrupted_pdf",
            ) from exc

        if page_count == 0:
            logger.warning("PDF '%s' contains 0 pages.", filename)
            raise FileExtractionError(
                f"PDF '{filename}' is empty (contains 0 pages).",
                filename=filename,
                status_code=400,
                code="empty_pdf",
            )

        if page_count > self.max_pdf_pages:
            raise FileExtractionError(
                f"PDF '{filename}' has {page_count} pages, exceeding the limit of "
                f"{self.max_pdf_pages} pages.",
                filename=filename,
                status_code=413,
                code="too_many_pages",
            )

        logger.info(
            "PDF opened with pypdf: file=%s pages=%d encrypted=%s",
            filename,
            page_count,
            reader.is_encrypted,
        )

        page_texts: list[str] = []
        page_has_image_flags: list[bool] = []
        page_has_visual_flags: list[bool] = []
        ocr_needed_indices: list[int] = []

        for idx, page in enumerate(reader.pages):
            page_num = idx + 1
            try:
                extracted = page.extract_text() or ""
                if not extracted.strip():
                    # Some positioned/multi-column PDFs extract better with layout mode.
                    extracted = page.extract_text(extraction_mode="layout") or ""
            except Exception as exc:
                logger.exception("Failed extracting text from page %d of '%s'", page_num, filename)
                raise FileExtractionError(
                    f"Failed to read text from page {page_num} of '{filename}' ({type(exc).__name__}: {exc}).",
                    filename=filename,
                    status_code=400,
                    code="corrupted_pdf_page",
                ) from exc

            cleaned_page = extracted.strip()
            alnum_len = _alnum_count(cleaned_page)
            page_has_img = self._page_has_images(page)
            page_has_visual = page_has_img or self._page_has_content_stream(page)

            page_texts.append(cleaned_page)
            page_has_image_flags.append(page_has_img)
            page_has_visual_flags.append(page_has_visual)

            if alnum_len == 0 and page_has_visual:
                ocr_needed_indices.append(idx)
            elif page_has_img and alnum_len < MIN_PAGE_ALNUM_WITH_IMAGE:
                ocr_needed_indices.append(idx)

        total_alnum = sum(_alnum_count(t) for t in page_texts)
        any_visual = any(page_has_visual_flags)
        all_visual_need_ocr = (
            any_visual
            and all(
                (not has_vis) or (idx in ocr_needed_indices)
                for idx, has_vis in enumerate(page_has_visual_flags)
            )
        )

        # Case 1: Normal text extraction produced no meaningful text at all.
        if total_alnum == 0 or (any_visual and total_alnum < MIN_DOCUMENT_ALNUM) or all_visual_need_ocr:
            if any_visual:
                logger.info(
                    "PDF '%s' has empty or insufficient text layer (%d alnum chars across %d page(s)); "
                    "running full OCR via PyMuPDF + Tesseract.",
                    filename,
                    total_alnum,
                    page_count,
                )
                try:
                    ocr_text, ocr_pages = self.ocr_service.extract_text_from_pdf(data, filename)
                    if _alnum_count(ocr_text) >= total_alnum:
                        return ocr_text, ocr_pages, "ocr", True
                    return "\n\n".join(t for t in page_texts if t), page_count, "pypdf", False
                except OcrError as exc:
                    # If pypdf had no usable text or OCR is unavailable, surface the detailed OCR error.
                    raise FileExtractionError(
                        exc.message,
                        filename=filename,
                        status_code=exc.status_code,
                        code=exc.code,
                    ) from exc

            logger.warning("PDF '%s' had %d empty textless page(s) with no visual content.", filename, page_count)
            raise FileExtractionError(
                f"No readable text could be extracted from '{filename}' ({page_count} blank page(s) with no images or text layer).",
                filename=filename,
                status_code=422,
                code="empty_extracted_text",
            )

        # Case 2: Hybrid PDF where some pages have good digital text and other pages are scanned images.
        if ocr_needed_indices:
            logger.info(
                "PDF '%s' has %d/%d page(s) with empty/insufficient text and visual content; "
                "running OCR on those pages.",
                filename,
                len(ocr_needed_indices),
                page_count,
            )
            try:
                ocr_page_map, ocr_pages = self.ocr_service.extract_pages_from_pdf(
                    data,
                    filename,
                    page_indices=ocr_needed_indices,
                )
            except OcrError as exc:
                raise FileExtractionError(
                    exc.message,
                    filename=filename,
                    status_code=exc.status_code,
                    code=exc.code,
                ) from exc

            merged_pages: list[str] = []
            used_ocr = False
            for idx in range(page_count):
                pypdf_text = page_texts[idx]
                ocr_text = ocr_page_map.get(idx, "")
                if ocr_text and _alnum_count(ocr_text) >= _alnum_count(pypdf_text):
                    merged_pages.append(ocr_text)
                    used_ocr = True
                elif pypdf_text:
                    merged_pages.append(pypdf_text)

            combined = "\n\n".join(merged_pages).strip()
            if not combined:
                raise FileExtractionError(
                    f"No readable text could be extracted from '{filename}' after OCR fallback.",
                    filename=filename,
                    status_code=422,
                    code="ocr_empty_result",
                )
            method = "ocr" if used_ocr else "pypdf"
            return combined, ocr_pages, method, used_ocr

        non_empty_pages = [t for t in page_texts if t]
        logger.info(
            "Extracted PDF '%s': %d/%d page(s) with text, %d chars.",
            filename,
            len(non_empty_pages),
            page_count,
            sum(len(t) for t in non_empty_pages),
        )
        return "\n\n".join(non_empty_pages), page_count, "pypdf", False

    def _page_has_content_stream(self, page) -> bool:
        """Return True if a page defines a non-empty drawing/image content stream."""
        try:
            contents = page.get_contents()
            if contents is None:
                return False
            raw = contents.get_data() if hasattr(contents, "get_data") else b""
            return bool(raw and raw.strip())
        except Exception:
            return False

    def _page_has_images(self, page, _depth: int = 0) -> bool:
        """Best-effort check for image XObjects (including nested Form XObjects)."""
        if _depth > 2:
            return False
        try:
            resources = page.get("/Resources")
            if not resources:
                return False
            resolved_resources = resources.get_object() if hasattr(resources, "get_object") else resources
            xobjects = resolved_resources.get("/XObject") if hasattr(resolved_resources, "get") else None
            if not xobjects:
                return False
            resolved_xobjects = xobjects.get_object() if hasattr(xobjects, "get_object") else xobjects
            if not hasattr(resolved_xobjects, "values"):
                return False
            for obj_ref in resolved_xobjects.values():
                obj = obj_ref.get_object() if hasattr(obj_ref, "get_object") else obj_ref
                if not hasattr(obj, "get"):
                    continue
                subtype = obj.get("/Subtype")
                if subtype == "/Image":
                    return True
                if subtype == "/Form" and self._page_has_images(obj, _depth + 1):
                    return True
        except Exception:
            return False
        return False

    def _extract_txt_text(self, data: bytes, filename: str) -> tuple[str, str]:
        """Decode TXT bytes using UTF-8 with safe fallback encodings."""
        # UTF-16 BOM check before rejecting NUL bytes (since UTF-16 legitimately uses NUL bytes).
        if data.startswith((b"\xff\xfe", b"\xfe\xff")):
            try:
                decoded = data.decode("utf-16")
                return decoded, "utf-16"
            except UnicodeDecodeError as exc:
                raise FileExtractionError(
                    f"Text file '{filename}' could not be decoded as UTF-16.",
                    filename=filename,
                    status_code=400,
                    code="unreadable_text",
                ) from exc

        # Reject binary files disguised as .txt.
        if b"\x00" in data:
            raise FileExtractionError(
                f"File '{filename}' appears to be binary data rather than a readable text file.",
                filename=filename,
                status_code=400,
                code="binary_text_file",
            )

        # Preferred decoding: UTF-8 (with BOM stripping if present).
        try:
            decoded = data.decode("utf-8-sig")
            enc_used = "utf-8-sig" if data.startswith(b"\xef\xbb\xbf") else "utf-8"
            return decoded, enc_used
        except UnicodeDecodeError:
            pass

        # Safe fallback encodings for Windows/legacy text exports.
        for fallback in ("cp1252", "latin-1"):
            try:
                decoded = data.decode(fallback)
                return decoded, fallback
            except UnicodeDecodeError:
                continue

        raise FileExtractionError(
            f"Text file '{filename}' could not be decoded using UTF-8 or supported fallback encodings.",
            filename=filename,
            status_code=400,
            code="unreadable_text",
        )
