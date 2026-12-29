"""Closed authenticated-test record capability; never active in ordinary runtime.

A private ASGI scope lease is issued only by the dedicated Render ingress
after canonical body validation. The existing route must independently prove
actual cookie authentication/CSRF and one of the two provisioned test owners.
"""

import os
import re
import unicodedata
from datetime import date
from decimal import Decimal, InvalidOperation
from uuid import UUID

from sqlalchemy.engine import make_url

from app.core.config import get_settings

_CAPABILITY = object()
_SCOPE_KEY = "sahayak.auth_test.record_lease"
_TEST_OWNERS = frozenset(
    {
        UUID("a1000000-0000-4000-8000-000000000001"),
        UUID("a1000000-0000-4000-8000-000000000002"),
    }
)
_ID = r"[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}"
_OP = re.compile(r"op-" + _ID)
_CHANNELS = {"cash", "digital", "credit", "advance_applied", "credit_reduction", "mixed"}


def operation(method, path):
    if method == "POST":
        if path == "/v1/venture-cases":
            return "case"
        if path == "/v1/ops/orders":
            return "order"
        if re.fullmatch(rf"/v1/venture-cases/{_ID}/quotes", path):
            return "quote"
        if re.fullmatch(rf"/v1/venture-cases/{_ID}/quotes/{_ID}/withdraw", path):
            return "withdraw"
        if re.fullmatch(rf"/v1/venture-cases/{_ID}/revoke-scope", path):
            return "revoke"
        if re.fullmatch(rf"/v1/ops/orders/{_ID}/events", path):
            return "event"
    return None


def _label(v):
    # Policy-of-use boundary, not a claim that arbitrary text is truly synthetic.
    # No raw contact fields, URLs, control chars, multiline or long digits.
    if (
        not isinstance(v, str)
        or not v.startswith("Test ")
        or not 1 <= len(v[5:]) <= 72
        or unicodedata.normalize("NFC", v) != v
    ):
        return False
    if re.search(r"\d{7,}|https?\.|www\.", v, re.I):
        return False
    # Python's \w excludes Indic vowel signs/virama. Admit only script-local
    # combining marks immediately following an Indic letter or mark, not
    # arbitrary invisible format controls, isolated marks or foreign marks.
    previous = None
    for char in v[5:]:
        code = ord(char)
        script = "te" if 0x0C00 <= code <= 0x0C7F else "hi" if 0x0900 <= code <= 0x097F else None
        category = unicodedata.category(char)
        if category.startswith("M"):
            if script is None or previous != script:
                return False
        elif char.isalnum() or char in "_ .-":
            previous = script if category.startswith("L") else None
        else:
            return False
    return True


def _optional_label(v):
    return v is None or v == "" or _label(v)


def _whole(v, lo=0, hi=1_000_000):
    return type(v) is int and lo <= v <= hi


def _money(v, zero=False):
    if isinstance(v, bool) or not isinstance(v, (str, int)):
        return False
    if not re.fullmatch(r"\d{1,5}(?:\.\d{1,2})?", str(v)):
        return False
    try:
        d = Decimal(str(v))
    except InvalidOperation:
        return False
    return d == 0 if zero else 0 < d <= 10000


