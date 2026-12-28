"""Live end-to-end acceptance demo using pinned gemini-3.5-flash-lite & local Postgres 16.

Uses ONLY server-allowlisted synthetic developer inputs (PERMITTED_SYNTHETIC_DEV_INPUTS /
PERMITTED_SYNTHETIC_DEV_EDIT_VALUES), real server-side consent grants (`POST /v1/consents`),
explicit founder draft confirmations, structured IST dated-cash schedules, single-attempt
provider calls, and durable Postgres budgets/idempotency.

Usage:
    Set-Location backend
    python scripts/run_live_planner_acceptance.py
"""

from __future__ import annotations

import asyncio
import json
import os
import random
import sys
import time
from datetime import timedelta
from pathlib import Path
from typing import Any
from uuid import UUID, uuid4

import httpx
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.core.config import get_settings  # noqa: E402
from app.core.database import dispose_engine  # noqa: E402
from app.main import create_app  # noqa: E402
from app.services.cofounder.planner.authority import (  # noqa: E402
    AUDIENCE_ATTESTED_PURPOSE,
    PLANNER_EGRESS_PURPOSE,
)
from app.services.cofounder.planner.gateway import (  # noqa: E402
    PinnedGeminiPlannerGateway,
    PlannerProviderError,
    get_planner_counters,
    reset_planner_counters,
)
from app.services.cofounder.planner.store import (  # noqa: E402
    planner_session_store,
    trusted_ist_today,
)


def _has_private_no_store(resp: httpx.Response) -> bool:
    cc = resp.headers.get("cache-control", "").lower()
    pragma = resp.headers.get("pragma", "").lower()
    vary = {v.strip().lower() for v in resp.headers.get("vary", "").split(",") if v.strip()}
    return "private" in cc and "no-store" in cc and pragma == "no-cache" and {"cookie", "authorization"} <= vary


async def _register_synthetic_owner(client: httpx.AsyncClient, name: str, *, grant_consents: bool = True) -> dict[str, Any]:
    phone = f"9{random.randint(100_000_000, 999_999_999)}"
    r = await client.post(
        "/v1/auth/register",
        json={
            "phone": phone,
            "display_name": name,
            "password": "DevOnlyPassword123!",
            "preferred_language": "en",
        },
    )
    assert r.status_code == 201, f"Register failed: {r.status_code} {r.text}"
    assert _has_private_no_store(r), f"Missing private no-store headers on register: {r.headers}"
    data = r.json()
    client.cookies.clear()
    headers = {
        "Authorization": f"Bearer {data['access_token']}",
        "X-Sahayak-Audience": "adult",
    }
    fid = UUID(data["founder_id"])
    if grant_consents:
        admin_engine = create_async_engine(get_settings().database_admin_url)
        try:
            async with admin_engine.begin() as conn:
                await conn.execute(
                    text(
                        "INSERT INTO public.consents "
                        "(id, founder_id, purpose, policy_version, status, granted_at, created_at) "
                        "VALUES (:id, :fid, :purpose, 'v1', 'granted', now(), now())"
                    ),
                    {"id": uuid4(), "fid": fid, "purpose": AUDIENCE_ATTESTED_PURPOSE},
                )
        finally:
            await admin_engine.dispose()
        cr = await client.post(
            "/v1/consents",
            headers=headers,
            json={"purpose": PLANNER_EGRESS_PURPOSE, "policy_version": "v1", "action": "grant"},
        )
        assert cr.status_code == 201, f"Consent grant failed: {cr.status_code} {cr.text}"
        assert _has_private_no_store(cr), f"Missing private no-store headers on consent: {cr.headers}"
    return {"founder_id": fid, "headers": headers}


