"""Checks that never launch Chrome, Docker or a provider. See --check for the joined run."""

import argparse
import json
import re
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

import httpx
import pytest
from starlette.responses import Response

from scripts import demo_founder
from scripts import founder_browser as browser
from scripts import local_synthetic_voice as speech
from scripts import prove_synthetic_gemini as runner
from tests.fixtures.private_planner_cash import PATH


def options(*argv):
    parser = argparse.ArgumentParser(allow_abbrev=False)
    runner.add_provider_options(parser)
    parser.add_argument("--check", choices=("typed", "voice"))
    parser.add_argument("--approved-local-key", action="store_true")
    parser.add_argument("--record")
    return parser.parse_args(argv)


def test_stage_uses_only_program_inputs_and_no_dotenv(tmp_path):
    demo_founder.stage(demo_founder.ROOT, tmp_path)
    assert (tmp_path / "backend/app/main.py").is_file()
    assert (tmp_path / "backend/tests/fixtures/private_planner_voice.py").is_file()
    assert not list(tmp_path.rglob(".env*"))
    assert not list(tmp_path.rglob("*.wav"))
    assert not (tmp_path / "frontend").exists()


def test_offline_default_and_no_combining_check_with_egress(monkeypatch):
    monkeypatch.delenv("CI", raising=False)
    assert browser.validate_options(options()) is False
    for args in (("--approved-local-key",), ("--record", "report")):
        with pytest.raises(runner.Held, match="live_option_requires_authorization"):
            browser.validate_options(options(*args))
    for check in ("typed", "voice"):
        assert browser.validate_options(options("--check", check)) is False
        with pytest.raises(runner.Held, match="interactive_local_only"):
            browser.validate_options(options("--check", check, "--actual-synthetic-gemini"))
    for argv in (["--actual-synthetic-voice"], ["--reviewed-voice-wav", "a.wav"],
                 ["--reviewed-voice-sha256", "0" * 64]):
        with pytest.raises(runner.Held, match="explicit_voice_manifest_required"):
            browser.validate_options(options(*argv))
    monkeypatch.setenv("CI", "true")
    with pytest.raises(runner.Held):
        browser.validate_options(options("--actual-synthetic-gemini"))


def test_no_noninteractive_authorization_or_fallback_key(monkeypatch, tmp_path):
    monkeypatch.setattr(runner, "BACKEND", tmp_path / "backend")
    monkeypatch.setattr(runner.getpass, "getpass", lambda *_: pytest.fail("no key prompt"))
    monkeypatch.setenv("GEMINI_API_KEY", "never-use-inherited-key")
    monkeypatch.setenv("DATABASE_URL", "never-use-inherited-db")
    monkeypatch.setenv("NODE_OPTIONS", "never-execute-in-child")
    monkeypatch.setattr(runner.sys.stdin, "isatty", lambda: False)
    with pytest.raises(runner.Held, match="explicit_interactive_opt_in"):
        runner.authorize(options("--actual-synthetic-gemini"), browser=True)
    for k in ("GITHUB_ACTIONS", "RENDER", "RENDER_SERVICE_ID", "APP_ENV", "EMERGENCY_STOP_EGRESS"):
        monkeypatch.delenv(k, raising=False)
    env = runner.isolated_env()
    assert not {"DATABASE_URL", "GEMINI_API_KEY", "NODE_OPTIONS", "HTTPS_PROXY", "DOCKER_HOST"} & env.keys()


def test_voice_only_after_both_authorizations(monkeypatch, tmp_path):
    monkeypatch.setattr(runner, "BACKEND", tmp_path / "backend")
    monkeypatch.setattr(runner, "isolated_env", lambda: {})
    for stream in (runner.sys.stdin, runner.sys.stdout, runner.sys.stderr):
        monkeypatch.setattr(stream, "isatty", lambda: True)
    monkeypatch.setattr(speech, "reviewed_clip", lambda *_: pytest.fail("no read before approval"))
    args = options("--actual-synthetic-gemini", "--actual-synthetic-voice",
                   "--reviewed-voice-wav", "a.wav", "--reviewed-voice-sha256", "1"*64)
    for answers, reason in ((["no"], "operator_declined"),
                            (["APPROVE SYNTHETIC EGRESS", "no"], "operator_voice_declined")):
        replies = iter(answers)
        monkeypatch.setattr("builtins.input", lambda _, it=replies: next(it))
        with pytest.raises(runner.Held, match=reason):
            runner.authorize(args, browser=True)


