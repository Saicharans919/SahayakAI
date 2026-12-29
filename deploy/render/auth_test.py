"""Bounded normal-app auth ingress; real backend, no fictional adapter."""
from __future__ import annotations
import asyncio
import json
import os
import re
import secrets
import time
from pathlib import Path

import asyncpg
from starlette.datastructures import Headers, MutableHeaders
from starlette.responses import FileResponse, JSONResponse, PlainTextResponse
from auth_test_bootstrap import ACCOUNT_IDS, DB, GENERATION, GENERATION_ENV, MODE, ROLE, TEST_FIXED, PASSWORD_FIELDS, PHONE_DIGEST_FIELDS
from bootstrap import OFF_FLAGS, PROVIDER_CONFIG, make_url, safe_origin
from app.core.auth_test_records import operation,validate,grant_scope

PUBLIC = {"/health","/v1/config/bootstrap"}
READS = {"/v1/auth/me","/v1/auth/session","/v1/context/business-profile",
 "/v1/context/business-profile/reviewed-basis","/v1/context/facts","/v1/context/capital-firewall",
 "/v1/consents","/v1/ops/inventory","/v1/ops/orders","/v1/ops/udhaar","/v1/ops/daily-actions",
 "/v1/ops/shopping-list","/v1/finance/scenarios","/v1/venture-cases","/v1/policy/rules",
 "/v1/policy/work-area/catalogue","/v1/cofounder/founder-turn/interpretation",
 "/v1/pilot/competitors","/v1/pilot/experiments","/v1/pilot/demand-range","/v1/connect/resources",
 "/v1/connect/referrals","/v1/documents","/v1/documents/status-history","/v1/ventures/catalogue"}
UUID_PATH=r"[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}"
READ_PATTERNS=re.compile(rf"/v1/(?:venture-cases/{UUID_PATH}(?:/quotes)?|ops/orders/{UUID_PATH}/(?:projection|events/op-{UUID_PATH})|pilot/experiments/{UUID_PATH}/score)")
# Real account auth plus precisely reviewed synthetic record mutations.
WRITES={"/v1/auth/login","/v1/auth/logout"}
# Existing deterministic calculations only (no stored scenario, ledger or outbound work).
PREVIEWS={"/v1/finance/what-if/preview","/v1/finance/what-if/compare-quantities","/v1/ops/shopping-list","/v1/policy/work-area/catalogue/desk-preview","/v1/context/business-profile/preview","/v1/context/capital-firewall/preview"}
PREVIEW_PATTERN=re.compile(rf"/v1/venture-cases/{UUID_PATH}/decision-receipt")
STATIC_TOP={"index.html","manifest.webmanifest","sw.js","registerSW.js","icon.svg"}
EXT={".js",".css",".woff",".woff2",".svg",".png",".webp",".ico",".jpg",".jpeg"}
CSP=("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; "
     "img-src 'self' data:; connect-src 'self'; worker-src 'self'; manifest-src 'self'; "
     "object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'none'")

def assert_runtime(env):
    if (env.get("RENDER_AUTH_TEST_MODE")!=MODE or env.get("RENDER_AUTH_TEST_BOOTSTRAPPED")!=MODE
        or env.get(GENERATION_ENV)!=GENERATION
        or not re.fullmatch("[a-f0-9]{64}",env.get("RENDER_AUTH_TEST_BOOT",""))
        or any(env.get(k) for k in ("RENDER_AUTH_TEST_SOURCE_ADMIN_URL","RENDER_AUTH_TEST_APP_PASSWORD",*PASSWORD_FIELDS))
        or any(env.get(k,"").lower()!=v for k,v in TEST_FIXED.items() if k!="REVOCATION_BARRIER_PATH")
        or env.get("DATABASE_ADMIN_URL")!="" or env.get("CORS_ORIGINS")!=safe_origin(env)
        or any(env.get(k) for k in PROVIDER_CONFIG)
        or any(env.get(k,"false").lower()!="false" for k in OFF_FLAGS)):
        raise RuntimeError("Authenticated-test boundary not established")
    url=make_url(env.get("DATABASE_URL",""))
    if url.database!=DB or url.username!=ROLE or not url.password:
        raise RuntimeError("Wrong test runtime URL")
    digests=tuple(env.get(k,"") for k in PHONE_DIGEST_FIELDS)
    if (any(not re.fullmatch(r"[a-f0-9]{64}",v) for v in digests) or digests[0]==digests[1]):
        raise RuntimeError("Installed synthetic phone directory unavailable")

def static_files(root):
    root=root.resolve()
    files={}
    for file in root.rglob("*"):
        if not file.is_file() or file.is_symlink() or root not in file.resolve().parents: continue
        name=file.relative_to(root).as_posix()
        if name in STATIC_TOP or (file.parent==root and name.startswith("workbox-") and file.suffix==".js") or (name.startswith("assets/") and file.suffix in EXT):
            files["/"+name]=file
    if not {"/index.html","/sw.js","/manifest.webmanifest","/registerSW.js"}<=files.keys():
        raise RuntimeError("Incomplete PWA artifact")
    files["/"]=files["/index.html"]
    return files

