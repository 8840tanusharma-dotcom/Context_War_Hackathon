# ProofIQ – Evidence & Decision Agent

**ProofIQ** is a deterministic verification and decision-support system built for the **Klymb.ai Context War** problem. It extracts text from uploaded PDF and TXT documents (with automatic OCR for scanned PDFs), separates and classifies multi-record packets, resolves authority/draft/supersession conflicts using **deterministic Python rules**, and returns a strict eligibility verdict supported only by real, cited document IDs.

> **Decision Engine Note:** ProofIQ does **not** use Gemini, LLMs, or generative AI for eligibility evaluation. All claim extraction, policy resolution, supersession handling, conflict detection, and evidence selection are implemented with deterministic Python rules and unit-tested logic.

---

## Problem Statement (Klymb.ai Context War)

In campus placement eligibility reviews, evidence often arrives across conflicting, incomplete, outdated, or multi-record documents—such as final policies alongside draft policies, earlier transcripts superseded by official corrections, or informal student messages contradicting official rules.

Naive text processing either hallucinates missing values, lets drafts or unofficial messages override official records, or returns bloated/invalid citations. **ProofIQ** solves this by enforcing:

- **Authority precedence:** Official/final records override drafts and unofficial/student messages.
- **Explicit supersession:** Official corrections explicitly superseding earlier records replace them cleanly.
- **Conflict safety:** Contradicting equal-authority active records return `insufficient_info` instead of guessing.
- **Strict evidence grounding:** Every returned evidence ID must exist in the submitted documents (1–5 distinct IDs for `eligible`/`ineligible`, 0–5 for `insufficient_info`).
- **Untrusted-input isolation:** Document text is parsed strictly as data—embedded instructions cannot alter rules or metadata.

---

## Key Features

- **Real PDF & TXT Upload Pipeline**
  - Supports digital PDFs (`pypdf`), legacy/UTF-8 TXT files, and structured JSON case payloads.
  - Validates file extension, MIME type, size (max 5 MB), PDF header signature, encryption, and page count (max 50 pages / max 30 documents per case).
- **Automatic Scanned PDF OCR (PyMuPDF + Tesseract)**
  - Attempts normal text extraction first; automatically falls back to high-resolution 300 DPI rendering via PyMuPDF and English OCR via `pytesseract` when text is empty, sparse/watermarked, or on hybrid digital + scanned PDFs.
  - Returns specific, actionable HTTP error codes (`400`, `413`, `415`, `422`, `503`, `504`) instead of generic extraction failures.
- **Separated 4-Stage Pipeline**
  1. **OCR / Text Extraction** (`ocr_service.py`, `file_extractor.py`)
  2. **Document Segmentation** (`document_segmenter.py`) — splits same-page and multi-page records while preserving explicit IDs (e.g., `D1`, `D3`, `D5`)
  3. **Document Classification** (`document_classifier.py`) — infers `document_type`, `status`, `authority`, `supersedes`, and granular classification labels
  4. **Deterministic Evaluation** (`document_processor.py`, `policy_resolver.py`, `evidence_selector.py`, `decision_engine.py`)
- **Minimal Evidence Selection**
  - Picks the smallest set of active, authoritative, non-superseded document IDs (max 5) proving the decision.
- **Interactive Dark Dashboard UI (React + Vite)**
  - Upload multiple PDF/TXT/JSON files with live extraction progress and OCR status badge.
  - Inspect detected IDs, document types, authority/status badges, extracted text previews, raw backend JSON, expandable cited/excluded document breakdowns, relationship timelines, and a live 10-scenario Test Lab.

---

## Architecture

```mermaid
flowchart LR
    UI["React + Vite Frontend<br/>(frontend/)"] -->|"POST /api/documents/extract<br/>POST /api/context-war"| API["FastAPI Backend<br/>(backend/app/api/routes.py)"]

    subgraph Pipeline["Separated Backend Pipeline"]
        S1["Stage 1: Extraction & OCR<br/>(pypdf + PyMuPDF + Tesseract)"]
        S2["Stage 2: Segmentation<br/>(document_segmenter.py)"]
        S3["Stage 3: Classification<br/>(document_classifier.py)"]
        S4["Stage 4: Deterministic Engine<br/>(processor -> resolver -> selector)"]
        S1 --> S2 --> S3 --> S4
    end

    API --> S1
    S4 -->|"Strict JSON:<br/>{case_id, decision, evidence}"| UI
```

### Project Structure

