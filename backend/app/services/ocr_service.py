"""Scanned/image-only PDF OCR service using PyMuPDF and Tesseract (pytesseract).

Never fabricates OCR output. If Tesseract or required libraries are missing,
raises a typed `OcrError` with HTTP 503 and actionable Windows setup instructions.
"""

from io import BytesIO
import logging
import os
from pathlib import Path
import shutil
import time
from typing import Optional

logger = logging.getLogger("proofiq.ocr")

DEFAULT_TESSERACT_CMD = r"C:\Program Files\Tesseract-OCR\tesseract.exe"
DEFAULT_OCR_LANGUAGE = "eng"
DEFAULT_OCR_DPI = 300
DEFAULT_OCR_TIMEOUT_SECONDS = 60.0
MAX_RENDER_DIMENSION_PX = 4096

WINDOWS_TESSERACT_INSTALL_HINT = (
    "Install Tesseract OCR on Windows via winget (`winget install UB-Mannheim.TesseractOCR`) "
    "or download the UB Mannheim installer, verify `C:\\Program Files\\Tesseract-OCR\\tesseract.exe` "
    "exists (or set TESSERACT_CMD in backend/.env), and restart uvicorn."
)

_COMMON_WINDOWS_TESSERACT_PATHS = (
    DEFAULT_TESSERACT_CMD,
    r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe",
)


def _configure_pytesseract(tesseract_exe: Optional[str] = None):
    """Import pytesseract and explicitly configure its Tesseract executable path."""
    import pytesseract

    pytesseract.pytesseract.tesseract_cmd = r"C:\Program Files\Tesseract-OCR\tesseract.exe"
    if tesseract_exe and tesseract_exe.strip():
        pytesseract.pytesseract.tesseract_cmd = tesseract_exe.strip()
    return pytesseract


class OcrError(Exception):
    """Raised when OCR cannot be performed or fails to extract text."""

    def __init__(
        self,
        message: str,
        *,
        status_code: int = 503,
        code: str = "ocr_error",
    ) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.code = code


def find_tesseract_executable(configured_cmd: str = "") -> Optional[str]:
    """Locate the Tesseract executable via config, explicit Windows default, env, or PATH."""
    candidates: list[str] = []
    if configured_cmd and configured_cmd.strip():
        candidates.append(configured_cmd.strip())

    env_cmd = os.environ.get("TESSERACT_CMD", "").strip()
    if env_cmd:
        candidates.append(env_cmd)

    if DEFAULT_TESSERACT_CMD not in candidates:
        candidates.append(DEFAULT_TESSERACT_CMD)

    which_cmd = shutil.which("tesseract")
    if which_cmd:
        candidates.append(which_cmd)

    local_app_data = os.environ.get("LOCALAPPDATA", "")
    if local_app_data:
        candidates.append(str(Path(local_app_data) / "Programs" / "Tesseract-OCR" / "tesseract.exe"))
        candidates.append(str(Path(local_app_data) / "Tesseract-OCR" / "tesseract.exe"))

    candidates.extend(_COMMON_WINDOWS_TESSERACT_PATHS)

    seen: set[str] = set()
    for candidate in candidates:
        if candidate in seen:
            continue
        seen.add(candidate)
        if Path(candidate).is_file():
            return str(Path(candidate))
    return None


def get_ocr_status(configured_cmd: str = "") -> dict:
    """Return real runtime availability of PyMuPDF, Pillow, pytesseract, and Tesseract."""
    has_pymupdf = False
    has_pillow = False
    has_pytesseract = False
    has_english = False
    tesseract_error: Optional[str] = None

    try:
        import pymupdf  # noqa: F401
        has_pymupdf = True
    except ImportError:
        pass

    try:
        from PIL import Image  # noqa: F401
        has_pillow = True
    except ImportError:
        pass

    tesseract_exe = find_tesseract_executable(configured_cmd)
    tesseract_version: Optional[str] = None

    try:
        pytesseract = _configure_pytesseract(tesseract_exe)
        has_pytesseract = True
        if tesseract_exe:
            try:
                tesseract_version = str(pytesseract.get_tesseract_version()).splitlines()[0].strip()
            except Exception as exc:
                tesseract_version = None
                tesseract_error = f"{type(exc).__name__}: {exc}"
            if tesseract_version:
                try:
                    langs = pytesseract.get_languages(config="")
                    has_english = DEFAULT_OCR_LANGUAGE in {lang.lower() for lang in langs}
                except Exception as exc:
                    has_english = False
                    tesseract_error = f"Unable to inspect Tesseract languages ({type(exc).__name__}: {exc})"
    except ImportError:
        pass

    ready = (
        has_pymupdf
        and has_pillow
        and has_pytesseract
        and bool(tesseract_exe)
        and bool(tesseract_version)
    )
    missing: list[str] = []
    if not has_pymupdf:
        missing.append("PyMuPDF (pymupdf)")
    if not has_pillow:
        missing.append("Pillow (pillow)")
    if not has_pytesseract:
        missing.append("pytesseract")
    if not tesseract_exe:
        missing.append(f"Tesseract executable (expected at {configured_cmd or DEFAULT_TESSERACT_CMD})")
    elif not tesseract_version:
        missing.append("working Tesseract runtime")
    if tesseract_version and not has_english:
        missing.append(f"Tesseract '{DEFAULT_OCR_LANGUAGE}' language data (eng.traineddata)")
        ready = False

    return {
        "available": ready,
        "pymupdf": has_pymupdf,
        "pillow": has_pillow,
        "pytesseract": has_pytesseract,
        "tesseract_executable": tesseract_exe,
        "tesseract_version": tesseract_version,
        "english_language": has_english,
        "tesseract_error": tesseract_error,
        "missing": missing,
        "setup_instructions": None if ready else WINDOWS_TESSERACT_INSTALL_HINT,
    }


