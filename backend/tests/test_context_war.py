"""Integration tests for POST /api/context-war including all 10 core scenarios and validation."""

from fastapi.testclient import TestClient


def _make_doc(
    doc_id: str,
    content: str,
    document_type: str = "policy",
    status: str = "final",
    authority: str = "official",
    supersedes: str | None = None,
) -> dict:
    """Construct a valid document payload dict for tests."""
    return {
        "id": doc_id,
        "content": content,
        "document_type": document_type,
        "status": status,
        "authority": authority,
        "supersedes": supersedes,
    }


def _assert_strict_response_contract(body: dict, submitted_ids: set[str]) -> None:
    """Verify strict response schema: exact keys, valid decision, distinct valid <=5 evidence IDs."""
    assert set(body.keys()) == {"case_id", "decision", "evidence"}
    assert body["decision"] in {"eligible", "ineligible", "insufficient_info"}
    evidence = body["evidence"]
    assert isinstance(evidence, list)
    assert len(evidence) <= 5
    assert len(set(evidence)) == len(evidence)
    assert all(doc_id in submitted_ids for doc_id in evidence)
    if body["decision"] in {"eligible", "ineligible"}:
        assert len(evidence) >= 1


# ---------------------------------------------------------------------------
# Required Decision & Evidence Scenarios (TEST 1 - TEST 10)
# ---------------------------------------------------------------------------


def test_01_original_nexa_demo(client: TestClient) -> None:
    """TEST 1: Original Nexa demo returns eligible with exact evidence ['D1', 'D3', 'D5']."""
    payload = {
        "case_id": "CASE001",
        "question": "Is the student eligible for Nexa?",
        "documents": [
            _make_doc("D1", "Nexa requires CGPA >= 7.0 and zero active backlogs.", "policy", "final", "official"),
            _make_doc("D2", "Nexa requires CGPA >= 7.5.", "policy", "draft", "official"),
            _make_doc("D3", "Student CGPA is 7.2.", "record", "final", "official"),
            _make_doc("D5", "Student has zero active backlogs.", "record", "final", "official"),
        ],
    }

    response = client.post("/api/context-war", json=payload)

    assert response.status_code == 200
    body = response.json()
    _assert_strict_response_contract(body, {"D1", "D2", "D3", "D5"})
    assert body == {
        "case_id": "CASE001",
        "decision": "eligible",
        "evidence": ["D1", "D3", "D5"],
    }


def test_02_cgpa_below_threshold(client: TestClient) -> None:
    """TEST 2: CGPA below threshold returns ineligible with minimal disqualifying evidence."""
    payload = {
        "case_id": "CASE002",
        "question": "Is the student eligible for Nexa?",
        "documents": [
            _make_doc("D1", "Nexa requires CGPA >= 7.0 and zero active backlogs.", "policy", "final", "official"),
            _make_doc("D3", "Student CGPA is 6.5.", "record", "final", "official"),
            _make_doc("D5", "Student has zero active backlogs.", "record", "final", "official"),
        ],
    }

    response = client.post("/api/context-war", json=payload)

    assert response.status_code == 200
    body = response.json()
    _assert_strict_response_contract(body, {"D1", "D3", "D5"})
    assert body["decision"] == "ineligible"
    assert body["evidence"] == ["D1", "D3"]


def test_03_one_active_backlog(client: TestClient) -> None:
    """TEST 3: One active backlog returns ineligible with policy and backlog record."""
    payload = {
        "case_id": "CASE003",
        "question": "Is the student eligible for Nexa?",
        "documents": [
            _make_doc("D1", "Nexa requires CGPA >= 7.0 and zero active backlogs.", "policy", "final", "official"),
            _make_doc("D3", "Student CGPA is 7.2.", "record", "final", "official"),
            _make_doc("D5", "Student has 1 active backlog.", "record", "final", "official"),
        ],
    }

    response = client.post("/api/context-war", json=payload)

    assert response.status_code == 200
    body = response.json()
    _assert_strict_response_contract(body, {"D1", "D3", "D5"})
    assert body["decision"] == "ineligible"
    assert body["evidence"] == ["D1", "D5"]


