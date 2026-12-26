"""Local-only draft endpoints. Never publish, submit, verify settlement or change a ledger."""

from fastapi import APIRouter, Depends, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute

from app.core.rate_limit import rate_limit_dependency
from app.core.security import get_optional_founder_id
from app.services.integrations.drafts import (
    CatalogDraftRequest,
    CatalogDraftResult,
    PortalPrepRequest,
    PortalPrepResult,
    ReceiptPreviewRequest,
    ReceiptPreviewResult,
    parse_receipt,
    prepare_catalog,
    prepare_portal,
)


class _PrivateDraftRoute(APIRoute):
    def get_route_handler(self):
        handle = super().get_route_handler()

        async def private(request: Request):
            try:
                result = await handle(request)
            except RequestValidationError:
                # The standard validation payload can echo an entire pasted SMS.
                result = JSONResponse({"detail": "Invalid draft request."}, status_code=422)
            result.headers["Cache-Control"] = "no-store"
            return result
        return private


router = APIRouter(prefix="/integrations", tags=["integrations"], route_class=_PrivateDraftRoute,
                   dependencies=[Depends(get_optional_founder_id),
                       Depends(rate_limit_dependency("local_drafts", max_requests=40))])


@router.post("/catalog-draft", response_model=CatalogDraftResult)
async def catalog_draft(body: CatalogDraftRequest) -> CatalogDraftResult:
    return prepare_catalog(body)


@router.post("/receipt-preview", response_model=ReceiptPreviewResult)
async def receipt_preview(body: ReceiptPreviewRequest) -> ReceiptPreviewResult:
    return parse_receipt(body)


@router.post("/portal-prep", response_model=PortalPrepResult)
async def portal_prep(body: PortalPrepRequest) -> PortalPrepResult:
    return prepare_portal(body)
