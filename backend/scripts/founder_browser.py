"""A browser remote for Proof. No listening socket, browser credentials, or second planner."""

from __future__ import annotations

import asyncio
import base64
import json
import os
import secrets
import shutil
import threading
import time
from datetime import UTC, datetime, timedelta

from scripts import local_synthetic_voice as speech
from scripts.prove_synthetic_gemini import BASE, CAP, LEASE, MODEL, OWNER, SCENARIO, Held, require


def validate_options(args):
    live = args.actual_synthetic_gemini
    require(not os.environ.get("CI") and not (args.check and live), "interactive_local_only")
    require(live or not (getattr(args, "approved_local_key", False) or getattr(args, "record", None)),
            "live_option_requires_authorization")
    require(live or not (args.actual_synthetic_voice or args.reviewed_voice_wav is not None
                         or args.reviewed_voice_sha256 is not None), "explicit_voice_manifest_required")
    return live


def checked_task(proof):
    if not proof.history or not proof.projection["roadmap"]:
        return False
    interaction = proof.last.interaction
    return interaction.kind == "task" and interaction.task.status == "ready_to_review"


async def cash_preview(proof, admin, fixture, *, wire=None):
    from app.schemas.decision_receipt import ScenarioEstimateResponse
    from app.schemas.founder_planner import FounderPlannerCaseDetail
    from app.services.gateways.interfaces import strict_founder_json
    from tests.fixtures.private_planner_cash import PATH, PrivateCashGrant, approved_cash_body

    require(checked_task(proof), "cash_requires_current_task")
    session, expires = await speech.current_cookie_run(proof, admin, OWNER)
    ref = proof.ref
    turn = proof.last.turn_id

    async def unchanged():
        detail = await proof.request("GET", BASE + "/cases/" + ref.case_id,
                                     scoped=True, schema=FounderPlannerCaseDetail)
        require(detail == proof.detail, "cash_case_changed")

    await unchanged()
    fixture.install_grant(PrivateCashGrant(
        OWNER, session, 1, proof.lease, (ref.case_id, ref.snapshot_id, ref.revision, ref.as_of),
        turn, expires,
    ))
    headers = {
        LEASE: proof.lease, "X-CSRF-Token": proof.client.cookies["sahayak_csrf"],
        "X-Sahayak-Cash-Case-Id": ref.case_id, "X-Sahayak-Cash-Snapshot-Id": ref.snapshot_id,
        "X-Sahayak-Cash-Revision": str(ref.revision), "X-Sahayak-Cash-As-Of": str(ref.as_of),
        "X-Sahayak-Cash-Turn-Id": turn, "X-Sahayak-Cash-Confirmed": "true",
    }
    response = await proof.client.post(PATH, headers=headers, json=approved_cash_body())
    require(response.status_code == 200 and response.headers.get("cache-control") == "no-store",
            "cash_route_held")
    strict_founder_json(response.content, 32768)
    result = ScenarioEstimateResponse.model_validate_json(response.content, strict=True)
    d = result.dated_cash
    # The existing fixture's independent oracle. Display the response only.
    require(result.saved is False and d is not None and d.has_shortfall
            and (d.opening_cash_paise, d.first_shortfall_day, d.first_shortfall_paise,
                 d.peak_shortfall_paise, d.ending_balance_paise) == (200000, 2, 50000, 50000, -50000)
            and [(s.day_index, s.delta_paise, s.balance_after_paise) for s in d.steps]
            == [(1, -180000, 20000), (2, -70000, -50000)], "cash_readback")
    await proof.auth()
    await proof.status(len(proof.history))
    await unchanged()
    await proof.counters(len(proof.history))
    if wire is not None:
        wire(response)  # validated canonical response for private React only
    return d.model_dump()


