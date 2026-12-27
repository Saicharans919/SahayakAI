"""Hard read-only ingress for the *public fictional* Render preview.

No catch-all API mounting, data operations, auth, provider endpoints or developer docs.
The existing backend still supplies its real public metadata and startup validation.
"""
from __future__ import annotations

import os
from pathlib import Path

from starlette.responses import FileResponse, JSONResponse, PlainTextResponse
from starlette.datastructures import MutableHeaders

from bootstrap import DB, FIXED, MODE, OFF_FLAGS, PROVIDER_CONFIG, ROLE, connect, make_url, safe_origin

STATIC_TOP = {"index.html", "manifest.webmanifest", "sw.js", "registerSW.js", "icon.svg"}
ASSET_EXTENSIONS = {".js", ".css", ".woff", ".woff2", ".svg", ".png", ".webp", ".ico", ".jpg", ".jpeg"}
META = {"/health", "/v1/config/bootstrap"}
CSP = (
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
    "font-src 'self'; img-src 'self' data:; connect-src 'none'; worker-src 'self'; "
    "manifest-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'none'"
)


def assert_runtime(env: dict[str, str]) -> None:
    if (env.get("RENDER_STAGING_MODE") != MODE or env.get("RENDER_STAGING_BOOTSTRAPPED") != MODE
            or env.get("RENDER_STAGING_ADMIN_URL") or env.get("RENDER_STAGING_APP_PASSWORD")
            or env.get("DATABASE_ADMIN_URL") != ""
            or any(env.get(k, "").lower() != v for k, v in FIXED.items())
            or any(env.get(key) for key in PROVIDER_CONFIG)
            or any(env.get(key, "false").lower() != "false" for key in OFF_FLAGS)
            or env.get("CORS_ORIGINS") != safe_origin(env)):
        raise RuntimeError("Fictional staging runtime boundary is not established")
    runtime = make_url(env.get("DATABASE_URL", ""))
    if runtime.username != ROLE or runtime.database != DB or not runtime.password:
        raise RuntimeError("Restricted runtime database URL required")


def static_files(root: Path) -> dict[str, Path]:
    root = root.resolve()
    files = {}
    for file in root.rglob("*"):
        if not file.is_file() or file.is_symlink() or root not in file.resolve().parents:
            continue
        relative = file.relative_to(root).as_posix()
        top = relative in STATIC_TOP or (file.parent == root and relative.startswith("workbox-") and file.suffix == ".js")
        hashed_asset = relative.startswith("assets/") and file.suffix in ASSET_EXTENSIONS
        if top or hashed_asset:
            files["/" + relative] = file
    for required in ("/index.html", "/sw.js", "/manifest.webmanifest", "/registerSW.js"):
        if required not in files:
            raise RuntimeError("Production PWA artifact incomplete")
    files["/"] = files["/index.html"]
    return files


class FictionalPreview:
    def __init__(self, backend, root: Path, readiness):
        self.backend = backend
        self.files = static_files(root)
        self.readiness = readiness

    async def __call__(self, scope, receive, send):
        if scope["type"] == "lifespan":
            return await self.backend(scope, receive, send)
        if scope["type"] == "websocket":
            return await send({"type": "websocket.close", "code": 1008})
        if scope["type"] != "http":
            raise RuntimeError("Unsupported ASGI scope")
        path = scope.get("path", "")
        raw = scope.get("raw_path", b"")
        method = scope.get("method")
        # A single exact path representation. Encoded separators, traversal,
        # trailing slash, aliases or unknown paths never reach the backend.
        canonical = raw == path.encode("ascii", errors="replace") and "%" not in path and "\\" not in path

        async def secured(message):
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                headers["Content-Security-Policy"] = CSP.replace("connect-src 'none'", "connect-src 'self'") if path == "/sw.js" and canonical else CSP
                headers["Permissions-Policy"] = "microphone=(), camera=(), geolocation=()"
                headers["X-Content-Type-Options"] = "nosniff"
                headers["Referrer-Policy"] = "no-referrer"
                headers["X-Frame-Options"] = "DENY"
                headers["X-Robots-Tag"] = "noindex, nofollow"
                if canonical and path.startswith("/assets/") and path in self.files and method in ("GET", "HEAD"):
                    headers["Cache-Control"] = "public, max-age=31536000, immutable"
                elif canonical and path == "/sw.js" and method in ("GET", "HEAD"):
                    headers["Cache-Control"] = "no-cache"
                    headers["Service-Worker-Allowed"] = "/"
                else:
                    headers["Cache-Control"] = "no-store"
            await send(message)

        if not canonical or method not in {"GET", "HEAD"}:
            # No request body is read or forwarded for any claimed auth/transaction action.
            response = JSONResponse({"error": {"code": "FICTIONAL_PREVIEW_ONLY",
                                               "message_en": "Only fictional, no-write practice is available."}}, status_code=403)
        elif path == "/ready" and not scope.get("query_string"):
            try:
                ok = await self.readiness()
            except Exception:
                ok = False
            response = JSONResponse({"status": "ready" if ok else "unavailable",
                                     "mode": MODE, "account_actions": False}, status_code=200 if ok else 503)
        elif method == "GET" and path in META and not scope.get("query_string"):
            # Strip cookies, Authorization and all custom override headers. This
            # exact metadata subset is anonymous and does not need any credentials.
            bare = dict(scope, headers=[(k, v) for k, v in scope.get("headers", []) if k.lower() in
                                       {b"host", b"accept", b"accept-language", b"origin"}])
            return await self.backend(bare, receive, secured)
        elif path == "/robots.txt" and not scope.get("query_string"):
            response = PlainTextResponse("User-agent: *\nDisallow: /\n")
        elif path in self.files:
            # Workbox precache requests may append a hashed revision query.
            response = FileResponse(self.files[path])
        else:
            response = JSONResponse({"error": {"code": "FICTIONAL_PREVIEW_ONLY",
                                               "message_en": "Only fictional, no-write practice is available."}}, status_code=404)
        return await response(scope, receive, secured)


async def ready() -> bool:
    conn = await connect(make_url(os.environ["DATABASE_URL"]))
    try:
        return bool(await conn.fetchval("SELECT current_user=$1 AND current_database()=$2", ROLE, DB))
    finally:
        await conn.close()


assert_runtime(dict(os.environ))
from app.main import app as backend_app
app = FictionalPreview(backend_app, Path(os.environ["STAGING_STATIC_DIR"]), ready)
