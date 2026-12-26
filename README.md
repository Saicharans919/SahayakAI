# SahayakAI · సహాయక్ AI

A **Feature-Flagged Modular Monolith** co-pilot for Indian micro-entrepreneurs — built with **FastAPI**, **PostgreSQL 16 + pgvector (RLS-enforced)**, deterministic pure-Python **`Decimal`** finance & policy engines, **React + TypeScript + Vite PWA**, **6 languages** (`te-IN`, `hi-IN`, `kn-IN`, `ta-IN`, `ml-IN`, `en-IN`), and a **Swappable Model Arena**.

---

## Quickstart (Zero Paid API Keys Required)

All core flows, 3 economic archetypes, 7 business domain packs, PostgreSQL RLS, and `/qa` Inspector work out of the box using `mock` / local adapters (`APP_ENV=development` or `test`).

### 1. Copy Environment Configuration
```powershell
# Windows PowerShell
Copy-Item .env.example .env
```
```bash
# Linux / macOS
cp .env.example .env
```

### 2. Start PostgreSQL 16 + pgvector (and Full Stack or Local Dev)
```bash
docker compose up -d postgres
```
*(Or run the entire stack in Docker: `docker compose up -d --build`, optionally adding `--profile local-llm` for local Ollama.)*

### 3. Install Dependencies, Run Migrations & Idempotent Demo Seeding
```powershell
# Windows PowerShell
cd backend
uv sync --all-extras
.\.venv\Scripts\alembic.exe upgrade head
.\.venv\Scripts\python.exe scripts/seed_demo.py --reset
```
```bash
# Linux / macOS
cd backend
uv sync --all-extras
uv run alembic upgrade head
uv run python scripts/seed_demo.py --reset
```
*(When using full Docker Compose `docker compose up -d --build`, run migrations and seeding once inside the container: `docker compose exec backend uv run --no-sync alembic upgrade head` and `docker compose exec backend uv run --no-sync python scripts/seed_demo.py --reset`.)*

Seeded demo personas (all use password `DemoPass123!` and PIN `2468`):
- **Lakshmi (`food` · `make_to_order` · `te-IN` · `start_new`)** — Phone `9000000001`
- **Anitha (`tailoring` · `make_to_order` · `kn-IN` · `already_running`)** — Phone `9000000002`
- **Ramesh (`retail_vending` · `buy_resell` · `hi-IN` · `already_running`)** — Phone `9000000003`

### 4. Start Backend & Frontend Dev Servers
```powershell
# Terminal 1 (Backend — Windows PowerShell)
cd backend
.\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000

# Terminal 2 (Frontend)
cd frontend
npm install
npm run dev
```
```bash
# Terminal 1 (Backend — Linux / macOS)
cd backend
uv run uvicorn app.main:app --reload --port 8000
```

Open `http://127.0.0.1:5173` (main PWA) or `http://127.0.0.1:5173/qa` (`/qa` Inspector & Model Arena, requires `APP_ENV != production` and `VITE_ENABLE_QA_INSPECTOR=true` in `.env` — enabled by default in `.env.example`).

---

## Swappable Model Arena & External Keys (Pass 2 Live Providers)

Adapters can be switched via `.env` (`ASR_MODEL`, `LLM_MODEL`, `TTS_MODEL`, `VLM_MODEL`, `EMBEDDING_MODEL`) or at runtime in staging/dev via headers (`X-ASR-Model`, `X-LLM-Model`, `X-TTS-Model`, `X-VLM-Model`):

| Slot | Candidates | Env Credentials / Notes |
|---|---|---|
| **ASR** | `mock`, `sarvam:saaras-v4-codemix`, `sarvam:saaras-v4-translate`, `gemini:gemini-2.5-flash-lite-audio`, `gemini:gemini-2.5-flash-audio`, `whisper:whisper-large-v3-turbo`, `bhashini:indic-conformer` | `SARVAM_API_KEY`, `GEMINI_API_KEY`, `OPENAI_API_KEY`, `BHASHINI_API_KEY` + `BHASHINI_USER_ID` |
| **LLM** | `mock`, `ollama:qwen2.5:7b`, `gemini:gemini-2.5-flash`, `gemini:gemini-2.5-flash-lite`, `sarvam:sarvam-105b` | `OLLAMA_LIVE=1` + `OLLAMA_BASE_URL` for local Ollama, or cloud keys |
| **TTS** | `mock`, `sarvam:bulbul-v4-flash` (`ml-IN` auto-routes to `bulbul:v3`), `gemini:gemini-2.5-flash-preview-tts`, `gemini:gemini-2.5-pro-preview-tts`, `bhashini:tts` | Live server TTS (`POST /v1/compiler/tts`) with browser fallback notice |
| **VLM** | `mock`, `gemini:gemini-2.5-flash-lite`, `gemini:gemini-2.5-flash`, `sarvam:sarvam-vision-2.1` | Strict **A08** zero-tool sandbox (`tools` omitted on all requests) |
| **Embeddings** | `ollama:nomic-embed-text`, `gemini:gemini-embedding-001` | Normalized 768-dim vectors matching `policy_chunks.embedding VECTOR(768)` |

When `APP_ENV` is `development` or `test` and a provider's API key is blank, adapters automatically fall back to deterministic `dry-run` mode so teammates can switch Arena dropdowns with zero billing surprises. In `production`/`staging`, missing credentials raise immediately and header overrides are blocked.

---

## Model Arena Shootout & Verification Gates

```powershell
# Run 30-utterance trilingual / 6-language Arena evaluation
cd backend
.\.venv\Scripts\python.exe ..\evals\run_model_arena.py --table

# Backend lint, OpenAPI check, and full live Postgres RLS + A01-A22 suite
.\.venv\Scripts\ruff.exe check app tests scripts
.\.venv\Scripts\python.exe scripts/export_openapi.py --check
$env:RUN_LIVE_DB_TESTS="1"; .\.venv\Scripts\pytest.exe -v

# Frontend contract sync, typecheck, Vitest, PWA build & Playwright E2E
cd ..\frontend
npm run generate:api
npm run typecheck
npm run test
npm run build
npx playwright test --reporter=list
```
