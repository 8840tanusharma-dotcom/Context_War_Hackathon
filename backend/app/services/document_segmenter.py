"""Stage 2: Deterministic document segmentation service.

Splits raw extracted PDF/TXT text into separate logical document records while
preserving explicit source IDs (e.g., D1, D3, D5) across both single-page and
multi-page layouts. Never performs OCR, classification, or eligibility decisions.
"""

from dataclasses import dataclass
import re
from typing import Optional


# Matches an explicit document ID label at the start of a line (optionally preceded
# by a bullet or "Document"/"Doc"/"Record"/"Section"/"Exhibit" keyword).
# Requires a clear header delimiter so inline prose references like "see D3" or
# "supersedes D1" are never mistaken for a new document boundary.
_HEADER_START_KEYWORDS = (
    r"final|draft|official|unofficial|student|candidate|applicant|earlier|later|"
    r"previous|updated|revised|policy|record|correction|backlog|transcript|"
    r"message|certificate|academic|placement|company|type|status|authority|zero"
)

_LINE_START_ID_RE = re.compile(
    r"^\s*(?:[-*•>]\s+)?"
    r"(?:(?:document|doc|record|entry|section|exhibit)\s+)?"
    r"(?:"
    r"\[(?P<bracket_id>D\d{1,3})\]\s*(?:[:\-–—\.|]\s*)?"
    r"|\((?P<paren_id>D\d{1,3})\)\s*(?:[:\-–—\.|]\s*)?"
    r"|(?P<plain_id>D\d{1,3})\s*(?:"
    r"(?P<header_meta>\([^\)]{1,60}\)|\[[^\]]{1,60}\])\s*[:\-–—|]?\s*"
    r"|[:\-–—|]\s*"
    r"|\.(?:\s+|$)"
    rf"|(?=\s+(?:{_HEADER_START_KEYWORDS})\b)\s+"
    r"|\s*$)"
    r")",
    re.IGNORECASE,
)

