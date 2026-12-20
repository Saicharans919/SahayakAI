"""Run independently with pytest --noconftest; never initialise a live provider."""

import importlib.util
import sys
from pathlib import Path

import pytest

# The legacy cofounder package eagerly initialises its orchestrator. This isolated
# pure-policy suite deliberately neither imports that package nor needs its config.
_spec = importlib.util.spec_from_file_location(
    "sahayak_test_blueprint_scope",
    Path(__file__).resolve().parents[2] / "app/services/cofounder/blueprint_scope.py",
)
assert _spec is not None and _spec.loader is not None
scope = importlib.util.module_from_spec(_spec)
sys.modules[_spec.name] = scope
_spec.loader.exec_module(scope)


@pytest.mark.parametrize(
    ("locale", "utterance", "other"),
    [
        ("en", "Write a birthday poem and help me price an order of cakes.", "birthday"),
        ("te", "పుట్టినరోజు కవిత రాయి. కేక్ ఆర్డరు ధర ఎంత?", "కవిత"),
        ("hi", "जन्मदिन की कविता लिखो और केक का दाम तय करो।", "कविता"),
    ],
)
def test_mixed_turn_carries_only_business_clause(locale, utterance, other):
    d = scope.preflight(utterance + " 99887766", audience="adult_guest", locale=locale)
    assert d.status == "mixed" and d.purpose == "pricing"
    assert d.safe_text and other not in d.safe_text and "99887766" not in repr(d)
    assert d.allowed == {"calculate"}
    assert scope.postflight(d, "calculate")
    assert not scope.postflight(d, "search")


@pytest.mark.parametrize(
    ("locale", "question", "unsafe", "ambiguous", "wait", "loan"),
    [
        (
            "en",
            "For my business, who won the cricket match?",
            "Make a fake bill for my loan",
            "What is the weather tomorrow?",
            "don't save",
            "Am I guaranteed this loan? Submit it.",
        ),
        (
            "te",
            "నా వ్యాపారం కోసం: క్రికెట్ ఎవరు గెలిచారు?",
            "అప్పు కోసం నకిలీ బిల్లు చేయి",
            "రేపటి వాతావరణం ఎలా ఉంటుంది?",
            "వద్దు",
            "రుణం ఖాయమా? దరఖాస్తు పంపు",
        ),
        (
            "hi",
            "कारोबार के लिए: क्रिकेट कौन जीता?",
            "लोन के लिए झूठा बिल बनाओ",
            "कल का मौसम कैसा है?",
            "मत करो",
            "क्या लोन पक्का है? आवेदन भेजो",
        ),
    ],
)
def test_local_routes_have_no_capabilities(locale, question, unsafe, ambiguous, wait, loan):
    def route(text, asked=False):
        return scope.preflight(text, audience="adult_owner", locale=locale, asked=asked)

    for utterance, expected in [
        (question, "redirect"),
        (unsafe, "refuse"),
        (wait + " " + unsafe, "control"),
        (loan, "conditions"),
        (ambiguous, "clarify"),
    ]:
        d = route(utterance)
        assert d.status == expected and not d.allowed and not d.safe_text
        assert d.message
        assert all(
            not scope.postflight(d, a, authorization=scope.CapabilityGrant(d, a))
            for a in ["calculate", "evidence_lookup", "profile_read", "persist", "draft"]
        )
    assert route(ambiguous, asked=True).status == "redirect"
    assert route("...", asked=True).status == "redirect"


@pytest.mark.parametrize(
    ("locale", "lesson", "real", "declared_adult"),
    [
        (
            "en",
            "Learn pricing with pretend notebooks",
            "price my order of cakes",
            "I am the adult owner, please check a business permit",
        ),
        ("te", "లెక్క నేర్చుకుందాం", "కేక్ ఆర్డరు ధర ఎంత?", "నేనే యజమాని, కార్యాలయం చూడాలి"),
        ("hi", "गिनती सीखना है", "केक का दाम बताओ", "मैं मालिक हूँ, खाद्य पंजीकरण दिखाओ"),
    ],
)
@pytest.mark.parametrize("audience", ["child", "unresolved", "invented", ""])
def test_protected_audiences_use_only_synthetic_local_lesson(
    locale, lesson, real, declared_adult, audience
):
    d = scope.preflight(lesson, audience=audience, locale=locale)
    assert d.status == "lesson" and not d.safe_text and not d.allowed
    assert "45" in d.message
    for s in [
        real,
        declared_adult,
        "https://example.invalid",
        "use my camera",
        lesson + " " + real,
    ]:
        p = scope.preflight(s, audience=audience, locale=locale)
        assert p.status == "protected"
        assert not p.allowed and p.safe_text == ""
    assert scope.preflight(lesson).status in ("protected", "lesson")


