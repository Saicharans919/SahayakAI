"""Report v3 switch coverage without granting any feature or executing any tests."""
from __future__ import annotations

import argparse
from collections import Counter
import csv
from hashlib import sha256
import json
from pathlib import Path
import re
import sys
from typing import Callable

ROOT = Path(__file__).resolve().parents[3]
REFERENCE = ROOT / "docs/blueprint-v3/reference"
REGISTER = REFERENCE / "SahayakAI_Features.csv"
TEAM = REFERENCE / "SahayakAI_Team.csv"
WEB_PROOF = "release/blueprint-v3/tested-web.json"
WEB_PATH = ROOT / "frontend/blueprint-v3"
PRESETS = ("hackathon_focus", "field_pilot", "full_os", "production")
MODES = frozenset({"fixture", "candidate", "sandbox", "restricted", "mock_only", "off"})
COLUMNS = (
    "key", "family", "owner", "reviewer_1", "reviewer_2", "proposed_outcome",
    "requires_all", "boundary", "minimum_control", "fallback", *PRESETS,
    "implementation_status",
)
FAMILIES = {
    "Conversation and access": 19,
    "Starting a business": 13,
    "Money and bookkeeping": 23,
    "Policy and locality": 27,
    "Sales and integrations": 30,
    "Platform and experiments": 11,
    "Language packs": 12,
    "Priority state packs": 9,
}
ROLES = frozenset(f"A{i:02}" for i in range(1, 29))
WEB_ASSETS = frozenset({
    "adult-data.js", "adult.js", "common.js", "index.html", "lesson-data.js",
    "lesson.html", "lesson.js", "paper.css", "welcome.js", "words.js",
})
LANGS = frozenset({"te", "hi", "en"})

# Observations are deliberately narrower than the switch names. Evidence labels
# must match the release smoke's reviewed scope, not merely a file's existence.
WEB_OBSERVATIONS = {
    "enable_spending_scenarios": (
        ("sample reserve correction and explicit reset", "quote mismatch, correction and cancellation"),
        "The synthetic cash-and-quote path exercises reserve changes, gap and cancellation.",
        "No founder balance, commitment, write, model authorisation or pilot-level money flow was checked.",
    ),
    "enable_postal_resolver": (
        ("postcode candidate and dated cached evidence",),
        "One synthetic postal candidate (500032) and a dated cached example are displayed.",
        "No general resolver, live postal record, ward, district or office jurisdiction was checked.",
    ),
    "enable_child_lessons": (
        ("separate child entry and replay",),
        "The fictional notebook lesson opens separately and can replay without loading adult scripts.",
        "No production access controls, real child research or native device isolation was checked.",
    ),
    "enable_demo_reset": (
        ("unrelated example and guest reset",),
        "The guest's sample navigation clears and is not resumed after reset.",
        "No signed Android package or external record reset was checked.",
    ),
    **{
        f"enable_locale_{lang}": (
            ("fresh offline file entry",),
            f"A scripted Chrome fixture journey selected locale {lang}.",
            "No native-speaker validation, speech, full locale completeness or Android rendering was checked.",
        )
        for lang in sorted(LANGS)
    },
}

NEXT_GATES = {
    "Conversation and access": {
        "run_from_repo": "node release/blueprint-v3/browser_smoke.cjs frontend/blueprint-v3",
        "prerequisites": "Installed frontend dependencies and desktop Chrome; synthetic offline fixture.",
        "next": "On a test device, verify permission deny/stop, number correction and quiet fallback. Review consented synthetic clips and native copy separately.",
    },
    "Starting a business": {
        "run_from_repo": "node docs/blueprint-v3/prototypes/sync-fixture.cjs --check",
        "prerequisites": "Node; verifies fixture projection only.",
        "next": "Add a synthetic idea-to-first-order route with decline, edit, pause and stop; assert that an inquiry never creates an order.",
    },
    "Money and bookkeeping": {
        "run_from_repo": "node release/blueprint-v3/browser_smoke.cjs frontend/blueprint-v3",
        "prerequisites": "Installed frontend dependencies and desktop Chrome; no live data.",
        "next": "Run exact-paise boundary cases beyond the example, then use disposable records for revision conflicts, retries, cancellation and duplicate ledgers.",
    },
    "Policy and locality": {
        "run_from_repo": "node release/blueprint-v3/browser_smoke.cjs frontend/blueprint-v3",
        "prerequisites": "Installed frontend dependencies and desktop Chrome; cached fixture evidence only.",
        "next": "Verify reviewed-source ingestion with one field-bound online/offline conflict case; postal confirmation must not infer jurisdiction.",
    },
    "Sales and integrations": {
        "run_from_repo": "node release/blueprint-v3/browser_smoke.cjs frontend/blueprint-v3",
        "prerequisites": "Installed frontend dependencies and desktop Chrome; verifies local masked text export, not PDFs or sending.",
        "next": "Exercise one mock draft/approve/cancel path, including redacted preview, retry and idempotency. Leave external adapters disabled.",
    },
    "Platform and experiments": {
        "run_from_repo": "node --test android/test_offline.cjs",
        "prerequisites": "Node and the included Android source; host check only.",
        "next": "Enforce a server-owned preset at product entry points; compare direct requests with UI denial. Verify relock, sync and install in isolated test environments.",
    },
    "Language packs": {
        "run_from_repo": "node release/blueprint-v3/browser_smoke.cjs frontend/blueprint-v3",
        "prerequisites": "Installed frontend dependencies and desktop Chrome; only te/hi/en fixtures.",
        "next": "Review native copy and script rendering at large text sizes, then run recorded synthetic code-mixed speech and device accessibility checks.",
    },
    "Priority state packs": {
        "run_from_repo": "node docs/blueprint-v3/prototypes/sync-fixture.cjs --check",
        "prerequisites": "Node; confirms the shared 500032 example is synced, not state coverage.",
        "next": "Add a reviewed district/city scope and known-unknown negative fixture to each state before claiming locality coverage.",
    },
}