def _day(v, optional=False):
    if optional and v is None:
        return True
    if not isinstance(v, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", v):
        return False
    try:
        d = date.fromisoformat(v)
    except ValueError:
        return False
    return abs((d - date.today()).days) <= 366


def _keys(body, allowed, required=()):
    return isinstance(body, dict) and set(body) <= set(allowed) and set(required) <= set(body)


def validate(kind, b):
    if not isinstance(b, dict):
        return False
    if kind == "case":
        if not _keys(
            b,
            {
                "label",
                "entry_mode",
                "business_category",
                "work_place",
                "sell_place",
                "channel",
                "authored_text",
                "confirmed_facts",
            },
            {"label"},
        ):
            return False
        facts = b.get("confirmed_facts", {})
        return (
            _label(b["label"])
            and b.get("entry_mode", "challenge_idea")
            in {"challenge_idea", "discover_skill", "existing_operator"}
            and b.get("business_category", "custom") == "custom"
            and all(
                _optional_label(b.get(k))
                for k in ("work_place", "sell_place", "channel", "authored_text")
            )
            and _keys(facts, {"founder_skill", "buyer_observation"})
            and all(_label(v) for v in facts.values())
        )
    if kind == "quote":
        return (
            _keys(
                b,
                {
                    "quote_code",
                    "label",
                    "amount_paise",
                    "unit_label",
                    "moq_packs",
                    "scope_district",
                    "issued_on",
                    "expires_on",
                    "required",
                },
                {"quote_code", "label", "amount_paise", "expires_on"},
            )
            and isinstance(b["quote_code"], str)
            and bool(re.fullmatch(r"q-[a-z0-9]{1,48}", b["quote_code"]))
            and _label(b["label"])
            and _whole(b["amount_paise"], 1)
            and (b.get("unit_label") is None or b["unit_label"] in {"pack", "piece", "kg", "L"})
            and (b.get("moq_packs") is None or _whole(b["moq_packs"], 1, 100))
            and _optional_label(b.get("scope_district"))
            and _day(b["expires_on"])
            and _day(b.get("issued_on"), True)
            and type(b.get("required", True)) is bool
        )
    if kind == "withdraw":
        return _keys(b, {"reason"}, {"reason"}) and b["reason"] in {
            "quote_withdrawn",
            "owner_withdrawn",
        }
    if kind == "revoke":
        if not _keys(
            b,
            {"expected_case_revision", "withdrawn_dependency_ids", "reason", "next_status"},
            {"expected_case_revision"},
        ):
            return False
        deps = b.get("withdrawn_dependency_ids", [])
        return (
            _whole(b["expected_case_revision"], 1)
            and b.get("reason", "founder_revoked_scope")
            in {"founder_revoked_scope", "owner_revoked_selling_scope"}
            and b.get("next_status") in {None, "paused", "revoked"}
            and isinstance(deps, list)
            and len(deps) <= 1
            and all(isinstance(d, str) and d.startswith("sell:") and _label(d[5:]) for d in deps)
        )
    if kind == "order":
        allowed = {
            "customer_label",
            "items",
            "total_amount_inr",
            "advance_paid_inr",
            "business_category",
            "unit_label",
            "amount_paid_inr",
            "udhaar_due_inr",
            "udhaar_due_date",
            "customer_phone_hint",
            "status",
            "scheduled_for",
            "operation_id",
        }
        if not _keys(
            b,
            allowed,
            {
                "customer_label",
                "items",
                "total_amount_inr",
                "scheduled_for",
                "operation_id",
                "business_category",
                "unit_label",
                "status",
            },
        ):
            return False
        rows = b["items"]
        return (
            _label(b["customer_label"])
            and b["customer_label"].startswith("Test Customer ")
            and isinstance(rows, list)
            and len(rows) == 1
            and _keys(rows[0], {"name", "qty", "unit"}, {"name", "qty", "unit"})
            and rows[0]["name"] == "Test pack"
            and rows[0]["unit"] == "pack"
            and _whole(rows[0]["qty"], 1, 100)
            and _money(b["total_amount_inr"])
            and all(
                _money(b.get(k, "0"), True)
                for k in ("advance_paid_inr", "amount_paid_inr", "udhaar_due_inr")
            )
            and b.get("business_category", "retail_vending") == "retail_vending"
            and b.get("unit_label", "pack") == "pack"
            and b.get("udhaar_due_date") is None
            and b.get("customer_phone_hint") is None
            and b.get("status", "confirmed") == "confirmed"
            and _day(b["scheduled_for"])
            and isinstance(b["operation_id"], str)
            and bool(_OP.fullmatch(b["operation_id"]))
        )
    if kind == "event":
        if not _keys(
            b,
            {
                "operation_id",
                "event_type",
                "amount_paise",
                "payment_channel",
                "allocation",
                "linked_event_id",
                "note",
            },
            {"operation_id", "event_type", "amount_paise", "payment_channel"},
        ):
            return False
        e = b["event_type"]
        a = b.get("allocation", {})
        linked = b.get("linked_event_id")
        if not (
            isinstance(b["operation_id"], str)
            and _OP.fullmatch(b["operation_id"])
            and _whole(b["amount_paise"], 1)
            and b["payment_channel"] in _CHANNELS
            and b.get("note") is None
        ):
            return False
        if e == "handover_settlement":
            names = {"advance_applied_paise", "cash_paise", "digital_paise", "credit_paise"}
            return (
                _keys(a, names, names)
                and all(_whole(v) for v in a.values())
                and sum(a.values()) == b["amount_paise"]
                and linked is None
                and b["payment_channel"] == "mixed"
            )
        if (
            e
            not in {
                "advance",
                "credit_return",
                "credit_collection",
                "collection_reversal",
                "collection_replacement",
            }
            or a != {}
        ):
            return False
        needs_link = e in {"collection_reversal", "collection_replacement"}
        return (
            (isinstance(linked, str) and re.fullmatch(_ID, linked))
            if needs_link
            else linked is None
        ) and (
            b["payment_channel"] == "credit_reduction"
            if e == "credit_return"
            else b["payment_channel"] in {"cash", "digital"}
        )
    return False


def grant_scope(scope, kind):
    # In-process object identity cannot be supplied by an HTTP header or JSON.
    return {**scope, _SCOPE_KEY: (_CAPABILITY, kind)}


def authorized(request, founder_id):
    if request is None or founder_id not in _TEST_OWNERS:
        return False
    if (
        os.environ.get("RENDER_AUTH_TEST_MODE") != "authenticated-test-v1"
        or os.environ.get("RENDER_AUTH_TEST_BOOTSTRAPPED") != "authenticated-test-v1"
        or os.environ.get("RENDER_AUTH_TEST_GENERATION") != "g2"
        or os.environ.get("RENDER_AUTH_TEST_RECORDS") != "true"
    ):
        return False
    kind = operation(request.method, request.url.path)
    if (
        not kind
        or request.scope.get(_SCOPE_KEY) != (_CAPABILITY, kind)
        or getattr(request.state, "auth_mode", None) != "cookie"
    ):
        return False
    settings = get_settings()
    try:
        url = make_url(settings.database_url)
    except Exception:
        return False
    return (
        settings.app_env == "staging"
        and settings.require_cookie_session_auth
        and settings.require_explicit_audience_gate
        and settings.emergency_stop_writes
        and settings.emergency_stop_egress
        and settings.revocation_barrier_required
        and url.database == "sahayakai_auth_test_g2"
        and url.username == "sahayak_auth_test_g2_app"
    )
