"""Stage 3: Deterministic document metadata classification service.

Classifies each segmented document into canonical metadata fields
(`document_type`, `status`, `authority`, `supersedes`) plus a specific
`classification` label without hardcoding test cases or running eligibility logic.

Security note:
Caller-supplied metadata overrides always take precedence over inferred text labels.
Embedded instructions inside document text cannot alter authority precedence rules
enforced downstream by `PolicyResolver`.
"""

from dataclasses import dataclass
import re
from typing import Optional


@dataclass(frozen=True)
class DocumentClassification:
    """Classified metadata for a single segmented document."""

    document_type: str
    status: str
    authority: str
    supersedes: Optional[str]
    classification: str


_EXPLICIT_TYPE_RE = re.compile(
    r"^\s*(?:document\s+)?type\s*[:\-–—]\s*([A-Za-z_ -]+?)\s*$",
    re.IGNORECASE | re.MULTILINE,
)
_EXPLICIT_STATUS_RE = re.compile(
    r"^\s*status\s*[:\-–—]\s*([A-Za-z_ -]+?)\s*$",
    re.IGNORECASE | re.MULTILINE,
)
_EXPLICIT_AUTHORITY_RE = re.compile(
    r"^\s*authority\s*[:\-–—]\s*([A-Za-z_ -]+?)\s*$",
    re.IGNORECASE | re.MULTILINE,
)
_SUPERSEDES_RE = re.compile(
    r"\b(?:supersedes|replaces|overrides)\s*:?\s*(D\d{1,3})\b",
    re.IGNORECASE,
)

_UNOFFICIAL_CUES = (
    "student message",
    "student email",
    "student note",
    "student claim",
    "informal message",
    "informal note",
    "unofficial",
    "self-reported",
    "self reported",
    "unverified",
    "whatsapp",
    "chat message",
    "rumor",
    "peer message",
)

_OFFICIAL_CUES = (
    "official",
    "registrar",
    "placement office",
    "placement cell",
    "controller of examinations",
    "tpo",
    "university",
    "college",
    "verified",
    "company",
)

_DRAFT_CUES = (
    "draft",
    "provisional",
    "tentative",
    "preliminary",
    "pending approval",
)

_INACTIVE_STATUS_CUES = (
    "status: superseded",
    "status: deprecated",
    "status: expired",
    "status: retracted",
    "status: cancelled",
    "status: canceled",
    "status: archived",
    "[superseded]",
    "(superseded)",
    "[retracted]",
    "[expired]",
    "[deprecated]",
    "[cancelled]",
)

_CORRECTION_CUES = (
    "official correction",
    "correction:",
    "correction -",
    "correction —",
    "amendment",
    "amended",
    "rectification",
    "rectified",
    "corrigendum",
)

_POLICY_CUES = (
    "placement policy",
    "final policy",
    "draft policy",
    "official policy",
    "company policy",
    "eligibility policy",
    "eligibility criteria",
    "minimum cgpa",
    "maximum active backlogs",
    "max active backlogs",
    "active backlogs allowed",
    "requires cgpa",
    "cut-off",
    "cutoff",
    "policy",
)


def _normalize_label(raw: str) -> str:
    """Normalize a free-form header token to lowercase snake_case."""
    return re.sub(r"[\s-]+", "_", raw.strip().lower()).strip("_")


def _header_section(text: str, max_lines: int = 4) -> str:
    """Return the top few lines of a document for explicit key:value header parsing."""
    lines = text.splitlines()
    return "\n".join(lines[:max_lines])


_DRAFT_REFERENCE_RE = re.compile(
    r"\b(?:supersedes|replaces|overrides|replacing|overriding|not\s+a|no\s+longer\s+a|"
    r"final\s+version\s+of)\b(?:\s+[a-z0-9_-]+){0,3}\s+"
    r"(?:draft|provisional|tentative|preliminary)\b"
    r"|\b(?:draft|provisional|tentative|preliminary)\s+"
    r"(?:has\s+been\s+|is\s+|was\s+)?(?:replaced|superseded|overridden|retired|deprecated|archived)\b",
    re.IGNORECASE,
)


def _canonicalize_status(raw_status: str) -> str:
    """Map single- or multi-word Status headers (e.g., 'Final Official') to canonical status tokens."""
    normalized = _normalize_label(raw_status)
    if not normalized:
        return ""
    tokens = set(normalized.split("_"))
    if tokens & {"superseded", "deprecated", "expired", "retracted", "cancelled", "canceled", "archived"}:
        return "superseded"
    if tokens & {"draft", "provisional", "tentative", "preliminary", "pending"}:
        return "draft"
    if tokens & {"final", "approved", "published", "active", "verified", "corrected"}:
        return "final"
    return normalized