async def test_ingress_finance_is_one_explicit_path_without_other_writes():
    async def app(scope, receive, send):
        await Response(status_code=204)(scope, receive, send)

    for enabled in (True, False):
        ingress = runner.ClosedIngress(app, cash=enabled)
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=ingress),
                                     base_url=speech.VOICE_ORIGIN) as client:
            assert (await client.post(PATH)).status_code == (204 if enabled else 403)
            assert (await client.get(PATH)).status_code == 403
            for path in (PATH + "/save", "/v1/venture-cases", "/v1/ops/orders",
                         runner.BASE + "/cases/a/review-save", speech.PREFIX + "/transcribe"):
                assert (await client.post(path)).status_code == 403


async def test_standalone_unsaved_cash_schedule_without_planner():
    """Reproduce the separate arithmetic check even if the live planner is held."""
    from app.main import create_app
    from app.schemas.decision_receipt import ScenarioEstimateResponse
    from tests.fixtures.private_planner_cash import approved_cash_body

    app = create_app()
    assert not app.dependency_overrides
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url=runner.ORIGIN,
                                 trust_env=False) as client:
        response = await client.post(PATH, json=approved_cash_body(), headers={"X-Sahayak-Audience": "adult"})
    assert response.status_code == 200 and response.headers["cache-control"] == "no-store"
    preview = ScenarioEstimateResponse.model_validate_json(response.content, strict=True)
    cash = preview.dated_cash
    assert preview.saved is False and cash is not None and cash.opening_cash_paise == 200_000
    assert [(s.day_index, s.delta_paise, s.balance_after_paise) for s in cash.steps] == [
        (1, -180_000, 20_000), (2, -70_000, -50_000),
    ]
    assert cash.first_shortfall_day == 2 and cash.ending_balance_paise == -50_000
    assert cash.first_shortfall_paise == cash.peak_shortfall_paise == 50_000


@pytest.mark.parametrize("bad", ["replay", "send", "confirm arbitrary", "confirm\nsend"])
async def test_only_one_current_closed_choice_crosses_pipe(bad):
    stdin = SimpleNamespace(write=Mock(), drain=AsyncMock())

    async def read():
        row = json.loads(stdin.write.call_args.args[0])
        assert set(row) == {"offline", "nonce", "actions"}
        assert re.fullmatch("[a-f0-9]{32}", row["nonce"])
        if bad == "replay":
            return b"old confirm\n"
        return (row["nonce"] + " " + bad + "\n").encode("ascii")

    child = SimpleNamespace(stdin=stdin, stdout=SimpleNamespace(readline=read))
    remote = SimpleNamespace(record=None)
    with pytest.raises(runner.Held, match="stale_browser_choice|browser_choice_denied"):
        await browser.Browser.prompt(remote, child, {"offline": True}, ["confirm"])


def test_selected_key_only_no_interpolation_or_ambiguity(tmp_path, monkeypatch):
    monkeypatch.setattr(demo_founder, "ROOT", tmp_path)
    source = tmp_path / ".env"
    source.write_text("OTHER=irrelevant\nGEMINI_API_KEY='synthetic-test-key'\n")
    assert demo_founder.read_approved_key() == "synthetic-test-key"
    for data in ("", "GEMINI_API_KEY=${OTHER}", "GEMINI_API_KEY=one\nGEMINI_API_KEY=two"):
        source.write_text(data)
        with pytest.raises(runner.Held, match="approved_key_missing_or_ambiguous"):
            demo_founder.read_approved_key()


