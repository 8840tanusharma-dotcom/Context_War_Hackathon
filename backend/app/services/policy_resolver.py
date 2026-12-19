"""Deterministic policy, authority, supersession, and conflict resolution service."""

from dataclasses import dataclass, field
from typing import Any, Optional

from app.services.document_processor import ProcessedDocument


_OFFICIAL_AUTHORITIES = {
    "official",
    "registrar",
    "placement_office",
    "placement",
    "admin",
    "university",
    "college",
    "company",
    "faculty",
    "verified",
}

_UNOFFICIAL_AUTHORITIES = {
    "student",
    "unofficial",
    "informal",
    "self_reported",
    "rumor",
    "chat",
    "unverified",
    "unknown",
}

_FINAL_STATUSES = {
    "final",
    "active",
    "approved",
    "published",
    "corrected",
    "verified",
}

_DRAFT_STATUSES = {
    "draft",
    "provisional",
    "pending",
    "tentative",
}

_INACTIVE_STATUSES = {
    "superseded",
    "deprecated",
    "expired",
    "retracted",
    "cancelled",
    "canceled",
    "archived",
}


@dataclass
class ResolvedClaim:
    """Resolution outcome for a single eligibility fact or policy requirement."""

    claim_name: str
    value: Optional[Any] = None
    supporting_doc_ids: list[str] = field(default_factory=list)
    has_conflict: bool = False
    conflict_doc_ids: list[str] = field(default_factory=list)
    reason: str = ""


@dataclass
class PolicyResolutionResult:
    """Complete output of deterministic policy and evidence resolution."""

    active_documents: list[ProcessedDocument]
    superseded_ids: set[str]
    ignored_reasons: dict[str, str]
    claims: dict[str, ResolvedClaim]
    has_ambiguous_authoritative_doc: bool
    has_supersession_cycle: bool
    explanation: list[str]


def _authority_rank(authority: str) -> int:
    """Rank document authority (2 = official, 1 = other, 0 = student/unofficial)."""
    if authority in _OFFICIAL_AUTHORITIES:
        return 2
    if authority in _UNOFFICIAL_AUTHORITIES:
        return 0
    return 1


def _status_rank(status: str) -> int:
    """Rank document lifecycle status (2 = final/active, 1 = draft, 0 = inactive)."""
    if status in _FINAL_STATUSES:
        return 2
    if status in _DRAFT_STATUSES:
        return 1
    if status in _INACTIVE_STATUSES:
        return 0
    return 1


def _is_authoritative(doc: ProcessedDocument) -> bool:
    """Return True only when a document is both official-authority and final/active."""
    return _authority_rank(doc.authority) >= 2 and _status_rank(doc.status) >= 2


def _is_correction(doc: ProcessedDocument) -> bool:
    """Return True if the document represents an official correction/amendment."""
    if doc.document_type in {"correction", "amendment", "rectification"}:
        return True
    lower = doc.content.lower()
    return any(word in lower for word in ("official correction", "correction:", "amended", "rectified"))


