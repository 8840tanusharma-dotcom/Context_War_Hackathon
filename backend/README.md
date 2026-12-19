# ProofIQ Backend

FastAPI backend for **ProofIQ – Evidence & Decision Agent** (Klymb.ai Context War). Implements real PDF/TXT extraction with automatic PyMuPDF + Tesseract OCR fallback, multi-record segmentation, metadata classification, and a **deterministic Python rule engine** (no LLM or generative AI calls).

## Project Structure

```text
backend/
├── app/
│   ├── main.py                  # FastAPI app, CORS, exception handlers, logging
│   ├── api/routes.py            # HTTP endpoints
│   ├── core/config.py           # Environment-backed Settings
│   ├── models/schemas.py        # Strict Pydantic request/response contracts
│   └── services/
│       ├── ocr_service.py           # PyMuPDF + Tesseract OCR (eng)
│       ├── file_extractor.py        # File validation & 4-stage pipeline orchestration
│       ├── document_segmenter.py    # Splits multi-record packets preserving IDs
│       ├── document_classifier.py   # Classifies type, status, authority, supersedes
│       ├── document_processor.py    # Deterministic CGPA & backlog extraction
│       ├── policy_resolver.py       # Authority, draft, supersession & conflict rules
│       ├── evidence_selector.py     # Minimal evidence cover selector (max 5 IDs)
│       └── decision_engine.py       # Final eligibility decision orchestrator
├── tests/                       # 72 automated pytest tests
├── .env.example
├── README.md
└── requirements.txt
```

## Setup & Run (Windows PowerShell)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

Verify Tesseract OCR is installed at `C:\Program Files\Tesseract-OCR\tesseract.exe` (or override `TESSERACT_CMD` in `.env`).

## API Documentation

- **Swagger UI:** `http://127.0.0.1:8000/docs`
- **ReDoc:** `http://127.0.0.1:8000/redoc`
- **OpenAPI Schema:** `http://127.0.0.1:8000/openapi.json`

## Key Endpoints

- `GET /health`
- `GET /api/documents/ocr-status`
- `POST /api/documents/extract`
- `POST /api/context-war`
- `POST /api/context-war/upload`

## Running Tests

```powershell
.\.venv\Scripts\python.exe -m pytest tests -v
```
