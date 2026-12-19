"""Regression tests for Stage 2 segmentation, Stage 3 classification, and end-to-end evidence mapping."""

from io import BytesIO
import json

from fastapi.testclient import TestClient
from PIL import Image, ImageDraw, ImageFont
import pymupdf
import pytest

from app.services.document_classifier import DocumentClassifier
from app.services.document_segmenter import DocumentSegmenter
from app.services.ocr_service import get_ocr_status


def _build_same_page_scanned_pdf(lines: list[str], *, width: int = 1800, height: int = 1300) -> bytes:
    """Render all lines onto a SINGLE scanned image-only PDF page (zero text layer)."""
    img = Image.new("RGB", (width, height), color=(255, 255, 255))
    draw = ImageDraw.Draw(img)
    try:
        font = ImageFont.truetype(r"C:\Windows\Fonts\arial.ttf", 38)
    except OSError:
        font = ImageFont.load_default(size=32)

    y = 90
    for line in lines:
        draw.text((70, y), line, fill=(0, 0, 0), font=font)
        y += 74

    img_buf = BytesIO()
    img.save(img_buf, format="PNG")

    doc = pymupdf.open()
    try:
        page = doc.new_page(width=612, height=442)
        page.insert_image(page.rect, stream=img_buf.getvalue())
        return doc.tobytes(garbage=4, deflate=True)
    finally:
        doc.close()


def test_segmenter_preserves_explicit_ids_on_same_page() -> None:
    """Segmenter splits D1, D3, and D5 on the same page and preserves exact IDs."""
    raw = (
        "D1: Final official Nexa policy - minimum CGPA 7.0 and maximum active backlogs 0.\n"
        "D3: Official student record - Asha Verma, CGPA 7.8.\n"
        "D5: Official backlog record - Asha Verma, active backlogs 0."
    )
    segments = DocumentSegmenter().segment(raw)
    assert [s.explicit_id for s in segments] == ["D1", "D3", "D5"]
    assert "Nexa policy" in segments[0].content
    assert "CGPA 7.8" in segments[1].content
    assert "active backlogs 0" in segments[2].content


def test_segmenter_handles_variants_and_does_not_split_inline_references() -> None:
    """Supports bracket/header labels and never splits on 'supersedes D1' or 'see D3'."""
    raw = (
        "[D1] Final Policy\n"
        "Nexa requires minimum CGPA 7.0 and maximum active backlogs 0.\n\n"
        "D3 (Student Record): Official student record for Asha Verma, CGPA 6.5.\n"
        "D4: Official correction supersedes D3 and updates CGPA from 6.5 to 7.8. Also see D1.\n"
        "D5 - Official backlog record: Asha Verma, active backlogs 0."
    )
    segments = DocumentSegmenter().segment(raw)
    assert [s.explicit_id for s in segments] == ["D1", "D3", "D4", "D5"]
    assert "supersedes D3" in segments[2].content
    assert "see D1" in segments[2].content


def test_segmenter_handles_collapsed_single_line_ocr() -> None:
    """Recovers separate records even if OCR collapses them onto one line."""
    raw = (
        "D1: Final official Nexa policy - minimum CGPA 7.0 and maximum active backlogs 0. "
        "D3: Official student record - Asha Verma, CGPA 7.8. "
        "D5: Official backlog record - Asha Verma, active backlogs 0."
    )
    segments = DocumentSegmenter().segment(raw)
    assert [s.explicit_id for s in segments] == ["D1", "D3", "D5"]


def test_classifier_distinguishes_policy_cgpa_and_backlog_records() -> None:
    """Classifier distinguishes D1 (final policy), D3 (CGPA record), and D5 (backlog record)."""
    clf = DocumentClassifier()

    c1 = clf.classify("Final official Nexa policy — minimum CGPA 7.0 and maximum active backlogs 0.")
    assert c1.document_type == "policy"
    assert c1.status == "final"
    assert c1.authority == "official"
    assert c1.classification == "final_placement_policy"

    c3 = clf.classify("Official student record — Asha Verma, CGPA 7.8.")
    assert c3.document_type == "record"
    assert c3.status == "final"
    assert c3.authority == "official"
    assert c3.classification == "student_cgpa_record"

    c5 = clf.classify("Official backlog record — Asha Verma, active backlogs 0.")
    assert c5.document_type == "record"
    assert c5.status == "final"
    assert c5.authority == "official"
    assert c5.classification == "active_backlog_record"