class PolicyResolver:
    """Resolves supersession chains, authority precedence, and contradictions."""

    def resolve(
        self,
        documents: list[ProcessedDocument],
        question_target: Optional[str] = None,
    ) -> PolicyResolutionResult:
        """Resolve active authoritative claims and build a resolution explanation."""
        by_id: dict[str, ProcessedDocument] = {doc.id: doc for doc in documents}
        superseded_ids: set[str] = set()
        ignored_reasons: dict[str, str] = {}
        explanation: list[str] = []

        # 1. Detect supersession cycles so malformed chains cannot cause ambiguity or loops.
        has_cycle = self._detect_supersession_cycle(by_id)
        if has_cycle:
            explanation.append("Detected a cycle in document 'supersedes' references.")

        # 2. Apply valid `supersedes` overrides (draft/unofficial docs cannot supersede official final docs).
        for doc in documents:
            target_id = doc.supersedes
            if not target_id:
                continue
            if target_id not in by_id:
                explanation.append(
                    f"Document {doc.id} references unknown superseded document '{target_id}'."
                )
                continue

            target_doc = by_id[target_id]
            can_override = (
                _status_rank(doc.status) >= 1
                and _authority_rank(doc.authority) >= _authority_rank(target_doc.authority)
                and _status_rank(doc.status) >= _status_rank(target_doc.status)
            )
            if can_override:
                superseded_ids.add(target_id)
                reason = f"Superseded by {doc.id}."
                ignored_reasons[target_id] = reason
                explanation.append(f"{target_id} excluded: {reason}")
            else:
                explanation.append(
                    f"{doc.id} ({doc.authority}/{doc.status}) cannot supersede higher-precedence "
                    f"{target_id} ({target_doc.authority}/{target_doc.status})."
                )

        # 3. Filter inactive, superseded, non-authoritative, and mismatched-company documents.
        candidate_docs: list[ProcessedDocument] = []
        has_ambiguous_authoritative = False

        for doc in documents:
            if doc.id in superseded_ids:
                continue

            if _status_rank(doc.status) == 0:
                ignored_reasons[doc.id] = f"Inactive status '{doc.status}'."
                explanation.append(f"{doc.id} excluded: inactive status '{doc.status}'.")
                continue

            if not _is_authoritative(doc):
                reason = f"Non-authoritative or non-final ({doc.authority}/{doc.status})."
                ignored_reasons[doc.id] = reason
                explanation.append(f"{doc.id} ignored: {reason}")
                continue

            if (
                question_target
                and doc.claims.target_company
                and doc.claims.target_company != question_target
            ):
                reason = f"Policy applies to '{doc.claims.target_company}', not '{question_target}'."
                ignored_reasons[doc.id] = reason
                explanation.append(f"{doc.id} ignored: {reason}")
                continue

            if doc.claims.is_ambiguous:
                has_ambiguous_authoritative = True
                explanation.append(
                    f"{doc.id} contains ambiguous or unparseable numeric claims: "
                    f"{'; '.join(doc.claims.notes)}"
                )

            candidate_docs.append(doc)

        # 4. Resolve each claim independently across active authoritative documents.
        claim_names = (
            "min_cgpa",
            "max_active_backlogs",
            "student_cgpa",
            "student_active_backlogs",
        )
        resolved_claims: dict[str, ResolvedClaim] = {}
        for claim_name in claim_names:
            resolved_claims[claim_name] = self._resolve_single_claim(
                claim_name=claim_name,
                docs=candidate_docs,
                question_target=question_target,
                ignored_reasons=ignored_reasons,
                explanation=explanation,
            )

        return PolicyResolutionResult(
            active_documents=candidate_docs,
            superseded_ids=superseded_ids,
            ignored_reasons=ignored_reasons,
            claims=resolved_claims,
            has_ambiguous_authoritative_doc=has_ambiguous_authoritative,
            has_supersession_cycle=has_cycle,
            explanation=explanation,
        )

    def _detect_supersession_cycle(self, by_id: dict[str, ProcessedDocument]) -> bool:
        """Return True if any `supersedes` chain forms a cycle."""
        for start_id in by_id:
            visited: set[str] = set()
            current_id: Optional[str] = start_id
            while current_id and current_id in by_id:
                if current_id in visited:
                    return True
                visited.add(current_id)
                current_id = by_id[current_id].supersedes
        return False

    def _resolve_single_claim(
        self,
        claim_name: str,
        docs: list[ProcessedDocument],
        question_target: Optional[str],
        ignored_reasons: dict[str, str],
        explanation: list[str],
    ) -> ResolvedClaim:
        """Resolve one claim field, applying company specificity, corrections, and conflict checks."""
        relevant = [doc for doc in docs if getattr(doc.claims, claim_name) is not None]
        if not relevant:
            return ResolvedClaim(
                claim_name=claim_name,
                reason=f"No authoritative active document provides {claim_name}.",
            )

        # For policy claims, prefer policies explicitly naming the target company over generic ones.
        if claim_name in {"min_cgpa", "max_active_backlogs"} and question_target:
            company_specific = [
                doc for doc in relevant if doc.claims.target_company == question_target
            ]
            if company_specific:
                for doc in relevant:
                    if doc not in company_specific:
                        ignored_reasons.setdefault(
                            doc.id,
                            f"Generic policy overridden by '{question_target}'-specific policy.",
                        )
                relevant = company_specific

        # For student records, an official correction takes precedence over uncorrected records.
        if claim_name in {"student_cgpa", "student_active_backlogs"}:
            corrections = [doc for doc in relevant if _is_correction(doc)]
            if corrections:
                for doc in relevant:
                    if doc not in corrections:
                        reason = f"Earlier record overridden by official correction ({', '.join(c.id for c in corrections)})."
                        ignored_reasons.setdefault(doc.id, reason)
                        explanation.append(f"{doc.id} overridden for {claim_name}: {reason}")
                relevant = corrections

        distinct_values = []
        for doc in relevant:
            val = getattr(doc.claims, claim_name)
            if val not in distinct_values:
                distinct_values.append(val)

        if len(distinct_values) == 1:
            resolved_val = distinct_values[0]
            doc_ids = [doc.id for doc in relevant]
            explanation.append(f"{claim_name} resolved to {resolved_val} from {', '.join(doc_ids)}.")
            return ResolvedClaim(
                claim_name=claim_name,
                value=resolved_val,
                supporting_doc_ids=doc_ids,
                has_conflict=False,
                reason=f"Resolved from {', '.join(doc_ids)}.",
            )

        # Equal-authority contradiction among active records: do not guess.
        conflict_ids = [doc.id for doc in relevant]
        explanation.append(
            f"Equal-authority conflict for {claim_name} across {', '.join(conflict_ids)}: {distinct_values}."
        )
        return ResolvedClaim(
            claim_name=claim_name,
            value=None,
            supporting_doc_ids=[],
            has_conflict=True,
            conflict_doc_ids=conflict_ids,
            reason=f"Conflicting authoritative values for {claim_name}: {distinct_values}.",
        )
