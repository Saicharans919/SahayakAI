"""Public display hints from a trusted FeaturePolicy, not an authorization API.

Only the server/build can construct the policy and session scope. Never use
query parameters, model output, local storage or a client's role as either
input. Read the current policy for every reprojection. No response field grants
permission, and no API, dispatch, queue, write or navigation is performed here.
"""

from collections.abc import Mapping
from dataclasses import dataclass, field
from datetime import datetime
from types import MappingProxyType
from typing import Literal

from app.services.blueprint.feature_policy import (
    FIXTURE_LOCALES,
    VERSION,
    EvaluationContext,
    FeaturePolicy,
    Preset,
)

_PROJECTION_VERSION = 1

# Closed vocabulary of harmless displays. A new register row cannot leak into
# public bootstrap, nor can a request name an internal switch via this adapter.
_FIXTURE_VIEWS: Mapping[str, str] = MappingProxyType(
    {
        "fixture.spending_preview": "enable_spending_scenarios",
        "fixture.postal_locality": "enable_postal_resolver",
        "fixture.office_lookup": "enable_office_finder",
        "fixture.counter_rehearsal": "enable_counter_script",
        "lesson.local_example": "enable_child_lessons",
    }
)
_CHILD_EXIT = "safety.child_exit"
_UNRELEASED = frozenset(
    {
        "unreleased",
        "live_release_unavailable",
        "release_inactive",
        "preset_unavailable",
    }
)

PublicReason = Literal[
    "local_sample_only",
    "unreleased",
    "unavailable",
    "prerequisite_unavailable",
    "refresh_required",
    "neutral_exit_available",
    "not_applicable",
    "unknown_capability",
]


@dataclass(frozen=True, slots=True)
class PublicCapability:
    allowed: bool
    reason: PublicReason


@dataclass(frozen=True, slots=True)
class EffectiveCapabilities:
    catalog_revision: str
    environment: str
    preset: str
    _views: Mapping[str, PublicCapability] = field(repr=False)
    _basis: Mapping[str, str] = field(repr=False, compare=False)

    def lookup(self, public_id: object) -> PublicCapability:
        """A read-only lookup against this view. Unknown IDs always stay closed."""
        if type(public_id) is not str:
            return PublicCapability(False, "unknown_capability")
        return self._views.get(public_id, PublicCapability(False, "unknown_capability"))

    def as_public_payload(self) -> dict[str, object]:
        """Serialize only this allowlist, never raw policy decisions or context."""
        return {
            "schema_version": _PROJECTION_VERSION,
            "policy_version": VERSION,
            "catalog_revision": self.catalog_revision,
            "environment": self.environment,
            "preset": self.preset,
            "capabilities": {
                key: {"allowed": value.allowed, "reason": value.reason}
                for key, value in self._views.items()
            },
        }


def project_capabilities(
    policy: FeaturePolicy,
    *,
    context: EvaluationContext,
    now: datetime,
    previous: EffectiveCapabilities | None = None,
) -> EffectiveCapabilities:
    """Build or recheck display hints. 'previous' is a server-held projection.

    Omit 'previous' for a fresh bootstrap. Supply it when resuming an existing
    server-held view. A previously closed or stale view cannot silently gain
    access on resume; it must be freshly opened. Do not rebuild private bases
    from a client payload. This is independent of any action approval.
    """
    snapshot = policy.snapshot
    views = {"office.submit": PublicCapability(False, "unreleased")}
    basis: dict[str, str] = {}
    scope = context if type(context) is EvaluationContext else EvaluationContext()

    # This is a hardcoded local safety affordance, outside any release switch.
    # It can only discard the lesson and open a neutral public entry, never
    # restore an adult session, expose data, dismiss a real review, or dispatch
    # a tool. A killed/expired release or missing lesson permissions do not trap
    # someone in the protected shell.
    views[_CHILD_EXIT] = (
        PublicCapability(True, "neutral_exit_available")
        if scope.surface == "isolated_local_lesson"
        else PublicCapability(False, "not_applicable")
    )
    fixture_build = (
        snapshot is not None
        and snapshot.environment == "local_fixture"
        and snapshot.preset is Preset.HACKATHON
    )
    selected: dict[str, str | None] = dict(_FIXTURE_VIEWS)
    selected["fixture.locale"] = (
        f"enable_locale_{scope.locale}"
        if type(scope.locale) is str and scope.locale in FIXTURE_LOCALES
        else None
    )

    for public_id, feature in selected.items():
        if not fixture_build:
            # The closed response is the same across ordinary sessions and
            # deployment presets, irrespective of their private grants.
            views[public_id] = PublicCapability(False, "unreleased")
            continue
        if feature is None:
            views[public_id] = PublicCapability(False, "unavailable")
            continue
        required_revision = None
        if previous is not None:
            required_revision = (
                previous._basis.get(public_id, "missing")
                if type(previous) is EffectiveCapabilities
                else "invalid"
            )
        decision = policy.decide(
            feature, context=scope, now=now, preview_revision=required_revision
        )
        if decision.allowed and decision.mode == "fixture_view":
            views[public_id] = PublicCapability(True, "local_sample_only")
            basis[public_id] = decision.decision_revision
        elif decision.reason in _UNRELEASED:
            views[public_id] = PublicCapability(False, "unreleased")
        elif decision.reason == "dependency_closed":
            views[public_id] = PublicCapability(False, "prerequisite_unavailable")
        elif decision.reason == "preview_stale":
            views[public_id] = PublicCapability(False, "refresh_required")
        else:
            # Do not publish permission, audience, profile, opt-in, privacy,
            # rollout-denial, locale or guard details to the UI.
            views[public_id] = PublicCapability(False, "unavailable")

    return EffectiveCapabilities(
        policy.catalog.revision,
        snapshot.environment if snapshot is not None else "production",
        snapshot.preset.value if snapshot is not None else "production",
        MappingProxyType(views),
        MappingProxyType(basis),
    )