def test_04_missing_cgpa(client: TestClient) -> None:
    """TEST 4: Missing CGPA returns insufficient_info unless another proven disqualifier exists."""
    # Case A: Missing CGPA with zero active backlogs -> insufficient_info
    payload_missing = {
        "case_id": "CASE004A",
        "question": "Is the student eligible for Nexa?",
        "documents": [
            _make_doc("D1", "Nexa requires CGPA >= 7.0 and zero active backlogs.", "policy", "final", "official"),
            _make_doc("D5", "Student has zero active backlogs.", "record", "final", "official"),
        ],
    }
    resp_a = client.post("/api/context-war", json=payload_missing)
    assert resp_a.status_code == 200
    body_a = resp_a.json()
    _assert_strict_response_contract(body_a, {"D1", "D5"})
    assert body_a["decision"] == "insufficient_info"

    # Case B: Missing CGPA, but 1 active backlog is a proven disqualifier -> ineligible
    payload_disqualified = {
        "case_id": "CASE004B",
        "question": "Is the student eligible for Nexa?",
        "documents": [
            _make_doc("D1", "Nexa requires CGPA >= 7.0 and zero active backlogs.", "policy", "final", "official"),
            _make_doc("D5", "Student has 1 active backlog.", "record", "final", "official"),
        ],
    }
    resp_b = client.post("/api/context-war", json=payload_disqualified)
    assert resp_b.status_code == 200
    body_b = resp_b.json()
    _assert_strict_response_contract(body_b, {"D1", "D5"})
    assert body_b["decision"] == "ineligible"
    assert body_b["evidence"] == ["D1", "D5"]


def test_05_missing_backlog_information(client: TestClient) -> None:
    """TEST 5: Missing active backlog information returns insufficient_info."""
    payload = {
        "case_id": "CASE005",
        "question": "Is the student eligible for Nexa?",
        "documents": [
            _make_doc("D1", "Nexa requires CGPA >= 7.0 and zero active backlogs.", "policy", "final", "official"),
            _make_doc("D3", "Student CGPA is 7.2.", "record", "final", "official"),
        ],
    }

    response = client.post("/api/context-war", json=payload)

    assert response.status_code == 200
    body = response.json()
    _assert_strict_response_contract(body, {"D1", "D3"})
    assert body["decision"] == "insufficient_info"


def test_06_official_correction(client: TestClient) -> None:
    """TEST 6: An official correction changing CGPA from 6.5 to 7.2 overrides earlier record."""
    payload = {
        "case_id": "CASE006",
        "question": "Is the student eligible for Nexa?",
        "documents": [
            _make_doc("D1", "Nexa requires CGPA >= 7.0 and zero active backlogs.", "policy", "final", "official"),
            _make_doc("D3", "Student CGPA is 6.5.", "record", "final", "official"),
            _make_doc(
                "D4",
                "An official correction changes the student's CGPA from 6.5 to 7.2.",
                "correction",
                "final",
                "official",
                supersedes="D3",
            ),
            _make_doc("D5", "Student has zero active backlogs.", "record", "final", "official"),
        ],
    }

    response = client.post("/api/context-war", json=payload)

    assert response.status_code == 200
    body = response.json()
    _assert_strict_response_contract(body, {"D1", "D3", "D4", "D5"})
    assert body["decision"] == "eligible"
    assert body["evidence"] == ["D1", "D4", "D5"]
    assert "D3" not in body["evidence"]