def _infer_status(text: str, lower: str) -> str:
    """Infer lifecycle status ('final', 'draft', 'superseded', ...)."""
    header = _header_section(text)
    match = _EXPLICIT_STATUS_RE.search(header)
    if match:
        canonical = _canonicalize_status(match.group(1))
        if canonical:
            return canonical

    if any(cue in lower for cue in _INACTIVE_STATUS_CUES):
        return "superseded"

    # Strip references where a final document merely mentions replacing or negating an earlier draft.
    masked_lower = _DRAFT_REFERENCE_RE.sub(" ", lower)

    # Check the top header line first so "(Draft Policy)" or "[Final Policy]" wins decisively.
    first_line = text.splitlines()[0].lower() if text.splitlines() else lower
    masked_first_line = _DRAFT_REFERENCE_RE.sub(" ", first_line)
    if any(re.search(rf"\b{re.escape(cue)}\b", masked_first_line) for cue in _DRAFT_CUES):
        return "draft"
    if re.search(r"\b(?:final|approved|published|active|verified)\b", masked_first_line):
        return "final"

    if any(re.search(rf"\b{re.escape(cue)}\b", masked_lower) for cue in _DRAFT_CUES):
        return "draft"

    if re.search(r"\b(?:final|approved|published|active|verified)\b", masked_lower):
        return "final"

    return "final"


def _infer_authority(text: str, lower: str) -> str:
    """Infer source authority without mislabeling 'official student record' as student authority."""
    match = _EXPLICIT_AUTHORITY_RE.search(_header_section(text))
    if match:
        normalized = _normalize_label(match.group(1))
        if normalized:
            return normalized

    has_unofficial = any(cue in lower for cue in _UNOFFICIAL_CUES)
    if has_unofficial:
        if any(tok in lower for tok in ("student message", "student email", "student note", "student claim", "self-reported", "self reported")):
            return "student"
        return "unofficial"

    if any(cue in lower for cue in _OFFICIAL_CUES):
        return "official"

    return "official"


def _infer_document_type(text: str, lower: str, authority: str) -> str:
    """Infer canonical document_type ('policy', 'record', 'correction', 'message')."""
    match = _EXPLICIT_TYPE_RE.search(_header_section(text))
    if match:
        raw_type = _normalize_label(match.group(1))
        if "correction" in raw_type or "amend" in raw_type or "rectif" in raw_type:
            return "correction"
        if "policy" in raw_type or "criteria" in raw_type or "guideline" in raw_type or "rule" in raw_type:
            return "policy"
        if "message" in raw_type or "email" in raw_type or "chat" in raw_type or "note" in raw_type:
            return "message"
        if "record" in raw_type or "transcript" in raw_type or "certificate" in raw_type:
            return "record"
        if raw_type:
            return raw_type

    if any(cue in lower for cue in _CORRECTION_CUES):
        return "correction"

    if authority in {"student", "unofficial"} and any(
        cue in lower for cue in ("student message", "student email", "whatsapp", "chat message", "informal message", "message:")
    ):
        return "message"

    # Official policy documents (even if mentioning students).
    if any(cue in lower for cue in _POLICY_CUES):
        # Avoid classifying a student record that merely says "under placement policy" with no thresholds.
        is_explicit_record = bool(
            re.search(r"\b(?:student|academic|backlog|grade)\s+record\b", lower)
            and not re.search(r"\b(?:minimum|maximum|requires|cutoff|cut-off|policy\s*[:\-–—])\b", lower)
        )
        if not is_explicit_record:
            return "policy"

    return "record"


def _infer_supersedes(text: str) -> Optional[str]:
    """Extract an explicit referenced document ID that this document supersedes."""
    match = _SUPERSEDES_RE.search(text)
    if not match:
        return None
    return match.group(1).strip().upper()


def _specific_classification(document_type: str, status: str, authority: str, lower: str) -> str:
    """Assign a granular human-readable classification label for transparency."""
    if document_type in {"policy", "rule", "guideline"}:
        if status == "final":
            return "final_placement_policy"
        if status == "draft":
            return "draft_placement_policy"
        return "placement_policy"

    if document_type in {"correction", "amendment", "rectification"}:
        return "official_correction" if authority == "official" else "correction"

    if document_type in {"message", "email"}:
        return "student_message" if authority == "student" else "unofficial_message"

    mentions_cgpa = "cgpa" in lower
    mentions_backlog = "backlog" in lower
    if mentions_cgpa and not mentions_backlog:
        return "student_cgpa_record"
    if mentions_backlog and not mentions_cgpa:
        return "active_backlog_record"
    return "student_record"


class DocumentClassifier:
    """Deterministically classifies a segmented document's type, status, and authority."""

    def classify(
        self,
        content: str,
        *,
        document_type_override: Optional[str] = None,
        status_override: Optional[str] = None,
        authority_override: Optional[str] = None,
        supersedes_override: Optional[str] = None,
    ) -> DocumentClassification:
        """Classify a single document, honoring any explicit caller-supplied overrides."""
        text = (content or "").strip()
        lower = text.lower()

        # Respect caller-supplied overrides first; infer any missing fields from content.
        authority = (
            authority_override.strip().lower()
            if authority_override and authority_override.strip()
            else _infer_authority(text, lower)
        )
        status = (
            status_override.strip().lower()
            if status_override and status_override.strip()
            else _infer_status(text, lower)
        )
        document_type = (
            document_type_override.strip().lower()
            if document_type_override and document_type_override.strip()
            else _infer_document_type(text, lower, authority)
        )
        supersedes = (
            supersedes_override.strip()
            if supersedes_override and supersedes_override.strip()
            else _infer_supersedes(text)
        )

        # Keep metadata valid even if an explicit header says something like "Official Correction".
        classification = _specific_classification(document_type, status, authority, lower)

        return DocumentClassification(
            document_type=document_type,
            status=status,
            authority=authority,
            supersedes=supersedes,
            classification=classification,
        )
