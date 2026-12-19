"""Uniform trilingual exception types and FastAPI error handlers."""

import logging
from typing import Any

from fastapi import FastAPI, Request, status
from fastapi.responses import JSONResponse

logger = logging.getLogger(__name__)

_DEFAULT_ERROR_HI = "अनुरोध पूरा नहीं हो सका। कृपया फिर कोशिश करें।"
_DEFAULT_INTERNAL_HI = "सर्वर में अनपेक्षित त्रुटि हुई। कृपया फिर कोशिश करें।"


class SahayakError(Exception):
    """Structured domain exception carrying English, Telugu, and Hindi messages."""

    def __init__(
        self,
        *,
        code: str,
        message_en: str,
        message_te: str,
        message_hi: str | None = None,
        status_code: int = status.HTTP_400_BAD_REQUEST,
        details: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(message_en)
        self.code = code
        self.message_en = message_en
        self.message_te = message_te
        self.message_hi = message_hi or _DEFAULT_ERROR_HI
        self.status_code = status_code
        self.details = details or {}


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(SahayakError)
    async def handle_sahayak_error(_request: Request, exc: SahayakError) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "error": {
                    "code": exc.code,
                    "message_en": exc.message_en,
                    "message_te": exc.message_te,
                    "message_hi": exc.message_hi,
                    "details": exc.details,
                }
            },
        )

    @app.exception_handler(Exception)
    async def handle_unexpected_error(_request: Request, exc: Exception) -> JSONResponse:
        # Runs inside Starlette ExceptionMiddleware (inside CORSMiddleware) so CORS headers persist.
        logger.exception("Unhandled server exception: %s", type(exc).__name__)
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={
                "error": {
                    "code": "INTERNAL_SERVER_ERROR",
                    "message_en": "An unexpected server error occurred. Please retry.",
                    "message_te": "సర్వర్‌లో అనుకోని లోపం వచ్చింది. మళ్లీ ప్రయత్నించండి.",
                    "message_hi": _DEFAULT_INTERNAL_HI,
                    "details": {},
                }
            },
        )
