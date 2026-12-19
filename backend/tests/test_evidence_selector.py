"""Unit tests for the EvidenceSelector service."""

from app.models.schemas import DocumentInput
from app.services.document_processor import DocumentProcessor
from app.services.evidence_selector import EvidenceSelector
from app.services.policy_resolver import PolicyResolver


def test_prefers_smallest_evidence_set_when_redundant_docs_exist() -> None:
    processor = DocumentProcessor()
    resolver = PolicyResolver()
    selector = EvidenceSelector()

    docs = [
        DocumentInput(id="D1", content="Nexa requires CGPA >= 7.0 and zero active backlogs.", document_type="policy", status="final", authority="official"),
        DocumentInput(id="D2", content="Nexa requires CGPA >= 7.0.", document_type="policy", status="final", authority="official"),
        DocumentInput(id="D3", content="Student CGPA is 7.4.", document_type="record", status="final", authority="official"),
        DocumentInput(id="D4", content="Student CGPA is 7.4.", document_type="record", status="final", authority="official"),
        DocumentInput(id="D5", content="Student has zero active backlogs.", document_type="record", status="final", authority="official"),
    ]
    resolution = resolver.resolve(processor.process(docs), question_target="nexa")

    selected = selector.select(
        decision="eligible",
        resolution=resolution,
        required_claims=["min_cgpa", "max_active_backlogs", "student_cgpa", "student_active_backlogs"],
        disqualifying_pairs=[],
        valid_doc_ids={d.id for d in docs},
    )

    assert selected == ["D1", "D3", "D5"]


def test_ineligible_selects_only_policy_and_disqualifying_record() -> None:
    processor = DocumentProcessor()
    resolver = PolicyResolver()
    selector = EvidenceSelector()

    docs = [
        DocumentInput(id="D1", content="Nexa requires CGPA >= 7.0 and zero active backlogs.", document_type="policy", status="final", authority="official"),
        DocumentInput(id="D3", content="Student CGPA is 6.4.", document_type="record", status="final", authority="official"),
        DocumentInput(id="D5", content="Student has zero active backlogs.", document_type="record", status="final", authority="official"),
    ]
    resolution = resolver.resolve(processor.process(docs), question_target="nexa")

    selected = selector.select(
        decision="ineligible",
        resolution=resolution,
        required_claims=[],
        disqualifying_pairs=[("min_cgpa", "student_cgpa")],
        valid_doc_ids={d.id for d in docs},
    )

    assert selected == ["D1", "D3"]


def test_insufficient_info_returns_empty_list_when_no_relevant_docs() -> None:
    processor = DocumentProcessor()
    resolver = PolicyResolver()
    selector = EvidenceSelector()

    docs = [
        DocumentInput(id="D1", content="The campus cafeteria closes at 8 PM.", document_type="message", status="final", authority="student"),
    ]
    resolution = resolver.resolve(processor.process(docs), question_target="nexa")

    selected = selector.select(
        decision="insufficient_info",
        resolution=resolution,
        required_claims=[],
        disqualifying_pairs=[],
        valid_doc_ids={d.id for d in docs},
    )

    assert selected == []