class Browser:
    def __init__(self, root, env, check, *, record=None):
        self.root = root
        self.env = env
        self.check = check
        self.node = shutil.which("node", path=env.get("PATH"))
        require(self.node and (root / "frontend/node_modules/@playwright/test").is_dir(),
                "node_or_playwright_missing")
        self.record = None
        self.report = {"started_utc": datetime.now(UTC).isoformat(), "scenario": SCENARIO,
                       "requested_model": MODEL, "turns": [], "screens": [], "speech": []}
        if record:
            target = record.resolve()
            require(not target.is_relative_to(root) and not target.exists()
                    and target.parent.is_dir(), "new_external_directory_required")
            target.mkdir(mode=0o700)
            self.record = target

    def install_mock_fixtures(self, app, db, voice):
        import httpx

        from app.api.v1.founder_planner import get_planner_gateway
        from app.services.cofounder.planner.gateway import record_planner_call
        from tests.contract.test_private_planner_cash_fixture import PlannerMock
        from tests.contract.test_private_planner_voice_fixture import KEY, VoiceMock
        from tests.fixtures import planner_joined_ci
        from tests.fixtures.private_planner_voice import (
            ApprovedClip,
            PrivateRunGate,
            PrivateVoiceFixture,
            mount_private_voice_fixture,
        )

        require(db.offline and not os.environ.get("GEMINI_API_KEY"), "offline_config")
        planner_joined_ci._block_external_socket_io(int(db.mapping.split(":")[-1]))

        class CountedMock(PlannerMock):
            async def generate_plan_turn(self, **kw):
                result = await super().generate_plan_turn(**kw)
                record_planner_call(execution_mode="mock_injected")
                return result

        planner = CountedMock()
        app.dependency_overrides[get_planner_gateway] = lambda: planner
        if voice is None:
            return
        voice.create_journal()
        voice.expiry = datetime.now(UTC) + timedelta(seconds=900)
        self.voice_mock = VoiceMock()
        voice.fixture = PrivateVoiceFixture(
            origin=db.origin, gate=PrivateRunGate(), journal_dir=voice.journal, key=KEY,
            clip=ApprovedClip(voice.raw, voice.sha, speech.VOICE_OPENING, "offline_mock_pcm"),
            mock_transport=httpx.MockTransport(self.voice_mock),
        )
        mount_private_voice_fixture(app, voice.fixture)

    def mount_cash(self, app, db, voice):
        from tests.fixtures.private_planner_cash import (
            PrivateCashFixture,
            mount_private_cash_fixture,
        )
        from tests.fixtures.private_planner_voice import PrivateRunGate

        journal = db.private / "cash-reservations"
        journal.mkdir(mode=0o700)
        self.cash = PrivateCashFixture(
            origin=db.origin, db_name=db.database_name, db_port=int(db.mapping.split(":")[-1]),
            journal_dir=journal, gate=voice.fixture.gate if voice else PrivateRunGate(),
        )
        mount_private_cash_fixture(app, self.cash)

    async def run(self, proof, admin, voice):
        require(not self.check or proof.offline, "no_live_automation")
        require(not self.record or (not proof.offline and not self.check), "live_record_only")
        if self.record:
            self.report["reviewed_voice_sha256"] = voice.sha if voice else None
        mode = ["record", str(self.record)] if self.record else [self.check or "manual"]
        # Deliberately pass only pre-key OS settings to Node and its Chrome child.
        child = await asyncio.create_subprocess_exec(
            self.node, str(self.root / "backend/scripts/founder_browser.cjs"), *mode,
            cwd=self.root / "frontend", env=self.env, stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL, limit=512,
        )
        try:
            async with asyncio.timeout(50 if self.check else 900):
                await self.interact(child, proof, admin, voice)
        finally:
            child.stdin.close()
            try:
                await asyncio.wait_for(child.wait(), 8)
            except TimeoutError:
                child.kill()
                await child.wait()
        require(child.returncode == 0, "browser_verification_failed")

    async def record_choice(self, actions, screen):
        # The browser renders before the operator selects exactly one visible button.
        # A daemon reader keeps an unattended terminal from extending the lease.
        filename = f"step-{len(self.report['screens']) + 1:02}.png"
        require((self.record / filename).is_file(), "screenshot_missing")
        print("Review", self.record / filename, flush=True)
        for i, label in enumerate(screen["choices"]):
            print(f"choose{i}", json.dumps(label, ensure_ascii=False), flush=True)
        loop = asyncio.get_running_loop()
        choice = loop.create_future()

        def read():
            try:
                answer = input("Select [" + " / ".join(actions) + "]: ")
            except (EOFError, OSError):
                answer = ""
            if not loop.is_closed():
                loop.call_soon_threadsafe(lambda: None if choice.done() else choice.set_result(answer))

        threading.Thread(target=read, daemon=True).start()
        action = await choice
        require(action in actions, "operator_selection")
        return filename, action

    async def prompt(self, child, screen, actions):
        # One fresh nonce per display. No action payload, arbitrary URL, text,
        # amount, session ID or audio crosses from Chrome to the Python process.
        nonce = secrets.token_hex(16)
        row = {**screen, "nonce": nonce, "actions": list(actions)}
        child.stdin.write(json.dumps(row, allow_nan=False).encode("ascii") + b"\n")
        await child.stdin.drain()
        line = await child.stdout.readline()
        prefix = (nonce + " ").encode("ascii")
        if self.record and line == prefix + b"review\n":
            file, selected = await self.record_choice(actions, screen)
            child.stdin.write(prefix + selected.encode("ascii") + b"\n")
            await child.stdin.drain()
            line = await child.stdout.readline()
            require(line == prefix + selected.encode("ascii") + b"\n", "browser_selection_mismatch")
            self.report["screens"].append({"file": file, "action": selected})
        elif self.record and line not in {b"unavailable\n", b""}:
            raise Held("browser_review_required")
        if line == b"unavailable\n":
            raise Held("chrome_or_playwright_unavailable")
        if not line:
            raise Held("browser_closed_or_check_failed")
        require(line.startswith(prefix) and line.endswith(b"\n"), "stale_browser_choice")
        action = line[len(prefix):-1].decode("ascii")
        require(action in actions, "browser_choice_denied")
        return action

    async def interact(self, child, proof, admin, voice):
        from tests.fixtures.private_planner_cash import approved_cash_body

        screen = {"offline": proof.offline, "opening": speech.VOICE_OPENING}
        while True:
            status = await proof.status(len(proof.history))
            choices = proof.choices(status)
            actions = ["end"]
            screen["choices"] = []
            if not proof.history:
                require(len(choices) == 1 and choices[0][0] == speech.VOICE_OPENING, "opening_mismatch")
                if screen.get("reviewed"):
                    actions.append("send")
                else:
                    actions.append("confirm")
                    if voice and not voice.requested:
                        actions.append("transcribe")
            else:
                screen["turn"] = proof.projection
                if voice and not voice.revoked:
                    actions.extend(["listen", "revoke"])
                if checked_task(proof):
                    screen["schedule"] = approved_cash_body()["dated_cash"]
                    if "cash" not in screen:
                        actions.append("preview")
                elif choices:
                    if proof.last.interaction.kind == "options":
                        require(len({label for label, _ in choices}) >= 2, "distinct_options_required")
                    for i, (label, _) in enumerate(choices):
                        actions.append(f"choose{i}")
                        screen["choices"].append(label)

            action = await self.prompt(child, screen, actions)
            if self.check:
                print("Offline browser:", action, flush=True)
            screen.pop("audio", None)
            if action == "end":
                require("cash" in screen, "incomplete_journey")
                result = screen["cash"]
                print(json.dumps({"mode": "offline_fixture" if proof.offline else "live_gemini",
                                  "turns": len(proof.history), "checked_task": True,
                                  "roadmap_phases": len(proof.projection["roadmap"]["phases"]),
                                  "first_shortfall_day": result["first_shortfall_day"],
                                  "peak_shortfall_paise": result["peak_shortfall_paise"],
                                  "ending_balance_paise": result["ending_balance_paise"],
                                  "saved": False}), flush=True)
                return
            if action == "transcribe":
                await voice.grant(proof, admin, OWNER)
                started = time.monotonic()
                raw, scope = await voice.dispatch(proof, OWNER, "transcribe", {
                    "clip_id": speech.CLIP_ID, "purpose": "recognize_synthetic_clip", "consent": True,
                })
                screen["draft"] = speech.admit_draft(raw, scope, proof.lease, offline=proof.offline)
                voice.admitted.add("transcribe")
                self.speech_witness(raw, started)
            elif action == "confirm":
                screen["reviewed"] = True
            elif action == "listen":
                reply = proof.last.reply
                if proof.offline:
                    self.voice_mock.expected_reply = reply
                voice.fixture.approve_checked_reply(proof.ref, proof.last.turn_id, speech.digest(reply.encode()))
                started = time.monotonic()
                raw, scope = await voice.dispatch(proof, OWNER, "listen", {
                    "text": reply, "purpose": "listen_checked_reply", "consent": True,
                })
                wav = speech.admit_audio(raw, scope, proof.lease, reply, offline=proof.offline)
                voice.admitted.add("listen")
                self.speech_witness(raw, started)
                await voice.stop(proof, OWNER)
                voice.playback = "browser_controls_offered"
                screen["audio"] = base64.b64encode(wav).decode("ascii")
            elif action == "revoke":
                await voice.stop(proof, OWNER)
            elif action == "preview":
                if voice:
                    await voice.stop(proof, OWNER)
                started = time.monotonic()
                screen["cash"] = await cash_preview(proof, admin, self.cash)
                self.report["finance"] = {"request": approved_cash_body(), "result": screen["cash"],
                                          "review_ms": round(1000 * (time.monotonic() - started)), "saved": False}
            else:
                if action == "send" and voice and not voice.granted:
                    await voice.grant(proof, admin, OWNER)
                label, request = choices[0 if action == "send" else int(action[6:])]
                if request["kind"] == "consider":
                    screen["selected"] = label
                await proof.advance(request)
                self.report["turns"].append(proof.projection)
                screen.pop("draft", None)
                require(len(proof.history) <= CAP, "attempt_cap")

    def speech_witness(self, raw, started):
        witness = {k: raw[k] for k in ("execution_mode", "model", "usage", "duration_ms")}
        witness["checked_request_ms"] = round(1000 * (time.monotonic() - started))
        self.report["speech"].append(witness)
        print(json.dumps(witness), flush=True)
