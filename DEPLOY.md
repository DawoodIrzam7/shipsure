# Deploy ShipSure on Vercel (two projects)

Same Git repo, two Vercel projects with different **Root Directory** values.

## 1. Backend (`backend/`)

1. Vercel → Import repo → Root Directory: **`backend`**
2. Environment variables (Production):

   | Name | Notes |
   |------|--------|
   | `AI_ENABLED` | `true` for live demo |
   | `LITELLM_BASE_URL` | Gateway URL (see `backend/.env.example`) |
   | `LITELLM_API_KEY` | Server only — never on the frontend |
   | `LITELLM_MODEL_PRIMARY` | e.g. `claude-sonnet-5-5` |
   | `LITELLM_MODEL_FAST` | e.g. `claude-haiku` |
   | `CORS_ORIGINS` | Frontend URL(s), comma-separated |

3. Deploy → note API URL: `https://<api>.vercel.app`
4. Verify: `GET /health` (should show AI enabled when configured)
5. Hobby plan: max ~300s per function; full analysis is one long request (~270s cap in app config). Use Fluid Compute if available. Demo with a small digital PDF first.

## 2. Frontend (`frontend/`)

1. Second Vercel project → Root Directory: **`frontend`**
2. Environment variables:

   | Name | Value |
   |------|--------|
   | `NEXT_PUBLIC_FASTAPI_URL` | `https://<api>.vercel.app` (no trailing slash) |
   | `NEXT_PUBLIC_AI_ENABLED` | `true` |
   | `AI_ENABLED` | `true` (health route messaging) |

3. Redeploy backend with `CORS_ORIGINS` set to this frontend URL if you see CORS errors.
4. Changing `NEXT_PUBLIC_FASTAPI_URL` requires a **frontend rebuild** (CSP `connect-src`).

## 3. After deploy

- Data stays in **browser localStorage** on that domain (not shared with localhost).
- Do not commit `.env` / `.env.local`; use Vercel env UI only.