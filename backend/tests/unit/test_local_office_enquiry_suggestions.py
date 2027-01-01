"""The real office-turn route must not transform an address enquiry into credit or filing."""
from types import SimpleNamespace

import pytest

from app.api.v1 import cofounder as api
from app.services.cofounder import orchestrator
from app.services.location import pincode_router


@pytest.mark.asyncio
@pytest.mark.parametrize("audience", ["unknown", "adult"])
@pytest.mark.parametrize("lang,question,expected", [
    ("en","Where is the office for 500020?","What should I ask the office before visiting?"),
    ("te","500020 కోసం కార్యాలయం ఎక్కడ ఉంది?","వెళ్లే ముందు కార్యాలయంలో ఏం అడగాలి?"),
    ("hi","500020 का कार्यालय कहाँ है?","जाने से पहले कार्यालय से क्या पूछूँ?"),
])
async def test_mounted_office_turn_suggestions_are_only_navigation(api_client, monkeypatch, audience, lang, question, expected):
    def forbid(*args, **kwargs):
        pytest.fail("No network, DB mutation or external model access")
    class SyntheticAdvice:
        async def generate_structured(self, **_):
            return SimpleNamespace(model_version="synthetic-double", structured_payload={
                "intent":"locate_office", "next_suggestions":["Prepare a loan application","लोन PDF","లోన్ PDF"],
            })
    monkeypatch.setattr(orchestrator,"get_llm_gateway", (lambda **_: SyntheticAdvice()) if audience=="adult" else forbid)
    monkeypatch.setattr(api,"founder_rls_transaction",forbid)
    monkeypatch.setattr(pincode_router,"_lookup_india_post",forbid)
    reply = await api_client.post("/v1/cofounder/turn", headers={"X-Sahayak-Audience":audience},
                                  json={"message":question, "language_code":lang})
    assert reply.status_code == 200
    turn = reply.json()
    assert turn["intent"] == "locate_office" and turn["proposal"]["can_approve"] is False
    assert turn["proposal"]["office_locator"]["pincode"]=="500020"
    assert turn["next_suggestions"][0] == expected
    suggestions = " ".join(turn["next_suggestions"]).lower()
    assert not any(s in suggestions for s in ("loan","application","pdf","पंजीकरण","लोन","లోన్","నమోదు"))


@pytest.mark.asyncio
@pytest.mark.parametrize("lang, question, unsafe, fallback", [
    ("en", "Where is the office for 500020?", "The training course is free and anyone can attend.",
     "Here are office contacts to check for PIN 500020. Confirm the address before visiting."),
    ("te", "500020 కోసం కార్యాలయం ఎక్కడ ఉంది?", "శిక్షణ ఉచితం మరియు ఎవరైనా హాజరు కావచ్చు.",
     "పిన్ 500020 కోసం సంప్రదించాల్సిన కార్యాలయాలను చూడండి. వెళ్లే ముందు చిరునామా సరిచూసుకోండి."),
    ("hi", "500020 का कार्यालय कहाँ है?", "प्रशिक्षण बिल्कुल मुफ़्त है और कोई भी भाग ले सकता है।",
     "पिन 500020 के लिए संपर्क कार्यालय देखें। जाने से पहले पता पक्का कर लें।"),
])
async def test_mounted_curated_office_never_paraphrases_unverified_scheme_claim(api_client, monkeypatch, lang,
                                                                            question, unsafe, fallback):
    def forbid(*args, **kwargs):
        pytest.fail("No network, DB mutation or external model access")
    calls = []
    class SyntheticAdvice:
        async def generate_structured(self, **_):
            calls.append("synthetic")
            return SimpleNamespace(model_version="synthetic-double", structured_payload={
                "intent": "locate_office", "assistant_reply": unsafe,
                "next_suggestions": ["Apply for a loan"],
            })
    monkeypatch.setattr(orchestrator, "get_llm_gateway", lambda **_: SyntheticAdvice())
    monkeypatch.setattr(api, "founder_rls_transaction", forbid)
    monkeypatch.setattr(pincode_router, "_lookup_india_post", forbid)
    reply = await api_client.post("/v1/cofounder/turn", headers={"X-Sahayak-Audience": "adult"},
                                  json={"message": question, "language_code": lang})
    assert reply.status_code == 200 and calls == ["synthetic"]
    turn = reply.json()
    assert turn["assistant_reply"] == fallback
    assert turn["intent"] == "locate_office" and not turn["proposal"]["can_approve"]
    assert turn["proposal"]["office_locator"]["source"] == "curated_verified"
    assert turn["proposal"]["office_locator"]["offices"]
    assert unsafe not in reply.text


@pytest.mark.parametrize("lang, sentence, fallback", [
    ("en", "Ask your customer about their needs.", "Ask another question."),
    ("te", "మీ కస్టమర్ అవసరాల గురించి అడగండి.", "మరొక ప్రశ్న అడగండి."),
    ("hi", "अपने ग्राहक से उनकी ज़रूरत पूछें।", "एक और प्रश्न पूछें।"),
])
@pytest.mark.parametrize("intent", ["clarify", "business_playbook_guide", "plan_profit", "check_schemes", "generate_document"])
def test_nonoffice_paraphrase_remains_unchanged(intent, lang, sentence, fallback):
    data = {"intent": intent, "assistant_reply": sentence}
    assert orchestrator._prefer_llm_reply(data, lang=lang, intent=intent, fallback=fallback,
                                          proposal=None) == sentence