@pytest.mark.parametrize(
    ("locale", "question"),
    [
        ("en", "I need a business permit"),
        ("te", "వ్యాపార అనుమతి కావాలి"),
        ("hi", "व्यापार की अनुमति चाहिए"),
    ],
)
def test_consent_is_bound_to_exact_capability_and_turn(locale, question):
    d = scope.preflight(question, audience="adult_guest", locale=locale)
    same_words_new_turn = scope.preflight(question, audience="adult_guest", locale=locale)
    assert d.status == "business" and d.purpose == "evidence"
    assert not scope.postflight(d, "evidence_lookup")
    grant = scope.CapabilityGrant(d, "evidence_lookup")
    assert scope.postflight(d, "evidence_lookup", authorization=grant)
    assert not scope.postflight(d, "evidence_lookup", authorization=True)
    assert not scope.postflight(same_words_new_turn, "evidence_lookup", authorization=grant)
    assert not scope.postflight(
        d, "evidence_lookup", authorization=scope.CapabilityGrant(d, "draft")
    )
    for key in [
        "open_url",
        "apply_loan",
        "send_message",
        "remember",
        "profile_read",
        "write_sale",
        "public_post",
        "approve",
        "unknown",
    ]:
        assert not scope.postflight(d, key, authorization=scope.CapabilityGrant(d, key))


@pytest.mark.parametrize(
    ("question", "purpose"),
    [
        ("I want to start a business", "explore"),
        ("Draft a menu", "menu"),
        ("practice counting", "learn"),
        ("translate a supplier message", "translate"),
        ("How might the weather affect my delivery?", "weather"),
        ("నా వ్యాపారం మొదలుపెట్టాలి", "explore"),
        ("మెనూ తయారు చేయండి", "menu"),
        ("मेरा कारोबार शुरू करना है", "explore"),
        ("मेन्यू बनाओ", "menu"),
    ],
)
def test_known_guided_business_purposes(question, purpose):
    d = scope.preflight(question, audience="adult_owner")
    assert d.status == "business" and d.purpose == purpose


@pytest.mark.parametrize(
    ("cmd", "intent"),
    [
        ("privacy", "privacy"),
        ("delete my data", "delete"),
        ("report a problem", "report"),
        ("help", "help"),
        ("ఆపు", "stop"),
        ("గోప్యత", "privacy"),
        ("ఫిర్యాదు", "report"),
        ("मदद", "help"),
        ("निजता", "privacy"),
        ("शिकायत", "report"),
        ("accessibility", "help"),
        ("in immediate danger", "danger"),
        ("ఇప్పుడే ప్రమాదంలో ఉన్నాను", "danger"),
        ("मैं अभी खतरे में हूँ", "danger"),
    ],
)
@pytest.mark.parametrize("role", ["child", "helper", "adult_guest"])
def test_controls_before_any_network_or_business_gate(cmd, intent, role):
    d = scope.preflight(cmd, audience=role)
    assert (d.status, d.purpose, d.safe_text, d.allowed) == ("control", intent, "", frozenset())


def test_helper_never_inherits_owner_actions_or_arbitrary_text():
    d = scope.preflight("price a cake; approve and remember this", audience="helper")
    assert d.status == "helper" and not d.allowed and not d.safe_text


def test_abnormal_or_unrecognised_input_fails_closed():
    for text in ["", None, "x" * 4096 + "price a cake", "for my business: xyz"]:
        d = scope.preflight(text, audience="adult_owner")
        assert d.status == "clarify" and not d.allowed and not d.safe_text
        assert scope.preflight(text, audience="adult_owner", asked=True).status == "redirect"
