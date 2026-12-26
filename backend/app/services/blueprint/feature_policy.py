"""Versioned feature policy for the separately shipped, synthetic v3 journey.

The source register is a product plan, not an entitlement store. This module opens
only individual *views of named fixture fields*. It cannot grant tool dispatch,
network, real records, retention, sync, external handoff, or transaction rights.
Never forward public request fields, a prompt, or a stored client role as context.
The server/build entry chooses its environment; the session and guard layers
supply trusted scope. Privacy, exact arithmetic, stop and child-safe fallback do
not depend on product switches. No imports from legacy settings or providers.
"""

from __future__ import annotations

import hashlib
import json
import re
from collections.abc import Mapping
from dataclasses import dataclass, field
from datetime import datetime
from enum import StrEnum
from functools import lru_cache
from pathlib import Path
from types import MappingProxyType
from typing import Literal

VERSION = 1
PRODUCT_LOCALES = frozenset("te hi en ta kn ml mr gu bn or pa as".split())
PRODUCT_STATES = frozenset(
    "telangana andhra_pradesh karnataka tamil_nadu kerala maharashtra gujarat "
    "uttar_pradesh bihar".split()
)
FIXTURE_LOCALES = frozenset({"te", "hi", "en"})
# The reviewed source is importable even in a release without the markdown handoff.
_COLUMNS = (
    "key", "family", "owner", "reviewer_1", "reviewer_2", "proposed_outcome",
    "requires_all", "boundary", "minimum_control", "fallback", "hackathon_focus",
    "field_pilot", "full_os", "production", "implementation_status",
)
_KEY = re.compile(r"enable_[a-z][a-z0-9_]*")
_REF = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}")


class Preset(StrEnum):
    HACKATHON = "hackathon_focus"
    PILOT = "field_pilot"
    FULL = "full_os"
    PRODUCTION = "production"


class Desired(StrEnum):
    FIXTURE = "fixture"
    CANDIDATE = "candidate"
    SANDBOX = "sandbox"
    RESTRICTED = "restricted"
    MOCK = "mock_only"
    OFF = "off"


@dataclass(frozen=True, slots=True)
class Feature:
    key: str
    family: str
    owner: str
    reviewers: tuple[str, str]
    purpose: str
    requires_all: tuple[str, ...]
    boundary: str
    minimum_control: str
    fallback: str
    desired: Mapping[Preset, Desired]
    status: str

    @property
    def kind(self) -> Literal["product", "locale", "state"]:
        if self.key.startswith("enable_locale_"):
            return "locale"
        if self.key.startswith("enable_state_"):
            return "state"
        return "product"


def _digest(value: object) -> str:
    payload = json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=True)
    return hashlib.sha256(payload.encode("ascii")).hexdigest()


@dataclass(frozen=True, slots=True)
class Catalog:
    revision: str
    entries: Mapping[str, Feature]

    @classmethod
    def from_document(cls, doc: dict) -> Catalog:
        if doc["schema"] != "sahayak.feature-register.v1" or tuple(doc["columns"]) != _COLUMNS:
            raise ValueError("unsupported register format")
        rows = doc["rows"]
        entries: dict[str, Feature] = {}
        for row in rows:
            if len(row) != len(_COLUMNS) or not all(type(v) is str for v in row):
                raise ValueError("invalid register row")
            r = dict(zip(_COLUMNS, row, strict=True))
            key = r["key"]
            if (not _KEY.fullmatch(key) or key in entries
                    or r["implementation_status"] != "proposed"):
                raise ValueError("invalid, duplicate or unreviewed register entry")
            deps = tuple(r["requires_all"].split())
            if len(deps) != len(set(deps)):
                raise ValueError("duplicate dependency")
            desired = MappingProxyType({p: Desired(r[p.value]) for p in Preset})
            entries[key] = Feature(
                key, r["family"], r["owner"], (r["reviewer_1"], r["reviewer_2"]),
                r["proposed_outcome"], deps, r["boundary"], r["minimum_control"],
                r["fallback"], desired, r["implementation_status"],
            )
        if (
            len(entries) != 144
            or {f.key[14:] for f in entries.values() if f.kind == "locale"} != PRODUCT_LOCALES
            or {f.key[13:] for f in entries.values() if f.kind == "state"} != PRODUCT_STATES
            or sum(f.kind == "product" for f in entries.values()) != 123
        ):
            raise ValueError("register inventory mismatch")

        visited: set[str] = set()
        visiting: set[str] = set()

        def visit(key: str) -> None:
            if key not in entries:
                raise ValueError("missing feature dependency")
            if key in visiting:
                raise ValueError("cyclic feature dependency")
            if key not in visited:
                visiting.add(key)
                for dep in entries[key].requires_all:
                    visit(dep)
                visiting.remove(key)
                visited.add(key)

        for key in entries:
            visit(key)
        return cls(f"register-v1:{_digest(doc)}", MappingProxyType(entries))

    def preview_preset(self, preset: Preset) -> Mapping[str, Desired]:
        """Read-only product intent. This never issues a grant or changes a snapshot."""
        return MappingProxyType({key: entry.desired[preset] for key, entry in self.entries.items()})


