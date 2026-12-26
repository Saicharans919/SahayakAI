"""Synthetic, network-free entrypoint and provider boundary tests for v2 local adapters."""
import asyncio
import base64
import json

import httpx
import pytest
from fastapi import FastAPI

from app.api.v1 import qa
from app.api.v1.integrations import router
from app.services.gateways.bhashini_pipeline import (
    COMPUTE_URL,
    CONFIG_URL,
    BhashiniConfig,
    BhashiniPipeline,
    BhashiniUnavailable,
)
from app.services.gateways.diagnostics import ProviderCircuitOpen, ProviderHealthBook


@pytest.fixture
def app():
    app = FastAPI()
    app.include_router(router, prefix="/v1")
    app.include_router(qa.router, prefix="/v1")
    return app


async def post(app, path, data):
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://app") as client:
        return await client.post("/v1/integrations/"+path, json=data)


@pytest.mark.asyncio
@pytest.mark.parametrize("key,domain", [("home_tiffin", "ONDC:RET11"),
    ("mushroom_farming", "ONDC:RET10"), ("home_tuition", None)])
async def test_catalog_facts_not_published(app, key, domain):
    r = await post(app, "catalog-draft", {"business_key": key, "approved": True, "price_inr": "12.50",
                   "language_code": "te"})
    assert r.status_code == 200 and r.headers["cache-control"] == "no-store"
    result = r.json()
    assert result["mode"] == "sandbox" and result["status"] == "draft"
    p = result["payload"]
    assert p["domain"] == domain and p["missing"] and not p["validated"] and not p["published"]
    assert "12.50" in r.text
    assert ("ONDC:RET" in r.text) == bool(domain)


@pytest.mark.asyncio
async def test_catalog_requires_approval_and_no_shared_hidden_price(app):
    for extra in [{"approved": False}, {"approved": True, "hide_amounts": True}]:
        r = await post(app, "catalog-draft", {"business_key": "home_tiffin", "price_inr": "345.67", **extra})
        assert r.json()["payload"] is None and "345.67" not in r.text
    bad = await post(app, "catalog-draft", {"business_key": "home_tiffin", "approved": True, "price_inr": 1.2})
    assert bad.status_code == 422


@pytest.mark.asyncio
@pytest.mark.parametrize("msg,amount,direction", [
    ("UPI debit: Rs 1,23,456.75 debited", "123456.75", "debit"),
    ("INR 10 credited", "10.00", "credit"),
    ("Rs. 25.50 refunded.", "25.50", "refund"),
    ("₹15 and ₹30 credited", None, None),
    ("Rs 12.345 paid", None, None),
    ("Paid INR -50", None, None),
    ("OTP for UPI request to pay INR 700", None, None),
    ("Processing: INR 125 debited", None, None),
    ("UPI charge request INR 15", None, None),
    ("UPI debit INR 50 failed", None, None),
    ("12,00,000 debited", None, None),
    ("INR 0 credited", None, None),
    ("INR 20 credited and debited", None, None),
    ("Balance INR 25", None, None),
])
async def test_receipt_conservative_one_amount(app, msg, amount, direction):
    r = await post(app, "receipt-preview", {"pasted_text": msg, "consent": True})
    assert r.status_code == 200 and r.headers["cache-control"] == "no-store"
    data = r.json()
    if amount is None:
        assert data["payload"] is None and data["status"] == "unavailable"
    else:
        assert data["payload"] == {"direction": direction, "amount_inr": amount,
            "currency":"INR", "verified": False, "requires_confirmation":True}


@pytest.mark.asyncio
async def test_receipt_privacy_and_validation_no_body_echo(app):
    raw = "UPI paid INR 19.25; PRIVATE-DUMMY-REFERENCE"
    for opts in [{"consent":False}, {"consent":True,"hide_amounts":True}]:
        r = await post(app,"receipt-preview",{"pasted_text":raw,**opts})
        assert r.json()["payload"] is None and "19.25" not in r.text and "PRIVATE" not in r.text
    bad = await post(app,"receipt-preview",{"pasted_text":raw,"consent":True,"private_extra":raw})
    assert bad.status_code == 422 and "PRIVATE" not in bad.text and bad.headers["cache-control"] == "no-store"
    ok = await post(app,"receipt-preview",{"pasted_text":raw,"consent":True})
    assert "PRIVATE" not in ok.text and "19.25" in ok.text


@pytest.mark.asyncio
@pytest.mark.parametrize("portal", ["udyam", "jansamarth"])
@pytest.mark.parametrize("lang", ["en", "te", "hi"])
async def test_portal_only_links_and_checklists(app, portal, lang):
    r = await post(app, "portal-prep", {"portal":portal, "language_code":lang})
    p = r.json()["payload"]
    assert r.json()["mode"] == "sandbox" and not p["submitted"] and len(p["checklist"]) == 2
    assert p["url"] in {"https://udyamregistration.gov.in/", "https://www.jansamarth.in/"}


@pytest.mark.asyncio
async def test_arena_fixed_provider_groups_not_credentials(app):
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),base_url="http://app") as c:
        r = await c.get("/v1/qa/arena")
    assert r.status_code == 200 and r.headers["cache-control"] == "no-store"
    assert r.json()["scope"] == "this_process" and len(r.json()["providers"]) == 5
    assert all(item["observed_cost_inr"] is None for item in r.json()["providers"])
    assert all("url" not in item and "body" not in item for item in r.json()["providers"])


