"""Minimal evidence selection service.

Selects the smallest set of active, authoritative, non-superseded document IDs
that proves the eligibility decision (1-5 IDs for proven decisions, 0-5 for
insufficient_info).
"""

from itertools import combinations

from app.models.schemas import DecisionType, MAX_EVIDENCE_IDS
from app.services.policy_resolver import PolicyResolutionResult


class EvidenceSelector:
    """Selects minimal, non-redundant supporting document IDs for a decision."""

    def select(
        self,
        decision: DecisionType,
        resolution: PolicyResolutionResult,
        required_claims: list[str],
        disqualifying_pairs: list[tuple[str, str]],
        valid_doc_ids: set[str],
    ) -> list[str]:
        """Select the minimal set of valid document IDs supporting the decision."""
        if decision == "eligible":
            selected = self._minimal_cover(required_claims, resolution)
            return self._sanitize(selected, valid_doc_ids)

        if decision == "ineligible":
            candidate_sets: list[list[str]] = []
            for policy_key, student_key in disqualifying_pairs:
                cover = self._minimal_cover([policy_key, student_key], resolution)
                if cover:
                    candidate_sets.append(cover)

            if candidate_sets:
                # Prefer the smallest valid disqualifying evidence set.
                best = min(candidate_sets, key=len)
                return self._sanitize(best, valid_doc_ids)
            return []

        # decision == "insufficient_info"
        relevant_ids: list[str] = []
        active_order = [doc.id for doc in resolution.active_documents]

        # Gather any conflicting active records plus available resolved supporting docs.
        relevant_set: set[str] = set()
        for claim in resolution.claims.values():
            relevant_set.update(claim.conflict_doc_ids)
            relevant_set.update(claim.supporting_doc_ids)

        for doc_id in active_order:
            if doc_id in relevant_set:
                relevant_ids.append(doc_id)

        return self._sanitize(relevant_ids, valid_doc_ids)

    def _minimal_cover(
        self,
        claim_keys: list[str],
        resolution: PolicyResolutionResult,
    ) -> list[str]:
        """Find the smallest subset of active documents covering all requested claims."""
        if not claim_keys:
            return []

        target_set = set(claim_keys)
        doc_order = [doc.id for doc in resolution.active_documents]

        # Deduplicate documents that cover the exact same subset of claims, keeping first in order.
        unique_candidates: list[tuple[str, frozenset[str]]] = []
        seen_masks: set[frozenset[str]] = set()

        for doc_id in doc_order:
            covered = frozenset(
                key
                for key in claim_keys
                if doc_id in resolution.claims[key].supporting_doc_ids
            )
            if covered and covered not in seen_masks:
                seen_masks.add(covered)
                unique_candidates.append((doc_id, covered))

        if not unique_candidates:
            return []

        max_k = min(len(unique_candidates), MAX_EVIDENCE_IDS)
        for size in range(1, max_k + 1):
            for combo in combinations(unique_candidates, size):
                union_covered: set[str] = set()
                for _, mask in combo:
                    union_covered.update(mask)
                if target_set.issubset(union_covered):
                    return [doc_id for doc_id, _ in combo]

        return []

    def _sanitize(self, doc_ids: list[str], valid_doc_ids: set[str]) -> list[str]:
        """Deduplicate, verify membership in submitted documents, and enforce max 5 IDs."""
        cleaned: list[str] = []
        seen: set[str] = set()
        for doc_id in doc_ids:
            if doc_id in valid_doc_ids and doc_id not in seen:
                seen.add(doc_id)
                cleaned.append(doc_id)
            if len(cleaned) >= MAX_EVIDENCE_IDS:
                break
        return cleaned
