"""Only current trusted desk output survives the disconnected reference selector."""
from copy import copy, deepcopy
from dataclasses import replace

import pytest
from test_catalogue_reviewed_desk_evidence_join import held_response, release_source, setup
from test_policy_reviewed_desk_preview import CLAIM, DOC, NEXT, PROFILE, SNAP, body
from test_reviewed_desk_evidence import child
from test_reviewed_desk_evidence import fixture as notice
from test_work_catalogue_desk_api import CHECK, chosen, load

from app.services.blueprint import scoped_decision_advice as advice
from app.services.knowledge.blueprint_reconcile import Review
from app.services.policy import reviewed_desk_preview as desk


def basis(*, extra_source=False):
    query = desk.ReviewedDeskRequest.model_validate(body())
    names = desk.CatalogueReference.model_validate({
        "release_revision": "fixture-vocabulary:" + "c" * 64, "as_of": "2026-02-10", "language": "en",
    })
    snapshot = SNAP
    if extra_source:
        second = replace(DOC, id="other-original-notice", original_url="https://fixture.invalid/other-notice")
        snapshot = replace(SNAP, registry=(DOC, second),
                           claims=(CLAIM, replace(CLAIM, id="second-reviewed-claim", document_id=second.id)))
    return query, names, snapshot, desk.preview_desk(query, snapshot)


def paper(response, exact):
    assert response.state == "needs_check" and response.desk_label is None and response.sources == ()
    assert response.action_authorized is False and response.paper_question == exact.paper_question
    assert response.profile_basis == exact.profile_basis and response.snapshot_revision == exact.snapshot_revision
    assert response.work_area == exact.work_area and response.activity_key == exact.activity_key
    assert response.as_of == exact.as_of


def test_exact_two_reference_pairs_and_private_facts_not_given_to_selector(monkeypatch):
    req, catalogue, snapshot, exact = basis(extra_source=True)
    assert len(exact.sources) == 2
    real = advice._deterministic_candidate

    def inspecting(context):
        assert context.binding == (
            23, catalogue.release_revision, snapshot.revision,
            "work", "demo-state", "demo-authority", "repair-bags", req.as_of, "en",
        )
        assert str(PROFILE) not in repr(context) and DOC.original_url not in repr(context)
        assert CLAIM.value not in repr(context) and DOC.authority not in repr(context)
        assert context.references == tuple((s.claim_revision, s.original_document) for s in exact.sources)
        who, packet = real(context)
        # Reference order has no power to rearrange the canonical source rendering.
        return who, {**packet, "references": list(reversed(packet["references"]))}

    monkeypatch.setattr(advice, "_deterministic_candidate", inspecting)
    assert advice.scoped_decision_advice(req, catalogue, snapshot, exact) is exact


@pytest.mark.parametrize("bad", [
    "null", "plain", "unissued", "copy", "bound-scope-change", "bound-snapshot-change",
    "missing", "duplicated", "unknown", "extra", "wrong-pair", "wrong-claim",
    "not-list", "malformed-row", "extra-row-key", "kind", "partial-match-with-issue",
    "text", "url", "amount", "permission", "eligibility", "paper", "paper-with-ref", "raises",
])
def test_bad_opaque_capability_or_open_proposal_reverts_to_original_question(monkeypatch, bad):
    req, catalogue, snapshot, exact = basis(extra_source=True)
    real = advice._deterministic_candidate

    def fake(context):
        ctx, proposal = real(context)
        refs = proposal["references"]
        a, b = refs
        if bad == "null": ctx = None
        elif bad == "plain": ctx = object()
        elif bad == "unissued": ctx = advice._IssuedView(context.binding, context.references)
        elif bad == "copy": ctx = copy(context)
        elif bad == "bound-scope-change":
            object.__setattr__(context, "binding", context.binding._replace(civil_area_key="other-authority"))
        elif bad == "bound-snapshot-change":
            object.__setattr__(context, "binding", context.binding._replace(evidence_revision="other"))
        elif bad == "missing": proposal["references"] = [a]
        elif bad == "duplicated": proposal["references"] = [a, a]
        elif bad == "unknown": proposal["references"] = [a, {"claim_revision":"bogus", "original_document":"bogus"}]
        elif bad == "extra": proposal["references"].append({"claim_revision":"extra", "original_document":"extra"})
        elif bad == "wrong-pair": proposal["references"] = [
            {**a,"original_document":b["original_document"]}, {**b,"original_document":a["original_document"]},
        ]
        elif bad == "wrong-claim": proposal["references"] = [{**a,"claim_revision":b["claim_revision"]}, b]
        elif bad == "not-list": proposal["references"] = tuple(refs)
        elif bad == "malformed-row": proposal["references"] = [[a["claim_revision"], a["original_document"]], b]
        elif bad == "extra-row-key": a["original_url"] = "https://proposal.invalid"
        elif bad == "kind": proposal["kind"] = "apply_for_permit"
        elif bad == "partial-match-with-issue": proposal["conflicts"] = []
        elif bad == "text": proposal["desk_label"] = "Candidate invented desk"
        elif bad == "url": proposal["url"] = "https://untrusted.invalid"
        elif bad == "amount": proposal["fee_paise"] = 0
        elif bad == "permission": proposal["action_authorized"] = True
        elif bad == "eligibility": proposal["eligible"] = True
        elif bad == "paper": proposal = {"kind":"ask_one_paper_question", "references":[]}
        elif bad == "paper-with-ref": proposal["kind"] = "ask_one_paper_question"
        elif bad == "raises": raise RuntimeError("Selector refused")
        return ctx, proposal

    monkeypatch.setattr(advice, "_deterministic_candidate", fake)
    paper(advice.scoped_decision_advice(req, catalogue, snapshot, exact), exact)


