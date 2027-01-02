"""Keep sensitive catalogue, auth, consent, venture-case, and planner responses non-cacheable."""
from fastapi.middleware.cors import CORSMiddleware
from starlette.datastructures import MutableHeaders

DISPLAY_DAY_HEADER = "X-Sahayak-Display-Day"
DAILY_ACTION_BASIS_HEADER = "X-Sahayak-Daily-Action-Basis"
DAILY_ACTION_BASIS = "recorded-trigger-rank-only-v1"
CREDIT_BASIS_HEADER = "X-Sahayak-Credit-Basis"
CREDIT_BASIS = "owner-linked-reversals-v1"
_CREDIT = "/v1/ops/udhaar"
_DAILY = "/v1/ops/daily-actions"
_PATHS = {"/v1/policy/work-area/catalogue", "/v1/policy/work-area/catalogue/desk-preview"}
_PRIVATE_PREFIXES = (
    "/v1/auth",
    "/v1/cofounder/planner",
    "/v1/venture-cases",
    "/v1/consents",
)


def _is_private_prefix(path: str) -> bool:
    return any(path == p or path.startswith(p + "/") for p in _PRIVATE_PREFIXES)


def _merge_vary(headers: MutableHeaders, required: tuple[str, ...]) -> None:
    existing = [v.strip() for v in headers.get("Vary", "").split(",") if v.strip()]
    seen = {v.lower() for v in existing}
    for token in required:
        if token.lower() not in seen:
            existing.append(token)
            seen.add(token.lower())
    if existing:
        headers["Vary"] = ", ".join(existing)


class _PrivateDeskReads:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        path = scope.get("path") or ""
        is_desk_path = path in (_PATHS | {_DAILY, _CREDIT, "/v1/ops/shopping-list"})
        is_private = _is_private_prefix(path)

        async def mark(message):
            owner_checked = bool(scope.get("state", {}).get("cookie_owner_checked"))
            if message["type"] == "http.response.start" and (is_desk_path or is_private or owner_checked):
                headers = MutableHeaders(scope=message)
                headers["Cache-Control"] = "private, no-store"
                if is_private or owner_checked:
                    headers["Pragma"] = "no-cache"
                    _merge_vary(headers, ("Cookie", "Authorization", "X-Sahayak-Expected-Owner"))
                # CORS has already applied the configured origin check. Advertise
                # only this route's optional marker, only when that result exists.
                markers = {_DAILY: (DAILY_ACTION_BASIS_HEADER, DAILY_ACTION_BASIS),
                           _CREDIT: (CREDIT_BASIS_HEADER, CREDIT_BASIS)}
                marker = markers.get(path)
                if marker and headers.get(marker[0]) == marker[1] and headers.get("Access-Control-Allow-Origin"):
                    enabled = [v.strip() for v in headers.get("Access-Control-Expose-Headers", "").split(",") if v.strip()]
                    if marker[0].lower() not in {h.lower() for h in enabled}:
                        headers["Access-Control-Expose-Headers"] = ", ".join([*enabled, marker[0]])
            await send(message)
        await self.app(scope, receive, mark)


def install_reviewed_transport(app, allowed_origins):
    # Keep existing allowed origins, credentials, request methods/headers.
    # The only additional script-readable response header is the civil-day stamp.
    app.add_middleware(CORSMiddleware, allow_origins=allowed_origins,
                       allow_credentials=True, allow_methods=["*"], allow_headers=["*"],
                       expose_headers=[DISPLAY_DAY_HEADER])
    app.add_middleware(_PrivateDeskReads)  # final narrow response treatment after CORS
