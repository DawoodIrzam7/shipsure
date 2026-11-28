# ShipSure — Next.js + FastAPI Architecture (update)

## Repository layout

| Path | Role |
|------|------|
| `frontend/` | **Next.js** UI, PDF.js, localStorage |
| `backend/` | **FastAPI** + LangGraph orchestrator, agents, Pydantic |
| `/` (root) | Docs, `package.json` workspace scripts only |

## Gap analysis (migration from Next API routes)

| Area | Before | Now | Next step |
|------|--------|-----|-----------|
| Agent orchestration | `lib/analysis-service.ts` → `POST /api/projects/analyze` | Python `WorkflowOrchestrator` + LangGraph | LLM client in backend only (next phase) |
| LLM client | Removed from Next.js | Not implemented | Python OpenAI-compatible client in backend only |
| Health | Next `/api/health` | FastAPI `GET /api/health` | Settings UI calls FastAPI |
| Validation | Zod in Next routes | Pydantic + `POST /api/projects/validate-documents` | Call from upload flow |
| Persistence | Browser localStorage | Unchanged | Backend remains stateless on Vercel |
| PDF binaries | Never stored | Unchanged | Send extracted text only |

## Orchestration (backend)

**LangGraph** `StateGraph` (`app/orchestrator/langgraph_workflow.py`):

`START → extract → specialists (asyncio.gather inside node) → audit → END`

Each node invokes the same five Python agent service classes. **Agents** live in `backend/app/agents/` with prompts in `app/prompts/system.py`. **LiteLLM** client: `app/llm/client.py` (OpenAI SDK, structured JSON). **`AI_ENABLED=false`** — no live calls until Phase 3.

Change impact reuses the same compiled graph (`run_impact`).

## Vercel notes

- **Next.js**: deploy from `frontend/` (App Router).
- **FastAPI**: `backend/vercel.json` uses `@vercel/python`; entry `app/main.py` (verify against current Vercel Python docs before deploy).
- **Limits**: function duration/memory/request body size — long analyze runs may need background job pattern in a later phase.
- **State**: no reliance on backend filesystem or in-memory cache across invocations.

## Phase restriction

`AI_ENABLED=false` (backend) and `NEXT_PUBLIC_AI_ENABLED=false` (frontend). No LiteLLM key. No fabricated agent output in production paths.