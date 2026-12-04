# CI Root Cause Fix Report (CI #118)

## 1. Why the Previous Fix Failed

The previous fix pinned `opentelemetry-api>=1.40.0,<2.0.0`. Because `<2.0.0` placed no upper bound before `1.46.0`, GitHub Actions CI #118 installed the newly released **`opentelemetry-api==1.46.0`** alongside **`fastapi==0.165.1`**.

In `opentelemetry-api==1.46.0`, `opentelemetry._logs.get_logger` is aliased to `opentelemetry.logs._internal.get_logger`, which changed all parameters after `name` to **keyword-only** (`*`). Meanwhile, `fastapi==0.165.1` (`fastapi/telemetry/_asgi.py:332`) still calls `_logs.get_logger` with **3 positional arguments** and 1 keyword argument, causing the exact same `TypeError` on every request.

---

## 2. Verified Root Cause

- **Caller (`fastapi==0.165.1`, `fastapi/telemetry/_asgi.py:332-337`):**
  ```python
  logger=_logs.get_logger(
      "fastapi",
      __version__,
      config["logger_provider"],
      schema_url=_SCHEMA_URL,
  )
  ```
  Passes 3 positional arguments (`"fastapi"`, `__version__`, `config["logger_provider"]`) + `schema_url=_SCHEMA_URL`.

- **Failing Callee (`opentelemetry-api==1.46.0`, `opentelemetry/logs/_internal/__init__.py`):**
  ```python
  (name: 'str', *, version: 'str | None' = None, schema_url: 'str | None' = None, attributes: 'Attributes' = None, logger_provider: 'LoggerProvider | None' = None) -> 'Logger'
  ```
  Only **1 positional argument** (`name`) is accepted. Passing 3 positional arguments raises:
  `TypeError: get_logger() takes 1 positional argument but 3 positional arguments (and 1 keyword-only argument) were given`.

- **Secondary `JSONDecodeError` (`app/backend/tests/test_errors.py::test_500_unhandled_exception_production_mode`):**
  Because `fastapi.telemetry._asgi` wraps the ASGI application outside FastAPI's `unhandled_exception_handler`, the `TypeError` aborts the ASGI call before `JSONResponse` is constructed. With `raise_server_exceptions=False`, Starlette emits a plain-text `500 Internal Server Error` body, causing `response.json()` to raise `json.decoder.JSONDecodeError`.

---

## 3. Actual Logger Function Signature

- **Incompatible (`opentelemetry-api==1.46.0` — CI #118):**
  `(name: 'str', *, version: 'str | None' = None, schema_url: 'str | None' = None, attributes: 'Attributes' = None, logger_provider: 'LoggerProvider | None' = None) -> 'Logger'`
  Source: `opentelemetry/logs/_internal/__init__.py`
- **Compatible (`opentelemetry-api==1.45.1` — Verified):**
  `(instrumenting_module_name: 'str', instrumenting_library_version: 'str' = '', logger_provider: 'LoggerProvider | None' = None, schema_url: 'str | None' = None, attributes: 'Attributes' = None) -> 'Logger'`
  Source: `opentelemetry/_logs/_internal/__init__.py`

---

## 4. Previous and Corrected Package Versions

| Package | CI #118 (Broken) | Corrected (Pinned & Verified) |
|---|---|---|
| `fastapi` | `0.165.1` (`>=0.115.0,<1.0.0`) | `0.165.1` (`fastapi==0.165.1`) |
| `opentelemetry-api` | `1.46.0` (`>=1.40.0,<2.0.0`) | `1.45.1` (`opentelemetry-api==1.45.1`) |
| `starlette` | `1.10.0` | `1.10.0` |
| `pytest` | `8.4.2` | `8.4.2` |
| `anyio` | `4.16.0` | `4.16.0` |

---

## 5. Modified Files

1. `app/backend/requirements.txt` — Pinned `fastapi==0.165.1` and `opentelemetry-api==1.45.1`.
2. `app/requirements.txt` — Synchronized `fastapi==0.165.1` and `opentelemetry-api==1.45.1`.
3. `app/backend/pyproject.toml` — Synchronized `fastapi==0.165.1` and `opentelemetry-api==1.45.1`.
4. `.github/workflows/ci.yml` — Added `Package & Telemetry Diagnostics` step (`pip show` + `inspect.signature(_logs.get_logger)`), kept `cache-dependency-path` on `app/backend/requirements.txt` & `app/backend/requirements-dev.txt`, `pip install --upgrade`, and `python -m pip check` before `pytest`.
5. `app/CI_ROOT_CAUSE_FIX_REPORT.md` — This report.

---

## 6. Actual Test Execution Results

### Clean Python 3.11 Reproduction (Before Fix — `fastapi==0.165.1`, `opentelemetry-api==1.46.0`)
- `python -m pytest app/backend/tests/test_health.py -x -vv --tb=long`:
  - **1 failed in 0.80s**: `TypeError: get_logger() takes 1 positional argument but 3 positional arguments (and 1 keyword-only argument) were given` at `fastapi/telemetry/_asgi.py:332`.

### Clean Python 3.11 Verification (After Fix — `fastapi==0.165.1`, `opentelemetry-api==1.45.1`)
- `python -m pip check`: **`No broken requirements found.`** (exit code `0`)
- Critical endpoints batch (`test_health.py`, `test_auth.py`, `test_errors.py`, `test_cors.py`, `test_admin.py`):
  - **`29 passed in 13.39s`** (`0 failed`, exit code `0`)
- Full backend regression suite (`python -m pytest app/backend/tests -v --tb=short`):
  - **`160 passed in 75.46s (0:01:15)`** (`0 failed`, `0 skipped`, exit code `0`)

---

## 7. Production Deployment Impact

- `render.yaml` installs `app/backend/requirements.txt` and runs `uvicorn main:app --app-dir app/backend`.
- Exact pinning of `fastapi==0.165.1` and `opentelemetry-api==1.45.1` guarantees Render builds and local setups use the exact verified compatible pair with FastAPI native telemetry intact, authentication/RBAC intact, and production HTTP 500 JSON error envelopes hiding internal stack traces.

---

## 8. Remaining Risks

- **Low risk:** Exact pins (`==`) require an intentional dependency bump when upgrading FastAPI in the future. When FastAPI releases a version compatible with `opentelemetry-api>=1.46.0`, both pins can be updated together and verified by CI (`pip check` + 160-test `pytest` suite).

---

## 9. Rollback Instructions

```bash
git revert <commit-sha>
git push origin main
```
Or revert `fastapi==0.165.1` / `opentelemetry-api==1.45.1` in `app/backend/requirements.txt`, `app/requirements.txt`, and `app/backend/pyproject.toml`.