def _render_page_pixmap(page, pymupdf_module, target_dpi: int):
    """Render a PyMuPDF page to a high-res RGB pixmap, capping huge page dimensions safely."""
    scale = max(target_dpi, 72) / 72.0
    rect = page.rect
    max_pt = max(rect.width, rect.height, 1.0)
    if max_pt * scale > MAX_RENDER_DIMENSION_PX:
        scale = MAX_RENDER_DIMENSION_PX / max_pt
    matrix = pymupdf_module.Matrix(scale, scale)
    return page.get_pixmap(matrix=matrix, alpha=False)


class OcrService:
    """Renders PDF pages to images with PyMuPDF and runs Tesseract OCR via pytesseract."""

    def __init__(
        self,
        *,
        tesseract_cmd: str = DEFAULT_TESSERACT_CMD,
        max_pages: int = 15,
        timeout_seconds: float = DEFAULT_OCR_TIMEOUT_SECONDS,
        dpi: int = DEFAULT_OCR_DPI,
        language: str = DEFAULT_OCR_LANGUAGE,
    ) -> None:
        self.tesseract_cmd = tesseract_cmd
        self.max_pages = max_pages
        self.timeout_seconds = timeout_seconds
        self.dpi = dpi
        self.language = language

    def extract_pages_from_pdf(
        self,
        data: bytes,
        filename: str,
        *,
        page_indices: Optional[list[int]] = None,
    ) -> tuple[dict[int, str], int]:
        """Run real Tesseract OCR on specified (or all) 0-based pages of a PDF.

        Returns ({page_index: extracted_text}, total_page_count).
        Never logs sensitive document contents.
        """
        status = get_ocr_status(self.tesseract_cmd)
        if not status["available"]:
            missing_str = ", ".join(status["missing"])
            err_detail = f" Runtime detail: {status['tesseract_error']}." if status.get("tesseract_error") else ""
            logger.warning(
                "OCR requested for '%s' but unavailable (missing: %s).",
                filename,
                missing_str,
            )
            raise OcrError(
                f"Scanned PDF detected for '{filename}', but OCR is unavailable "
                f"(missing: {missing_str}).{err_detail} {WINDOWS_TESSERACT_INSTALL_HINT}",
                status_code=503,
                code="ocr_unavailable",
            )

        import pymupdf
        from PIL import Image

        pytesseract = _configure_pytesseract(status["tesseract_executable"])

        start = time.monotonic()
        deadline = start + max(self.timeout_seconds, 1.0)
        doc = None
        current_page_num = 0

        try:
            try:
                doc = pymupdf.open(stream=data, filetype="pdf")
            except Exception as exc:
                logger.exception("PyMuPDF failed to open PDF '%s'", filename)
                raise OcrError(
                    f"PyMuPDF could not open '{filename}' for OCR rendering "
                    f"({type(exc).__name__}: {exc}). The PDF may be corrupted or truncated.",
                    status_code=400,
                    code="corrupted_pdf",
                ) from exc

            page_count = doc.page_count
            if page_count == 0:
                raise OcrError(
                    f"PDF '{filename}' contains 0 pages.",
                    status_code=400,
                    code="empty_pdf",
                )

            target_indices = (
                [idx for idx in page_indices if 0 <= idx < page_count]
                if page_indices is not None
                else list(range(page_count))
            )
            if not target_indices:
                raise OcrError(
                    f"No valid pages were selected for OCR in '{filename}' (total pages: {page_count}).",
                    status_code=400,
                    code="ocr_no_pages",
                )

            if len(target_indices) > self.max_pages:
                raise OcrError(
                    f"Scanned PDF '{filename}' requires OCR on {len(target_indices)} page(s), "
                    f"exceeding the OCR limit of {self.max_pages} pages.",
                    status_code=413,
                    code="ocr_too_many_pages",
                )

            logger.info(
                "Starting OCR for '%s': target_pages=%d/%d dpi=%d lang=%s timeout=%.1fs cmd=%s",
                filename,
                len(target_indices),
                page_count,
                self.dpi,
                self.language,
                self.timeout_seconds,
                pytesseract.pytesseract.tesseract_cmd,
            )

            results: dict[int, str] = {}
            for processed_count, idx in enumerate(target_indices):
                current_page_num = idx + 1
                remaining = deadline - time.monotonic()
                if remaining <= 0.2:
                    logger.warning(
                        "OCR timed out for '%s' at page %d (%d/%d processed).",
                        filename,
                        current_page_num,
                        processed_count,
                        len(target_indices),
                    )
                    raise OcrError(
                        f"OCR processing timed out for '{filename}' after "
                        f"{self.timeout_seconds:.0f}s (completed {processed_count}/{len(target_indices)} page(s)).",
                        status_code=504,
                        code="ocr_timeout",
                    )

                page = doc.load_page(idx)
                pixmap = _render_page_pixmap(page, pymupdf, self.dpi)
                png_bytes = pixmap.tobytes("png")
                with Image.open(BytesIO(png_bytes)) as img:
                    try:
                        text = pytesseract.image_to_string(
                            img,
                            lang=self.language,
                            timeout=max(1.0, remaining),
                        )
                    except pytesseract.TesseractNotFoundError as exc:
                        logger.exception("Tesseract executable disappeared during OCR for '%s'", filename)
                        raise OcrError(
                            f"Tesseract executable could not be executed at "
                            f"'{pytesseract.pytesseract.tesseract_cmd}'. {WINDOWS_TESSERACT_INSTALL_HINT}",
                            status_code=503,
                            code="ocr_unavailable",
                        ) from exc
                    except pytesseract.TesseractError as exc:
                        logger.exception(
                            "Tesseract error on page %d of '%s' (status=%s)",
                            current_page_num,
                            filename,
                            getattr(exc, "status", "unknown"),
                        )
                        detail = str(getattr(exc, "message", exc)).strip()
                        lang_hint = (
                            f" Ensure '{self.language}.traineddata' is installed in Tesseract's tessdata folder."
                            if "traineddata" in detail.lower() or "language" in detail.lower()
                            else ""
                        )
                        raise OcrError(
                            f"Tesseract OCR failed on page {current_page_num}/{page_count} of '{filename}': "
                            f"{detail}.{lang_hint}",
                            status_code=500,
                            code="tesseract_error",
                        ) from exc
                    except RuntimeError as exc:
                        logger.warning(
                            "Tesseract timeout on page %d of '%s': %s",
                            current_page_num,
                            filename,
                            exc,
                        )
                        raise OcrError(
                            f"OCR timed out on page {current_page_num}/{page_count} of '{filename}'.",
                            status_code=504,
                            code="ocr_timeout",
                        ) from exc

                cleaned = text.strip() if text else ""
                if cleaned:
                    results[idx] = cleaned
                logger.info(
                    "OCR page %d/%d for '%s': %dx%d px, %d chars",
                    current_page_num,
                    page_count,
                    filename,
                    pixmap.width,
                    pixmap.height,
                    len(cleaned),
                )

            elapsed = time.monotonic() - start
            logger.info(
                "OCR finished for '%s': %d/%d target page(s) yielded %d chars in %.2fs.",
                filename,
                len(results),
                len(target_indices),
                sum(len(v) for v in results.values()),
                elapsed,
            )
            return results, page_count
        except OcrError:
            raise
        except Exception as exc:
            page_ctx = f" on page {current_page_num}" if current_page_num else ""
            logger.exception("Unexpected OCR failure for '%s'%s", filename, page_ctx)
            raise OcrError(
                f"OCR processing failed for '{filename}'{page_ctx} ({type(exc).__name__}: {exc}).",
                status_code=500,
                code="ocr_processing_failed",
            ) from exc
        finally:
            if doc is not None:
                try:
                    doc.close()
                except Exception:
                    pass

    def extract_text_from_pdf(self, data: bytes, filename: str) -> tuple[str, int]:
        """Run real OCR across every page of a scanned PDF.

        Returns (combined_text, page_count). Never logs sensitive document contents.
        """
        page_results, page_count = self.extract_pages_from_pdf(data, filename)
        page_texts = [page_results[idx] for idx in sorted(page_results) if page_results[idx].strip()]
        combined = "\n\n".join(page_texts).strip()
        if not combined:
            raise OcrError(
                f"OCR rendered and scanned {page_count} page(s) of '{filename}' at {self.dpi} DPI "
                "using Tesseract (eng), but no readable English text was detected. "
                "The scan may be blank, blurry, rotated, handwritten, or low contrast.",
                status_code=422,
                code="ocr_empty_result",
            )
        return combined, page_count
