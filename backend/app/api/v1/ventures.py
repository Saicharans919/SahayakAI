"""Signed-in explicit venture catalogue/visit. No finance or legacy attribution authority."""
import json
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute
from starlette.requests import ClientDisconnect

from app.core.config import Settings, get_settings
from app.core.security import get_current_founder_id
from app.schemas.venture_selection import (
    VentureCatalogueReady,
    VentureHeld,
    VentureIssueRequest,
    VentureObserved,
    VentureReadRequest,
    VentureReceipt,
    VentureRecorded,
    VentureRevokeRequest,
    VentureScope,
    VentureUnknown,
)
from app.services.blueprint import venture_selection_service as selection
from app.services.blueprint.venture_attribution import ScopeRef
from app.services.blueprint.venture_selection_repository import SQLAlchemyVentureRepository

MAX_BODY=1024
_OVERRIDE_HEADERS={"x-founder-id","x-venture-id","x-selection-id","x-selection-version"}


def _json(raw):
    def pairs(items):
        out={}
        for k,v in items:
            if k in out:
                raise ValueError("duplicate")
            out[k]=v
        return out
    def reject(_):
        raise ValueError("not integer")
    obj=json.loads(raw.decode("utf8"),object_pairs_hook=pairs,parse_float=reject,parse_constant=reject)
    if type(obj) is not dict:
        raise ValueError("object required")


def _invalid():
    return JSONResponse(status_code=422,content={"detail":"Invalid venture selection request."},
                        headers={"Cache-Control":"no-store"})


class _PrivateVentureRoute(APIRoute):
    """Reject duplicate/oversized or malformed input before FastAPI can normalize/echo it."""
    def get_route_handler(self):
        handle=super().get_route_handler()

        async def safe(request):
            try:
                if request.url.query or _OVERRIDE_HEADERS.intersection(request.headers.keys()):
                    return _invalid()
                raw=bytearray()
                async for part in request.stream():
                    if len(raw)+len(part)>MAX_BODY:
                        return _invalid()
                    raw.extend(part)
                if request.method=="POST":
                    if request.headers.get("content-type","").split(";",1)[0].strip().lower()!="application/json":
                        return _invalid()
                    _json(bytes(raw))
                elif raw:
                    return _invalid()
                # FastAPI must parse the original, already bounded bytes; not
                # a normalized duplicate-collapsing or trimmed substitute.
                request._body=bytes(raw)
            except (ValueError,UnicodeError,RecursionError,ClientDisconnect):
                return _invalid()
            try:
                response=await handle(request)
                response.headers["Cache-Control"]="no-store"
                return response
            except RequestValidationError:
                return _invalid()
            except HTTPException as exc:
                if exc.status_code==401:
                    return JSONResponse(status_code=401,content={"detail":"Authentication required."},
                        headers={**(exc.headers or {}),"Cache-Control":"no-store"})
                raise
        return safe


router=APIRouter(prefix="/ventures",tags=["venture-selection"],route_class=_PrivateVentureRoute)
Owner=Annotated[UUID,Depends(get_current_founder_id)]
Config=Annotated[Settings,Depends(get_settings)]


def _access(request:Request,cfg:Settings):
    # The sole real composition point is create_app's optional checked
    # SQLAlchemyVentureRepository. Never resolve a DSN, env secret, fake
    # supplier or app-wide session factory on a request.
    if cfg.venture_selection_enabled is not True:
        return None
    repo=getattr(request.app.state,"venture_repository",None)
    if type(repo) is not SQLAlchemyVentureRepository:
        return None
    service=repo.selection_service()
    return (repo,service) if service is not None else None


def _scope(s:VentureScope):
    return ScopeRef(UUID(s.venture_id),UUID(s.selection_id),s.version)


def _unavailable():
    # Unexpected committed-but-unprojectable result is not a validation error
    # or a claim of rollback. A sent mutation with this response must not retry.
    return HTTPException(status_code=503,detail="Venture selection response unavailable.",
                         headers={"Cache-Control":"no-store"})


def _receipt(r:selection.SelectionReceipt):
    try:
        if type(r) is not selection.SelectionReceipt or r.issued_at>=r.expires_at:
            raise ValueError("invalid receipt")
        return VentureReceipt(scope=VentureScope(venture_id=str(r.scope.venture_id),
            selection_id=str(r.scope.selection_id),version=r.scope.version),
            state=r.state,issued_at=r.issued_at,expires_at=r.expires_at)
    except (AttributeError,TypeError,ValueError):
        raise _unavailable() from None


def _outcome(out,*,venture,earlier=None):
    if type(out) is not selection.Outcome:
        raise _unavailable()
    if out==selection.HELD:
        return VentureHeld()
    if out==selection.UNKNOWN:
        return VentureUnknown()
    if out.status!="recorded" or out.receipt is None:
        raise _unavailable()
    r=out.receipt
    p=_receipt(r)
    if r.scope.venture_id!=venture or (earlier is None and (r.scope.version!=1 or r.state!="active")):
        raise _unavailable()
    if earlier is not None and (r.scope.selection_id!=earlier.selection_id or
            r.scope.version!=earlier.version+1 or r.state!="revoked"):
        raise _unavailable()
    return VentureRecorded(receipt=p)


@router.get("/catalogue",response_model=VentureCatalogueReady | VentureHeld)
async def venture_catalogue(request:Request,owner:Owner,cfg:Config):
    """Existing owner venture references only. No name guesses or current selection."""
    access=_access(request,cfg)
    if access is None:
        return VentureHeld()
    ids=await access[0].catalogue(owner=owner)
    if ids is None:
        return VentureHeld()
    return VentureCatalogueReady(venture_ids=[str(x) for x in ids])


@router.post("/selection",response_model=VentureRecorded | VentureHeld | VentureUnknown)
async def venture_issue(body:VentureIssueRequest,request:Request,owner:Owner,cfg:Config):
    """Deliberate independent visit, NOT an idempotent retry/recovery command."""
    access=_access(request,cfg)
    if access is None:
        return VentureHeld()
    repo,service=access
    venture=UUID(body.venture_id)
    ids=await repo.catalogue(owner=owner)
    if ids is None or venture not in ids:
        return VentureHeld()
    # SelectionService rechecks authenticated venture/root/history under locks.
    # There is no automatic resubmission or renewal. Unknown commit ACK is
    # returned as unknown_completion, never a second freshly generated visit.
    out=await service.issue(owner=owner,venture=venture)
    return _outcome(out,venture=venture)


@router.post("/selection/read",response_model=VentureObserved | VentureHeld)
async def venture_read(body:VentureReadRequest,request:Request,owner:Owner,cfg:Config):
    """Read exact current active visit in one trusted snapshot; no mutation authority."""
    access=_access(request,cfg)
    if access is None or body.scope.version!=1:
        return VentureHeld()
    scope=_scope(body.scope)
    receipt=await access[0].read_selection(owner=owner,scope=scope)
    if receipt is None:
        return VentureHeld()
    if receipt.scope!=scope or receipt.state!="active":
        raise _unavailable()
    return VentureObserved(receipt=_receipt(receipt))


@router.post("/selection/revoke",response_model=VentureRecorded | VentureHeld | VentureUnknown)
async def venture_revoke(body:VentureRevokeRequest,request:Request,owner:Owner,cfg:Config):
    """Append a terminal revision to the explicitly named visit; never rebind."""
    access=_access(request,cfg)
    if access is None or body.scope.version!=1:
        return VentureHeld()
    scope=_scope(body.scope)
    out=await access[1].revoke(owner=owner,scope=scope)
    return _outcome(out,venture=scope.venture_id,earlier=scope)
