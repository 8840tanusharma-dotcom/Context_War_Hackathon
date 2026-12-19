"""Document preprocessing and deterministic fact extraction service.

Separates text parsing and metadata normalization from policy resolution and
eligibility decision logic. No LLM calls are performed here.
"""

from dataclasses import dataclass, field
import re
from typing import Optional

from app.models.schemas import DocumentInput


_NUMBER_WORDS: dict[str, int] = {
    "no": 0,
    "none": 0,
    "zero": 0,
    "one": 1,
    "two": 2,
    "three": 3,
    "four": 4,
    "five": 5,
    "six": 6,
    "seven": 7,
    "eight": 8,
    "nine": 9,
    "ten": 10,
}

_GENERIC_CAPITALIZED_WORDS = {
    "a",
    "an",
    "the",
    "this",
    "final",
    "draft",
    "official",
    "unofficial",
    "student",
    "candidate",
    "applicant",
    "placement",
    "campus",
    "company",
    "policy",
    "eligibility",
    "minimum",
    "maximum",
    "updated",
    "revised",
    "corrected",
    "note",
    "notice",
    "record",
    "correction",
    "transcript",
    "message",
    "email",
}

_POLICY_CUES = (
    "requires",
    "required",
    "minimum",
    "at least",
    ">=",
    "<=",
    "eligibility",
    "criteria",
    "criterion",
    "cutoff",
    "cut-off",
    "threshold",
    "must have",
    "should have",
    "permitted",
    "allowed",
    "policy",
)

_STUDENT_CUES = (
    "student",
    "candidate",
    "applicant",
    "transcript",
    "scored",
    "obtained",
    "changed",
    "changes",
    "corrected",
    "correction",
    "updated",
    "revised",
    "has ",
    "cgpa is",
    "cgpa =",
    "cgpa:",
)

_NUM_TOKEN_PATTERN = r"(?:no|none|zero|one|two|three|four|five|six|seven|eight|nine|ten|\d+)"


@dataclass
class ExtractedClaims:
    """Structured claims extracted from a single document."""

    min_cgpa: Optional[float] = None
    max_active_backlogs: Optional[int] = None
    student_cgpa: Optional[float] = None
    student_active_backlogs: Optional[int] = None
    student_historical_backlogs: Optional[int] = None
    target_company: Optional[str] = None
    is_ambiguous: bool = False
    notes: list[str] = field(default_factory=list)


@dataclass
class ProcessedDocument:
    """Normalized document paired with deterministically extracted claims."""

    id: str
    content: str
    document_type: str
    status: str
    authority: str
    supersedes: Optional[str]
    claims: ExtractedClaims


def _parse_int_token(token: str) -> Optional[int]:
    """Convert a digit string or small number word into an integer."""
    cleaned = token.strip().lower()
    if cleaned in _NUMBER_WORDS:
        return _NUMBER_WORDS[cleaned]
    if cleaned.isdigit():
        return int(cleaned)
    return None


def extract_question_target(question: str) -> Optional[str]:
    """Extract the target company/role name from an eligibility question if present."""
    match = re.search(r"\beligible\s+(?:for|at|with|to)\s+([A-Za-z][A-Za-z0-9_-]*)", question, re.IGNORECASE)
    if not match:
        return None
    candidate = match.group(1).strip().lower()
    if candidate in _GENERIC_CAPITALIZED_WORDS:
        return None
    return candidate


def _extract_document_company(content: str) -> Optional[str]:
    """Extract a named company from a policy statement when explicitly specified."""
    patterns = (
        r"(?:^|:\s+)(?:for\s+)?([A-Z][A-Za-z0-9_-]{1,})\s+(?:requires|policy|criteria|eligibility|cutoff|must|needs)\b",
        r"\b(?:final|draft|official|revised|updated|approved|placement|campus)\s+([A-Z][A-Za-z0-9_-]{1,})\s+(?:placement\s+)?(?:policy|criteria|eligibility|cutoff)\b",
        r"\bpolicy\s+for\s+([A-Za-z][A-Za-z0-9_-]*)\b",
        r"\bcompany\s*[:\-–—]\s*([A-Za-z][A-Za-z0-9_-]*)\b",
    )
    for pattern in patterns:
        match = re.search(pattern, content.strip())
        if match:
            candidate = match.group(1).strip()
            if candidate.lower() not in _GENERIC_CAPITALIZED_WORDS:
                return candidate.lower()
    return None