# Handles rare single-line OCR output where multiple records are collapsed onto one
# line separated by sentence punctuation or pipe delimiters (e.g., "...backlogs 0. D3: ...").
_INLINE_RECORD_SPLIT_RE = re.compile(
    r"(?<=[.;|])\s+"
    r"(?=(?:(?:document|doc|record|entry|section|exhibit)\s+)?(?:\[D\d{1,3}\]|\(D\d{1,3}\)|D\d{1,3}\s*[:\-–—|]))",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class SegmentedDocument:
    """Single logical record segmented from extracted file text."""

    content: str
    explicit_id: Optional[str] = None
    segment_index: int = 0


def _normalize_explicit_id(match: re.Match) -> str:
    """Extract and uppercase the explicit ID token (e.g., 'd3' -> 'D3')."""
    raw = match.group("bracket_id") or match.group("paren_id") or match.group("plain_id") or ""
    return raw.strip().upper()


def _expand_inline_boundaries(text: str) -> list[str]:
    """Split text into lines and expand rare single-line multi-record OCR collapses."""
    expanded: list[str] = []
    for raw_line in text.split("\n"):
        line = raw_line.strip()
        if not line:
            expanded.append("")
            continue
        parts = _INLINE_RECORD_SPLIT_RE.split(line)
        for part in parts:
            cleaned = part.strip()
            if cleaned:
                expanded.append(cleaned)
    return expanded


def _looks_like_substantive_preamble(text: str) -> bool:
    """Return True only if leading text before the first explicit ID contains actual claims.

    Prevents PDF title banners (e.g., 'Campus Placement Eligibility Policy Packet')
    from being treated as a separate document and displacing explicit IDs like D1.
    """
    lower = text.lower()
    has_numeric_claim = bool(
        re.search(r"\bcgpa\s*(?:is|of|=|:|>=|>|at\s+least|[-–—])?\s*\d+(?:\.\d+)?\b", lower)
        or re.search(r"\b(?:minimum|maximum|requires|at\s+least|cutoff|cut-off)\b.{0,24}\d", lower)
        or re.search(r"\b(?:no|none|zero|\d+)\s+(?:active\s+)?backlogs?\b", lower)
        or re.search(r"\bbacklogs?\s*(?:is|are|=|:|<=|[-–—])?\s*(?:no|none|zero|\d+)\b", lower)
    )
    return has_numeric_claim


def _strip_leading_separator(text: str) -> str:
    """Remove leftover leading delimiter punctuation after stripping an ID marker."""
    return re.sub(r"^\s*[:\-–—|]+\s*", "", text).strip()


def _looks_like_label_only_header(rest: str) -> bool:
    """Return True if text on the ID line is just a short label/bracket header."""
    cleaned = rest.strip()
    if not cleaned:
        return True
    if cleaned.startswith("[") and cleaned.endswith("]"):
        return True
    return False


class DocumentSegmenter:
    """Segments raw extracted text into independent records while keeping explicit IDs."""

    def segment(self, text: str) -> list[SegmentedDocument]:
        """Split extracted text into one or more SegmentedDocument entries.

        Rules:
        - Never discards records that share the same PDF page.
        - Preserves explicit IDs such as D1, D3, D5 when present.
        - Returns a single SegmentedDocument untouched when no explicit ID markers exist.
        - Does not split on inline references such as "supersedes D3" or "see D1".
        """
        cleaned = (text or "").replace("\r\n", "\n").replace("\r", "\n").strip()
        if not cleaned:
            return []

        lines = _expand_inline_boundaries(cleaned)

        markers: list[tuple[int, str, str]] = []
        for idx, line in enumerate(lines):
            if not line:
                continue
            match = _LINE_START_ID_RE.match(line)
            if not match:
                continue
            explicit_id = _normalize_explicit_id(match)
            header_meta = (match.groupdict().get("header_meta") or "").strip()
            remainder = _strip_leading_separator(line[match.end():])
            # Preserve parenthesized/bracketed header tags (e.g. "(Draft Policy)" or "[Final]")
            # so downstream classification never loses status, authority, or document type cues.
            if header_meta:
                remainder = f"{header_meta}: {remainder}" if remainder else header_meta
            if explicit_id:
                markers.append((idx, explicit_id, remainder))

        if not markers:
            return [SegmentedDocument(content=cleaned, explicit_id=None, segment_index=0)]

        segments: list[SegmentedDocument] = []

        # Preserve substantive text appearing before the first explicit ID marker.
        first_marker_idx = markers[0][0]
        if first_marker_idx > 0:
            preamble = "\n".join(lines[:first_marker_idx]).strip()
            if preamble and _looks_like_substantive_preamble(preamble):
                segments.append(
                    SegmentedDocument(
                        content=preamble,
                        explicit_id=None,
                        segment_index=len(segments),
                    )
                )

        for pos, (start_idx, explicit_id, remainder) in enumerate(markers):
            end_idx = markers[pos + 1][0] if pos + 1 < len(markers) else len(lines)
            body_lines: list[str] = []
            if remainder:
                # Re-attach clean ID-less content from the header line.
                body_lines.append(remainder)
            for body_line in lines[start_idx + 1:end_idx]:
                if body_line:
                    body_lines.append(body_line)
                elif body_lines and body_lines[-1] != "":
                    body_lines.append("")

            content = "\n".join(body_lines).strip()
            # Collapse 3+ consecutive newlines safely.
            content = re.sub(r"\n{3,}", "\n\n", content)
            if not content:
                # Keep marker label if OCR only produced the header with empty body? Skip empty.
                continue

            segments.append(
                SegmentedDocument(
                    content=content,
                    explicit_id=explicit_id,
                    segment_index=len(segments),
                )
            )

        if not segments:
            return [SegmentedDocument(content=cleaned, explicit_id=None, segment_index=0)]

        return segments
