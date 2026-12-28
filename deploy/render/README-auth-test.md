# Separate normal-app authenticated test on Render

This is not the fictional fixture and is not production onboarding. Build the regular SahayakAI frontend with VITE_USE_COOKIE_SESSION=true, VITE_RENDER_READ_ONLY_STAGING=false and explicit VITE_RENDER_AUTH_TEST=true. It calls actual FastAPI login/session/me/logout and reviewed owner read/preview endpoints and uses PostgreSQL sessions and RLS. Existing public fictional preview and its database are unchanged.

## Free configuration

Use the existing Render project/workspace, a separate Free Docker Web Service, branch deploy/render-auth-test, Dockerfile deploy/render/Dockerfile.auth-test, root Docker context, Singapore, health path /ready, auto deploy off, and separate configuration render-auth-test.yaml. Do not apply the old fictional Blueprint. Check shared free instance-hour/network/build allowance and database expiration before creating anything. No paid resources or public database port.

[Render multiple logical databases](https://render.com/docs/postgresql-creating-connecting#adding-multiple-databases-to-a-single-instance) describes CREATE DATABASE in the same instance. Free account permits one free PostgreSQL instance. Configure existing internal managed administrator URL only in RENDER_AUTH_TEST_SOURCE_ADMIN_URL. Startup creates only sahayakai_auth_test database and independent sahayak_auth_test_app role; removes admin and seed passwords from serving process. It refuses any unmarked existing logical DB. Hosted permission to create DB and extensions remains a startup gate; if denied keep held, never BYPASSRLS, reuse existing demo DB or elevate runtime. Local proof template preinstalls extensions in its own fresh disposable PG16 cluster only.

Set remaining flags exactly per separate config, generate distinct strong secrets for RENDER_AUTH_TEST_APP_PASSWORD, RENDER_AUTH_TEST_PASSWORD_A, RENDER_AUTH_TEST_PASSWORD_B and JWT_SECRET_KEY. Operator enters or generates test account passwords privately in Render, then selects Test A or B on the actual sign-in form. Never put passwords into source, chat, URL or screenshot. No registration or real phone collection, no live personal or business data. Two fixed non-real identities and initial synthetic venture records are clearly labeled. Each account has a different password and owner UUID.

## Isolation and supported features

- Real language and audience gate; adult opens actual login or original private guided journey. Real auth API, not a demo token or client-side fixture.
- Real cookie/CSRF, owner identity, private reads, seeded synthetic venture cases and allowed deterministic non-saving previews. No voice, live AI/provider calls, uploads, messaging, real finance transactions, public registration, erasure or business-record changes. Normal product may render controls unavailable in this test scope. Emergency stops, narrow ingress and DB grants prevent those actions. Actual business writes need separately reviewed test-data-only path.
- Forced tenant RLS stays active. Migration grants for old sahayak_app role are revoked inside the new test DB only. New role has no membership, ownership or elevated privilege. Read access to RLS rows, INSERT auth_sessions/audit_events, UPDATE only revoked_at on auth_sessions. Managed-role auth lookup is narrow exact-digest SECURITY DEFINER with transaction-local restricted scope, fixed search_path and role-specific SELECT policies in this separate DB. No unscoped tenant reads. Existing demo role credential remains unchanged.
- Free Render filesystem is not independent durable revocation storage for production. Required barrier stays active: initialized per-boot file, boot-specific derived HMAC key invalidates all previously issued test tokens on restart, DB boot marker holds prior serving instance before account rekeying. Test-only boundary forbids real account erasure and backup/restore, never represents actual durable production revocation. Do not restore backups or reuse this DB for real founders. Production requires separately reviewed durable revocation, live-data/privacy approval, provider evaluation, and operational release gates.
- Public test site technically reachable but only two pre-provisioned test IDs with their secret passwords authenticate. noindex is not an access control. No shared default password or guest-owner bypass.

## Local proof

Build only exact clean source and run dedicated disposable harness:

    $rev=git rev-parse HEAD
    docker build --label "org.opencontainers.image.revision=$rev" -t "sahayakai-render-auth-test:$rev" -f deploy/render/Dockerfile.auth-test .
    .\deploy\render\smoke-auth-test.ps1

Proof prints loopback URL, image ID, exact container/network names and temporary file path containing only randomly generated disposable test credentials. Never dump file into logs/chat. Browser QA should use it in memory and verify real login, distinct owner records/cross-owner denial, absent bearer storage and CSRF protection, logout/replay, restart invalidation, blocked registration/business writes, no outside/media calls. Remove only those exact proof resources and specific temp credential file after independent review.