@pytest.mark.asyncio
async def test_circuit_cooldown_single_probe_and_cancellation():
    now = [0.0]
    book = ProviderHealthBook(failures=1, cooldown=5, clock=lambda:now[0])
    async def broken():
        raise TimeoutError("private error")
    async def healthy():
        return "ok"
    with pytest.raises(TimeoutError):
        await book.call("bhashini", broken)
    with pytest.raises(ProviderCircuitOpen):
        await book.call("bhashini", healthy)
    now[0] = 5
    started, release = asyncio.Event(), asyncio.Event()
    async def pending():
        started.set()
        await release.wait()
    task = asyncio.create_task(book.call("bhashini",pending))
    await started.wait()
    with pytest.raises(ProviderCircuitOpen):
        await book.call("bhashini",healthy)
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task
    assert await book.call("bhashini",healthy) == "ok"
    row = next(x for x in book.snapshot().providers if x.provider=="bhashini")
    assert (row.state,row.errors,row.completed,row.blocked)==("closed",1,2,2)
    assert "private" not in book.snapshot().model_dump_json()


def _config():
    return BhashiniConfig(mode="live", pipeline_id="synthetic-pipeline", user_id="fixture",api_key="fixture")


@pytest.mark.asyncio
async def test_bhashini_default_no_fabricated_speech():
    pipe = BhashiniPipeline(BhashiniConfig())
    assert pipe.status == "sandbox" and (await pipe.transcribe(b"fake")).transcript == ""
    assert (await pipe.synthesize("practice")).fallback_to_browser
    unconfigured = BhashiniPipeline(BhashiniConfig(mode="live"))
    assert unconfigured.status == "not_configured"
    with pytest.raises(BhashiniUnavailable):
        await unconfigured.transcribe(b"x")


@pytest.mark.asyncio
@pytest.mark.parametrize("task",["asr","tts"])
async def test_bhashini_synthetic_config_and_compute(task):
    seen=[]
    wav=base64.b64encode(b"RIFF"+bytes(4)+b"WAVEfixture").decode()
    def mock(req):
        seen.append(str(req.url))
        b=json.loads(req.content)
        if str(req.url)==CONFIG_URL:
            assert req.headers["ulcaApiKey"]=="fixture" and "inputData" not in b
            return httpx.Response(200,json={"pipelineResponseConfig":[{"taskType":task,"config":[
                {"serviceId":"example/service", "language":{"sourceLanguage":"te"}}]}],
                "pipelineInferenceAPIEndPoint":{"callbackUrl":COMPUTE_URL,
                "inferenceApiKey":{"name":"Authorization","value":"ephemeral"}}})
        assert str(req.url)==COMPUTE_URL and req.headers["authorization"]=="ephemeral"
        assert b["pipelineTasks"][0]["config"]["serviceId"]=="example/service"
        return httpx.Response(200,json={"pipelineResponse":[{"taskType":task,
            "output":[{"source":"నమస్తే"}], "audio":[{"audioContent":wav}]}]})
    async with httpx.AsyncClient(transport=httpx.MockTransport(mock)) as c:
        p=BhashiniPipeline(_config(),client=c)
        if task=="asr":
            assert (await p.transcribe(b"fixture", language_hint="te-IN")).transcript=="నమస్తే"
        else:
            assert (await p.synthesize("నమస్తే")).audio_base64==wav
    assert seen==[CONFIG_URL,COMPUTE_URL]


@pytest.mark.asyncio
async def test_bhashini_denies_unlisted_callbacks_and_secrets():
    called=[]
    def fake(req):
        called.append(str(req.url))
        return httpx.Response(200,json={"pipelineInferenceAPIEndPoint":{
            "callbackURL":"https://nonprovider.invalid/compute",
            "inferenceApiKey":{"name":"Authorization","value":"never-forward-me"}}})
    async with httpx.AsyncClient(transport=httpx.MockTransport(fake)) as c:
        p=BhashiniPipeline(_config(),client=c)
        with pytest.raises(BhashiniUnavailable) as err:
            await p.transcribe(b"fixture")
        assert "never-forward-me" not in str(err.value)
    assert called==[CONFIG_URL]


@pytest.mark.parametrize("sample, private", [
    ("1234 5678 9012", True), ("१२३४-५६७८-९०१२", True),
    ("౧౨౩౪ ౫౬౭౮ ౯౦౧౨", True), ("１２３４－５６７８－９０１２", True),
    ("a b c d e-1 2 3 4-f", True), ("ＡＢＣＤＥ１２３４Ｆ", True),
    ("PIN 500020", False), ("INR 25.50", False)])
def test_gateway_private_id_matches_existing_packet_guard(sample, private):
    from app.services.docs.action_packet_pdf import contains_private_id as packet_guard
    from app.services.gateways.bhashini_pipeline import contains_private_id as gateway_guard
    assert gateway_guard(sample) == packet_guard(sample) == private


@pytest.mark.asyncio
async def test_bhashini_stops_private_tts_before_config_call():
    def never_request(_):
        pytest.fail("Private speech reached a provider")
    async with httpx.AsyncClient(transport=httpx.MockTransport(never_request)) as client:
        service = BhashiniPipeline(_config(), client=client)
        with pytest.raises(BhashiniUnavailable, match="unsupported_text"):
            await service.synthesize("A b c d e 1234 F")


@pytest.mark.asyncio
async def test_arena_production_gate(app, monkeypatch):
    from app.core.config import Settings
    production = Settings(_env_file=None, app_env="production")
    monkeypatch.setattr(qa, "get_settings", lambda: production)
    from app.core.exceptions import register_exception_handlers
    register_exception_handlers(app)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),base_url="http://app") as c:
        r = await c.get("/v1/qa/arena")
    assert r.status_code == 403 and "providers" not in r.text