def _classify_clause_role(text: str, document_type: str) -> str:
    """Determine whether text expresses a 'policy' requirement or a 'student' fact."""
    lower = text.lower()

    # Explicit policy requirement wording wins (even inside a misleading student message).
    has_policy_cue = any(cue in lower for cue in _POLICY_CUES)
    has_student_cue = any(cue in lower for cue in _STUDENT_CUES)

    if has_policy_cue and not re.search(r"\b(student|candidate|applicant)(?:'s)?\s+(?:cgpa|active\s+backlog)", lower):
        # Handle "A student message claims the policy requires only 6.0" -> policy claim.
        if any(cue in lower for cue in ("requires", "minimum", "at least", ">=", "<=", "policy", "permitted", "allowed", "cutoff", "threshold")):
            return "policy"

    if has_student_cue:
        return "student"

    if document_type in {"policy", "rule", "guideline"}:
        return "policy"

    if document_type in {"record", "transcript", "correction", "student_record", "certificate"}:
        return "student"

    return "policy" if has_policy_cue else "student"


def _extract_cgpa_value(text: str) -> tuple[Optional[float], bool, Optional[str]]:
    """Extract CGPA value from text, handling 'from X to Y' revisions safely.

    Returns (cgpa_value, is_ambiguous, note).
    """
    lower = text.lower()

    # Must reference CGPA or an explicit policy threshold phrasing like "policy requires only 6.0".
    mentions_cgpa = "cgpa" in lower
    mentions_policy_threshold = bool(
        re.search(r"\b(?:policy\s+)?requires(?:\s+only)?\s+\d+(?:\.\d+)?\b", lower)
    )
    if not mentions_cgpa and not mentions_policy_threshold:
        return None, False, None

    # First check revision patterns ("from 6.5 to 7.2" or "to 7.2 from 6.5") so the old value is ignored.
    from_to_match = re.search(r"\bfrom\s+(\d+(?:\.\d+)?)\s+to\s+(\d+(?:\.\d+)?)\b", lower)
    if from_to_match and mentions_cgpa:
        new_val = float(from_to_match.group(2))
        if 0.0 <= new_val <= 10.0:
            return new_val, False, None
        return None, True, f"Extracted CGPA {new_val} is outside valid 0.0-10.0 range."

    to_from_match = re.search(r"\bto\s+(\d+(?:\.\d+)?)\s+from\s+(\d+(?:\.\d+)?)\b", lower)
    if to_from_match and mentions_cgpa:
        new_val = float(to_from_match.group(1))
        if 0.0 <= new_val <= 10.0:
            return new_val, False, None
        return None, True, f"Extracted CGPA {new_val} is outside valid 0.0-10.0 range."

    # Standard CGPA extraction patterns.
    patterns = [
        r"\bcgpa\s*(?:of\s+at\s+least|at\s+least|>=|>|=|:|[-–—]|is|of)?\s*(\d+(?:\.\d+)?)",
        r"(\d+(?:\.\d+)?)\s*cgpa\b",
        r"\bminimum\s+cgpa\s*(?:of|is|:|=|[-–—])?\s*(\d+(?:\.\d+)?)",
        r"\brequires(?:\s+only)?\s+(\d+(?:\.\d+)?)(?:\s+cgpa)?\b",
    ]

    found_values: list[float] = []
    for pattern in patterns:
        for match in re.finditer(pattern, lower):
            val = float(match.group(1))
            if val not in found_values:
                found_values.append(val)

    if not found_values:
        return None, False, None

    if len(found_values) > 1:
        return None, True, f"Ambiguous multiple CGPA values found in a single document: {found_values}"

    cgpa = found_values[0]
    if not (0.0 <= cgpa <= 10.0):
        return None, True, f"Extracted CGPA {cgpa} is outside valid 0.0-10.0 range."

    return cgpa, False, None