```text
ProofIQ/
├── backend/
│   ├── app/
│   │   ├── main.py                      # FastAPI app, CORS, exception handlers, logging
│   │   ├── api/
│   │   │   └── routes.py                # Health, OCR status, extract, context-war routes
│   │   ├── core/
│   │   │   └── config.py                # Pydantic Settings (Tesseract path, limits, OCR DPI)
│   │   ├── models/
│   │   │   └── schemas.py               # Strict request/response Pydantic schemas
│   │   └── services/
│   │       ├── ocr_service.py           # PyMuPDF rendering + Tesseract OCR (eng)
│   │       ├── file_extractor.py        # Validation, PDF/TXT extraction, pipeline orchestration
│   │       ├── document_segmenter.py    # Multi-record segmentation preserving explicit IDs
│   │       ├── document_classifier.py   # Metadata & classification inference
│   │       ├── document_processor.py    # Deterministic CGPA & backlog claim parsing
│   │       ├── policy_resolver.py       # Authority, draft, supersession & conflict rules
│   │       ├── evidence_selector.py     # Minimal evidence cover selector (max 5 IDs)
│   │       └── decision_engine.py       # Final eligibility decision orchestrator
│   ├── tests/                           # 72 automated pytest tests
│   ├── .env.example
│   ├── README.md
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── components/                  # DecisionResult, DocumentTimeline, UI primitives
│   │   ├── lib/                         # api.js, caseHelpers.js, storage.js, testScenarios.js
│   │   └── views/                       # Dashboard, New Case, Evidence Analysis, Test Lab, Settings
│   ├── .env.example
│   ├── package.json
│   └── vite.config.js                   # Dev proxy for /api and /health -> 127.0.0.1:8000
├── .gitignore
└── README.md
```

---

## Workflow

1. **Upload or Input Documents:** Submit one or more PDF/TXT files (or manual/JSON entries) via the UI or API (up to 30 documents per case, 5 MB per file).
2. **Extract Text (with OCR Fallback):** Digital PDFs are read with `pypdf`. Empty, sparse/watermarked, or hybrid scanned pages are rendered at 300 DPI with PyMuPDF and processed by Tesseract (`eng`).
3. **Segment Records:** Packets containing multiple records (e.g., `D1`, `D3`, `D5` on one page or across pages) are split into distinct documents while preserving explicit source IDs.
4. **Classify Metadata:** Each segment is classified with `document_type`, `status`, `authority`, and any explicit `supersedes` reference (caller-supplied metadata always takes precedence).
5. **Evaluate Deterministically:** `DecisionEngine` extracts CGPA and active/historical backlog claims, ignores drafts/unofficial sources, applies valid supersession chains, flags equal-authority conflicts, and returns:
   - `eligible` — all active policy requirements satisfied by authoritative evidence
   - `ineligible` — at least one authoritative requirement is proven violated
   - `insufficient_info` — required evidence is missing or equal-authority records conflict

---

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React 18, Vite 6, Tailwind CSS 4, Framer Motion, Lucide React |
| Backend | Python 3.11+, FastAPI, Pydantic v2, pydantic-settings, Uvicorn |
| Document Extraction | `pypdf`, `cryptography` (AES-256 PDF support) |
| OCR Engine | PyMuPDF (`pymupdf`), `pytesseract`, Pillow, Tesseract OCR (`eng`) |
| Decision Engine | Deterministic Python rules (no LLM / generative AI) |
| Testing | `pytest`, `httpx` / FastAPI `TestClient` |

---

## Installation

### Prerequisites

- **Python 3.11+**
- **Node.js 18+** (with `npm`)
- **Tesseract OCR** (required only for scanned/image-only PDFs)

### 1. Windows Setup for Tesseract OCR

Install Tesseract using `winget` (or the UB Mannheim Windows installer):

```powershell
winget install UB-Mannheim.TesseractOCR
```

Verify the default installation path used by ProofIQ:

```powershell
Test-Path "C:\Program Files\Tesseract-OCR\tesseract.exe"
& "C:\Program Files\Tesseract-OCR\tesseract.exe" --version
& "C:\Program Files\Tesseract-OCR\tesseract.exe" --list-langs
```

Confirm that `eng` appears in `--list-langs`. If Tesseract is installed elsewhere, set `TESSERACT_CMD` in `backend/.env` and restart the backend server.

### 2. Backend Setup

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
```

> On macOS/Linux, activate the virtual environment with `source .venv/bin/activate`.

### 3. Frontend Setup

```powershell
cd frontend
npm install
Copy-Item .env.example .env
```

Leave `VITE_API_BASE_URL` empty during local development so Vite proxies `/api` and `/health` to `http://127.0.0.1:8000`.

---

## Running the Application

Open two terminals from the project root.

### Terminal 1 — Start FastAPI Backend

```powershell
cd backend
.\.venv\Scripts\Activate.ps1
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

Backend URL: `http://127.0.0.1:8000`

### Terminal 2 — Start React Frontend

```powershell
cd frontend
npm run dev
```

Frontend URL: `http://localhost:5173`

### Production Frontend Build

```powershell
npm --prefix frontend run build
```

---

## API Endpoints & Documentation

Once the backend is running, interactive OpenAPI documentation is available at:

