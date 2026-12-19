"""Unit tests for the PolicyResolver service."""

from app.models.schemas import DocumentInput
from app.services.document_processor import DocumentProcessor
from app.services.policy_resolver import PolicyResolver


def test_final_policy_overrides_draft_policy() -> None:
    processor = DocumentProcessor()
    resolver = PolicyResolver()
    docs = processor.process(
        [
            DocumentInput(id="D1", content="Nexa requires CGPA >= 7.0.", document_type="policy", status="final", authority="official"),
            DocumentInput(id="D2", content="Nexa requires CGPA >= 7.5.", document_type="policy", status="draft", authority="official"),
        ]
    )

    result = resolver.resolve(docs, question_target="nexa")

    assert result.claims["min_cgpa"].value == 7.0
    assert result.claims["min_cgpa"].supporting_doc_ids == ["D1"]
    assert "D2" in result.ignored_reasons
    assert len(result.explanation) >= 1


def test_supersedes_and_correction_override_earlier_record() -> None:
    processor = DocumentProcessor()
    resolver = PolicyResolver()
    docs = processor.process(
        [
            DocumentInput(id="D3", content="Student CGPA is 6.5.", document_type="record", status="final", authority="official"),
            DocumentInput(
                id="D4",
                content="An official correction changes the student's CGPA from 6.5 to 7.2.",
                document_type="correction",
                status="final",
                authority="official",
                supersedes="D3",
            ),
        ]
    )

    result = resolver.resolve(docs)

    assert "D3" in result.superseded_ids
    assert result.claims["student_cgpa"].value == 7.2
    assert result.claims["student_cgpa"].supporting_doc_ids == ["D4"]


def test_equal_authority_conflict_flagged() -> None:
    processor = DocumentProcessor()
    resolver = PolicyResolver()
    docs = processor.process(
        [
            DocumentInput(id="D3", content="Student CGPA is 7.2.", document_type="record", status="final", authority="official"),
            DocumentInput(id="D4", content="Student CGPA is 6.5.", document_type="record", status="final", authority="official"),
        ]
    )

    result = resolver.resolve(docs)

    assert result.claims["student_cgpa"].has_conflict is True
    assert result.claims["student_cgpa"].value is None
    assert set(result.claims["student_cgpa"].conflict_doc_ids) == {"D3", "D4"}


def test_student_message_cannot_supersede_official_policy() -> None:
    processor = DocumentProcessor()
    resolver = PolicyResolver()
    docs = processor.process(
        [
            DocumentInput(id="D1", content="Nexa requires CGPA >= 7.0.", document_type="policy", status="final", authority="official"),
            DocumentInput(
                id="D2",
                content="The policy requires only 6.0.",
                document_type="message",
                status="final",
                authority="student",
                supersedes="D1",
            ),
        ]
    )

    result = resolver.resolve(docs, question_target="nexa")

    assert "D1" not in result.superseded_ids
    assert result.claims["min_cgpa"].value == 7.0
    assert result.claims["min_cgpa"].supporting_doc_ids == ["D1"]
