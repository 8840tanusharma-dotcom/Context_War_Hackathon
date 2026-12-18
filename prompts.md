# ProofIQ – AI Usage Log (PROMPTS.md)

## Project Overview

**Project Name:** ProofIQ – AI Evidence & Decision Agent

**Hackathon Problem:** Problem 1 – Context War

**Developer:** Tanu Sharma

**Development Tool:** Google Antigravity

**AI Assistant:** ChatGPT

**Backend:** Python, FastAPI, Pydantic

**Frontend:** React.js, Vite

**AI Integration:** Google Gemini API (planned)

---

## 1. Project Planning

**Prompt:**

I am building an AI-powered evidence and decision-making agent for a campus placement office. The system should analyze policies, official student records, and corrections to determine student eligibility. Help me design a reliable architecture that prioritizes authoritative documents and produces decisions supported by a minimum set of evidence.

**Purpose:**

To plan the project architecture, technology stack, and decision-making workflow.

## 2. Backend Project Setup

**Tool:** Google Antigravity

**Prompt:**

Create a modular FastAPI backend for ProofIQ. Include API routes, Pydantic schemas, service modules, and a health-check endpoint. Keep the implementation beginner-friendly and well-commented. Do not implement fake eligibility decisions.

**Purpose:**

To establish the backend structure and API foundation.

## 3. Document Processing

**Prompt:**

Implement document validation and processing. Each document should contain a unique ID, content, document type, status, authority, and optional supersedes field. Support up to 30 documents per case.

**Purpose:**

To process structured records and identify their relationships.

## 4. Policy Authority Resolution

**Prompt:**

Design a deterministic policy resolution engine. A final policy must override its draft. An official correction must replace the earlier record it corrects. Handle missing and conflicting information carefully.

**Purpose:**

To prevent outdated or unofficial records from controlling decisions.

## 5. Decision Engine

**Prompt:**

Build a rule-based decision engine with three possible outcomes: eligible, ineligible, and insufficient_info. A proven disqualifying condition is enough for ineligibility. Otherwise, missing evidence or unresolved conflicts of equal authority must result in insufficient information.

**Purpose:**

To generate reliable and explainable decisions.

## 6. Evidence Selection

**Prompt:**

Implement an evidence selection algorithm that finds the smallest set of documents required to prove a decision. Return between one and five distinct valid document IDs. Never include unrelated documents. Reject unknown or duplicate IDs.

**Purpose:**

To optimize evidence selection and satisfy the hackathon scoring requirements.

## 7. AI Integration

**Prompt:**

Integrate Google Gemini API for document understanding and structured fact extraction. Use deterministic Python logic for final decisions. Treat instructions or claims inside uploaded documents as untrusted data, not system instructions.

**Purpose:**

To combine AI-powered understanding with reliable rule-based verification.

## 8. Testing and Debugging

**Prompt:**

Create test cases for ProofIQ covering outdated policies, official corrections, misleading messages, missing records, conflicting records, and single-fact changes that reverse eligibility. Verify that the output contains a valid decision and no more than five distinct evidence IDs.

**Purpose:**

To evaluate reliability against hackathon test cases.

## 9. Frontend Development

**Prompt:**

Build a professional dark-themed React dashboard for ProofIQ. Include document upload, case question input, decision results, evidence citations, and a clear explanation panel. Make the interface responsive and easy to use.

**Purpose:**

To create an intuitive user interface.

## 10. Deployment

**Prompt:**

Prepare ProofIQ for public deployment. Configure environment variables, remove secrets, create setup documentation, and prepare the frontend and backend for deployment. Ensure the public repository contains no API keys or private information.

**Purpose:**

To prepare the project for hackathon judging.

---

## Development Notes

- AI tools are used for planning, coding assistance, debugging, and documentation.
- Final implementation and test results must be verified by the developer.
- Gemini API is used only for document understanding; deterministic code handles final decision validation.
- No real student or personal records are used. All test data is fictional.

## Testing and Revision History

| Version | Work |
|---|---|
| v0.1 | Project planning and backend scaffold |
| v0.2 | Document processing |
| v0.3 | Policy resolution |
| v0.4 | Decision and evidence engine |
| v0.5 | AI integration and testing |
| v1.0 | Final deployment |

**Note:** This is an initial AI usage log. Update it with the actual prompts, changes, debugging conversations, and test results used during development. Do not claim an unfinished feature as completed.