def csv_rows(path: Path, columns: tuple[str, ...] | None = None) -> list[dict[str, str]]:
    with path.open(encoding="utf-8-sig", newline="") as source:
        reader = csv.DictReader(source)
        if columns is not None and tuple(reader.fieldnames or ()) != columns:
            raise ValueError("Unexpected feature register columns")
        rows = list(reader)
    if any(None in r or any(not isinstance(v, str) for v in r.values()) for r in rows):
        raise ValueError(f"Malformed row in {path.name}")
    return rows


def validate(rows: list[dict[str, str]], roles: set[str] | frozenset[str]) -> None:
    keys = [r["key"] for r in rows]
    if len(keys) != 144 or len(set(keys)) != 144:
        raise ValueError("Expected exactly 144 unique switch keys")
    if Counter(r["family"] for r in rows) != FAMILIES or set(NEXT_GATES) != set(FAMILIES):
        raise ValueError("Unexpected family inventory")
    if roles != ROLES:
        raise ValueError("Unknown or missing role in team register")
    graph = {}
    for r in rows:
        key = r["key"]
        reviewers = (r["reviewer_1"], r["reviewer_2"])
        if (
            not re.fullmatch(r"enable_[a-z][a-z0-9_]*", key)
            or not {r["owner"], *reviewers} <= roles
            or len({r["owner"], *reviewers}) != 3
            or r["implementation_status"] != "proposed"
            or not all(r[p] in MODES for p in PRESETS)
            or not all(r[field].strip() for field in (
                "proposed_outcome", "boundary", "minimum_control", "fallback"
            ))
        ):
            raise ValueError(f"Unexpected proposal fields for {key}")
        deps = tuple(sorted(r["requires_all"].split()))
        if not set(deps) <= set(keys) or len(deps) != len(set(deps)):
            raise ValueError(f"Invalid dependency declaration for {key}")
        graph[key] = deps
    if not set(WEB_OBSERVATIONS) <= set(graph):
        raise ValueError("Evidence mapping does not match register")
    visited, current = set(), set()

    def visit(key: str) -> None:
        if key in current:
            raise ValueError(f"Cyclic feature dependency at {key}")
        if key in visited:
            return
        current.add(key)
        for dep in graph[key]:
            visit(dep)
        current.remove(key)
        visited.add(key)

    for key in sorted(keys):
        visit(key)


def check_web(proof: object, read_asset: Callable[[str], bytes]) -> dict:
    """Validate the referenced Chrome record against the actual packaged web bytes.

    This does not rerun Chrome, attest human approval, or endorse the publisher.
    Missing, stale or malformed evidence can never promote a reported status.
    """
    def rejected(status: str) -> dict:
        return {"status": status, "covered": [], "languages": [], "path": WEB_PROOF}

    if proof is None:
        return rejected("missing")
    if not isinstance(proof, dict) or proof.get("result") != "passed":
        return rejected("invalid")
    runs, hashes, covered = (proof.get(k) for k in ("runs", "web_sha256", "covered"))
    if (
        not isinstance(hashes, dict) or set(hashes) != WEB_ASSETS
        or any(not isinstance(h, str) or not re.fullmatch(r"[0-9a-f]{64}", h) for h in hashes.values())
        or not isinstance(covered, list) or not covered or not all(isinstance(item, str) for item in covered)
        or not isinstance(runs, list) or not runs
        or not isinstance(proof.get("browser"), str) or not proof["browser"].startswith("Chrome ")
    ):
        return rejected("invalid")
    for run in runs:
        if (
            not isinstance(run, dict) or run.get("language") not in tuple(LANGS)
            or any(type(run.get(k)) is not int or not 1 <= run[k] <= 10000 for k in ("width", "height"))
        ):
            return rejected("invalid")
    try:
        for name in sorted(WEB_ASSETS):
            contents = read_asset(name).decode("utf-8").replace("\r\n", "\n").encode("utf-8")
            if sha256(contents).hexdigest() != hashes[name]:
                return rejected("stale")
    except (OSError, UnicodeError):
        return rejected("stale")
    return {
        "status": "matched", "path": WEB_PROOF,
        "covered": sorted(set(covered)), "languages": sorted({run["language"] for run in runs}),
        "browser": proof["browser"],
        "runs": sorted({(r["language"], r["width"], r["height"]) for r in runs}),
        "scope": "Stored Chrome record matched current offline web assets; no browser rerun by this generator.",
    }


