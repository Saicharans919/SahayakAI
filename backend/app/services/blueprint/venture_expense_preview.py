"""Explicit manually authored expense preview, bound to an exact selected visit.

The key is injected by a trusted process composition. No env, provider, default
key or durable payment authority. An ephemeral restart invalidates old tokens.
"""
import hmac
import json
import re
import unicodedata
from dataclasses import dataclass
from datetime import datetime, timedelta
from decimal import Decimal
from uuid import UUID, uuid4

from .venture_attribution import ScopeRef

PREVIEW_TTL=timedelta(minutes=5)
OP_PATTERN=re.compile(r"vexp1_[0-9a-f]{32}\Z")
ACTION_PATTERN=re.compile(r"vexpact1_[0-9a-f]{32}\Z")
AMOUNT_PATTERN=re.compile(r"(?:0|[1-9][0-9]{0,9})\.[0-9]{2}\Z")


@dataclass(frozen=True,slots=True)
class ExpenseDraft:
    scope: ScopeRef
    revision: int
    amount: str                 # canonical fixed-paise INR string
    item: str
    note: str | None=None
    counterparty: str | None=None


@dataclass(frozen=True,slots=True)
class SignedExpensePreview:
    draft: ExpenseDraft
    operation_id: str
    action_id: str
    expires_at: datetime
    tag: str


def valid_uuid(x):
    return type(x) is UUID and x.int!=0


def valid_scope(x):
    return (type(x) is ScopeRef and valid_uuid(x.venture_id) and valid_uuid(x.selection_id)
            and type(x.version) is int and x.version==1)


def aware(x):
    return type(x) is datetime and x.utcoffset() is not None


def _words(x,limit,optional=False):
    if optional and x is None:
        return True
    return (type(x) is str and 0<len(x)<=limit and x.strip()==x and
            not any(unicodedata.category(c)[0]=="C" for c in x))


def valid_draft(d):
    return (type(d) is ExpenseDraft and valid_scope(d.scope) and type(d.revision) is int
            and 1<=d.revision<=9_007_199_254_740_991 and type(d.amount) is str
            and bool(AMOUNT_PATTERN.fullmatch(d.amount)) and Decimal(d.amount)>0
            and _words(d.item,120) and _words(d.note,240,True) and _words(d.counterparty,120,True))


def _valid_preview(p):
    return (type(p) is SignedExpensePreview and valid_draft(p.draft) and type(p.operation_id) is str
            and OP_PATTERN.fullmatch(p.operation_id) is not None and type(p.action_id) is str
            and ACTION_PATTERN.fullmatch(p.action_id) is not None and aware(p.expires_at)
            and type(p.tag) is str and re.fullmatch("[0-9a-f]{64}",p.tag) is not None)


def _message(owner,d,operation,action,expires):
    # Every reviewed field, including exact selected revision, authored item,
    # note, counterparty and owner, is part of the domain-separated signature.
    return json.dumps(["venture-expense-preview-v1",str(owner),str(d.scope.venture_id),
                       str(d.scope.selection_id),d.scope.version,d.revision,d.amount,d.item,
                       d.note,d.counterparty,operation,action,expires.isoformat()],
                      ensure_ascii=False,separators=(",",":"),allow_nan=False).encode("utf8")


class ExpensePreviewSigner:
    def __init__(self,key:bytes):
        if type(key) is not bytes or len(key)!=32 or key==bytes(32):
            raise ValueError("explicit ephemeral 32-byte signer required")
        self._key=key

    def mint(self,*,owner,draft,now,selection_expiry):
        if not (valid_uuid(owner) and valid_draft(draft) and aware(now) and aware(selection_expiry)
                and now<selection_expiry):
            return None
        expires=min(now+PREVIEW_TTL,selection_expiry)
        op="vexp1_"+uuid4().hex
        action="vexpact1_"+uuid4().hex
        tag=hmac.digest(self._key,_message(owner,draft,op,action,expires),"sha256").hex()
        return SignedExpensePreview(draft,op,action,expires,tag)

    def verify(self,*,owner,preview):
        # Signature alone is not a selection or record authority. The service
        # always rechecks exact live state against the database clock.
        if not valid_uuid(owner) or not _valid_preview(preview):
            return False
        expected=hmac.digest(self._key,_message(owner,preview.draft,preview.operation_id,
                            preview.action_id,preview.expires_at),"sha256").hex()
        return hmac.compare_digest(preview.tag,expected)