@pytest.mark.parametrize("response", ["send", "end", "stale"])
async def test_record_requires_operator_choice_matching_the_rendered_screen(response):
    remote = SimpleNamespace(record=True, report={"screens": []},
                             record_choice=AsyncMock(return_value=("step-01.png", "send")))
    stdin = SimpleNamespace(write=Mock(), drain=AsyncMock())
    async def read():
        nonce = json.loads(stdin.write.call_args_list[0].args[0])["nonce"]
        if stdin.write.call_count == 1:
            return (nonce + " review\n").encode()
        assert stdin.write.call_args.args[0] == (nonce + " send\n").encode()
        return (nonce + " " + response + "\n").encode()
    child = SimpleNamespace(stdin=stdin, stdout=SimpleNamespace(readline=read))
    pending = browser.Browser.prompt(remote, child, {}, ["send", "end"])
    if response == "send":
        assert await pending == response and len(remote.report["screens"]) == 1
    else:
        with pytest.raises(runner.Held, match="browser_selection_mismatch"):
            await pending
        assert not remote.report["screens"]


async def test_held_turn_reports_only_bounded_fields_without_retry(capsys):
    calls = []
    def hold(request):
        calls.append(request)
        return httpx.Response(503, json={"status": "hold", "rejection_reason": "provider_unavailable",
            "message": "untrusted-body", "provider_status": 429, "state_mutated": False})
    async with httpx.AsyncClient(transport=httpx.MockTransport(hold), base_url=runner.ORIGIN) as client:
        client.cookies.set("sahayak_csrf", "test-only")
        proof = runner.Proof(client)
        with pytest.raises(runner.Held, match="http_503"):
            await proof.request("POST", runner.BASE + "/turn")
        assert len(calls) == 1 and proof.hold["provider_status"] == 429
        assert "untrusted-body" not in capsys.readouterr().out


@pytest.mark.parametrize("cat,kept", [("fabricated_evidence_ref", True), ("SECRET_RAW_ERROR", False)])
async def test_held_turn_admits_only_closed_validation_category(cat, kept):
    def hold(request):
        return httpx.Response(502, json={"status": "hold", "rejection_reason": "planner_output_validation_failed",
            "diagnostics": {"validation_category": cat}, "state_mutated": False})
    async with httpx.AsyncClient(transport=httpx.MockTransport(hold), base_url=runner.ORIGIN) as client:
        client.cookies.set("sahayak_csrf", "test-only")
        proof = runner.Proof(client)
        with pytest.raises(runner.Held, match="http_502"):
            await proof.request("POST", runner.BASE + "/turn")
        if kept:
            assert proof.hold["validation_category"] == cat
        else:
            assert "validation_category" not in proof.hold


async def test_no_unconfirmed_send_or_incomplete_success():
    proof = SimpleNamespace(
        offline=True, history=[], status=AsyncMock(), advance=AsyncMock(),
        choices=lambda _: [(speech.VOICE_OPENING, {"kind": "start", "text": speech.VOICE_OPENING})],
    )
    remote = SimpleNamespace(check=None, prompt=AsyncMock(side_effect=["confirm", "end"]))
    with pytest.raises(runner.Held, match="incomplete_journey"):
        await browser.Browser.interact(remote, None, proof, None, None)
    assert remote.prompt.await_args_list[0].args[2] == ["end", "confirm"]
    assert remote.prompt.await_args_list[1].args[2] == ["end", "send"]
    proof.advance.assert_not_awaited()


@pytest.mark.parametrize("status,roadmap", [("blocked", True), ("ready_to_review", False)])
async def test_finance_requires_a_current_reviewable_task(status, roadmap):
    proof = SimpleNamespace(history=[1], projection={"roadmap": roadmap}, last=SimpleNamespace(
        interaction=SimpleNamespace(kind="task", task=SimpleNamespace(status=status))))
    with pytest.raises(runner.Held, match="cash_requires_current_task"):
        await browser.cash_preview(proof, None, None)


def test_browser_db_contract_is_distinct_and_specific():
    db = runner.DisposableDatabase({}, browser=True, offline=True, voice=True)
    assert db.origin == speech.VOICE_ORIGIN
    assert re.fullmatch("sahayak_private_voice_browser_[a-f0-9]{24}", db.database_name)
    assert db.container is None
    with pytest.raises(runner.Held):
        runner.DisposableDatabase({}, offline=True)
