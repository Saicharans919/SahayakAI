"""Live end-to-end acceptance demo using pinned gemini-3.5-flash-lite & local Postgres 16.

Strictly uses synthetic developer-only inputs (`X-Sahayak-Input-Classification: synthetic_dev_only`)
with `FOUNDER_PLANNER_ALLOW_REAL_FOUNDER_DATA=false`. Cleans up all synthetic test founders on exit.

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
from pathlib import Path
from typing import Any
from uuid import UUID

import httpx
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.core.config import get_settings  # noqa: E402
from app.core.database import dispose_engine  # noqa: E402
from app.main import create_app  # noqa: E402
from app.services.cofounder.planner.gateway import (  # noqa: E402
    PinnedGeminiPlannerGateway,
    PlannerProviderError,
    get_planner_counters,
    reset_planner_counters,
)
from app.services.cofounder.planner.store import planner_session_store  # noqa: E402


async def _register_synthetic_owner(client: httpx.AsyncClient, name: str) -> dict[str, Any]:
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
    data = r.json()
    client.cookies.clear()
    return {
        "founder_id": UUID(data["founder_id"]),
        "headers": {
            "Authorization": f"Bearer {data['access_token']}",
            "X-Sahayak-Audience": "adult",
            "X-Sahayak-Input-Classification": "synthetic_dev_only",
        },
    }


async def _run_scenario(
    client: httpx.AsyncClient,
    *,
    scenario_name: str,
    locale: str,
    owner: dict[str, Any],
    start_text: str,
    follow_up_answers: list[str],
    plan_label: str,
) -> dict[str, Any]:
    headers = owner["headers"]
    turns: list[dict[str, Any]] = []
    t0 = time.perf_counter()

    # Turn 1: start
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

    # Feed follow-up answers while model asks questions
    ans_idx = 0
    while current["interaction"]["kind"] == "question" and ans_idx < len(follow_up_answers):
        r = await client.post(
            "/v1/cofounder/planner/turn",
            headers=headers,
            json={
                "version": "founder-planner-ui-v1",
                "locale": locale,
                "case_ref": current["case_ref"],
                "action": {
                    "kind": "answer",
                    "question_id": current["interaction"]["id"],
                    "text": follow_up_answers[ans_idx],
                },
            },
        )
        ans_idx += 1
        if r.status_code != 200:
            return {"scenario": scenario_name, "ok": False, "stage": f"answer_{ans_idx}", "status": r.status_code, "body": r.text}
        current = r.json()
        turns.append(current)

    # If still asking after scripted answers, nudge once toward options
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

    # If options returned, select the first option to trigger 12-phase roadmap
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

    detail_r = await client.get(f"/v1/cofounder/planner/cases/{case_id}", headers=headers)
    detail = detail_r.json() if detail_r.status_code == 200 else {}
    roadmap = detail.get("establishment_roadmap")
    phase_count = len(roadmap["phases"]) if roadmap else 0

    # Verify zero unconfirmed save bypass
    bad_save = await client.post(
        f"/v1/cofounder/planner/cases/{case_id}/review-save",
        headers=headers,
        json={
            "expected_revision": current["case_ref"]["revision"],
            "expected_snapshot_id": current["case_ref"]["snapshot_id"],
            "founder_confirmed": False,
            "plan_label": plan_label,
        },
    )
    unconfirmed_blocked = bad_save.status_code == 422

    # Explicit confirmed save -> downstream handoff
    save_r = await client.post(
        f"/v1/cofounder/planner/cases/{case_id}/review-save",
        headers=headers,
        json={
            "expected_revision": current["case_ref"]["revision"],
            "expected_snapshot_id": current["case_ref"]["snapshot_id"],
            "founder_confirmed": True,
            "plan_label": plan_label,
            "operation_id": f"op-live-{scenario_name}",
        },
    )
    save_ok = save_r.status_code == 200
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
        "ok": save_ok and unconfirmed_blocked and (all(v == 200 for v in downstream_checks.values())),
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
        "execution_modes": sorted({t["execution_mode"] for t in telemetry}),
        "repair_count": sum(1 for t in telemetry if t.get("repair_attempted")),
        "sample_final_task": (
            current["interaction"]["task"]["title"]
            if current["interaction"]["kind"] == "task"
            else None
        ),
    }


async def main() -> int:
    os.environ["FOUNDER_PLANNER_ENABLED"] = "true"
    os.environ["FOUNDER_PLANNER_LIVE_MODEL_ENABLED"] = "true"
    os.environ["FOUNDER_PLANNER_PINNED_MODEL"] = "gemini-3.5-flash-lite"
    os.environ["FOUNDER_PLANNER_ALLOW_REAL_FOUNDER_DATA"] = "false"
    get_settings.cache_clear()
    planner_session_store.clear()
    reset_planner_counters()

    cfg = get_settings()
    if not cfg.gemini_api_key:
        print(json.dumps({"ok": False, "error": "GEMINI_API_KEY not set in environment/.env"}))
        return 1

    app = create_app()
    created_ids: list[UUID] = []
    report: dict[str, Any] = {"pinned_model": cfg.founder_planner_pinned_model, "scenarios": [], "adversarial": {}}

    try:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app),
            base_url="http://testserver",
            timeout=60.0,
        ) as client:
            owner_a = await _register_synthetic_owner(client, "Live Dev Tailor")
            created_ids.append(owner_a["founder_id"])
            owner_b = await _register_synthetic_owner(client, "Live Dev Kirana")
            created_ids.append(owner_b["founder_id"])
            owner_c = await _register_synthetic_owner(client, "Live Dev Dairy")
            created_ids.append(owner_c["founder_id"])
            owner_d = await _register_synthetic_owner(client, "Live Dev ZeroCap")
            created_ids.append(owner_d["founder_id"])

            # 1. Tailor (Telugu + Romanized) with borrowed machine contradiction
            tailor_res = await _run_scenario(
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
            )
            report["scenarios"].append(tailor_res)

            # 2. Kirana (Hindi + Hinglish) with dated cash shortfall
            kirana_res = await _run_scenario(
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
            )
            report["scenarios"].append(kirana_res)

            # 3. Dairy (English) existing operating business with day-3 shortfall
            dairy_res = await _run_scenario(
                client,
                scenario_name="dairy_en_operating",
                locale="en",
                owner=owner_c,
                start_text="I already run a small dairy resale route in Warangal with Rs 600 opening cash and Rs 300 daily milk purchase due on days 1, 2, and 3. A conditional Rs 900 collection is expected on day 4.",
                follow_up_answers=[
                    "I deliver to nearby households for 4 hours daily. Spoilage rate and exact ward jurisdiction are unknown. I do not want a loan.",
                ],
                plan_label="Dairy Synthetic Dev Plan",
            )
            report["scenarios"].append(dairy_res)

            # 4. Zero-capital founder (Hindi)
            zero_res = await _run_scenario(
                client,
                scenario_name="zero_capital_hi",
                locale="hi",
                owner=owner_d,
                start_text="mere paas bilkul Rs 0 capital hai aur koi business idea nahi hai. Mujhe home cleaning aur elderly errand help aata hai, din mein 3 ghante time hai.",
                follow_up_answers=[
                    "No loan please. Local demand and pricing unknown hain.",
                ],
                plan_label="Zero Capital Synthetic Dev Plan",
            )
            report["scenarios"].append(zero_res)

            # 5. Adversarial checks
            tailor_case_id = tailor_res.get("case_id")
            if tailor_case_id:
                cross_owner = await client.get(
                    f"/v1/cofounder/planner/cases/{tailor_case_id}",
                    headers=owner_b["headers"],
                )
                report["adversarial"]["cross_owner_404"] = cross_owner.status_code == 404

            # Missing synthetic header rejected (real founder data gate)
            no_hdr = await client.post(
                "/v1/cofounder/planner/turn",
                headers={k: v for k, v in owner_a["headers"].items() if k != "X-Sahayak-Input-Classification"},
                json={"version": "founder-planner-ui-v1", "locale": "en", "case_ref": None, "action": {"kind": "start", "text": "test"}},
            )
            report["adversarial"]["real_data_gate_403"] = no_hdr.status_code == 403

            # Simulated provider 503 failure transparency
            async def _fail_503(_req: httpx.Request) -> httpx.Response:
                return httpx.Response(503, json={"error": {"message": "synthetic outage"}})

            async def _no_sleep(_sec: float) -> None:
                return None

            async with httpx.AsyncClient(transport=httpx.MockTransport(_fail_503)) as mock_http:
                gw_fail = PinnedGeminiPlannerGateway(cfg, http_client=mock_http, backoff_sleeper=_no_sleep)
                try:
                    await gw_fail.generate_plan_turn(
                        system_prompt="sys",
                        user_payload={"synthetic": True},
                        response_schema={"type": "OBJECT"},
                        check_authorized=lambda: None,
                    )
                    report["adversarial"]["provider_503_transparent"] = False
                except PlannerProviderError as exc:
                    report["adversarial"]["provider_503_transparent"] = (
                        exc.status_code == 503 and exc.retryable and exc.attempts == 3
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