def _extract_backlogs(text: str) -> tuple[Optional[int], Optional[int], bool, Optional[str]]:
    """Extract active and historical backlog counts without confusing the two.

    Returns (active_backlogs, historical_backlogs, is_ambiguous, note).
    """
    lower = text.lower()
    if "backlog" not in lower:
        return None, None, False, None

    # 1. Extract historical/past/cleared backlogs and mask them out before active-backlog parsing.
    historical_values: list[int] = []
    historical_patterns = (
        rf"\b({_NUM_TOKEN_PATTERN})\s+(?:historical|past|previous|cleared|dead)\s+backlogs?\b",
        rf"\b(?:historical|past|previous|cleared|dead)\s+backlogs?\s*(?:is|are|=|:|of)?\s*({_NUM_TOKEN_PATTERN})\b",
    )
    masked = lower
    for pattern in historical_patterns:
        for match in re.finditer(pattern, lower):
            parsed = _parse_int_token(match.group(1))
            if parsed is not None and parsed not in historical_values:
                historical_values.append(parsed)
        masked = re.sub(pattern, " ", masked)

    historical_count = historical_values[0] if len(historical_values) == 1 else None

    # 2. Check for revision patterns on active backlogs ("from 1 to 0 active backlogs" or "active backlogs from 1 to 0").
    if "active" in masked or "current" in masked or "standing" in masked:
        rev_match = re.search(
            rf"\bfrom\s+({_NUM_TOKEN_PATTERN})\s+to\s+({_NUM_TOKEN_PATTERN})\b",
            masked,
        )
        if rev_match:
            new_val = _parse_int_token(rev_match.group(2))
            if new_val is not None:
                return new_val, historical_count, False, None

    # 3. Extract explicit active/current/standing backlog counts.
    active_values: list[int] = []
    active_patterns = (
        rf"\b(?:max(?:imum)?\s+)?({_NUM_TOKEN_PATTERN})\s+(?:active|current|standing|live|ongoing)\s+backlogs?\b",
        rf"\b(?:active|current|standing|live|ongoing)\s+backlogs?\s*(?:allowed|permitted|limit|is|are|<=|=|:|of|[-–—])?\s*(?:<=|=|:|[-–—])?\s*({_NUM_TOKEN_PATTERN})\b",
    )
    for pattern in active_patterns:
        for match in re.finditer(pattern, masked):
            parsed = _parse_int_token(match.group(1))
            if parsed is not None and parsed not in active_values:
                active_values.append(parsed)

    # 4. Unqualified zero backlogs ("no backlogs", "zero backlogs", "0 backlogs") unambiguously implies 0 active backlogs.
    if not active_values:
        zero_patterns = (
            r"\b(no|none|zero|0)\s+backlogs?\b",
            r"\bbacklogs?\s*(?:is|are|<=|=|:)?\s*(no|none|zero|0)\b",
        )
        for pattern in zero_patterns:
            if re.search(pattern, masked):
                active_values.append(0)
                break

    # 5. If positive unqualified backlogs appear without "active" or "historical", do not guess.
    if not active_values and re.search(rf"\b({_NUM_TOKEN_PATTERN})\s+backlogs?\b", masked):
        return (
            None,
            historical_count,
            True,
            "Backlog count found without specifying whether backlogs are active or historical.",
        )

    if len(active_values) > 1:
        return None, historical_count, True, f"Ambiguous active backlog values found: {active_values}"

    active_count = active_values[0] if active_values else None
    return active_count, historical_count, False, None


class DocumentProcessor:
    """Normalizes submitted documents and extracts structured claims deterministically."""

    def process_document(self, doc: DocumentInput) -> ProcessedDocument:
        """Normalize a single DocumentInput and extract its structured claims."""
        doc_type = doc.document_type.strip().lower()
        status = doc.status.strip().lower()
        authority = doc.authority.strip().lower()
        content = doc.content.strip()

        role = _classify_clause_role(content, doc_type)
        cgpa_val, cgpa_ambig, cgpa_note = _extract_cgpa_value(content)
        active_bl, hist_bl, bl_ambig, bl_note = _extract_backlogs(content)

        claims = ExtractedClaims(
            student_historical_backlogs=hist_bl,
            target_company=_extract_document_company(content) if role == "policy" else None,
            is_ambiguous=cgpa_ambig or bl_ambig,
            notes=[note for note in (cgpa_note, bl_note) if note],
        )

        if role == "policy":
            claims.min_cgpa = cgpa_val
            claims.max_active_backlogs = active_bl
        else:
            claims.student_cgpa = cgpa_val
            claims.student_active_backlogs = active_bl

        return ProcessedDocument(
            id=doc.id,
            content=content,
            document_type=doc_type,
            status=status,
            authority=authority,
            supersedes=doc.supersedes,
            claims=claims,
        )

    def process(self, documents: list[DocumentInput]) -> list[ProcessedDocument]:
        """Normalize and extract structured claims for all documents in a case."""
        return [self.process_document(doc) for doc in documents]