def test_call_identity_cannot_replay_at_same_bytes_or_under_new_profile_catalogue_and_evidence(monkeypatch):
    req, catalogue, snapshot, exact = basis()
    real = advice._deterministic_candidate
    issued = []

    def capture(context):
        issued.append(real(context))
        return issued[0]

    monkeypatch.setattr(advice, "_deterministic_candidate", capture)
    assert advice.scoped_decision_advice(req, catalogue, snapshot, exact) is exact
    paper(advice.scoped_decision_advice(req, catalogue, snapshot, exact), exact)
    updated = req.model_copy(update={"expected_profile":req.expected_profile.model_copy(update={"version":24, "profile_id":NEXT})})
    new_options = catalogue.model_copy(update={"release_revision":"other-vocabulary:" + "e"*64})
    later = replace(snapshot, revision="different-current-evidence")
    reread = desk.preview_desk(updated, later)
    assert reread.desk_label == exact.desk_label
    paper(advice.scoped_decision_advice(updated, new_options, later, reread), reread)
    assert issued[0][0] is not issued[1][0] and issued[1][0] is not issued[2][0]


def test_missing_conflicting_withdrawn_or_mismatched_result_never_issues(monkeypatch):
    req, catalogue, snapshot, exact = basis()

    def should_not_choose(_):
        pytest.fail("Selector must not run on incomplete or unreconciled evidence")

    monkeypatch.setattr(advice, "_deterministic_candidate", should_not_choose)
    for different in [
        replace(snapshot, registry=(), claims=()),
        replace(snapshot, claims=(replace(CLAIM, state=Review.WITHDRAWN),)),
        replace(snapshot, claims=(CLAIM, replace(CLAIM,id="disagrees",value="Different fictional desk"))),
        replace(snapshot, claims=(replace(CLAIM,scope=replace(CLAIM.scope,place_role="delivery")),)),
    ]:
        no = desk.preview_desk(req, different)
        paper(advice.scoped_decision_advice(req, catalogue, different, no), no)
    for request, cat, snap, result in [
        (req, catalogue, replace(snapshot, revision="stale"), exact),
        (req, catalogue, snapshot, exact.model_copy(update={"sources":()})),
        (req, catalogue, snapshot, exact.model_copy(update={"profile_basis":req.expected_profile.model_copy(update={"profile_id":NEXT})})),
        (req.model_copy(update={"place_role":"sell"}), catalogue, snapshot, exact),
        (req, catalogue.model_copy(update={"language":"hi"}), snapshot, exact),
        (req, catalogue.model_copy(update={"as_of":req.as_of.replace(day=11)}), snapshot, exact),
    ]:
        paper(advice.scoped_decision_advice(request, cat, snap, result), result)


@pytest.mark.asyncio
@pytest.mark.parametrize("lang", ["en", "te", "hi"])
async def test_registered_catalogue_uses_canonical_reread_and_never_renders_synthetic_text_or_sources(monkeypatch, lang):
    service = setup(monkeypatch)
    bundle = notice()
    source = bundle["documents"][0]
    source["language"] = lang
    label = {"en":"Reviewed Fixture Desk", "te":"నమూనా కార్యాలయం", "hi":"नमूना कार्यालय"}[lang]
    source["grants"][0]["public_desk_labels"][0].update(language=lang, title=label)
    reads = release_source(monkeypatch, service, lambda: bundle)
    service.use(SNAP)
    real = advice._deterministic_candidate
    calls = []
    mode = "choose"

    def fake(context):
        calls.append(context)
        owner, packet = real(context)
        if mode == "fake-text":
            return owner, {**packet, "paper_question":"Made-up shortcut", "desk_label":"Injected desk"}
        if mode == "fake-ref":
            packet["references"][0]["original_document"] = "unreviewed-document"
        return owner, packet

    monkeypatch.setattr(advice, "_deterministic_candidate", fake)
    async with service.client:
        request = chosen((await load(service, lang)).json())
        wire = await service.client.post(CHECK, json=request)
        assert wire.status_code == 200
        out = wire.json()["desk"]
        assert out["state"] == "evidence_compatible" and out["desk_label"] == label
        assert out["sources"] and all(s["original_url"] == source["original_url"] for s in out["sources"])
        assert out["action_authorized"] is False and reads == [1] and service.selects == 1
        for mode in ("fake-text", "fake-ref"):  # noqa: B007
            blocked = held_response(await service.client.post(CHECK, json=request), out["paper_question"])
            assert label not in repr(blocked) and "Injected desk" not in repr(blocked)
        blocked_body = deepcopy(request)
        blocked_body["proposal"] = {"kind":"show_reviewed_desk_reference","references":[]}
        assert (await service.client.post(CHECK, json=blocked_body)).status_code == 422
        legacy = await service.post(language=lang)
        assert legacy.json()["desk_label"] == CLAIM.value    # guard is not on the legacy route
        assert reads == [1,2,3] and len(calls) == 3


@pytest.mark.asyncio
async def test_no_release_or_a_real_canonical_withdrawal_never_sends_a_choice_to_selector(monkeypatch):
    service = setup(monkeypatch)

    def forbidden(_):
        pytest.fail("Ordinary EMPTY or withdrawn evidence cannot receive a candidate")
    monkeypatch.setattr(advice, "_deterministic_candidate", forbidden)
    async with service.client:
        request = chosen((await load(service)).json())
        empty = held_response(await service.client.post(CHECK, json=request))
        assert empty["snapshot_revision"].startswith("empty-desk-evidence-v1:")
        bundle = notice()
        child(bundle,state="withdrawn")
        reads = release_source(monkeypatch, service, lambda: bundle)
        held_response(await service.client.post(CHECK, json=request), empty["paper_question"])
        assert reads == [2]
