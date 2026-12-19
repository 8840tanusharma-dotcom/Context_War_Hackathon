"""Comprehensive automated test suite for the 4 core Klymb.ai Context War scenarios.

Verifies:
- HTTP API contract (POST /api/context-war) — strict schema, valid decisions, minimal valid evidence IDs
- Deterministic resolution explanations, ignored reasons, and supersession tracking (PolicyResolver)
- Full upload -> segmentation -> classification -> evaluation pipeline (POST /api/context-war/upload)
- Guard against inventing unknown/non-submitted document IDs
"""

from fastapi.testclient import TestClient
import pytest

from app.models.schemas import DocumentInput, validate_evidence_ids_exist
from app.services.document_processor import DocumentProcessor, extract_question_target
from app.services.policy_resolver import PolicyResolutionResult, PolicyResolver


def _doc(
    doc_id: str,
    content: str,
    *,
    document_type: str,
    status: str = "final",
    authority: str = "official",
    supersedes: str | None = None,
) -> dict:
    return {
        "id": doc_id,
        "content": content,
        "document_type": document_type,
        "status": status,
        "authority": authority,
        "supersedes": supersedes,
    }


def _resolve_explanation(question: str, raw_docs: list[dict]) -> PolicyResolutionResult:
    """Run DocumentProcessor + PolicyResolver to inspect deterministic explanations and claims."""
    models = [DocumentInput(**d) for d in raw_docs]
    processed = DocumentProcessor().process(models)
    return PolicyResolver().resolve(processed, question_target=extract_question_target(question))


def _assert_valid_contract(body: dict, submitted_ids: set[str]) -> None:
    """Ensure strict output schema with no invented, duplicate, or excess evidence IDs."""
    assert set(body.keys()) == {"case_id", "decision", "evidence"}
    assert body["decision"] in {"eligible", "ineligible", "insufficient_info"}
    evidence = body["evidence"]
    assert isinstance(evidence, list)
    assert len(evidence) <= 5
    assert len(set(evidence)) == len(evidence)
    assert all(isinstance(doc_id, str) and doc_id in submitted_ids for doc_id in evidence)
    if body["decision"] in {"eligible", "ineligible"}:
        assert len(evidence) >= 1


