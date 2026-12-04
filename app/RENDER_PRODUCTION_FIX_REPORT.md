# Render Production & GitHub Actions Fix Report

## 1. Verified Root Cause

1. **Render Build Failure (`[Errno 2] No such file or directory: 'backend/requirements.txt'`):**
   - The repository was reorganized into `app/` (`app/backend/requirements.txt`), while the Render Dashboard service still had `Build Command: pip install -r backend/requirements.txt` (from before the directory move).
2. **Render Python Version (`3.14.8` default instead of `3.11.18`):**
   - No `.python-version` file existed at the repo root or `app/backend/`, and `render.yaml` previously specified `PYTHON_VERSION: 3.12.3`. Render services created without a synced Blueprint or `.python-version` fall back to Render's default Python (`3.14.8`).
3. **GitHub Actions `TypeError` (`fastapi/telemetry/_asgi.py:332`):**
   - Unpinned `opentelemetry-api` allowed CI #118 to install `opentelemetry-api==1.46.0`, where `_logs.get_logger` changed `version`, `schema_url`, `attributes`, and `logger_provider` to keyword-only arguments, breaking `fastapi==0.165.1`'s 3-positional-argument call.

---

## 2. Correct Repository Structure

```text
AI-powered-job-applying/
├── .github/workflows/ci.yml
├── .python-version                 # 3.11.18
├── render.yaml
├── vercel.json                     # app/frontend
├── START_BOT.bat
├── run.bat
└── app/
    ├── requirements.txt
    ├── backend/
    │   ├── .python-version         # 3.11.18
    │   ├── main.py                 # FastAPI ASGI entry point (app)
    │   ├── pyproject.toml
    │   ├── requirements.txt
    │   ├── requirements-dev.txt
    │   ├── api/health.py           # GET / and GET /health
    │   └── tests/                  # 160 pytest tests
    └── frontend/                   # React + Vite (deployed on Vercel)
```

---

## 3. Modified Files

1. `.python-version` — Created with `3.11.18`.
2. `app/backend/.python-version` — Created with `3.11.18`.
3. `render.yaml` — Updated `buildCommand`, added `healthCheckPath: /health`, and set `PYTHON_VERSION: "3.11.18"`.
4. `.github/workflows/ci.yml` — Standardized `python-version: '3.11.18'`, added `cache-dependency-path`, `pip install --upgrade`, package diagnostics, and `python -m pip check`.
5. `app/backend/requirements.txt`, `app/requirements.txt`, `app/backend/pyproject.toml` (from commit `5c98cd7`) — Pinned `fastapi==0.165.1` and `opentelemetry-api==1.45.1`.
6. `app/RENDER_PRODUCTION_FIX_REPORT.md` — This report.

---

## 4. Exact Render Root Directory

- **Root Directory:** *(leave blank / `.` — repository root)*

---

## 5. Exact Render Build Command

```bash
pip install --upgrade pip && pip install -r app/backend/requirements.txt
```

---

## 6. Exact Render Start Command

```bash
uvicorn main:app --app-dir app/backend --host 0.0.0.0 --port $PORT --workers 1 --limit-concurrency 50 --timeout-keep-alive 5
```

- **Health Check Path:** `/health`

---

## 7. Required Environment Variables

| Variable | Value / Source |
|---|---|
| `PYTHON_VERSION` | `3.11.18` |
| `ENVIRONMENT` | `production` |
| `WEB_CONCURRENCY` | `1` |
| `PYTHONUNBUFFERED` | `1` |
| `PYTHONPATH` | `app:app/backend` |
| `MALLOC_TRIM_THRESHOLD_` | `100000` |
| `FRONTEND_ORIGINS` | `https://universal-job-apply-bot.vercel.app,http://localhost:5173` |
| `SUPABASE_URL` | Set in Render Dashboard (Secret) |
| `SUPABASE_ANON_KEY` | Set in Render Dashboard (Secret) |
| `SUPABASE_SERVICE_ROLE_KEY` | Set in Render Dashboard (Secret) |
| `SUPABASE_PUBLISHABLE_KEY` | Set in Render Dashboard (Secret) |

---

## 8. Python and Dependency Versions

- **Python:** `3.11.18` (standardized across `.python-version`, `render.yaml`, and `.github/workflows/ci.yml`)
- **Key Verified Packages:**
  - `fastapi==0.165.1`
  - `opentelemetry-api==1.45.1`
  - `starlette==1.10.0`
  - `uvicorn==0.54.0`
  - `pydantic==2.14.1`
  - `pydantic-settings==2.16.1`
  - `httpx==0.28.1`
  - `anyio==4.16.0`
  - `pytest==8.4.2`

---

## 9. Actual Test Results

- **`python -m pip check`:** `No broken requirements found.` (exit code `0`)
- **Clean Python 3.11 regression suite (`python -m pytest app/backend/tests -v --tb=short`):** **`160 passed in 75.46s (0:01:15)`** (`0 failed`, `0 skipped`, exit code `0`)

---

## 10. Manual Render Dashboard Changes Required

Because Render services created directly in the dashboard do not automatically overwrite manual **Settings** fields from `render.yaml` unless created as a Blueprint, verify/update these 4 fields in **Render Dashboard → Service → Settings**:
1. **Root Directory:** *(empty / `.`)*
2. **Build Command:** `pip install --upgrade pip && pip install -r app/backend/requirements.txt`
3. **Start Command:** `uvicorn main:app --app-dir app/backend --host 0.0.0.0 --port $PORT --workers 1 --limit-concurrency 50 --timeout-keep-alive 5`
4. **Health Check Path:** `/health`
5. **Environment → `PYTHON_VERSION`:** `3.11.18`
6. Click **Manual Deploy → Clear build cache & deploy**.

---

## 11. Deployment Verification Results

- Executed exact production start command locally with `ENVIRONMENT=production` and `PYTHONPATH=app;app\backend`:
  - `Uvicorn running on http://0.0.0.0:8011`
  - `GET /health` → **HTTP `200 OK`**: `{"status":"ok","service":"AI-powered-job-applying API"}`
- Vercel frontend (`vercel.json`) routes `/api/:path*` and `/health` to `https://universal-job-apply-bot-1.onrender.com` and builds `app/frontend/dist`.

---

## 12. Rollback Instructions

```bash
git revert <commit-sha>
git push origin main
```
And restore the previous Build/Start commands in Render Dashboard if reverting the `app/` directory layout.