def read_web() -> dict:
    try:
        raw = (ROOT / WEB_PROOF).read_text(encoding="utf-8")
    except FileNotFoundError:
        return check_web(None, lambda name: (WEB_PATH / name).read_bytes())
    try:
        doc = json.loads(raw)
    except (UnicodeError, json.JSONDecodeError):
        doc = False
    return check_web(False if doc is None else doc, lambda name: (WEB_PATH / name).read_bytes())


def make_report(rows: list[dict[str, str]], roles: set[str] | frozenset[str], web: dict) -> dict:
    validate(rows, roles)
    features = []
    for r in sorted(rows, key=lambda item: item["key"]):
        key = r["key"]
        observation = WEB_OBSERVATIONS.get(key)
        fixture = "not_evidenced"
        evidence: list[dict[str, str]] = []
        if observation is not None:
            tags, tested, limitations = observation
            lang = key.removeprefix("enable_locale_") if r["family"] == "Language packs" else None
            if (
                web["status"] == "matched"
                and set(tags) <= set(web["covered"])
                and (lang is None or lang in web["languages"])
            ):
                fixture = "web_fixture_verified"
                evidence.append({"path": WEB_PROOF, "tested": tested, "limits": limitations})
            elif web["status"] == "stale":
                fixture = "stale_web_evidence"
        readiness = dict.fromkeys(PRESETS, "not_verified")
        readiness["production"] = "not_authorized"
        if fixture == "web_fixture_verified":
            if r["hackathon_focus"] != "fixture":
                raise ValueError(f"Unexpected desired demo mode for {key}")
            readiness["hackathon_focus"] = "offline_web_fixture_only"
        features.append({
            "key": key, "family": r["family"], "owner": r["owner"],
            "reviewers": [r["reviewer_1"], r["reviewer_2"]],
            "requires_all": sorted(r["requires_all"].split()),
            "proposed_outcome": r["proposed_outcome"], "boundary": r["boundary"],
            "minimum_control": r["minimum_control"], "fallback": r["fallback"],
            "register_status": r["implementation_status"],
            "full_implementation_status": "in_progress" if evidence else "proposed",
            "fixture_status": fixture, "evidence": evidence,
            "desired_presets": {p: r[p] for p in PRESETS},
            "readiness_by_preset": readiness, "effective_access": "not_evaluated",
            "next_gate": r["family"],
        })
    return {
        "schema": "sahayak.blueprint.coverage.v1",
        "source": {
            "features": "docs/blueprint-v3/reference/SahayakAI_Features.csv",
            "roles": "docs/blueprint-v3/reference/SahayakAI_Team.csv",
        },
        "policy": (
            "Read-only planning report. Desired presets are not grants or live app availability. "
            "Only reviewed observations promote fixture evidence; a fixture verify never verifies the whole switch. "
            "No authorization for pilot, deployment, real data, external actions or production is established here."
        ),
        "web_evidence": web,
        "other_platform_evidence": {
            "android": "See ANDROID.md for host-only evidence and the native APK/device gate.",
            "pilot": "No user acceptance or field validation established by this report.",
        },
        "totals": {
            "switches": len(features), "families": dict(FAMILIES),
            "full_implementation_status": dict(Counter(r["full_implementation_status"] for r in features)),
            "fixture_status": dict(Counter(r["fixture_status"] for r in features)),
        },
        "next_gates": NEXT_GATES, "features": features,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.parse_args()
    try:
        team = csv_rows(TEAM)
        if len(team) != len(ROLES) or any(not r.get("agent_id") for r in team):
            raise ValueError("Expected exactly 28 team roles")
        result = make_report(csv_rows(REGISTER, COLUMNS), {r["agent_id"] for r in team}, read_web())
    except (OSError, ValueError) as exc:
        print(f"Coverage report refused: {exc}", file=sys.stderr)
        return 1
    print(json.dumps(result, sort_keys=True, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