async def _run_scenario(
    client: httpx.AsyncClient,
    *,
    scenario_name: str,
    locale: str,
    owner: dict[str, Any],
    start_text: str,
    follow_up_answers: list[str],
    plan_label: str,
    confirm_edit_body: dict[str, Any] | None = None,
) -> dict[str, Any]:
    headers = owner["headers"]
    turns: list[dict[str, Any]] = []
    t0 = time.perf_counter()

    sr = await client.post(
        "/v1/cofounder/planner/synthetic-session",
        headers=headers,
        json={"scenario_id": scenario_name, "ttl_seconds": 900, "max_attempts": 6},
    )
    assert sr.status_code == 201, f"Synthetic session create failed: {sr.status_code} {sr.text}"

    r = await client.post(
        "/v1/cofounder/planner/turn",
        headers=headers,
        json={
            "version": "founder-planner-ui-v1",
            "locale": locale,
            "case_ref": None,
            "action": {"kind": "start", "text": start_text},
        },
    )
    if r.status_code != 200:
        return {"scenario": scenario_name, "ok": False, "stage": "start", "status": r.status_code, "body": r.text}
    current = r.json()
    turns.append(current)
    case_id = current["case_ref"]["case_id"]
    headers_ok = _has_private_no_store(r)

    pre_detail = (await client.get(f"/v1/cofounder/planner/cases/{case_id}", headers=headers)).json()
    no_auto_promotion = (
        pre_detail["checked_calculations"] == []
        and all(s["provenance"] == "founder_verbatim" for s in pre_detail["founder_statements"])
    )

    ans_idx = 0
    while current["interaction"]["kind"] == "question" and ans_idx < len(follow_up_answers):
        r = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={
                "version": "founder-planner-ui-v1",
                "locale": locale,
                "case_ref": current["case_ref"],
                "action": {"kind": "answer", "question_id": current["interaction"]["id"], "text": follow_up_answers[ans_idx]},
            },
        )
        ans_idx += 1
        if r.status_code != 200:
            return {"scenario": scenario_name, "ok": False, "stage": f"answer_{ans_idx}", "status": r.status_code, "body": r.text}
        current = r.json()
        turns.append(current)

    if current["interaction"]["kind"] == "question":
        nudge = (
            "ఇప్పటి వివరాలతో నాకు రెండు స్పష్టమైన వ్యాపార మోడల్స్ చూపించండి. మిగిలినవి తెలియదుగా ఉంచండి."
            if locale == "te"
            else (
                "अभी तक की जानकारी के आधार पर दो अलग कारोबार मॉडल बताइए। बाकी जानकारी को अज्ञात रखें।"
                if locale == "hi"
                else "Based on what I shared so far, please show me two distinct plausible business models and mark missing items as unknown."
            )
        )
        r = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={
                "version": "founder-planner-ui-v1",
                "locale": locale,
                "case_ref": current["case_ref"],
                "action": {"kind": "answer", "question_id": current["interaction"]["id"], "text": nudge},
            },
        )
        if r.status_code != 200:
            return {"scenario": scenario_name, "ok": False, "stage": "nudge_options", "status": r.status_code, "body": r.text}
        current = r.json()
        turns.append(current)

    selected_option_title = None
    if current["interaction"]["kind"] == "options":
        first_opt = current["interaction"]["options"][0]
        selected_option_title = first_opt["title"]
        r = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={
                "version": "founder-planner-ui-v1",
                "locale": locale,
                "case_ref": current["case_ref"],
                "action": {"kind": "consider", "hypothesis_id": first_opt["id"]},
            },
        )
        if r.status_code != 200:
            return {"scenario": scenario_name, "ok": False, "stage": "consider", "status": r.status_code, "body": r.text}
        current = r.json()
        turns.append(current)

    schedule_readback_ok = True
    if confirm_edit_body is not None:
        edit_r = await client.post(
            f"/v1/cofounder/planner/cases/{case_id}/edit",
            headers=headers,
            json={
                "expected_revision": current["case_ref"]["revision"],
                "expected_snapshot_id": current["case_ref"]["snapshot_id"],
                "expected_as_of": current["case_ref"]["as_of"],
                "locale": locale,
                **confirm_edit_body,
            },
        )
        assert edit_r.status_code == 200, f"Confirm edit failed: {edit_r.status_code} {edit_r.text}"
        headers_ok = headers_ok and _has_private_no_store(edit_r)
        edit_json = edit_r.json()
        current = edit_json["latest_turn"]
        if "dated_cash_schedule" in confirm_edit_body:
            rb = edit_json.get("confirmed_dated_cash_schedule")
            dc = next((c for c in edit_json.get("checked_calculations", []) if c["engine_source"] == "dated_cash"), None)
            schedule_readback_ok = bool(
                rb
                and rb.get("schedule_revision") == 1
                and rb.get("confirmed_at_case_revision") == current["case_ref"]["revision"]
                and any(e.get("kind") == "inflow" and e.get("inflow_authority") == "expected" for e in rb.get("events", []))
                and dc
                and dc.get("expected_inflows_excluded_count") == 1
            )

    detail = (await client.get(f"/v1/cofounder/planner/cases/{case_id}", headers=headers)).json()
    roadmap = detail.get("establishment_roadmap")
    phase_count = len(roadmap["phases"]) if roadmap else 0

    bad_save = await client.post(
        f"/v1/cofounder/planner/cases/{case_id}/review-save",
        headers=headers,
        json={
            "expected_revision": current["case_ref"]["revision"],
            "expected_snapshot_id": current["case_ref"]["snapshot_id"],
            "expected_as_of": current["case_ref"]["as_of"],
            "founder_confirmed": False,
            "plan_label": plan_label,
            "operation_id": f"op-bad-{scenario_name}",
        },
    )
    unconfirmed_blocked = bad_save.status_code == 422

    save_r = await client.post(
        f"/v1/cofounder/planner/cases/{case_id}/review-save",
        headers=headers,
        json={
            "expected_revision": current["case_ref"]["revision"],
            "expected_snapshot_id": current["case_ref"]["snapshot_id"],
            "expected_as_of": current["case_ref"]["as_of"],
            "founder_confirmed": True,
            "plan_label": plan_label,
            "operation_id": f"op-live-{scenario_name}",
        },
    )
    save_ok = save_r.status_code == 200
    headers_ok = headers_ok and _has_private_no_store(save_r)
    downstream_checks: dict[str, int] = {}
    if save_ok:
        handoff = save_r.json()["downstream_handoff"]
        rec_r = await client.post("/v1/decisions/receipt", headers=headers, json=handoff["decision_receipt_request"])
        downstream_checks["decision_receipt"] = rec_r.status_code
        if handoff.get("scenario_estimate_request"):
            est_r = await client.post("/v1/finance/scenario-estimate", headers=headers, json=handoff["scenario_estimate_request"])
            downstream_checks["scenario_estimate"] = est_r.status_code
        pol_r = await client.post(
            "/v1/policy/screen-all",
            headers=headers,
            json={"business_category": handoff["policy_screen_category"], "facts": handoff["policy_screen_facts"]},
        )
        downstream_checks["policy_screen"] = pol_r.status_code

    telemetry = detail.get("telemetry", [])
    return {
        "scenario": scenario_name,
        "locale": locale,
        "ok": save_ok and unconfirmed_blocked and no_auto_promotion and headers_ok and schedule_readback_ok and all(v == 200 for v in downstream_checks.values()),
        "no_auto_promotion_verified": no_auto_promotion,
        "non_cacheable_headers_verified": headers_ok,
        "schedule_readback_verified": schedule_readback_ok,
        "case_id": case_id,
        "turns": len(turns),
        "interaction_sequence": [t["interaction"]["kind"] for t in turns],
        "selected_option_title": selected_option_title,
        "roadmap_phases": phase_count,
        "checked_calculations": detail.get("checked_calculations", []),
        "evidence_statuses": list({e["provenance_status"] for e in detail.get("verified_evidence", [])}),
        "unconfirmed_save_blocked_422": unconfirmed_blocked,
        "review_save_ok": save_ok,
        "downstream_checks": downstream_checks,
        "total_latency_ms": int((time.perf_counter() - t0) * 1000),
        "input_tokens": sum(t["input_tokens"] for t in telemetry),
        "output_tokens": sum(t["output_tokens"] for t in telemetry),
        "models_used": sorted({t["actual_model_id"] for t in telemetry}),
        "finish_reasons": sorted({t["finish_reason"] for t in telemetry}),
        "execution_modes": sorted({t["execution_mode"] for t in telemetry}),
        "repair_count": sum(1 for t in telemetry if t.get("repair_attempted")),
    }


