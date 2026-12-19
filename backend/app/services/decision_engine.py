"""Deterministic eligibility decision engine for ProofIQ.

Orchestrates document extraction, policy/authority resolution, rule-based
eligibility evaluation, and minimal evidence selection.
"""

from typing import Optional

from app.models.schemas import (
    ContextWarRequest,
    ContextWarResponse,
    DecisionType,
    validate_evidence_ids_exist,
)
from app.services.document_processor import DocumentProcessor, extract_question_target
from app.services.evidence_selector import EvidenceSelector
from app.services.policy_resolver import PolicyResolutionResult, PolicyResolver


class DecisionEngine:
    """Evaluates placement eligibility using deterministic rule-based verification."""

    def __init__(
        self,
        document_processor: Optional[DocumentProcessor] = None,
        policy_resolver: Optional[PolicyResolver] = None,
        evidence_selector: Optional[EvidenceSelector] = None,
    ) -> None:
        self.document_processor = document_processor or DocumentProcessor()
        self.policy_resolver = policy_resolver or PolicyResolver()
        self.evidence_selector = evidence_selector or EvidenceSelector()

    def evaluate(self, request: ContextWarRequest) -> ContextWarResponse:
        """Evaluate eligibility for a validated placement case request."""
        valid_doc_ids = {doc.id for doc in request.documents}
        question_target = extract_question_target(request.question)

        processed_docs = self.document_processor.process(request.documents)
        resolution = self.policy_resolver.resolve(
            processed_docs,
            question_target=question_target,
        )

        decision, required_claims, disqualifying_pairs = self._decide(resolution)

        evidence = self.evidence_selector.select(
            decision=decision,
            resolution=resolution,
            required_claims=required_claims,
            disqualifying_pairs=disqualifying_pairs,
            valid_doc_ids=valid_doc_ids,
        )

        validate_evidence_ids_exist(evidence, valid_doc_ids)

        return ContextWarResponse(
            case_id=request.case_id,
            decision=decision,
            evidence=evidence,
        )

    def _decide(
        self,
        resolution: PolicyResolutionResult,
    ) -> tuple[DecisionType, list[str], list[tuple[str, str]]]:
        """Compute deterministic decision and identify proving claim keys."""
        if resolution.has_supersession_cycle:
            return "insufficient_info", [], []

        min_cgpa = resolution.claims["min_cgpa"]
        max_backlogs = resolution.claims["max_active_backlogs"]
        student_cgpa = resolution.claims["student_cgpa"]
        student_backlogs = resolution.claims["student_active_backlogs"]

        has_cgpa_policy = min_cgpa.value is not None and not min_cgpa.has_conflict
        has_backlog_policy = max_backlogs.value is not None and not max_backlogs.has_conflict

        # 1. Check proven disqualifiers first: one proven disqualifier makes the student ineligible
        #    even if another condition is missing.
        disqualifying_pairs: list[tuple[str, str]] = []

        if has_cgpa_policy and student_cgpa.value is not None and not student_cgpa.has_conflict:
            if student_cgpa.value < min_cgpa.value:
                disqualifying_pairs.append(("min_cgpa", "student_cgpa"))

        if has_backlog_policy and student_backlogs.value is not None and not student_backlogs.has_conflict:
            if student_backlogs.value > max_backlogs.value:
                disqualifying_pairs.append(("max_active_backlogs", "student_active_backlogs"))

        if disqualifying_pairs:
            return "ineligible", [], disqualifying_pairs

        # 2. If any relevant claim has an unresolved equal-authority conflict, do not guess.
        if any(claim.has_conflict for claim in resolution.claims.values()):
            return "insufficient_info", [], []

        # 3. Require at least one active official policy condition.
        if not has_cgpa_policy and not has_backlog_policy:
            return "insufficient_info", [], []

        # 4. Verify every active policy requirement has matching, non-missing student evidence.
        required_claims: list[str] = []

        if has_cgpa_policy:
            if student_cgpa.value is None:
                return "insufficient_info", [], []
            required_claims.extend(["min_cgpa", "student_cgpa"])

        if has_backlog_policy:
            if student_backlogs.value is None:
                return "insufficient_info", [], []
            required_claims.extend(["max_active_backlogs", "student_active_backlogs"])

        return "eligible", required_claims, []
