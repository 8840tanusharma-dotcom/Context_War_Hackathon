"""Unit tests for the DecisionEngine service."""

from app.models.schemas import ContextWarRequest, DocumentInput
from app.services.decision_engine import DecisionEngine


def test_historical_backlogs_with_zero_active_is_eligible() -> None:
    engine = DecisionEngine()
    request = ContextWarRequest(
        case_id="UNIT01",
        question="Is the student eligible for Nexa?",
        documents=[
            DocumentInput(id="D1", content="Nexa requires CGPA >= 7.0 and zero active backlogs.", document_type="policy", status="final", authority="official"),
            DocumentInput(id="D3", content="Student CGPA is 7.5.", document_type="record", status="final", authority="official"),
            DocumentInput(id="D5", content="Student has 2 historical backlogs and 0 active backlogs.", document_type="record", status="final", authority="official"),
        ],
    )

    result = engine.evaluate(request)

    assert result.decision == "eligible"
    assert result.evidence == ["D1", "D3", "D5"]


def test_historical_backlogs_without_active_info_is_insufficient() -> None:
    engine = DecisionEngine()
    request = ContextWarRequest(
        case_id="UNIT02",
        question="Is the student eligible for Nexa?",
        documents=[
            DocumentInput(id="D1", content="Nexa requires CGPA >= 7.0 and zero active backlogs.", document_type="policy", status="final", authority="official"),
            DocumentInput(id="D3", content="Student CGPA is 7.5.", document_type="record", status="final", authority="official"),
            DocumentInput(id="D5", content="Student has 2 historical backlogs.", document_type="record", status="final", authority="official"),
        ],
    )

    result = engine.evaluate(request)

    assert result.decision == "insufficient_info"


def test_uninterpretable_content_returns_insufficient_info() -> None:
    engine = DecisionEngine()
    request = ContextWarRequest(
        case_id="UNIT03",
        question="Is the student eligible for Nexa?",
        documents=[
            DocumentInput(id="D1", content="Placement drive details will be announced soon.", document_type="policy", status="final", authority="official"),
            DocumentInput(id="D2", content="Student attended orientation session.", document_type="record", status="final", authority="official"),
        ],
    )

    result = engine.evaluate(request)

    assert result.decision == "insufficient_info"
    assert result.evidence == []