# Render's HTTP probe timeout is five seconds. Never cache a ready answer,
# skip the barrier, or allow a slow DB connect/command to consume that budget.
_READY_TIMEOUT_SECONDS = 3.5
_last_ready_state = None


def _ready_transition(reason: str, start: float) -> bool:
    global _last_ready_state
    ok = reason == "ready"
    if reason != _last_ready_state:
        elapsed = min(10000, max(0, round((time.monotonic() - start) * 1000)))
        print(f"Auth-test g2 readiness: {'ready' if ok else 'held'} reason={reason} elapsed_ms={elapsed}", flush=True)
        _last_ready_state = reason
    return ok


async def current_boot():
    start = time.monotonic()
    reason = "db_unavailable"
    try:
        async with asyncio.timeout(_READY_TIMEOUT_SECONDS):
            path = Path(os.environ["REVOCATION_BARRIER_PATH"])
            if not path.is_file() or path.is_symlink():
                return _ready_transition("barrier_missing", start)
            from app.core.revocation_barrier import is_barrier_healthy
            if not await asyncio.to_thread(is_barrier_healthy):
                return _ready_transition("barrier_unhealthy", start)
            if not path.is_file() or path.is_symlink():
                return _ready_transition("barrier_missing", start)
            url = make_url(os.environ["DATABASE_URL"])
            conn = await asyncpg.connect(
                host=url.host, port=url.port or 5432, user=url.username,
                password=url.password, database=url.database,
                ssl=url.query.get("ssl", "require"), timeout=2.5, command_timeout=2.0,
            )
            try:
                row = await conn.fetchrow("""
                    SELECT generation,boot,current_user AS runtime_role,current_database() AS runtime_db
                    FROM public.sahayak_auth_test_install_g2 WHERE mode=$1""", MODE)
                if not row or row["generation"] != GENERATION:
                    reason = "generation_mismatch"
                elif row["runtime_role"] != ROLE or row["runtime_db"] != DB:
                    reason = "runtime_identity_mismatch"
                elif not isinstance(row["boot"], str) or not secrets.compare_digest(
                    row["boot"], os.environ["RENDER_AUTH_TEST_BOOT"]
                ):
                    reason = "boot_mismatch"
                else:
                    reason = "ready"
            finally:
                # Do not spend the health deadline on asynchronous close traffic.
                conn.terminate()
    except TimeoutError:
        reason = "probe_timeout"
    except Exception:
        # Closed reason only. Do not log DSN, secrets, SQL errors or identifiers.
        reason = "db_unavailable"
    return _ready_transition(reason, start)

def denied(code="TEST_ACTION_UNAVAILABLE",status=403):
    return JSONResponse({"error":{"code":code,"message_en":"Use the provided test accounts and reviewed test records only. Prefix invented labels and notes with Test. No personal details, real payments or external actions.",
      "message_te":"ఈ పరీక్షలో నిజమైన ఖాతాలు, లావాదేవీలు లేదా బయటి సేవలు లేవు.",
      "message_hi":"इस परीक्षण में असली खाते, लेनदेन या बाहरी सेवाएँ नहीं हैं।"}},status_code=status)

async def bounded_data(receive,headers,limit):
    if headers.get("content-type","").split(";")[0].strip().lower()!="application/json": return None
    buf=bytearray()
    while True:
        event=await receive()
        if event["type"]!="http.request": return None
        buf.extend(event.get("body",b""))
        if len(buf)>limit: return None
        if not event.get("more_body"): break
    def unique(pairs):
        result={}
        for k,v in pairs:
            if k in result: raise ValueError("Duplicate key")
            result[k]=v
        return result
    def no_constant(_):raise ValueError("Invalid constant")
    try: body=json.loads(buf,object_pairs_hook=unique,parse_constant=no_constant)
    except (ValueError,UnicodeError,RecursionError): return None
    return body

async def bounded_login(receive,headers):
    body=await bounded_data(receive,headers,512)
    if (not isinstance(body,dict) or set(body)!={"phone","password"}
        or body["phone"] not in ACCOUNT_IDS or not isinstance(body["password"],str)
        or not 6<=len(body["password"])<=128): return None
    return json.dumps(body,separators=(",",":")).encode()

