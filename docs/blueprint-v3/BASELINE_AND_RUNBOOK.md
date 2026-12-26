# Baseline and release gates

This is a **regression baseline**, not a release certificate. It covers the inherited backend and web client, before the new blueprint's runtime features. The Android scaffold and later edits require their own results.

## What was actually tested

On 20 December 2026 (India time), the 283 allowlisted working-tree files used for this run matched checkpoint `f4bbd35` on `feat/sahayakai-os-v2`, including work that had been untracked when the snapshot was taken. Each was independently compared against its Git blob after normalizing line endings. The working source was copied, not reset or replaced.

| Check in the isolated copy | Result |
| --- | --- |
| `uv run python scripts/export_openapi.py --check`, actual export, then `--check` again | All three passed. Canonical schema unchanged. |
| `uv run pytest -q` | 289 passed, 17 database-dependent checks skipped, 1 upstream Starlette/httpx deprecation warning. |
| `npm run generate:api` | Passed. Generated types match checkpoint. |
| `npm run typecheck` | Passed. |
| `npm run test` | 101 passed across 23 test files. |
| `npm run build` | Passed. Service worker generated; 26 precache entries, 1,924.58 KiB. |

Tools in this run: CPython 3.12.16, uv 0.13.15, pytest 8.4.2, Node 26.14.0, npm 11.21.3. The Vite production build warned about the 926.30 kB main JS chunk (262.47 kB gzipped). Treat it as a measured starting point for low-data improvements, not proof of acceptable loading time on a founder's phone.

Canonical SHA-256 values (UTF-8, CRLF normalized to LF):

- `backend/openapi.json`: `a8d5a8b8ba1839eec19ebad12be70ccc36c03262ef9e99edbb5bb66dfec955ed`
- `frontend/src/api/schema.d.ts`: `fbdbd906c4fe818063618592f950b81e9312e48c1593c3b99c93ffc5620105a0`

## How to repeat a development gate

1. **Capture the work being tested.** Use a fresh temporary directory per revision; never reuse a previous mirror as evidence for later changes. Record `git rev-parse HEAD` and the allowlisted source-content digest. `git archive HEAD` alone drops uncommitted/untracked work. Use `git ls-files -co --exclude-standard -z` to list candidates, intersect with an explicit source allowlist, reject symlinks that resolve outside the project, then copy files without modifying the originals.
2. **Copy source, not the workstation.** Include application/test source, synthetic eval fixtures, policy/domain packs, schema, manifests, lockfiles, migrations, public web icon and frontend source required by that wave. Exclude **every** `.env*`, credential, log, local DB, user data, recording, exported document, build output, personal browser profile, and cache. If new corpus or fixtures are required, inspect the intended content class before extending the allowlist. Don't copy the entire repo or user profile.
3. **Make the process isolated before importing the application.** Use an environment allowlist, a new private home and temp/cache directories, explicit mock provider slots, and no credentials. Use `APP_ENV=test`, `RUN_LIVE_DB_TESTS=0`, `RUN_LIVE_GEMINI_TESTS=0`, and `RUN_MUTATING_QA_E2E=0`. Override both database URLs with a synthetic unreachable target. Block outbound networking, including existing localhost backends/DBs. A flag alone is **not** isolation: settings loads dotenv at import time, and an inherited hygiene test probes the configured DB even when the live flag is off.
4. **Use pinned, already provisioned dependencies.** Keep private Python entry points and private writable JS dependencies/caches; disable sync, downloads, and registry access. For this run, the private Python environment reused installed packages read-only and Node dependencies were copied. Python/Node connection guards stopped application TCP connections; mocked ASGI/DOM tests did not contact shared services. In disposable CI, an isolated no-egress worker is preferable. Do not symlink writable test caches back into the checkout.
5. **Run the actual interfaces** from the mirror, not the live project:

   ```powershell
   # Inside the mirror's backend/
   uv run python scripts/export_openapi.py --check
   uv run python scripts/export_openapi.py
   uv run python scripts/export_openapi.py --check
   uv run pytest -q
   # Inside the mirror's frontend/
   npm run generate:api
   npm run typecheck
   npm run test
   npm run build
   ```

   Compare regenerated schema **and** types with the pre-run live snapshot, not only with another run of the generator. When an interface change is intentional, test the new contract first on the copy, then regenerate through the official exporters for the reviewed source change. Never edit generated outputs by hand. Fail if any required command fails; don't count a skipped check as a pass.

## Gates not exercised by that run

- **Persistence and data isolation:** require an explicitly disposable PostgreSQL 16 + pgvector database, migrations, separate app/admin test roles, and synthetic founders. Verify isolation, idempotent approvals, reload, and cleanup. No native Postgres tools or disposable endpoint were established by this gate. The Docker client being on PATH does not establish a safe test database. Never seed/reset a shared developer service as a substitute.
- **Browser behavior:** the built PWA is not a browser test. Follow up with a clean test-only browser profile, fixture-backed API or private test stack, and a distinct loopback port; prevent fallback to shared ports 4173/5173/8000. Exercise mobile and desktop, multiple scripts, blocked microphone, offline/reconnect, and independent approvals. Capture only synthetic, non-identifying artifacts.
- **Real providers:** no live Gemini/speech request was made, and no provider key was read. Measure provider quality, failures and cost separately with consented synthetic material and an approved non-production account.
- **Android:** Java, Gradle, adb and sdkmanager were not found on PATH, and standard SDK/Android Studio folders and SDK/JDK environment variables were not found in this environment. No native lint, Gradle build, emulator, device installation, signing, or TalkBack session was verified. Confirm the lane's pinned wrapper/JDK/SDK and a disposable emulator or consented test device first. A web build or hand-authored APK metadata is not evidence of an Android build or device accessibility.
- **Release:** record exact tested commit plus working-tree fingerprint, scope, nonzero exits, skips and the owner of remaining gates. Never equate synthetic provider output or number of green unit tests with production readiness.