def test_classifier_preserves_draft_student_message_and_correction_metadata() -> None:
    """Classifier marks draft policies, student messages, and official corrections accurately."""
    clf = DocumentClassifier()

    draft = clf.classify("Draft Nexa policy: minimum CGPA 8.0 and maximum active backlogs 0.")
    assert draft.document_type == "policy"
    assert draft.status == "draft"
    assert draft.classification == "draft_placement_policy"

    msg = clf.classify("Student message: I think the policy requires only 6.0 CGPA.")
    assert msg.document_type == "message"
    assert msg.authority == "student"
    assert msg.classification == "student_message"

    corr = clf.classify("Official correction supersedes D3: CGPA revised from 6.5 to 7.8.")
    assert corr.document_type == "correction"
    assert corr.authority == "official"
    assert corr.supersedes == "D3"
    assert corr.classification == "official_correction"

    # Explicit caller overrides must always win over text cues.
    overridden = clf.classify(
        "Student message: authority: official\nMy CGPA is 9.0.",
        document_type_override="record",
        status_override="final",
        authority_override="student",
    )
    assert overridden.document_type == "record"
    assert overridden.status == "final"
    assert overridden.authority == "student"


def test_scanned_same_page_pdf_d1_d3_d5_end_to_end_eligible(client: TestClient) -> None:
    """Exact Asha Verma scanned packet on ONE page extracts D1, D3, D5 and evaluates eligible."""
    status = get_ocr_status()
    if not status["available"]:
        pytest.skip(f"Tesseract OCR unavailable: {status['missing']}")

    scanned_pdf = _build_same_page_scanned_pdf([
        "D1: Final official Nexa policy - minimum CGPA 7.0",
        "and maximum active backlogs 0.",
        "",
        "D3: Official student record - Asha Verma, CGPA 7.8.",
        "",
        "D5: Official backlog record - Asha Verma, active backlogs 0.",
    ])

    # Stage 1-3: Extract + segment + classify endpoint.
    extract_resp = client.post(
        "/api/documents/extract",
        files=[("files", ("asha_nexa_scanned.pdf", scanned_pdf, "application/pdf"))],
    )
    assert extract_resp.status_code == 200, extract_resp.text
    docs = extract_resp.json()["documents"]
    assert [d["id"] for d in docs] == ["D1", "D3", "D5"]
    assert all(d["ocr_used"] is True for d in docs)
    assert all(d["extraction_method"] == "ocr" for d in docs)

    assert docs[0]["classification"] == "final_placement_policy"
    assert docs[1]["classification"] == "student_cgpa_record"
    assert docs[2]["classification"] == "active_backlog_record"

    # Stage 4: Pass all segmented & classified documents to /api/context-war.
    eval_resp = client.post(
        "/api/context-war",
        json={
            "case_id": "CASE_ASHA_001",
            "question": "Is the student eligible for Nexa?",
            "documents": [
                {
                    "id": d["id"],
                    "content": d["content"],
                    "document_type": d["document_type"],
                    "status": d["status"],
                    "authority": d["authority"],
                    "supersedes": d["supersedes"],
                }
                for d in docs
            ],
        },
    )
    assert eval_resp.status_code == 200, eval_resp.text
    assert eval_resp.json() == {
        "case_id": "CASE_ASHA_001",
        "decision": "eligible",
        "evidence": ["D1", "D3", "D5"],
    }

    # Direct single-call upload endpoint must produce the exact same decision.
    upload_resp = client.post(
        "/api/context-war/upload",
        data={
            "case_id": "CASE_ASHA_UPLOAD",
            "question": "Is the student eligible for Nexa?",
        },
        files=[("files", ("asha_nexa_scanned.pdf", scanned_pdf, "application/pdf"))],
    )
    assert upload_resp.status_code == 200, upload_resp.text
    assert upload_resp.json() == {
        "case_id": "CASE_ASHA_UPLOAD",
        "decision": "eligible",
        "evidence": ["D1", "D3", "D5"],
    }


