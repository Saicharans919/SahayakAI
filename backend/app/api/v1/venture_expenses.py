"""Authenticated selected-venture ordinary expense, separate from legacy ledger.

The concrete checked service and selection capability are supplied only by
trusted app composition, default absent/off. No routine, provider, credential,
session factory, legacy attribution, or scope/owner inference is resolved here.
"""
from decimal import Decimal

from fastapi import APIRouter, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute
from starlette.requests import ClientDisconnect

from app.api.v1.ventures import _OVERRIDE_HEADERS, Config, Owner, _json
from app.api.v1.ventures import _access as selection_access
from app.schemas.venture_creation import utc_text
from app.schemas.venture_expense import (
    VentureExpenseCommitRequest,
    VentureExpenseDraft,
    VentureExpenseObserved,
    VentureExpenseOwnerBudget,
    VentureExpensePreview,
    VentureExpensePreviewReady,
    VentureExpenseReceipt,
    VentureExpenseRecorded,
    VentureExpenseScope,
    VentureExpenseStatusRequest,
)
from app.schemas.venture_selection import VentureHeld, VentureUnknown
from app.services.blueprint import venture_expense_preview as reviewed
from app.services.blueprint import venture_expense_repository as scoped

MAX_BODY=8192
_HEADERS=_OVERRIDE_HEADERS | {"x-owner-id","x-operation-id","x-action-id","x-preview-tag","x-preview-hash",
    "x-confirmed","x-review-key","x-amount","x-scope","x-revision"}


def _invalid():
    return JSONResponse(status_code=422,content={"detail":"Invalid selected expense request."},
                        headers={"Cache-Control":"no-store"})


class _PrivateExpenseRoute(APIRoute):
    """Bound raw JSON before FastAPI can normalize duplicates or echo errors."""
    def get_route_handler(self):
        handle=super().get_route_handler()
        async def safe(request):
            try:
                if request.url.query or _HEADERS.intersection(request.headers.keys()):
                    return _invalid()
                if request.method!="POST" or request.headers.get("content-type","").split(";",1)[0].strip().lower()!="application/json":
                    return _invalid()
                raw=bytearray()
                async for part in request.stream():
                    if len(raw)+len(part)>MAX_BODY:return _invalid()
                    raw.extend(part)
                _json(bytes(raw))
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


router=APIRouter(prefix="/ventures/expenses",tags=["venture-expense"],route_class=_PrivateExpenseRoute)


def _access(request:Request,cfg):
    if cfg.venture_expense_enabled is not True or selection_access(request,cfg) is None:
        return None
    service=getattr(request.app.state,"venture_expense_service",None)
    if type(service) is not scoped.SQLAlchemyVentureExpenseService or not service._ready():
        return None
    return service


def _unavailable():
    # A sent mutation with an unavailable/unprojectable response is ambiguous,
    # not evidence of rollback or permission to regenerate an operation.
    return HTTPException(status_code=503,detail="Selected expense response unavailable.",
                         headers={"Cache-Control":"no-store"})


def _scope(value):
    if not reviewed.valid_scope(value):
        raise ValueError("unverified selected scope")
    return VentureExpenseScope(venture_id=str(value.venture_id),selection_id=str(value.selection_id),version=value.version)


def _draft(value):
    if not reviewed.valid_draft(value):
        raise ValueError("unverified expense draft")
    return VentureExpenseDraft(scope=_scope(value.scope),revision=value.revision,amount=value.amount,
        item=value.item,note=value.note,counterparty=value.counterparty)


def _preview(value):
    if not reviewed._valid_preview(value):
        raise ValueError("unverified signed expense")
    return VentureExpensePreview(draft=_draft(value.draft),operation_id=value.operation_id,
        action_id=value.action_id,expires_at=utc_text(value.expires_at),tag=value.tag)


