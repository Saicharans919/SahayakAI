"""Closed offline expense equality proof, not authentication or a spending approval.

Versioned tuple positions (zero based): scheme 0, authenticated owner UUID 1,
fresh nonce UUIDv4 2, purpose-tagged operation ID 3, reviewed action ID 4,
expense kind 5, exact expected revision 6, INR 7, integer paise string 8,
client-reported UTC-millisecond creation instant 9 (not the posting timestamp),
ordered item strings 10, separate item label/null 11, party label/null 12,
fixed server memo 13. Compact JSON UTF-8, literal Unicode, no folding, no float.
The preview validity/expiry is separately checked by the existing review binding.
"""
import hashlib
import json
import re
from datetime import datetime
from decimal import Decimal
from unicodedata import normalize
from uuid import UUID

SCHEME = "offline-expense-v1"
PREFIX = "ose1_"
EVENT = "offline_expense_recovery_proof_v1"
OLD_EVENT = "offline_operation_synced"
ONLINE_EVENT = "compiler_recovery_proof_v1"
NOTE = "Offline sync commit"
UUID4_PATTERN = r"[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}"
OP_PATTERN = PREFIX + UUID4_PATTERN
DIGEST_PATTERN = r"[0-9a-f]{64}"
DATE_PATTERN = r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z"
MAX_AMOUNT = Decimal("9999999999.99")

# Narrow compatibility with the safe offline projection; reject, never sanitize.
# These lexical checks are not a general PII detector.
_PRIVATE = re.compile(r"(?<![A-Z0-9])[A-Z](?:[\s-]*[A-Z]){4}(?:[\s-]*\d){4}[\s-]*[A-Z](?![A-Z0-9])|(?<!\d)\d(?:[\s-]*\d){8,17}(?!\d)", re.I)
_SECRET = re.compile(r"\b(?:upi|utr|aadhaar|ifsc|iban|otp|bearer|authorization|password|credit(?:ed)?|debit(?:ed)?|account\s+(?:no|number))\b", re.I|re.ASCII)


def is_reserved(operation_id):
    return isinstance(operation_id,str) and operation_id.startswith(PREFIX)


def is_operation(operation_id):
    return isinstance(operation_id,str) and re.fullmatch(OP_PATTERN,operation_id) is not None


def is_digest(value):
    return type(value) is str and re.fullmatch(DIGEST_PATTERN,value) is not None


def exact_paise(value):
    if type(value) not in (str,int):
        raise ValueError("unsupported amount")
    raw=str(value)
    if re.fullmatch(r"(0|[1-9][0-9]{0,9})(?:\.[0-9]{1,2})?",raw) is None:
        raise ValueError("unsupported amount")
    amount=Decimal(raw)
    if not Decimal(0)<amount<=MAX_AMOUNT:
        raise ValueError("unsupported amount")
    return str(int(amount*100))


def safe_label(value):
    if type(value) is not str or not value or value.strip()!=value:
        raise ValueError("unsupported label")
    if (len(value.encode("utf-16-le"))//2>100 or any(ord(c)<32 or ord(c)==127 or c=="\ufeff" for c in value)
            or _PRIVATE.search(normalize("NFKC",value)) or _SECRET.search(normalize("NFKC",value))):
        raise ValueError("unsupported label")
    value.encode("utf-8")
    return value


def canonical_date(value):
    if type(value) is not str or re.fullmatch(DATE_PATTERN,value) is None:
        raise ValueError("unsupported creation claim")
    datetime.fromisoformat(value.replace("Z","+00:00"))
    return value


def explicit_expiry(value):
    # Permit the existing review's explicit ISO timestamp, including seconds,
    # up to microseconds and timezone offset. Never guess an epoch or local time.
    if type(value) is not str or re.fullmatch(
            r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]{1,6})?(?:Z|[+-][0-9]{2}:[0-9]{2})",value) is None:
        raise ValueError("unsupported review expiry")
    parsed=datetime.fromisoformat(value.replace("Z","+00:00"))
    if parsed.utcoffset() is None:
        raise ValueError("unsupported review expiry")
    return value


def digest_fields(fields):
    return hashlib.sha256(json.dumps(fields,ensure_ascii=False,separators=(",",":"),allow_nan=False).encode("utf-8")).hexdigest()


def proof_digest(*,owner,nonce,operation_id,action_id,revision,amount,created_at,items,item_label,counterparty):
    if (type(owner) is not UUID or type(nonce) is not str or re.fullmatch(UUID4_PATTERN,nonce) is None
            or not is_operation(operation_id) or type(action_id) is not str or not 1<=len(action_id)<=120
            or type(revision) is not int or not 0<=revision<=9007199254740991
            or type(items) is not list or len(items)>20):
        raise ValueError("unsupported proof")
    return digest_fields([SCHEME,str(owner),nonce,operation_id,action_id,"expense",revision,"INR",exact_paise(amount),
                          canonical_date(created_at),[safe_label(x) for x in items],
                          safe_label(item_label) if item_label is not None else None,
                          safe_label(counterparty) if counterparty is not None else None,NOTE])


def receipt_digest(owner, row):
    """Prove the same persisted expense row, not a guessed same amount/kind."""
    if (type(owner) is not UUID or not isinstance(row.id, UUID) or row.founder_id!=owner
            or not is_operation(row.operation_id)
            or (row.txn_type,row.currency,row.committed_status,row.is_udhaar,row.order_id,
                row.udhaar_settled_for_txn_id,row.reverses_txn_id,row.note)
                != ("expense","INR","committed",False,None,None,None,NOTE)
            or row.is_udhaar is not False
            or type(row.amount) is not Decimal or not row.amount.is_finite()
            or not Decimal(0)<row.amount<=MAX_AMOUNT or row.amount*100!=(row.amount*100).to_integral_value()):
        raise ValueError("not an exact ordinary offline expense")
    party=safe_label(row.counterparty_label) if row.counterparty_label is not None else None
    return digest_fields(["offline-expense-receipt-v1",str(owner),str(row.id),row.operation_id,
                          "expense","INR",str(int(row.amount*100)),party,NOTE])


def marker(owner,row,proof,replay):
    if (not is_digest(proof) or type(replay) is not dict or set(replay)!={"replay_identity_version","request_digest"}
            or replay["replay_identity_version"]!="1" or not is_digest(replay["request_digest"])):
        raise ValueError("missing canonical replay evidence")
    return {"scheme":SCHEME,"digest":proof,"replay_digest":replay["request_digest"],
            "receipt_digest":receipt_digest(owner,row)}
