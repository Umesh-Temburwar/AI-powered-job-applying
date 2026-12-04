# Backend CI Fix Report

## 1. Verified Root Cause

1. **Primary Failure (`TypeError` in `fastapi/telemetry/_asgi.py:332`):**
   - `fastapi==0.161.1` includes built-in OpenTelemetry ASGI telemetry (`fastapi/telemetry/_asgi.py`). On every incoming HTTP request, line 332 invokes:
     ```python
     _logs.get_logger(
         "fastapi",
         __version__,
         config["logger_provider"],
         schema_url=_SCHEMA_URL,
     )
     ```
     passing **3 positional arguments** (`"fastapi"`, `__version__`, `config["logger_provider"]`) and **1 keyword argument** (`schema_url=_SCHEMA_URL`).
   - Because `opentelemetry-api` was not pinned in `app/backend/requirements.txt`, `app/requirements.txt`, or `app/backend/pyproject.toml`, the GitHub Actions `pip` cache/environment resolved an older `opentelemetry-api` release whose `opentelemetry._logs.get_logger` accepted only 1 positional argument.
   - As a result, every HTTP/TestClient request (66 tests across `test_admin`, `test_applications`, `test_auth`, `test_bot_training_suite`, `test_cors`, `test_dashboard`, `test_docs`, `test_errors`, `test_health`, `test_multi_user_training`, `test_onboarding_and_resumes`, `test_platform_automation`, `test_resume_analysis`, and `test_tasks_queue`) raised `TypeError` inside the ASGI telemetry wrapper before reaching FastAPI route handlers.

2. **Secondary Failure (`JSONDecodeError` in `test_errors.py::test_500_unhandled_exception_production_mode`):**
   - `test_500_unhandled_exception_production_mode` invokes `TestClient(prod_app, raise_server_exceptions=False)`.
   - Because `fastapi/telemetry/_asgi.py` wraps the ASGI stack outside FastAPI's `unhandled_exception_handler` (`core/errors.py`), the `TypeError` aborted the request before the JSON error envelope (`INTERNAL_SERVER_ERROR`) could be produced. Starlette returned a plain-text `500 Internal Server Error` body, causing `response.json()` to raise `json.decoder.JSONDecodeError: Expecting value: line 1 column 1 (char 0)`.
   - Once the `opentelemetry-api` signature mismatch was resolved, `unhandled_exception_handler` executed normally and returned the secure production JSON error envelope.

---

## 2. Original Dependency Versions

- `fastapi>=0.115.0,<1.0.0` (resolved `0.161.1`)
- `starlette`: `1.9.0`
- `httpx`: `0.28.1`
- `anyio`: `4.15.1`
- `pydantic`: `2.14.1`
- `pydantic-settings`: `2.16.1`
- `uvicorn`: `0.54.0`
- `supabase`: `2.33.0`
- `opentelemetry-api`: **Unpinned** (CI cache resolved an older incompatible version; local `.venv` resolved `1.45.1`)

---

## 3. Corrected Dependency Versions

Added explicit minimum/upper-bound constraint across all Python dependency manifests:
- `fastapi>=0.115.0,<1.0.0` (`0.161.1`)
- `opentelemetry-api>=1.40.0,<2.0.0` (`1.45.1`, verified `opentelemetry._logs.get_logger` signature: `(instrumenting_module_name: 'str', instrumenting_library_version: 'str' = '', logger_provider: 'LoggerProvider | None' = None, schema_url: 'str | None' = None, attributes: 'Attributes' = None) -> 'Logger'`)

---

## 4. All Modified Files

1. `app/backend/requirements.txt`
2. `app/requirements.txt`
3. `app/backend/pyproject.toml`
4. `.github/workflows/ci.yml`
5. `app/BACKEND_CI_FIX_REPORT.md` (this report)

---

## 5. Explanation of Each Change

