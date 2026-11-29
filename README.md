# ShipSure

**Analyze. Validate. Ship Confidently.**

Multi-agent delivery assurance for vendor proposals: upload PDFs (with in-browser OCR), run five agents to build an evidence-backed commitment ledger, generate recommendations on demand, and model change impact. Next.js UI + FastAPI/LangGraph API; API keys stay on the server.

| Folder | Stack |
|--------|--------|
| **`frontend/`** | Next.js, React, PDF.js, Tesseract.js, localStorage |
| **`backend/`** | FastAPI, LangGraph, Pydantic, LiteLLM |

Deploy: see **[DEPLOY.md](./DEPLOY.md)** (two Vercel projects: `frontend/` and `backend/`).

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
.venv\Scripts\activate   # macOS/Linux: source .venv/bin/activate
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
| `npm run lint:web` | ESLint |

## Enable AI (backend only)

In `backend/.env`:

```env
AI_ENABLED=true
LITELLM_BASE_URL=
LITELLM_API_KEY=<your-key-in-backend-.env-only>
LITELLM_MODEL_PRIMARY=Claude-sonnet-5-5
LITELLM_MODEL_FAST=Claude-haiku
```

Optional gateway check:

```bash
cd backend && python -m app.llm.verify_gateway
```

In `frontend/.env.local` for the Run analysis button:

```env
NEXT_PUBLIC_AI_ENABLED=true
```

<<<<<<< HEAD
Do not run `build:web` while `dev:web` is running. Projects are stored in **browser localStorage** in this browser only; they do not sync across devices.

## Screenshots
![ShipSure 1](docs/screenshots/ShipSure1.png)
![ShipSure 2](docs/screenshots/ShipSure2.png)
![ShipSure 3](docs/screenshots/ShipSure3.png)
![ShipSure 4](docs/screenshots/ShipSure4.png)
![ShipSure 5](docs/screenshots/ShipSure5.png)
![ShipSure 6](docs/screenshots/ShipSure6.png)
=======
Do not run `build:web` while `dev:web` is running. Projects are stored in **browser localStorage** per origin (localhost vs Vercel are separate).
>>>>>>> 5521a47932f86c2c4950a04f31210b5272bd11b4
