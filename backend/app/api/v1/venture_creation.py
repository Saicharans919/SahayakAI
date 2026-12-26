"""Authenticated founder-authored creation and separate named catalogue V2.

Uses the accepted concrete repository only. It never creates a session factory,
resolves credentials, maps an existing plan to a venture, selects a venture,
touches finance, or requests an external provider.
"""
from uuid import UUID

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import JSONResponse

from app.api.v1.ventures import Config, Owner, _PrivateVentureRoute
from app.schemas.venture_creation import (
    VentureCatalogueNamedEntry,
    VentureCatalogueNamedReady,
    VentureCreationAlreadyRecorded,
    VentureCreationConfirmRequest,
    VentureCreationObserved,
    VentureCreationPreview,
    VentureCreationPreviewReady,
    VentureCreationPreviewRequest,
    VentureCreationReceipt,
    VentureCreationRecorded,
    VentureCreationStatusRequest,
    utc_text,
)
from app.schemas.venture_selection import VentureHeld, VentureUnknown
from app.services.blueprint import venture_creation_service as creation
from app.services.blueprint.venture_creation_repository import SQLAlchemyVentureCreationRepository

# Existing R01 guard retains its exact request limits, duplicate-key rejection,
# auth errors and no-store behavior. These additional override names are not
# accepted as alternative authority on the new routes.
_CREATION_HEADERS={"x-owner-id","x-creation-id","x-review-key","x-label","x-operation-id","x-confirmed"}


class _PrivateCreationRoute(_PrivateVentureRoute):
    def get_route_handler(self):
        handler=super().get_route_handler()
        async def safe(request):
            if _CREATION_HEADERS.intersection(request.headers.keys()):
                return JSONResponse(status_code=422,content={"detail":"Invalid venture creation request."},
                                    headers={"Cache-Control":"no-store"})
            return await handler(request)
        return safe


router=APIRouter(prefix="/ventures",tags=["venture-creation"],route_class=_PrivateCreationRoute)


def _access(request:Request,cfg):
    if cfg.venture_creation_enabled is not True:
        return None
    repo=getattr(request.app.state,"venture_creation_repository",None)
    if type(repo) is not SQLAlchemyVentureCreationRepository:
        return None
    return repo


def _unavailable():
    # An attempted mutation with an unavailable/unprojectable response is not
    # proof of rollback. Clients must hold and recover the exact command.
    return HTTPException(status_code=503,detail="Venture creation response unavailable.",
                         headers={"Cache-Control":"no-store"})


def _receipt(value,*,command,venture,label=None):
    if (type(value) is not creation.CreationReceipt
        or value.creation_id!=command or value.venture_id!=venture
        or (label is not None and value.label!=label)):
        raise ValueError("receipt mismatch")
    return VentureCreationReceipt(creation_id=str(value.creation_id),venture_id=str(value.venture_id),
                                  label=value.label,created_at=utc_text(value.created_at))


@router.get("/catalogue/v2",response_model=VentureCatalogueNamedReady | VentureHeld)
async def venture_named_catalogue(request:Request,owner:Owner,cfg:Config):
    repo=_access(request,cfg)
    if repo is None:
        return VentureHeld()
    try:
        out=await repo.catalogue(owner=owner)
        if type(out) is not creation.NamedCatalogue:
            raise ValueError("unexpected catalogue")
        if out==creation.CATALOGUE_HELD:
            return VentureHeld()
        if out.status!="ready" or type(out.entries) is not tuple:
            raise ValueError("unverified catalogue")
        entries=[]
        for entry in out.entries:
            if type(entry) is not creation.CatalogueEntry or not creation.valid_owner(entry.venture_id):
                raise ValueError("unexpected entry")
            entries.append(VentureCatalogueNamedEntry(venture_id=str(entry.venture_id),
                label=entry.label,created_at=utc_text(entry.created_at) if entry.created_at is not None else None))
        return VentureCatalogueNamedReady(ventures=entries)
    except Exception:
        raise _unavailable() from None


@router.post("/creation/preview",response_model=VentureCreationPreviewReady | VentureHeld)
async def venture_creation_preview(body:VentureCreationPreviewRequest,request:Request,owner:Owner,cfg:Config):
    repo=_access(request,cfg)
    if repo is None:
        return VentureHeld()
    try:
        result=await repo.preview(owner=owner,label=body.label)
        if result is None:
            return VentureHeld()
        if not creation.valid_preview_shape(result) or result.label!=body.label:
            raise ValueError("unverified preview")
        preview=VentureCreationPreview(creation_id=str(result.creation_id),venture_id=str(result.venture_id),
            label=result.label,expires_at=utc_text(result.expires_at),review_key=result.review_key)
        return VentureCreationPreviewReady(preview=preview)
    except Exception:
        raise _unavailable() from None


@router.post("/creation/confirm",response_model=VentureCreationRecorded | VentureCreationAlreadyRecorded | VentureHeld | VentureUnknown)
async def venture_creation_confirm(body:VentureCreationConfirmRequest,request:Request,owner:Owner,cfg:Config):
    repo=_access(request,cfg)
    if repo is None:
        return VentureHeld()
    try:
        preview=body.preview.domain()
        result=await repo.confirm(owner=owner,preview=preview,confirmed=body.confirmed)
        if type(result) is not creation.CreationOutcome:
            raise ValueError("unexpected outcome")
        if result==creation.HELD:
            return VentureHeld()
        if result==creation.UNKNOWN:
            return VentureUnknown()
        if result.status not in ("recorded","already_recorded"):
            raise ValueError("unverified outcome")
        receipt=_receipt(result.receipt,command=preview.creation_id,venture=preview.venture_id,label=preview.label)
        if result.status=="recorded":
            return VentureCreationRecorded(receipt=receipt)
        return VentureCreationAlreadyRecorded(receipt=receipt)
    except Exception:
        raise _unavailable() from None


@router.post("/creation/status",response_model=VentureCreationObserved | VentureHeld)
async def venture_creation_status(body:VentureCreationStatusRequest,request:Request,owner:Owner,cfg:Config):
    repo=_access(request,cfg)
    if repo is None:
        return VentureHeld()
    try:
        command,venture=UUID(body.creation_id),UUID(body.venture_id)
        result=await repo.status(owner=owner,creation_id=command,venture_id=venture,review_key=body.review_key)
        if type(result) is not creation.CreationOutcome:
            raise ValueError("unexpected outcome")
        if result==creation.HELD:
            return VentureHeld()
        if result.status!="observed":
            raise ValueError("unverified status")
        return VentureCreationObserved(receipt=_receipt(result.receipt,command=command,venture=venture))
    except Exception:
        raise _unavailable() from None
