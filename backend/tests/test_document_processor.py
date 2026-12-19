"""Unit tests for the DocumentProcessor service."""

from app.models.schemas import DocumentInput
from app.services.document_processor import DocumentProcessor, extract_question_target


def test_extracts_policy_cgpa_and_zero_active_backlogs() -> None:
    processor = DocumentProcessor()
    doc = DocumentInput(
        id="D1",
        content="Nexa requires CGPA >= 7.0 and zero active backlogs.",
        document_type="policy",
        status="final",
        authority="official",
    )

    processed = processor.process_document(doc)

    assert processed.claims.min_cgpa == 7.0
    assert processed.claims.max_active_backlogs == 0
    assert processed.claims.target_company == "nexa"
    assert processed.claims.is_ambiguous is False


def test_extracts_correction_from_old_to_new_cgpa() -> None:
    processor = DocumentProcessor()
    doc = DocumentInput(
        id="D4",
        content="An official correction changes the student's CGPA from 6.5 to 7.2.",
        document_type="correction",
        status="final",
        authority="official",
    )

    processed = processor.process_document(doc)

    assert processed.claims.student_cgpa == 7.2
    assert processed.claims.min_cgpa is None
    assert processed.claims.is_ambiguous is False


def test_does_not_confuse_historical_backlogs_with_active_backlogs() -> None:
    processor = DocumentProcessor()

    doc_hist_only = DocumentInput(
        id="D10",
        content="Student has 2 historical backlogs.",
        document_type="record",
        status="final",
        authority="official",
    )
    processed_only_hist = processor.process_document(doc_hist_only)
    assert processed_only_hist.claims.student_historical_backlogs == 2
    assert processed_only_hist.claims.student_active_backlogs is None

    doc_hist_and_active = DocumentInput(
        id="D11",
        content="Student has 2 historical backlogs and 0 active backlogs.",
        document_type="record",
        status="final",
        authority="official",
    )
    processed_both = processor.process_document(doc_hist_and_active)
    assert processed_both.claims.student_historical_backlogs == 2
    assert processed_both.claims.student_active_backlogs == 0


def test_unparseable_or_ambiguous_document_flagged() -> None:
    processor = DocumentProcessor()
    doc = DocumentInput(
        id="D9",
        content="Student CGPA is 7.2 and also CGPA is 6.4.",
        document_type="record",
        status="final",
        authority="official",
    )

    processed = processor.process_document(doc)

    assert processed.claims.student_cgpa is None
    assert processed.claims.is_ambiguous is True


def test_extract_question_target() -> None:
    assert extract_question_target("Is the student eligible for Nexa?") == "nexa"
    assert extract_question_target("Is the student eligible?") is None
