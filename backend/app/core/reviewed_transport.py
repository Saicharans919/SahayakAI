"""Keep sensitive catalogue lookups non-cacheable through error handling too."""
from fastapi.middleware.cors import CORSMiddleware
from starlette.datastructures import MutableHeaders

DISPLAY_DAY_HEADER = "X-Sahayak-Display-Day"
DAILY_ACTION_BASIS_HEADER = "X-Sahayak-Daily-Action-Basis"
DAILY_ACTION_BASIS = "recorded-trigger-rank-only-v1"
_DAILY = "/v1/ops/daily-actions"
_PATHS = {"/v1/policy/work-area/catalogue", "/v1/policy/work-area/catalogue/desk-preview"}


class _PrivateDeskReads:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or scope.get("path") not in (_PATHS | {_DAILY, "/v1/ops/shopping-list"}):
            return await self.app(scope, receive, send)

        async def mark(message):
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                headers["Cache-Control"] = "private, no-store"
                # CORS has already applied the configured origin check. Advertise
                # only this route's optional marker, only when that result exists.
                if (scope.get("path") == _DAILY and headers.get(DAILY_ACTION_BASIS_HEADER) == DAILY_ACTION_BASIS
                        and headers.get("Access-Control-Allow-Origin")):
                    enabled = [v.strip() for v in headers.get("Access-Control-Expose-Headers", "").split(",") if v.strip()]
                    if DAILY_ACTION_BASIS_HEADER.lower() not in {h.lower() for h in enabled}:
                        headers["Access-Control-Expose-Headers"] = ", ".join([*enabled, DAILY_ACTION_BASIS_HEADER])
            await send(message)
        await self.app(scope, receive, mark)


def install_reviewed_transport(app, allowed_origins):
    # Keep existing allowed origins, credentials, request methods/headers.
    # The only additional script-readable response header is the civil-day stamp.
    app.add_middleware(CORSMiddleware, allow_origins=allowed_origins,
                       allow_credentials=True, allow_methods=["*"], allow_headers=["*"],
                       expose_headers=[DISPLAY_DAY_HEADER])
    app.add_middleware(_PrivateDeskReads)  # final narrow response treatment after CORS
