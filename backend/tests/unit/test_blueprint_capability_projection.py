"""Read-only capability projection tests; no server, secrets or network."""

import json
from dataclasses import replace
from datetime import UTC, datetime, timedelta

import pytest

from app.services.blueprint.capability_projection import project_capabilities
from app.services.blueprint.feature_policy import (
    SAFEGUARDS,
    EvaluationContext,
    FeaturePolicy,
    Preset,
    ReleaseSnapshot,
    fixture_evidence,
)

NOW = datetime(2026, 1, 15, 12, tzinfo=UTC)
LATER = NOW + timedelta(hours=1)
LOCALE = "enable_locale_te"
SPENDING = "enable_spending_scenarios"
POSTAL = "enable_postal_resolver"
OFFICE = "enable_office_finder"
COUNTER = "enable_counter_script"
LESSON = "enable_child_lessons"
SUPPORTED = frozenset({LOCALE, SPENDING, POSTAL, OFFICE, COUNTER, LESSON})


def release(**changes):
    bindings = tuple((key, fixture_evidence(key)) for key in sorted(SUPPORTED))
    snapshot = ReleaseSnapshot(1, NOW, LATER, Preset.HACKATHON, "local_fixture", bindings)
    return replace(snapshot, **changes)


def scope(**changes):
    session = EvaluationContext(
        environment="local_fixture",
        surface="fixture_journey",
        audience="adult_guest",
        actor="human",
        locale="te",
        session_epoch="private-session-marker",
        expires_at=LATER,
        permissions=SUPPORTED | {"private-permission-marker"},
        preferences_off=frozenset({"private-preference-marker"}),
        healthy_guards=SAFEGUARDS,
        privacy_locked=False,
    )
    return replace(session, **changes)


def test_fixture_uses_policy_and_exports_only_fixed_public_shape():
    policy = FeaturePolicy(snapshot=release(denied=frozenset({"enable_internal_marker"})))
    result = project_capabilities(policy, context=scope(), now=NOW)
    payload = result.as_public_payload()
    assert set(payload) == {
        "schema_version",
        "policy_version",
        "catalog_revision",
        "environment",
        "preset",
        "capabilities",
    }
    assert payload["environment"] == "local_fixture"
    assert payload["preset"] == "hackathon_focus"
    assert payload["catalog_revision"] == policy.catalog.revision
    assert set(payload["capabilities"]) == {
        "fixture.spending_preview",
        "fixture.postal_locality",
        "fixture.office_lookup",
        "fixture.counter_rehearsal",
        "fixture.locale",
        "lesson.local_example",
        "office.submit",
        "safety.child_exit",
    }
    assert result.lookup("fixture.spending_preview").allowed
    assert result.lookup("fixture.counter_rehearsal").allowed
    assert result.lookup("fixture.locale").allowed
    assert not result.lookup("lesson.local_example").allowed
    assert not result.lookup("safety.child_exit").allowed
    assert not result.lookup("office.submit").allowed
    for _, visible in payload["capabilities"].items():
        assert set(visible) == {"allowed", "reason"}
    serialized = json.dumps(payload)
    for private in (
        "private-session-marker",
        "adult_guest",
        "home_idli",
        "enable_internal_marker",
        "private-permission-marker",
        "private-preference-marker",
        "decision_revision",
        "enable_spending_scenarios",
        "grant",
    ):
        assert private not in serialized
    payload["capabilities"]["fixture.spending_preview"]["allowed"] = False
    assert result.lookup("fixture.spending_preview").allowed


def test_production_has_no_capability_grant_and_no_private_denial_reason():
    default = project_capabilities(FeaturePolicy(), context=EvaluationContext(), now=NOW)
    assert default.as_public_payload()["environment"] == "production"
    assert default.as_public_payload()["preset"] == "production"
    assert default.lookup("office.submit").reason == "unreleased"
    for context in (
        EvaluationContext(),
        scope(),
        scope(environment="production", audience="adult_owner"),
        scope(environment="production", audience="helper", permissions=frozenset()),
    ):
        policy = FeaturePolicy(snapshot=release(preset=Preset.PRODUCTION, environment="production"))
        result = project_capabilities(policy, context=context, now=NOW)
        assert result.as_public_payload() == default.as_public_payload()
        assert all(
            not cap["allowed"] for cap in result.as_public_payload()["capabilities"].values()
        )


