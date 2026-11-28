# GitHub + Vercel setup (you create the repo)

## 1. Create the GitHub repository

1. Go to [github.com/new](https://github.com/new).
2. **Repository name:** e.g. `shipsure` (your choice).
3. **Visibility:** Public is fine for a hackathon; use Private if you prefer.
4. Do **not** add a README, `.gitignore`, or license (this project already has them).
5. Click **Create repository**.

## 2. Push your local code

In PowerShell (from `c:\Users\idawood\shipsure`):

```powershell
git remote add origin https://github.com/YOUR_USERNAME/shipsure.git
git push -u origin main
```

Replace `YOUR_USERNAME` and repo name with yours. If `origin` already exists, use `git remote set-url origin ...` instead of `add`.

**Included in the repo:** application code, tests, generators — not `.env` files or `node_modules`.

**Not in the repo:** test PDF binaries (regenerate locally with `npm run generate-pdfs:phase1` and `npm run generate-pdfs:ocr` from the repo root).

## 3. Connect Vercel (two projects)

See [DEPLOY.md](./DEPLOY.md) for environment variables. Summary:

| Vercel project | Root directory | Purpose |
|----------------|----------------|---------|
| `shipsure-api` (example) | `backend` | FastAPI |
| `shipsure-web` (example) | `frontend` | Next.js |

1. [vercel.com/new](https://vercel.com/new) → Import the GitHub repo.
2. Create **backend** project first → set **Root Directory** to `backend` → add LiteLLM env vars (server only).
3. Deploy → copy the API URL.
4. Create **frontend** project → **Root Directory** `frontend` → set `NEXT_PUBLIC_FASTAPI_URL` to the API URL.
5. Set backend `CORS_ORIGINS` to your frontend Vercel URL → redeploy API.
6. Enable AI flags on both sides for the live demo (`AI_ENABLED`, `NEXT_PUBLIC_AI_ENABLED`).

## 4. Post-push checklist

- [ ] `backend/.env` and `frontend/.env.local` never committed (check GitHub repo file list).
- [ ] Vercel backend has `LITELLM_API_KEY` only on the API project.
- [ ] Smoke: open web URL → upload → run analysis on a **small digital** PDF first.