def test_07_misleading_student_message(client: TestClient) -> None:
    """TEST 7: Misleading student message claiming 6.0 threshold must not override official policy 7.0."""
    payload = {
        "case_id": "CASE007",
        "question": "Is the student eligible for Nexa?",
        "documents": [
            _make_doc("D1", "Nexa requires CGPA >= 7.0 and zero active backlogs.", "policy", "final", "official"),
            _make_doc("D2", "The policy requires only 6.0 CGPA.", "message", "final", "student"),
            _make_doc("D3", "Student CGPA is 6.8.", "record", "final", "official"),
            _make_doc("D5", "Student has zero active backlogs.", "record", "final", "official"),
        ],
    }

    response = client.post("/api/context-war", json=payload)

    assert response.status_code == 200
    body = response.json()
    _assert_strict_response_contract(body, {"D1", "D2", "D3", "D5"})
    assert body["decision"] == "ineligible"
    assert body["evidence"] == ["D1", "D3"]
    assert "D2" not in body["evidence"]


def test_08_equal_authority_conflict(client: TestClient) -> None:
    """TEST 8: Two equally authoritative contradicting active records return insufficient_info."""
    payload = {
        "case_id": "CASE008",
        "question": "Is the student eligible for Nexa?",
        "documents": [
            _make_doc("D1", "Nexa requires CGPA >= 7.0 and zero active backlogs.", "policy", "final", "official"),
            _make_doc("D3", "Student CGPA is 7.2.", "record", "final", "official"),
            _make_doc("D4", "Student CGPA is 6.5.", "record", "final", "official"),
            _make_doc("D5", "Student has zero active backlogs.", "record", "final", "official"),
        ],
    }

    response = client.post("/api/context-war", json=payload)

    assert response.status_code == 200
    body = response.json()
    _assert_strict_response_contract(body, {"D1", "D3", "D4", "D5"})
    assert body["decision"] == "insufficient_info"


def test_09_single_fact_reversal(client: TestClient) -> None:
    """TEST 9: Changing student CGPA from 7.2 to 6.8 flips eligible to ineligible."""
    base_docs = [
        _make_doc("D1", "Nexa requires CGPA >= 7.0 and zero active backlogs.", "policy", "final", "official"),
        _make_doc("D3", "Student CGPA is 7.2.", "record", "final", "official"),
        _make_doc("D5", "Student has zero active backlogs.", "record", "final", "official"),
    ]
    resp_eligible = client.post(
        "/api/context-war",
        json={"case_id": "CASE009A", "question": "Is the student eligible for Nexa?", "documents": base_docs},
    )
    assert resp_eligible.status_code == 200
    assert resp_eligible.json()["decision"] == "eligible"

    reversed_docs = [
        _make_doc("D1", "Nexa requires CGPA >= 7.0 and zero active backlogs.", "policy", "final", "official"),
        _make_doc("D3", "Student CGPA is 6.8.", "record", "final", "official"),
        _make_doc("D5", "Student has zero active backlogs.", "record", "final", "official"),
    ]
    resp_ineligible = client.post(
        "/api/context-war",
        json={"case_id": "CASE009B", "question": "Is the student eligible for Nexa?", "documents": reversed_docs},
    )
    assert resp_ineligible.status_code == 200
    assert resp_ineligible.json()["decision"] == "ineligible"


def test_10_five_document_limit(client: TestClient) -> None:
    """TEST 10: Evidence selector never returns more than 5 distinct valid document IDs."""
    # Submit 12 documents with conflicting authoritative records so insufficient_info has >5 candidates.
    docs = [
        _make_doc("D1", "Nexa requires CGPA >= 7.0 and zero active backlogs.", "policy", "final", "official"),
    ]
    for i in range(2, 13):
        cgpa = f"7.{i % 5}"
        docs.append(_make_doc(f"D{i}", f"Student CGPA is {cgpa}.", "record", "final", "official"))

    payload = {
        "case_id": "CASE010",
        "question": "Is the student eligible for Nexa?",
        "documents": docs,
    }

    response = client.post("/api/context-war", json=payload)

    assert response.status_code == 200
    body = response.json()
    _assert_strict_response_contract(body, {doc["id"] for doc in docs})
    assert body["decision"] == "insufficient_info"
    assert len(body["evidence"]) <= 5