- **Swagger UI:** `http://127.0.0.1:8000/docs`
- **ReDoc:** `http://127.0.0.1:8000/redoc`
- **OpenAPI JSON:** `http://127.0.0.1:8000/openapi.json`

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/health` | Service health check (`{ "status": "healthy", "project": "ProofIQ" }`). |
| `GET` | `/api/documents/ocr-status` | Real runtime availability of PyMuPDF, Pillow, `pytesseract`, Tesseract executable, version, and `eng` language pack. |
| `POST` | `/api/documents/extract` | Multipart upload (`files` or `file`) for PDF/TXT files. Runs extraction (with OCR fallback), segmentation, and classification; returns `documents` and per-file `errors`. |
| `POST` | `/api/context-war` | Evaluates structured JSON (`case_id`, `question`, `documents`) and returns the strict contract `{ "case_id", "decision", "evidence" }`. |
| `POST` | `/api/context-war/upload` | Single-step multipart upload (`case_id`, `question`, `files`, optional `document_metadata`) that extracts, segments, classifies, and evaluates in one call. |

### Example Request (`POST /api/context-war`)

```json
{
  "case_id": "CASE001",
  "question": "Is the student eligible for Nexa?",
  "documents": [
    {
      "id": "D1",
      "content": "Final official Nexa policy requires minimum CGPA 7.0 and zero active backlogs.",
      "document_type": "policy",
      "status": "final",
      "authority": "official",
      "supersedes": null
    },
    {
      "id": "D2",
      "content": "Draft policy requires minimum CGPA 7.5.",
      "document_type": "policy",
      "status": "draft",
      "authority": "official",
      "supersedes": null
    },
    {
      "id": "D3",
      "content": "Student CGPA is 7.2.",
      "document_type": "record",
      "status": "final",
      "authority": "official",
      "supersedes": null
    },
    {
      "id": "D5",
      "content": "Student has zero active backlogs.",
      "document_type": "record",
      "status": "final",
      "authority": "official",
      "supersedes": null
    }
  ]
}
```

### Example Response

```json
{
  "case_id": "CASE001",
  "decision": "eligible",
  "evidence": ["D1", "D3", "D5"]
}
```

---

## Testing Instructions

### Run the Complete Backend Test Suite

From the repository root:

```powershell
backend\.venv\Scripts\python.exe -m pytest backend\tests -v
```

### Test Coverage (72 Tests)

- `test_context_war.py` — 10 core Context War cases and strict input validation (16 tests)
- `test_context_war_scenarios.py` — 4 scenario verification tests + explanation & unknown-ID guards (5 tests)
- `test_file_extraction.py` — PDF/TXT extraction, encryption, OCR fallback, explicit Tesseract config, and error handling (26 tests)
- `test_document_segmentation.py` — Stage 2 segmentation, Stage 3 classification, same-page & hybrid scanned PDF end-to-end tests (9 tests)
- `test_document_processor.py` — CGPA, active vs. historical backlogs, revisions, and ambiguity checks (5 tests)
- `test_policy_resolver.py` — draft override, supersession, equal-authority conflicts, authority guard (4 tests)
- `test_evidence_selector.py` — minimal evidence cover selection (3 tests)
- `test_decision_engine.py` — historical backlogs and unparseable content (3 tests)
- `test_health.py` — `/health` endpoint check (1 test)

### Build the Frontend

```powershell
npm --prefix frontend run build
```

---

## Sample Test Scenarios

| Scenario | Documents | Expected Decision | Expected Evidence | Reason |
|---|---|---|---|---|
| **TEST 1 — Ineligible** | `D1` (final policy: min CGPA 7.0, 0 active backlogs), `D3` (CGPA 6.5), `D5` (0 active backlogs) | `ineligible` | `["D1", "D3"]` | CGPA 6.5 fails minimum 7.0 cutoff. |
| **TEST 2 — Insufficient Info** | `D1` (final policy: min CGPA 7.0, 0 active backlogs), `D5` (0 active backlogs); CGPA missing | `insufficient_info` | `["D1", "D5"]` | Missing CGPA record; no document ID is invented. |
| **TEST 3 — Policy Conflict** | `D1` (final policy: min CGPA 7.0), `D2` (draft policy: min CGPA 7.5), `D3` (CGPA 7.2), `D5` (0 active backlogs) | `eligible` | `["D1", "D3"]` | Final policy overrides draft policy (`D2` ignored). |
| **TEST 4 — Official Correction** | `D1` (final policy: min CGPA 7.0), `D3` (earlier record: CGPA 6.5), `D4` (official correction superseding `D3`: CGPA 7.4), `D5` (0 active backlogs) | `eligible` | `["D1", "D4"]` | Official correction `D4` supersedes `D3` (`D3` excluded). |
| **TEST 5 — Misleading Student Message** | `D1` (final policy: min CGPA 7.0), `D2` (student message claiming 6.0), `D3` (CGPA 6.8), `D5` (0 active backlogs) | `ineligible` | `["D1", "D3"]` | Unofficial student message cannot override official policy. |
| **TEST 6 — Equal-Authority Conflict** | `D1` (final policy), `D3` (official CGPA 7.2), `D4` (official CGPA 6.5), `D5` (0 active backlogs) | `insufficient_info` | `["D1", "D3", "D4", "D5"]` | Contradicting equal-authority records are never guessed. |