def test_denied_prerequisite_propagates_without_disabling_unrelated_preview():
    policy = FeaturePolicy(snapshot=release(denied=frozenset({POSTAL})))
    result = project_capabilities(policy, context=scope(), now=NOW)
    assert result.lookup("fixture.postal_locality").reason == "unavailable"
    assert result.lookup("fixture.office_lookup").reason == "prerequisite_unavailable"
    assert result.lookup("fixture.counter_rehearsal").reason == "prerequisite_unavailable"
    assert not result.lookup("fixture.counter_rehearsal").allowed
    assert result.lookup("fixture.spending_preview").allowed


@pytest.mark.parametrize("reason", ["rotation", "new_session", "lock", "missing_guard", "rollback"])
def test_reprojection_never_revives_stale_views(reason):
    policy = FeaturePolicy(snapshot=release())
    base = scope()
    previous = project_capabilities(policy, context=base, now=NOW)
    unchanged = project_capabilities(policy, context=base, now=NOW, previous=previous)
    assert unchanged.lookup("fixture.spending_preview").allowed
    if reason == "rotation":
        policy = FeaturePolicy(snapshot=release(expires_at=LATER + timedelta(minutes=10)))
    elif reason == "new_session":
        base = replace(base, session_epoch="replaced")
    elif reason == "lock":
        base = replace(base, privacy_locked=True)
    elif reason == "missing_guard":
        base = replace(base, healthy_guards=SAFETY_LOCKED)
    else:
        policy = FeaturePolicy(snapshot=release(revision=3))
    result = project_capabilities(policy, context=base, now=NOW, previous=previous)
    hint = result.lookup("fixture.spending_preview")
    assert not hint.allowed
    assert hint.reason == (
        "unavailable" if reason in {"lock", "missing_guard"} else "refresh_required"
    )


SAFETY_LOCKED = SAFEGUARDS - {"privacy"}


def test_closed_projection_requires_fresh_open_even_after_release_becomes_available():
    previous = project_capabilities(FeaturePolicy(), context=scope(), now=NOW)
    policy = FeaturePolicy(snapshot=release())
    result = project_capabilities(policy, context=scope(), now=NOW, previous=previous)
    assert result.lookup("fixture.spending_preview").reason == "refresh_required"
    assert not result.lookup("fixture.spending_preview").allowed
    assert (
        project_capabilities(policy, context=scope(), now=NOW)
        .lookup("fixture.spending_preview")
        .allowed
    )


@pytest.mark.parametrize("audience", ["child", "unresolved"])
def test_child_exit_is_a_safety_affordance_not_a_lesson_or_adult_session(audience):
    protected = scope(
        audience=audience,
        surface="isolated_local_lesson",
        lesson_opted_in=True,
    )
    existing = FeaturePolicy(snapshot=release())
    previous = project_capabilities(existing, context=protected, now=NOW)
    assert previous.lookup("lesson.local_example").allowed
    for policy, context, clock in (
        (FeaturePolicy(snapshot=release(denied=frozenset({LESSON}))), protected, NOW),
        (FeaturePolicy(snapshot=release(killed=True)), protected, NOW),
        (FeaturePolicy(), protected, NOW),
        (existing, replace(protected, privacy_locked=True), NOW),
        (existing, replace(protected, lesson_opted_in=False), NOW),
        (existing, protected, LATER),
    ):
        after = project_capabilities(policy, context=context, now=clock, previous=previous)
        assert after.lookup("safety.child_exit").allowed
        assert after.lookup("safety.child_exit").reason == "neutral_exit_available"
        assert not after.lookup("lesson.local_example").allowed
        assert not after.lookup("fixture.spending_preview").allowed
        assert not after.lookup("office.submit").allowed


def test_unknown_inputs_and_public_payloads_as_history_cannot_open_anything():
    policy = FeaturePolicy(snapshot=release())
    previous = project_capabilities(policy, context=scope(), now=NOW)
    for key in ("*", "fixture.voice", "enable_spending_scenarios", None, [], {}):
        assert previous.lookup(key).reason == "unknown_capability"
        assert not previous.lookup(key).allowed
    forged = previous.as_public_payload()
    result = project_capabilities(policy, context=scope(), now=NOW, previous=forged)
    assert not result.lookup("fixture.spending_preview").allowed
    invalid_scope = project_capabilities(policy, context=forged, now=NOW)
    assert not invalid_scope.lookup("fixture.spending_preview").allowed
    corrupt_locale = project_capabilities(policy, context=scope(locale=[]), now=NOW)
    assert not corrupt_locale.lookup("fixture.locale").allowed
    assert not corrupt_locale.lookup("fixture.spending_preview").allowed