@lru_cache(maxsize=1)
def load_catalog() -> Catalog:
    document = Path(__file__).with_name("feature_register.v1.json").read_text(encoding="utf-8")
    return Catalog.from_document(json.loads(document))


# These bindings mean "may display this particular reviewed-in-code local example", not
# "implements the complete feature". New bindings require code review and evidence tests.
# No wildcard, external URI, caller-specified resource path, or live adapter is accepted.
_FIXTURE_REFS: Mapping[str, str] = MappingProxyType({
    "enable_spending_scenarios": "home_idli.v1#/money",
    "enable_postal_resolver": "home_idli.v1#/location",
    "enable_office_finder": "home_idli.v1#/office",
    "enable_counter_script": "home_idli.v1#/office/script",
    "enable_child_lessons": "home_idli.v1#/child_learning",
    **{f"enable_locale_{lc}": f"home_idli.v1#/scenario/opening/{lc}" for lc in FIXTURE_LOCALES},
})


def fixture_evidence(key: str) -> str | None:
    """Build-time fixture manifest lookup, not an access check."""
    return _FIXTURE_REFS.get(key)


Environment = Literal["local_fixture", "pilot", "internal", "production"]
Audience = Literal["unresolved", "child", "adult_guest", "adult_owner", "helper"]
Surface = Literal["closed", "fixture_journey", "isolated_local_lesson"]
Actor = Literal["none", "human", "model", "worker"]
Mode = Literal["closed", "fixture_view"]
SAFEGUARDS = frozenset({
    "scope", "audience", "privacy", "exact_money", "confirmation", "truthfulness", "redaction",
})


def _aware(value: object) -> bool:
    return isinstance(value, datetime) and value.utcoffset() is not None


@dataclass(frozen=True, slots=True)
class ReleaseSnapshot:
    """Server-owned immutable release declaration. A rollback uses a NEW revision.

    Revisions are assigned by the trusted configuration authority monotonically;
    never accept them from the request. No live release authority exists in v1.
    """
    revision: int
    issued_at: datetime
    expires_at: datetime
    preset: Preset
    environment: Environment
    # Pairs rather than a mutable mapping; every feature needs a matching evidence reference.
    bindings: tuple[tuple[str, str], ...] = ()
    denied: frozenset[str] = frozenset()
    killed: bool = False
    _evidence: Mapping[str, str] = field(init=False, repr=False, compare=False)
    _stamp: str = field(init=False, repr=False, compare=False)

    def __post_init__(self) -> None:
        if type(self.revision) is not int or self.revision < 1:
            raise ValueError("positive release revision required")
        if not _aware(self.issued_at) or not _aware(self.expires_at):
            raise ValueError("aware release times required")
        if self.issued_at >= self.expires_at:
            raise ValueError("invalid release interval")
        if not isinstance(self.preset, Preset) or self.environment not in (
            "local_fixture", "pilot", "internal", "production",
        ):
            raise ValueError("unknown release preset or environment")
        if type(self.killed) is not bool or type(self.denied) is not frozenset:
            raise ValueError("invalid denial declaration")
        if any(type(k) is not str or not _KEY.fullmatch(k) for k in self.denied):
            raise ValueError("denials must name a feature")
        if type(self.bindings) is not tuple:
            raise ValueError("immutable bindings required")
        evidence: dict[str, str] = {}
        for pair in self.bindings:
            if type(pair) is not tuple or len(pair) != 2 or not all(type(v) is str for v in pair):
                raise ValueError("invalid evidence binding")
            key, ref = pair
            if key in evidence or key not in _FIXTURE_REFS or ref != _FIXTURE_REFS[key]:
                raise ValueError("unknown, duplicate or unverified evidence binding")
            evidence[key] = ref
        object.__setattr__(self, "_evidence", MappingProxyType(evidence))
        object.__setattr__(self, "_stamp", _digest([
            self.revision, self.issued_at.isoformat(), self.expires_at.isoformat(),
            self.preset.value, self.environment, sorted(evidence.items()),
            sorted(self.denied), self.killed,
        ]))


@dataclass(frozen=True, slots=True)
class EvaluationContext:
    """Construct inside the trusted session/build boundary; NOT a request model.

    No session identity is needed in the isolated lesson: epoch is an opaque
    volatile generation (not a child identifier). 'permissions' names individually
    scoped fixture views, NOT generic tool capabilities. A missing context is shut.
    """
    environment: Environment = "production"
    surface: Surface = "closed"
    audience: Audience = "unresolved"
    actor: Actor = "none"
    locale: str = ""
    session_epoch: str = ""
    expires_at: datetime | None = None
    permissions: frozenset[str] = frozenset()
    preferences_off: frozenset[str] = frozenset()
    healthy_guards: frozenset[str] = frozenset()
    privacy_locked: bool = True
    lesson_opted_in: bool = False