- **`app/backend/requirements.txt` & `app/requirements.txt`**: Added `opentelemetry-api>=1.40.0,<2.0.0` so every fresh install, CI run, and Render build installs a compatible `opentelemetry-api` release without monkey-patching `get_logger` or disabling FastAPI telemetry.
- **`app/backend/pyproject.toml`**: Synchronized `dependencies` to include `"opentelemetry-api>=1.40.0,<2.0.0"` alongside `"fastapi>=0.115.0,<1.0.0"`.
- **`.github/workflows/ci.yml`**:
  - Added `cache-dependency-path` covering `app/backend/requirements.txt` and `app/backend/requirements-dev.txt` so stale `pip` caches are invalidated whenever dependencies change.
  - Changed install command to `python -m pip install --upgrade -r app/backend/requirements.txt -r app/backend/requirements-dev.txt` so pre-cached older packages on the runner are upgraded.
  - Added `python -m pip check` before `pytest` to catch resolver/dependency conflicts early.
  - Updated test command to `python -m pytest app/backend/tests -v --tb=short`.

---

## 6. Before and After Test Results

### Before (GitHub Actions CI)
- **Command:** `pytest app/backend/tests/ -v`
- **Result:** `67 failed, 93 passed in 91.35s` (exit code `1`)
  - 66 tests failed with `TypeError: get_logger() takes 1 positional argument but 3 positional arguments (and 1 keyword-only argument) were given` at `fastapi/telemetry/_asgi.py:332`
  - 1 test (`test_500_unhandled_exception_production_mode`) failed with `json.decoder.JSONDecodeError`

### After (Verified Execution)
- **Dependency check:** `python -m pip check` → `No broken requirements found.` (exit code `0`)
- **Backend suite:** `python -m pytest app/backend/tests -v --tb=short` → **`160 passed in 66.56s`** (`0 failed`, `0 skipped`, exit code `0`)
- **Frontend suite (verified prior to report with no frontend edits since):** `npm run test` → `17 test files, 92/92 passed`; `npm run build` → `built in 1.02s`

---

## 7. Dependency Compatibility Verification

- `python -m pip check` returned `No broken requirements found.`
- Verified `opentelemetry._logs.get_logger` in `opentelemetry-api 1.45.1` accepts `(instrumenting_module_name, instrumenting_library_version, logger_provider, schema_url=..., attributes=...)`, matching `fastapi 0.161.1`'s call in `fastapi/telemetry/_asgi.py:332`.

---

## 8. GitHub Actions Changes

Updated `.github/workflows/ci.yml`:
- `actions/setup-python@v5` (`python-version: '3.11'`) now keys `pip` cache on `app/backend/requirements.txt` and `app/backend/requirements-dev.txt`.
- Dependency installation upgrades packages (`--upgrade`) and runs `python -m pip check` prior to `python -m pytest app/backend/tests -v --tb=short`.

---

## 9. Render Deployment Impact

- `render.yaml` installs from `app/backend/requirements.txt` and runs `uvicorn main:app --app-dir app/backend`.
- Adding `opentelemetry-api>=1.40.0,<2.0.0` to `app/backend/requirements.txt` prevents the same `TypeError` on Render Python 3.12 deployments and preserves all production routes, CORS, auth, and error-envelope behavior.

---

## 10. Remaining Risks

- **Low risk:** `fastapi` remains bounded by `>=0.115.0,<1.0.0` rather than pinned to an exact patch version. A future minor/major FastAPI release before `1.0.0` could introduce new optional telemetry requirements; however, `pip check` + CI cache keying on `requirements.txt` will immediately catch any mismatch before merge.

---

## 11. Rollback Instructions

To revert the dependency pin and CI workflow changes:
```bash
git revert <commit-sha>
git push origin main
```
Or manually remove `opentelemetry-api>=1.40.0,<2.0.0` from `app/backend/requirements.txt`, `app/requirements.txt`, and `app/backend/pyproject.toml`, and restore `.github/workflows/ci.yml`.