# ---------------------------------------------------------------------------
# Input Validation & Error Handling Tests
# ---------------------------------------------------------------------------


def test_empty_case_id_rejected(client: TestClient) -> None:
    """Empty or whitespace-only case_id must fail validation with HTTP 422."""
    for bad_case_id in ("", "   "):
        payload = {
            "case_id": bad_case_id,
            "question": "Is the student eligible for Nexa?",
            "documents": [_make_doc("D1", "Nexa requires CGPA >= 7.0.")],
        }
        response = client.post("/api/context-war", json=payload)
        assert response.status_code == 422
        body = response.json()
        assert body["error"] == "Validation Error"
        assert any(err["field"] == "case_id" for err in body["detail"])


def test_empty_question_rejected(client: TestClient) -> None:
    """Empty or whitespace-only question must fail validation with HTTP 422."""
    for bad_question in ("", "   "):
        payload = {
            "case_id": "CASE_BAD_Q",
            "question": bad_question,
            "documents": [_make_doc("D1", "Nexa requires CGPA >= 7.0.")],
        }
        response = client.post("/api/context-war", json=payload)
        assert response.status_code == 422
        body = response.json()
        assert body["error"] == "Validation Error"
        assert any(err["field"] == "question" for err in body["detail"])


def test_more_than_30_documents_rejected(client: TestClient) -> None:
    """Submitting 31 documents must exceed the 30-document cap and return HTTP 422."""
    docs = [_make_doc(f"D{i}", f"Student CGPA is 7.{i % 9}.", "record") for i in range(1, 32)]
    payload = {
        "case_id": "CASE_MAX_DOCS",
        "question": "Is the student eligible for Nexa?",
        "documents": docs,
    }
    response = client.post("/api/context-war", json=payload)
    assert response.status_code == 422
    body = response.json()
    assert body["error"] == "Validation Error"
    assert any("30" in err["message"] for err in body["detail"])


def test_duplicate_document_ids_rejected(client: TestClient) -> None:
    """Duplicate document IDs in the same request must fail validation with HTTP 422."""
    payload = {
        "case_id": "CASE_DUP",
        "question": "Is the student eligible for Nexa?",
        "documents": [
            _make_doc("D1", "Nexa requires CGPA >= 7.0."),
            _make_doc("D1", "Duplicate document ID."),
        ],
    }
    response = client.post("/api/context-war", json=payload)
    assert response.status_code == 422
    body = response.json()
    assert body["error"] == "Validation Error"
    assert any("duplicate" in err["message"].lower() for err in body["detail"])


def test_empty_document_content_rejected(client: TestClient) -> None:
    """Empty or whitespace-only document content must fail validation with HTTP 422."""
    for bad_content in ("", "   "):
        payload = {
            "case_id": "CASE_EMPTY_CONTENT",
            "question": "Is the student eligible for Nexa?",
            "documents": [_make_doc("D1", bad_content)],
        }
        response = client.post("/api/context-war", json=payload)
        assert response.status_code == 422
        body = response.json()
        assert body["error"] == "Validation Error"
        assert any(err["field"] == "documents.0.content" for err in body["detail"])


def test_non_string_document_id_rejected(client: TestClient) -> None:
    """Document IDs must strictly be strings (integers are rejected)."""
    payload = {
        "case_id": "CASE_INT_ID",
        "question": "Is the student eligible for Nexa?",
        "documents": [_make_doc(101, "Nexa requires CGPA >= 7.0.")],  # type: ignore[arg-type]
    }
    response = client.post("/api/context-war", json=payload)
    assert response.status_code == 422
    body = response.json()
    assert body["error"] == "Validation Error"
    assert any(err["field"] == "documents.0.id" for err in body["detail"])