def _budget(value):
    if value is None:
        return VentureExpenseOwnerBudget(state="not_recomputed",over_limit_by=None)
    if type(value) is not scoped.OwnerBudgetWarning or type(value.warning) is not bool:
        raise ValueError("unverified owner cap")
    if value.review_needed is True and value.warning is False and value.over_limit_by is None:
        return VentureExpenseOwnerBudget(state="review_needed",over_limit_by=None)
    if value.review_needed is None and value.warning is False and value.over_limit_by is None:
        return VentureExpenseOwnerBudget(state="not_recomputed",over_limit_by=None)
    amount=value.over_limit_by
    if value.review_needed is not False or type(amount) is not Decimal or not amount.is_finite() or amount<0:
        raise ValueError("unverified amount")
    if value.warning is not (amount>0):
        raise ValueError("unverified owner cap")
    # Do not round an unverified projection or attach device/model prose.
    return VentureExpenseOwnerBudget(state="over_reviewed_cap" if value.warning else "within_reviewed_cap",
                                    over_limit_by=format(amount,"f"))


def _receipt(value,*,preview,observed):
    if (type(value) is not scoped.ExpenseReceipt or value.scope!=preview.draft.scope
            or value.operation_id!=preview.operation_id or value.amount!=preview.draft.amount
            or not reviewed.valid_uuid(value.transaction_id) or type(value.deduplicated) is not bool):
        raise ValueError("unverified receipt")
    budget=_budget(value.owner_budget)
    if observed and (not value.deduplicated or value.owner_budget is not None):
        raise ValueError("not a read-only receipt")
    if (budget.state=="not_recomputed")!=value.deduplicated:
        raise ValueError("unverified advisory receipt")
    return VentureExpenseReceipt(scope=_scope(value.scope),operation_id=value.operation_id,
        transaction_id=str(value.transaction_id),amount=value.amount,deduplicated=value.deduplicated,owner_budget=budget)


@router.post("/preview",response_model=VentureExpensePreviewReady | VentureHeld)
async def venture_expense_preview(body:VentureExpenseDraft,request:Request,owner:Owner,cfg:Config):
    """Review the exact manually authored expense in the original live visit."""
    service=_access(request,cfg)
    if service is None:return VentureHeld()
    try:
        draft=body.domain()
        result=await service.preview(owner=owner,draft=draft)
        if result is None:return VentureHeld()
        if type(result) is not scoped.ExpenseReview or result.preview.draft!=draft:
            raise ValueError("unverified expense review")
        budget=_budget(result.owner_budget)
        if budget.state=="not_recomputed":raise ValueError("unverified preview cap")
        return VentureExpensePreviewReady(preview=_preview(result.preview),owner_budget=budget)
    except Exception:
        raise _unavailable() from None


@router.post("/commit",response_model=VentureExpenseRecorded | VentureHeld | VentureUnknown)
async def venture_expense_commit(body:VentureExpenseCommitRequest,request:Request,owner:Owner,cfg:Config):
    """Deliberate confirmation of the exact original signed review, once sent."""
    service=_access(request,cfg)
    if service is None:return VentureHeld()
    try:
        preview=body.preview.domain()
        out=await service.commit(owner=owner,preview=preview,confirmed=body.confirmed)
        if type(out) is not scoped.ExpenseOutcome:raise ValueError("unverified outcome")
        if out==scoped.HELD:return VentureHeld()
        if out==scoped.UNKNOWN:return VentureUnknown()
        if out.status!="recorded":raise ValueError("unverified receipt")
        return VentureExpenseRecorded(receipt=_receipt(out.receipt,preview=preview,observed=False))
    except Exception:
        raise _unavailable() from None


@router.post("/status",response_model=VentureExpenseObserved | VentureHeld)
async def venture_expense_status(body:VentureExpenseStatusRequest,request:Request,owner:Owner,cfg:Config):
    """Read the exact original reviewed scope/operation, with no new action."""
    service=_access(request,cfg)
    if service is None:return VentureHeld()
    try:
        preview=body.preview.domain()
        out=await service.status(owner=owner,preview=preview)
        if type(out) is not scoped.ExpenseOutcome:raise ValueError("unverified status")
        if out==scoped.HELD:return VentureHeld()
        if out.status!="observed":raise ValueError("unverified status")
        return VentureExpenseObserved(receipt=_receipt(out.receipt,preview=preview,observed=True))
    except Exception:
        raise _unavailable() from None