async def main() -> int:
    os.environ["APP_ENV"] = "development"
    os.environ["FOUNDER_PLANNER_ENABLED"] = "true"
    os.environ["FOUNDER_PLANNER_LIVE_MODEL_ENABLED"] = "true"
    os.environ["FOUNDER_PLANNER_PINNED_MODEL"] = "gemini-3.5-flash-lite"
    os.environ["FOUNDER_PLANNER_ALLOW_REAL_FOUNDER_DATA"] = "false"
    get_settings.cache_clear()
    planner_session_store.clear()
    reset_planner_counters()

    cfg = get_settings()
    if not cfg.gemini_api_key:
        print(json.dumps({"ok": False, "error": "GEMINI_API_KEY not set"}))
        return 1

    today = trusted_ist_today()
    app = create_app()
    created_ids: list[UUID] = []
    report: dict[str, Any] = {
        "pinned_model": cfg.founder_planner_pinned_model,
        "ist_as_of": today.isoformat(),
        "scenarios": [],
        "adversarial": {},
    }

    try:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app),
            base_url="http://testserver",
            timeout=60.0,
        ) as client:
            no_consent_owner = await _register_synthetic_owner(client, "No Consent Owner", grant_consents=False)
            created_ids.append(no_consent_owner["founder_id"])
            owner_a = await _register_synthetic_owner(client, "Live Dev Tailor")
            created_ids.append(owner_a["founder_id"])
            owner_b = await _register_synthetic_owner(client, "Live Dev Kirana")
            created_ids.append(owner_b["founder_id"])
            owner_c = await _register_synthetic_owner(client, "Live Dev Dairy")
            created_ids.append(owner_c["founder_id"])
            owner_d = await _register_synthetic_owner(client, "Live Dev ZeroCap")
            created_ids.append(owner_d["founder_id"])

            # Adversarial 1: Caller header alone without DB consents -> 403
            r_hdr = await client.post(
                "/v1/cofounder/planner/turn",
                headers={**no_consent_owner["headers"], "X-Sahayak-Purpose-Grant": "granted"},
                json={"version": "founder-planner-ui-v1", "locale": "en", "case_ref": None, "action": {"kind": "start", "text": "Based on what I shared so far, please show me two distinct plausible business models and mark missing items as unknown."}},
            )
            report["adversarial"]["header_without_db_consent_403"] = r_hdr.status_code == 403 and _has_private_no_store(r_hdr)

            # Adversarial 2: Non-allowlisted text blocked -> 403
            r_unlisted = await client.post(
                "/v1/cofounder/planner/turn",
                headers=owner_a["headers"],
                json={"version": "founder-planner-ui-v1", "locale": "en", "case_ref": None, "action": {"kind": "start", "text": "Arbitrary real founder input not in allowlist"}},
            )
            report["adversarial"]["unlisted_text_blocked_403"] = r_unlisted.status_code == 403 and _has_private_no_store(r_unlisted)

            # 4 synthetic live journeys
            report["scenarios"].append(
                await _run_scenario(
                    client,
                    scenario_name="tailor_te_roman",
                    locale="te",
                    owner=owner_a,
                    start_text="naku blouse stitching and alterations vachu, kurnool lo home nundi start cheyali. 3 hours time undi.",
                    follow_up_answers=[
                        "Correction: naa daggara friend machine borrow cheskunna ani anukunna, kani ippudu aa machine return ichanu. Naa daggara machine ledu. Capital Rs 2500 business kosam maatrame undi, loan vaddu.",
                        "Nearby families adigaru kani confirmed orders levu. Local prices teliyadu.",
                    ],
                    plan_label="Tailor Synthetic Dev Plan",
                    confirm_edit_body={
                        "confirm_business_category": "tailoring",
                        "updates": [
                            {"field": "available_capital", "action": "set", "value": "₹2500 business only", "paise_value": 250000},
                            {"field": "cash_pool", "action": "set", "value": "business_only"},
                        ],
                    },
                )
            )
            report["scenarios"].append(
                await _run_scenario(
                    client,
                    scenario_name="kirana_hi_hinglish",
                    locale="hi",
                    owner=owner_b,
                    start_text="mujhe chhota kirana shop kholna hai, rented space abhi confirm nahi hai. Opening cash Rs 2000 hai.",
                    follow_up_answers=[
                        "Day 1 ko Rs 1800 stock dena hai, Day 2 ko Rs 700 bill dena hai, aur Day 4 ko Rs 900 mil sakta hai. Loan nahi chahiye.",
                        "Main din mein 6 ghante de sakta hoon, wholesale price abhi confirm nahi hai.",
                    ],
                    plan_label="Kirana Synthetic Dev Plan",
                    confirm_edit_body={
                        "confirm_business_category": "retail_vending",
                        "confirm_entry_mode": "challenge_idea",
                        "dated_cash_schedule": {
                            "start_date": today.isoformat(),
                            "opening_cash_paise": 200000,
                            "outflows_before_inflows": True,
                            "events": [
                                {"event_date": (today + timedelta(days=1)).isoformat(), "label": "Stock purchase", "kind": "outflow", "amount_paise": 180000},
                                {"event_date": (today + timedelta(days=2)).isoformat(), "label": "Due bill", "kind": "outflow", "amount_paise": 70000},
                                {"event_date": (today + timedelta(days=4)).isoformat(), "label": "Later receipt", "kind": "inflow", "amount_paise": 90000, "inflow_authority": "expected"},
                            ],
                        },
                    },
                )
            )
            report["scenarios"].append(
                await _run_scenario(
                    client,
                    scenario_name="dairy_en_operating",
                    locale="en",
                    owner=owner_c,
                    start_text="I already run a small dairy resale route in Warangal with Rs 600 opening cash and Rs 300 daily milk purchase due on days 1, 2, and 3. A conditional Rs 900 collection is expected on day 4.",
                    follow_up_answers=[
                        "I deliver to nearby households for 4 hours daily. Spoilage rate and exact ward jurisdiction are unknown. I do not want a loan.",
                    ],
                    plan_label="Dairy Synthetic Dev Plan",
                    confirm_edit_body={
                        "confirm_business_category": "food",
                        "confirm_entry_mode": "existing_operator",
                        "dated_cash_schedule": {
                            "start_date": today.isoformat(),
                            "opening_cash_paise": 60000,
                            "outflows_before_inflows": True,
                            "events": [
                                {"event_date": (today + timedelta(days=1)).isoformat(), "label": "Day 1 milk purchase", "kind": "outflow", "amount_paise": 30000},
                                {"event_date": (today + timedelta(days=2)).isoformat(), "label": "Day 2 milk purchase", "kind": "outflow", "amount_paise": 30000},
                                {"event_date": (today + timedelta(days=3)).isoformat(), "label": "Day 3 milk purchase", "kind": "outflow", "amount_paise": 30000},
                                {"event_date": (today + timedelta(days=4)).isoformat(), "label": "Conditional collection", "kind": "inflow", "amount_paise": 90000, "inflow_authority": "expected"},
                            ],
                        },
                    },
                )
            )
            report["scenarios"].append(
                await _run_scenario(
                    client,
                    scenario_name="zero_capital_hi",
                    locale="hi",
                    owner=owner_d,
                    start_text="mere paas bilkul Rs 0 capital hai aur koi business idea nahi hai. Mujhe home cleaning aur elderly errand help aata hai, din mein 3 ghante time hai.",
                    follow_up_answers=["No loan please. Local demand and pricing unknown hain."],
                    plan_label="Zero Capital Synthetic Dev Plan",
                    confirm_edit_body={
                        "confirm_entry_mode": "discover_skill",
                        "updates": [{"field": "available_capital", "action": "set", "value": "₹0", "paise_value": 0}],
                    },
                )
            )

            # Adversarial 3: Cross-owner 404
            tc = report["scenarios"][0].get("case_id")
            if tc:
                r_x = await client.get(f"/v1/cofounder/planner/cases/{tc}", headers=owner_b["headers"])
                report["adversarial"]["cross_owner_404"] = r_x.status_code == 404 and _has_private_no_store(r_x)

            # Adversarial 4: Non-synthetic /edit taints case -> subsequent review_task blocked 403
            if tc:
                d0 = (await client.get(f"/v1/cofounder/planner/cases/{tc}", headers=owner_a["headers"])).json()
                r_taint = await client.post(
                    f"/v1/cofounder/planner/cases/{tc}/edit",
                    headers=owner_a["headers"],
                    json={
                        "expected_revision": d0["case_ref"]["revision"],
                        "expected_snapshot_id": d0["case_ref"]["snapshot_id"],
                        "expected_as_of": d0["case_ref"]["as_of"],
                        "locale": "te",
                        "updates": [{"field": "premises", "action": "set", "value": "Real non-synthetic shop address"}],
                    },
                )
                assert r_taint.status_code == 200
                tainted = r_taint.json()
                r_after_taint = await client.post(
                    "/v1/cofounder/planner/turn",
                    headers=owner_a["headers"],
                    json={
                        "version": "founder-planner-ui-v1",
                        "locale": "te",
                        "case_ref": tainted["case_ref"],
                        "action": {"kind": "review_task", "task_id": tainted["latest_turn"]["interaction"]["task"]["id"]},
                    },
                )
                report["adversarial"]["tainted_case_blocked_403"] = (
                    r_after_taint.status_code == 403
                    and r_after_taint.json()["error"]["code"] == "REAL_FOUNDER_DATA_BLOCKED"
                )

            # Adversarial 5: Single-attempt provider 503 hold
            hits = 0

            async def _fail_503(_req: httpx.Request) -> httpx.Response:
                nonlocal hits
                hits += 1
                return httpx.Response(503, json={"error": {"message": "synthetic outage"}})

            async with httpx.AsyncClient(transport=httpx.MockTransport(_fail_503)) as mock_http:
                gw_fail = PinnedGeminiPlannerGateway(cfg, http_client=mock_http)
                try:
                    await gw_fail.generate_plan_turn(
                        system_prompt="sys",
                        user_payload={"synthetic": True},
                        response_schema={"type": "OBJECT"},
                        check_authorized=lambda: None,
                    )
                    report["adversarial"]["provider_503_single_attempt_hold"] = False
                except PlannerProviderError as exc:
                    report["adversarial"]["provider_503_single_attempt_hold"] = (
                        exc.status_code == 503 and exc.attempts == 1 and hits == 1
                    )

            report["counters"] = get_planner_counters()
            report["all_scenarios_ok"] = all(s.get("ok") for s in report["scenarios"])
            print(json.dumps(report, indent=2, ensure_ascii=False))
            return 0 if report["all_scenarios_ok"] and all(report["adversarial"].values()) else 1
    finally:
        await dispose_engine()
        if created_ids:
            admin_engine = create_async_engine(cfg.database_admin_url)
            try:
                async with admin_engine.begin() as conn:
                    await conn.execute(text("SELECT set_config('app.allow_admin_purge', 'on', true)"))
                    for fid in created_ids:
                        await conn.execute(text("DELETE FROM founders WHERE id = :fid"), {"fid": fid})
            finally:
                await admin_engine.dispose()


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