class AuthTest:
    def __init__(self,backend,root):
        self.backend=backend; self.files=static_files(root)

    async def __call__(self,scope,receive,send):
        if scope["type"]=="lifespan": return await self.backend(scope,receive,send)
        if scope["type"]=="websocket": return await send({"type":"websocket.close","code":1008})
        if scope["type"]!="http": raise RuntimeError("Unexpected scope")
        path=scope.get("path",""); method=scope.get("method","")
        raw=scope.get("raw_path",b"")
        canonical=raw==path.encode("ascii",errors="replace") and "%" not in path and "\\" not in path
        headers=Headers(scope=scope)
        async def secured(message):
            if message["type"]=="http.response.start":
                h=MutableHeaders(scope=message)
                h["Content-Security-Policy"]=CSP
                h["Permissions-Policy"]="microphone=(self), on-device-speech-recognition=(self), camera=(), geolocation=()"
                h["X-Content-Type-Options"]="nosniff"
                h["Referrer-Policy"]="no-referrer"
                h["X-Frame-Options"]="DENY"
                h["X-Robots-Tag"]="noindex, nofollow"
                if path=="/sw.js" and canonical and method=="GET":
                    h["Cache-Control"]="no-cache"; h["Service-Worker-Allowed"]="/"
                elif canonical and path.startswith("/assets/") and path in self.files and method in {"GET","HEAD"}:
                    h["Cache-Control"]="public, max-age=31536000, immutable"
                else: h["Cache-Control"]="private, no-store"
            await send(message)
        async def healthy():
            try: return await current_boot()
            except Exception: return False
        if not canonical: response=denied()
        elif method=="GET" and path=="/ready" and not scope.get("query_string"):
            ok=await healthy()
            response=JSONResponse({"status":"ready" if ok else "unavailable","mode":MODE,"generation":GENERATION,"account_actions":"synthetic_login_logout_only"},status_code=200 if ok else 503)
        elif method=="GET" and path=="/robots.txt": response=PlainTextResponse("User-agent: *\nDisallow: /\n")
        elif method in {"GET","HEAD"} and path in self.files: response=FileResponse(self.files[path])
        elif method=="GET" and path in PUBLIC and not scope.get("query_string"):
            bare=dict(scope,headers=[(k,v) for k,v in scope.get("headers",[]) if k.lower() in {b"host",b"accept",b"accept-language",b"origin"}])
            return await self.backend(bare,receive,secured)
        elif (method=="GET" and (path in READS or READ_PATTERNS.fullmatch(path))) or (method=="POST" and (path in WRITES or path in PREVIEWS or PREVIEW_PATTERN.fullmatch(path) or operation(method,path))):
            # One authorized browser origin, explicit adult gate, strict cookie
            # auth. Never accept caller-selected bearer/provider headers.
            if headers.get("x-sahayak-audience")!="adult" or headers.get("authorization") or (headers.get("origin") and headers.get("origin")!=os.environ["CORS_ORIGINS"]):
                response=denied()
            elif not await healthy(): response=denied("TEST_BOOT_UNAVAILABLE",503)
            elif method=="POST" and (headers.get("origin")!=os.environ["CORS_ORIGINS"] or scope.get("query_string")):
                response=denied()
            elif path=="/v1/auth/login":
                body=await bounded_login(receive,headers)
                if body is None: response=denied("TEST_ID_REQUIRED")
                else:
                    sent=False
                    async def replay():
                        nonlocal sent
                        if not sent:
                            sent=True
                            return {"type":"http.request","body":body,"more_body":False}
                        return await receive()
                    # Canonical parsed body, including exact test ID; no duplicate/hidden fields.
                    rewritten=dict(scope,headers=[(k,v) for k,v in scope.get("headers",[]) if k.lower()!=b"content-length"]+[(b"content-length",str(len(body)).encode())])
                    return await self.backend(rewritten,replay,secured)
            elif operation(method,path):
                kind=operation(method,path)
                body=await bounded_data(receive,headers,8192)
                try: valid=validate(kind,body)
                except (ValueError,TypeError,KeyError,OverflowError):valid=False
                if not valid: response=denied("TEST_RECORD_REVIEW_REQUIRED",422)
                else:
                    data=json.dumps(body,separators=(",",":"),ensure_ascii=False).encode()
                    sent=False
                    async def replay_record():
                        nonlocal sent
                        if not sent:
                            sent=True
                            return {"type":"http.request","body":data,"more_body":False}
                        return await receive()
                    rewritten=grant_scope(scope,kind)
                    rewritten["headers"]=[(k,v) for k,v in scope.get("headers",[]) if k.lower()!=b"content-length"]+[(b"content-length",str(len(data)).encode())]
                    return await self.backend(rewritten,replay_record,secured)
            else: return await self.backend(scope,receive,secured)
        else: response=denied(status=403 if method not in {"GET","HEAD"} else 404)
        return await response(scope,receive,secured)

assert_runtime(dict(os.environ))
# Consume exactly two fixed-format digests minted by bootstrap. The legacy
# signing key is never installed; no environment override reaches the core.
from app.core.security import _install_auth_test_phone_digests
_install_auth_test_phone_digests(tuple(os.environ.pop(k) for k in PHONE_DIGEST_FIELDS))
from app.main import app as backend_app
app=AuthTest(backend_app,Path(os.environ["STAGING_STATIC_DIR"]))