@dataclass(frozen=True, slots=True)
class Decision:
    allowed: bool
    mode: Mode
    reason: str
    catalog_revision: str
    decision_revision: str  # cache/staleness check only; NEVER a bearer token
    evidence_ref: str | None = None
    policy_version: int = VERSION


@dataclass(frozen=True, slots=True)
class FeaturePolicy:
    catalog: Catalog = field(default_factory=load_catalog)
    snapshot: ReleaseSnapshot | None = None

    def decide(
        self, key: str, *, context: EvaluationContext, now: datetime,
        preview_revision: str | None = None,
    ) -> Decision:
        """Re-evaluate on every boundary, including reread/resume; never dispatch writes.

        An earlier decision may only identify a stale preview. Always obtain the latest
        server snapshot and trusted scope; comparing two client revisions is insufficient.
        """
        snap = self.snapshot
        catalog_rev = self.catalog.revision
        revision = "closed"

        def closed(reason: str) -> Decision:
            return Decision(False, "closed", reason, catalog_rev, revision)

        if type(key) is not str or key not in self.catalog.entries:
            return closed("unknown_feature")
        if snap is None:
            return closed("unreleased")
        if snap.killed or key in snap.denied:
            return closed("explicit_deny")
        if type(context) is not EvaluationContext or not _aware(now):
            return closed("invalid_scope")
        c = context
        if c.actor != "human":
            return closed("actor_restricted")
        if c.audience in ("child", "unresolved"):
            if (key != "enable_child_lessons" or c.surface != "isolated_local_lesson"
                    or c.lesson_opted_in is not True):
                return closed("protected_audience")
        elif (
            c.audience not in ("adult_guest", "adult_owner")
            or c.surface != "fixture_journey" or key == "enable_child_lessons"
        ):
            # No delegated masked helper view has been evidenced in this policy.
            return closed("audience_restricted")
        if (type(c.lesson_opted_in) is not bool or type(c.permissions) is not frozenset
                or type(c.preferences_off) is not frozenset
                or type(c.healthy_guards) is not frozenset or c.privacy_locked is not False
                or not SAFEGUARDS.issubset(c.healthy_guards)
                or not all(type(k) is str for k in c.permissions | c.preferences_off)
                or type(c.session_epoch) is not str or not _REF.fullmatch(c.session_epoch)
                or not _aware(c.expires_at) or now >= c.expires_at):
            return closed("scope_unavailable")
        if type(c.locale) is not str or c.locale not in FIXTURE_LOCALES:
            return closed("locale_unavailable")
        if key.startswith("enable_locale_") and key != f"enable_locale_{c.locale}":
            return closed("locale_mismatch")
        if key not in c.permissions:
            return closed("permission_missing")
        if c.environment != snap.environment or c.environment != "local_fixture":
            return closed("live_release_unavailable")
        if not snap.issued_at <= now < snap.expires_at:
            return closed("release_inactive")
        if snap.preset != Preset.HACKATHON:
            return closed("preset_unavailable")

        # The stamp changes even if an operator accidentally reuses a revision with
        # different contents. A legitimate rollback still needs a new release number.
        revision = _digest([
            VERSION, catalog_rev, snap._stamp, key, c.audience, c.locale, c.surface,
            c.session_epoch, c.expires_at.isoformat(), sorted(c.permissions),
            sorted(c.preferences_off), c.lesson_opted_in,
        ])
        seen: set[str] = set()
        visiting: set[str] = set()

        def reason_for(k: str) -> str | None:
            if k in seen:
                return None
            if k in visiting:
                return "dependency_cycle"
            visiting.add(k)
            if k in snap.denied:
                return "explicit_deny"
            if k not in c.permissions:
                return "permission_missing"
            if k not in snap._evidence:
                return "evidence_missing"
            entry = self.catalog.entries[k]
            if entry.desired[snap.preset] is not Desired.FIXTURE:
                return "preset_disabled"
            deps = entry.requires_all
            if c.surface == "fixture_journey" and entry.kind != "locale":
                # Required for the separately built journey; child safety copy is
                # bundled autonomously and must NOT unlock a general language tool.
                deps = (*deps, f"enable_locale_{c.locale}")
            if any(reason_for(dep) is not None for dep in deps):
                return "dependency_closed"
            if k in c.preferences_off:
                return "preference_disabled"
            seen.add(k)
            visiting.remove(k)
            return None

        why = reason_for(key)
        if why:
            return closed(why)
        if preview_revision is not None and preview_revision != revision:
            return closed("preview_stale")
        return Decision(True, "fixture_view", "local_sample_only", catalog_rev, revision,
                        snap._evidence[key])
