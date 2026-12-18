"""Uniform bilingual exception types and FastAPI error handlers."""

from typing import Any

from fastapi import FastAPI, Request, status
from fastapi.responses import JSONResponse


class SahayakError(Exception):
    """Structured domain exception carrying English and plain-Telugu messages."""

    def __init__(
        self,
        *,
        code: str,
        message_en: str,
        message_te: str,
        status_code: int = status.HTTP_400_BAD_REQUEST,
        details: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(message_en)
        self.code = code
        self.message_en = message_en
        self.message_te = message_te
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
                    "details": exc.details,
                }
            },
        )
