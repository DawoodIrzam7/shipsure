# ShipSure

**Analyze. Validate. Ship Confidently.**

Monorepo layout:

| Folder | Stack |
|--------|--------|
| **`frontend/`** | Next.js, React, PDF.js, localStorage |
| **`backend/`** | FastAPI, LangGraph, Pydantic |

Docs: `ARCHITECTURE_BACKEND.md`, `DEPLOY.md`, `GITHUB.md`.

## Quick start (two terminals)

### Terminal 1 — Frontend (:3000)

```bash
npm run install:web
cp frontend/.env.example frontend/.env.local
npm run dev:web:clean
```

### Terminal 2 — Backend (:8000)

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --reload --port 8000
```

In `frontend/.env.local`:

```env
NEXT_PUBLIC_FASTAPI_URL=http://localhost:8000
```

## Root scripts

| Command | Action |
|---------|--------|
| `npm run dev:web` | Next.js dev server |
| `npm run dev:web:clean` | Clear `frontend/.next` then dev |
| `npm run build:web` | Production build |
| `npm run test:web:phase1` | Frontend static checks |
| `npm run test:web:pdf` | PDF extraction + FastAPI validation (no LLM) |
| `npm run generate-pdfs:phase1` | Writes PDFs to `frontend/public/test-pdfs/phase1/` (not committed) |
| `npm run generate-pdfs:ocr --prefix frontend` | SSI OCR demo PDFs in `frontend/public/test-pdfs/ocr/` |
| `npm run test:api` | Backend pytest |

## Phase status

- UI + PDF + persistence: **frontend**
- Orchestration: **backend** (LangGraph), five agents + LiteLLM client prepared, **`AI_ENABLED=false`** (no live LLM calls)

### Phase 3 — enable LiteLLM (backend only)

In `backend/.env`:

```env
AI_ENABLED=true
LITELLM_BASE_URL=https://apissidevbuddy-qa.ssidecisions.com/litellm/v1
LITELLM_API_KEY=<your-key-in-backend-.env-only>
LITELLM_MODEL_PRIMARY=Claude-sonnet-5-5
LITELLM_MODEL_FAST=Claude-haiku
```

Verify gateway (before full workflow):

```bash
cd backend && python -m app.llm.verify_gateway
```

Single agent smoke (minimal tokens):

```bash
cd backend && python scripts/test_agent_live.py extract
```

Then set matching flags in `frontend/.env.local` for the Run analysis button.

Do not run `build:web` while `dev:web` is running.

Use **one frontend URL** for day-to-day work (`http://localhost:3000` with `npm run dev:web:clean`). A production `next start` on another port (e.g. 3001) has **separate localStorage** — projects created on :3000 will not appear on :3001.