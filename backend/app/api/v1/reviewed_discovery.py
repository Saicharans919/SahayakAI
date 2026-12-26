"""Signed-in, opt-in comparison of reviewed self-reports. Does not read or write a business."""
import json
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Body, Depends, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute
from pydantic import Field

from app.core.config import Settings, get_settings
from app.core.rate_limit import rate_limit_dependency
from app.core.security import get_current_founder_id
from app.schemas.reviewed_discovery import DiscoveryCompareRequest, DiscoveryCompareResponse
from app.schemas.reviewed_discovery_goods import DiscoveryGoodsRequest, DiscoveryGoodsResponse
from app.schemas.reviewed_discovery_offer import DiscoveryOfferRequest, DiscoveryOfferResponse
from app.services.cofounder.reviewed_discovery_compare import compare_discovery
from app.services.cofounder.reviewed_discovery_goods import compare_goods
from app.services.cofounder.reviewed_discovery_offer import compare_offers


class _DiscoveryRoute(APIRoute):
    def get_route_handler(self):
        original = super().get_route_handler()
        async def handle(request: Request):
            try:
                response = await original(request)
            except RequestValidationError:
                # Neither error locations nor Pydantic inputs may disclose unaccepted fields.
                response = JSONResponse(status_code=422, content={"detail": "Invalid discovery comparison."})
            response.headers["Cache-Control"] = "no-store"
            return response
        return handle


router = APIRouter(prefix="/cofounder/reviewed-discovery", tags=["cofounder"], route_class=_DiscoveryRoute)

@router.post("/compare", response_model=Annotated[DiscoveryCompareResponse | DiscoveryOfferResponse | DiscoveryGoodsResponse, Field(discriminator="version")],
             dependencies=[Depends(rate_limit_dependency("cofounder.reviewed_discovery", max_requests=60))],
             summary="Compare no-spend trials or bounded service and goods earning hypotheses using confirmed answers")
async def reviewed_discovery_compare(payload: Annotated[DiscoveryCompareRequest | DiscoveryOfferRequest | DiscoveryGoodsRequest, Body(discriminator="version")], request: Request,
        _founder: Annotated[UUID, Depends(get_current_founder_id)], settings: Annotated[Settings, Depends(get_settings)]
        ) -> DiscoveryCompareResponse | DiscoveryOfferResponse | DiscoveryGoodsResponse:
    headers = {"Cache-Control": "no-store"}
    is_offer=isinstance(payload,DiscoveryOfferRequest)
    is_goods=isinstance(payload,DiscoveryGoodsRequest)
    if (not settings.cofounder_reviewed_discovery_compare_enabled
        or (is_offer and not settings.cofounder_reviewed_discovery_offers_enabled)
        or (is_goods and not settings.cofounder_reviewed_discovery_goods_enabled)):
        raise HTTPException(status_code=404, detail="This comparison is unavailable.", headers=headers)
    if request.query_params:
        raise HTTPException(status_code=422, detail="Invalid discovery comparison.", headers=headers)
    # Bytes have already been validated and memoized by FastAPI. Reject
    # ambiguous duplicate JSON keys rather than trusting the parser's last value.
    def unique(pairs):
        if len({k for k, _ in pairs}) != len(pairs):
            raise ValueError("non-unique field")
        return dict(pairs)
    try:
        json.loads(await request.body(), object_pairs_hook=unique)
    except (UnicodeError, ValueError):
        raise HTTPException(status_code=422, detail="Invalid discovery comparison.", headers=headers) from None
    if isinstance(payload,DiscoveryGoodsRequest):
        return compare_goods(payload)
    return compare_offers(payload) if isinstance(payload,DiscoveryOfferRequest) else compare_discovery(payload)