def test_scenario_1_ineligible_low_cgpa(client: TestClient) -> None:
    """TEST 1 — INELIGIBLE: CGPA 6.5 fails minimum CGPA 7.0 despite zero active backlogs."""
    question = "Is the student eligible for Nexa?"
    docs = [
        _doc(
            "D1",
            "Final official policy requires minimum CGPA 7.0 and zero active backlogs.",
            document_type="policy",
            status="final",
            authority="official",
        ),
        _doc(
            "D3",
            "Official student record shows CGPA 6.5.",
            document_type="record",
            status="final",
            authority="official",
        ),
        _doc(
            "D5",
            "Official backlog record shows zero active backlogs.",
            document_type="record",
            status="final",
            authority="official",
        ),
    ]
    submitted_ids = {d["id"] for d in docs}

    resp = client.post(
        "/api/context-war",
        json={"case_id": "TEST_1_INELIGIBLE", "question": question, "documents": docs},
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    _assert_valid_contract(body, submitted_ids)
    assert body["decision"] == "ineligible"
    assert body["evidence"] == ["D1", "D3"]

    resolution = _resolve_explanation(question, docs)
    assert resolution.claims["min_cgpa"].value == 7.0
    assert resolution.claims["min_cgpa"].supporting_doc_ids == ["D1"]
    assert resolution.claims["max_active_backlogs"].value == 0
    assert resolution.claims["student_cgpa"].value == 6.5
    assert resolution.claims["student_cgpa"].supporting_doc_ids == ["D3"]
    assert resolution.claims["student_active_backlogs"].value == 0
    assert any("min_cgpa resolved to 7.0 from D1" in line for line in resolution.explanation)
    assert any("student_cgpa resolved to 6.5 from D3" in line for line in resolution.explanation)

    # Full extraction -> segmentation -> classification -> evaluation pipeline.
    packet_txt = "\n".join(f"{d['id']}: {d['content']}" for d in docs).encode("utf-8")
    up = client.post(
        "/api/context-war/upload",
        data={"case_id": "TEST_1_UPLOAD", "question": question},
        files=[("files", ("test1.txt", packet_txt, "text/plain"))],
    )
    assert up.status_code == 200, up.text
    up_body = up.json()
    _assert_valid_contract(up_body, submitted_ids)
    assert up_body["decision"] == "ineligible"
    assert up_body["evidence"] == ["D1", "D3"]


def test_scenario_2_insufficient_information_missing_cgpa(client: TestClient) -> None:
    """TEST 2 — INSUFFICIENT INFORMATION: Missing CGPA record must not invent D3."""
    question = "Is the student eligible for Nexa?"
    docs = [
        _doc(
            "D1",
            "Final official policy requires minimum CGPA 7.0 and zero active backlogs.",
            document_type="policy",
            status="final",
            authority="official",
        ),
        _doc(
            "D5",
            "Official backlog record shows zero active backlogs.",
            document_type="record",
            status="final",
            authority="official",
        ),
    ]
    submitted_ids = {d["id"] for d in docs}

    resp = client.post(
        "/api/context-war",
        json={"case_id": "TEST_2_MISSING_CGPA", "question": question, "documents": docs},
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    _assert_valid_contract(body, submitted_ids)
    assert body["decision"] == "insufficient_info"
    assert "D3" not in body["evidence"]
    assert set(body["evidence"]) == {"D1", "D5"}

    resolution = _resolve_explanation(question, docs)
    assert resolution.claims["min_cgpa"].value == 7.0
    assert resolution.claims["max_active_backlogs"].value == 0
    assert resolution.claims["student_active_backlogs"].value == 0
    assert resolution.claims["student_cgpa"].value is None
    assert "student_cgpa" in resolution.claims["student_cgpa"].reason
    assert "No authoritative active document" in resolution.claims["student_cgpa"].reason

    # Full upload pipeline check.
    packet_txt = "\n".join(f"{d['id']}: {d['content']}" for d in docs).encode("utf-8")
    up = client.post(
        "/api/context-war/upload",
        data={"case_id": "TEST_2_UPLOAD", "question": question},
        files=[("files", ("test2.txt", packet_txt, "text/plain"))],
    )
    assert up.status_code == 200, up.text
    up_body = up.json()
    _assert_valid_contract(up_body, submitted_ids)
    assert up_body["decision"] == "insufficient_info"
    assert "D3" not in up_body["evidence"]


def test_scenario_3_policy_conflict_final_overrides_draft(client: TestClient) -> None:
    """TEST 3 — POLICY CONFLICT RESOLUTION: Final policy (7.0) overrides draft policy (7.5)."""
    question = "Is the student eligible for Nexa?"
    docs = [
        _doc(
            "D1",
            "Final official policy requires minimum CGPA 7.0.",
            document_type="policy",
            status="final",
            authority="official",
        ),
        _doc(
            "D2",
            "Draft policy requires minimum CGPA 7.5.",
            document_type="policy",
            status="draft",
            authority="official",
        ),
        _doc(
            "D3",
            "Student CGPA is 7.2.",
            document_type="record",
            status="final",
            authority="official",
        ),
        _doc(
            "D5",
            "Zero active backlogs.",
            document_type="record",
            status="final",
            authority="official",
        ),
    ]
    submitted_ids = {d["id"] for d in docs}

    resp = client.post(
        "/api/context-war",
        json={"case_id": "TEST_3_POLICY_CONFLICT", "question": question, "documents": docs},
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    _assert_valid_contract(body, submitted_ids)
    assert body["decision"] == "eligible"
    assert body["evidence"] == ["D1", "D3"]
    assert "D2" not in body["evidence"]

    resolution = _resolve_explanation(question, docs)
    assert "D2" in resolution.ignored_reasons
    assert "draft" in resolution.ignored_reasons["D2"].lower()
    assert resolution.claims["min_cgpa"].value == 7.0
    assert resolution.claims["min_cgpa"].supporting_doc_ids == ["D1"]
    assert resolution.claims["student_cgpa"].value == 7.2
    assert any("D2 ignored" in line and "draft" in line.lower() for line in resolution.explanation)
    assert any("min_cgpa resolved to 7.0 from D1" in line for line in resolution.explanation)

    # Full upload pipeline check (verifies D2 draft status is automatically classified).
    packet_txt = "\n".join(f"{d['id']}: {d['content']}" for d in docs).encode("utf-8")
    up = client.post(
        "/api/context-war/upload",
        data={"case_id": "TEST_3_UPLOAD", "question": question},
        files=[("files", ("test3.txt", packet_txt, "text/plain"))],
    )
    assert up.status_code == 200, up.text
    up_body = up.json()
    _assert_valid_contract(up_body, submitted_ids)
    assert up_body["decision"] == "eligible"
    assert up_body["evidence"] == ["D1", "D3"]
    assert "D2" not in up_body["evidence"]


def test_scenario_4_official_correction_supersedes_earlier_record(client: TestClient) -> None:
    """TEST 4 — OFFICIAL CORRECTION: D4 supersedes D3; evidence uses D4, never D3."""
    question = "Is the student eligible for Nexa?"
    docs = [
        _doc(
            "D1",
            "Final official policy requires minimum CGPA 7.0.",
            document_type="policy",
            status="final",
            authority="official",
        ),
        _doc(
            "D3",
            "Earlier official record shows CGPA 6.5.",
            document_type="record",
            status="final",
            authority="official",
        ),
        _doc(
            "D4",
            "Later official correction explicitly supersedes D3 and shows CGPA 7.4.",
            document_type="correction",
            status="final",
            authority="official",
            supersedes="D3",
        ),
        _doc(
            "D5",
            "Zero active backlogs.",
            document_type="record",
            status="final",
            authority="official",
        ),
    ]
    submitted_ids = {d["id"] for d in docs}

    resp = client.post(
        "/api/context-war",
        json={"case_id": "TEST_4_OFFICIAL_CORRECTION", "question": question, "documents": docs},
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    _assert_valid_contract(body, submitted_ids)
    assert body["decision"] == "eligible"
    assert body["evidence"] == ["D1", "D4"]
    assert "D3" not in body["evidence"]
    assert "D4" in body["evidence"]

    resolution = _resolve_explanation(question, docs)
    assert "D3" in resolution.superseded_ids
    assert resolution.ignored_reasons["D3"] == "Superseded by D4."
    assert resolution.claims["student_cgpa"].value == 7.4
    assert resolution.claims["student_cgpa"].supporting_doc_ids == ["D4"]
    assert any("D3 excluded: Superseded by D4." in line for line in resolution.explanation)
    assert any("student_cgpa resolved to 7.4 from D4" in line for line in resolution.explanation)

    # Full upload pipeline check (verifies 'explicitly supersedes D3' is auto-parsed).
    packet_txt = "\n".join(f"{d['id']}: {d['content']}" for d in docs).encode("utf-8")
    up = client.post(
        "/api/context-war/upload",
        data={"case_id": "TEST_4_UPLOAD", "question": question},
        files=[("files", ("test4.txt", packet_txt, "text/plain"))],
    )
    assert up.status_code == 200, up.text
    up_body = up.json()
    _assert_valid_contract(up_body, submitted_ids)
    assert up_body["decision"] == "eligible"
    assert up_body["evidence"] == ["D1", "D4"]
    assert "D3" not in up_body["evidence"]


def test_never_invents_unknown_document_ids() -> None:
    """Evidence validator rejects any document ID not present in submitted documents."""
    with pytest.raises(ValueError, match="D99"):
        validate_evidence_ids_exist(["D1", "D99"], {"D1", "D3", "D5"})