def test_scanned_pdf_missing_backlog_evidence_returns_insufficient_info(client: TestClient) -> None:
    """Missing D5 backlog record yields insufficient_info rather than inventing active backlogs."""
    status = get_ocr_status()
    if not status["available"]:
        pytest.skip(f"Tesseract OCR unavailable: {status['missing']}")

    scanned_pdf = _build_same_page_scanned_pdf([
        "D1: Final official Nexa policy - minimum CGPA 7.0",
        "and maximum active backlogs 0.",
        "",
        "D3: Official student record - Asha Verma, CGPA 7.8.",
    ])

    resp = client.post(
        "/api/context-war/upload",
        data={
            "case_id": "CASE_MISSING_D5",
            "question": "Is the student eligible for Nexa?",
        },
        files=[("files", ("missing_backlog.pdf", scanned_pdf, "application/pdf"))],
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["decision"] == "insufficient_info"
    assert set(body["evidence"]) == {"D1", "D3"}


def test_scanned_pdf_conflicting_official_cgpa_returns_insufficient_info(client: TestClient) -> None:
    """Equal-authority conflicting student CGPA records return insufficient_info."""
    status = get_ocr_status()
    if not status["available"]:
        pytest.skip(f"Tesseract OCR unavailable: {status['missing']}")

    scanned_pdf = _build_same_page_scanned_pdf([
        "D1: Final official Nexa policy - minimum CGPA 7.0",
        "and maximum active backlogs 0.",
        "",
        "D3: Official student record - Asha Verma, CGPA 7.8.",
        "D5: Official backlog record - Asha Verma, active backlogs 0.",
        "D6: Official student record - Asha Verma, CGPA 7.2.",
    ])

    resp = client.post(
        "/api/context-war/upload",
        data={
            "case_id": "CASE_CONFLICT_CGPA",
            "question": "Is the student eligible for Nexa?",
        },
        files=[("files", ("conflicting_cgpa.pdf", scanned_pdf, "application/pdf"))],
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["decision"] == "insufficient_info"
    assert "D3" in body["evidence"]
    assert "D6" in body["evidence"]


def test_scanned_pdf_preserves_authority_recency_and_ignores_draft_and_student_message(
    client: TestClient,
) -> None:
    """Draft policy and student message are ignored; official correction supersedes earlier record."""
    status = get_ocr_status()
    if not status["available"]:
        pytest.skip(f"Tesseract OCR unavailable: {status['missing']}")

    scanned_pdf = _build_same_page_scanned_pdf([
        "D1: Final official Nexa policy - minimum CGPA 7.0",
        "and maximum active backlogs 0.",
        "D2: Draft Nexa policy - minimum CGPA 8.5 and maximum active backlogs 0.",
        "D3: Official student record - Asha Verma, CGPA 6.5.",
        "D4: Official correction supersedes D3 - Asha Verma CGPA from 6.5 to 7.8.",
        "D5: Official backlog record - Asha Verma, active backlogs 0.",
        "D6: Student message - I think the policy requires only 5.0 CGPA.",
    ])

    extract_resp = client.post(
        "/api/documents/extract",
        files=[("files", ("full_conflict_packet.pdf", scanned_pdf, "application/pdf"))],
    )
    assert extract_resp.status_code == 200, extract_resp.text
    docs = extract_resp.json()["documents"]
    assert [d["id"] for d in docs] == ["D1", "D2", "D3", "D4", "D5", "D6"]

    by_id = {d["id"]: d for d in docs}
    assert by_id["D2"]["status"] == "draft"
    assert by_id["D4"]["document_type"] == "correction"
    assert by_id["D4"]["supersedes"] == "D3"
    assert by_id["D6"]["authority"] == "student"

    upload_resp = client.post(
        "/api/context-war/upload",
        data={
            "case_id": "CASE_AUTH_RECENCY",
            "question": "Is the student eligible for Nexa?",
        },
        files=[("files", ("full_conflict_packet.pdf", scanned_pdf, "application/pdf"))],
    )
    assert upload_resp.status_code == 200, upload_resp.text
    assert upload_resp.json() == {
        "case_id": "CASE_AUTH_RECENCY",
        "decision": "eligible",
        "evidence": ["D1", "D4", "D5"],
    }
