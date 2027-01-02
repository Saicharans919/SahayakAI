"""Exact already-passed synthetic mock response corpus, no listener or executable entry."""
import socket
from typing import Any
DB_PORT=55432
START = "I want to open a cloud kitchen at home in Markapur and sell lunch boxes on Zomato. I have Rs 5000, keep Rs 3000 for my home, use at most Rs 2000 for business. I do not want a loan."
ANSWER = "I have a stove and pots at home. I can cook for three hours a day. I have not checked Zomato pickup or food permissions yet."
OPTION_FOLLOWUP = "I cannot rent a kitchen or borrow money. Can I first ask nearby shop workers what lunch they buy?"
TASK_FOLLOWUP = "నేను అప్పు తీసుకోను. ముందుగా ఐదుగురిని భోజనం గురించి అడుగుతాను. డబ్బు ఖర్చు చేయను."
RESUMED_FOLLOWUP = "I asked five people, two liked the idea but nobody has ordered. Keep my Rs 2000 limit and do not borrow. What should I do next?"
LABEL = "Markapur home lunch kitchen"
ACTIONS = (
    ("en", {"kind": "start", "text": START}),
    ("en", {"kind": "answer", "question_id": "q-premises", "text": ANSWER}),
    ("en", {"kind": "message", "text": OPTION_FOLLOWUP}),
    ("en", {"kind": "consider", "hypothesis_id": "opt-home-revised"}),
    ("te", {"kind": "message", "text": TASK_FOLLOWUP}),
    ("en", {"kind": "review_task", "task_id": "recheck-6"}),
    ("en", {"kind": "message", "text": RESUMED_FOLLOWUP}),
)
def mock_responses() -> list[dict[str, Any]]:
    from tests.contract.test_founder_planner import _full_roadmap

    common = {"entry_mode": "challenge_idea", "business_category": "food"}
    unknown = ["Demand, permissions, platform service, fees and payout terms not yet checked"]
    q = {**common, "stage": "discover", "reply": "First check your existing space.",
         "interaction_kind": "question",
         "question": {"id": "q-premises", "text": "Where could you safely cook?", "target_field": "premises"},
         "unknowns": unknown, "fact_updates": []}
    options = {**common, "stage": "compare", "reply": "Ask local buyers before spending.",
               "interaction_kind": "options", "options": [
                   {"id":"opt-home-preorders","title":"Home pre-orders","business_model_type":"make_sell",
                    "reason":"Check customer interest and permissions first.","target_customers":"Nearby shop workers",
                    "evidence_refs":["f-authored_utterance"],"unknowns":unknown},
                   {"id":"opt-ask-lunch","title":"Ask about workplace lunch","business_model_type":"make_sell",
                    "reason":"Find out what buyers currently buy before committing.","target_customers":"Nearby households",
                    "evidence_refs":["f-authored_utterance"],"unknowns":unknown}
               ], "unknowns":unknown,"fact_updates":[{
                   "field":"available_capital","action":"set","value":"Rs 2000",
                   "is_unknown":False,"paise_value":200000}]}
    follow = {**options, "fact_updates":[], "options":[{**options["options"][0], "id":"opt-home-revised"},{**options["options"][1], "id":"opt-lunch-revised"}]}

    def roadmap(locale: str):
        phases = _full_roadmap(locale)
        if locale == "te":
            for phase, title, guidance in zip(phases,
                ("కొనుగోలుదారులు","అవసరం","పని చేసే చోటు","పరికరాలు","సరుకు","డబ్బు","ధర","నిధులు","నియమాలు","అమ్మకం","మొదటి ప్రయత్నం","తదుపరి పని"),
                ("స్థానిక కొనుగోలుదారులను గుర్తించండి.","కొనుగోలుదారులతో మాట్లాడండి.","స్థలం గురించి అనుమతి తెలుసుకోండి.","ఉన్న పరికరాలను చూడండి.","కొనే ముందు ధర తెలుసుకోండి.","ఇంటి డబ్బు వేరు ఉంచండి.","ఖర్చు లెక్క చూసి ధర నిర్ణయించండి.","అప్పు తీసుకోకండి.","అధికారిక నియమాలు తెలుసుకోండి.","ముందు ఆసక్తి తెలుసుకోండి.","చిన్న ప్రయత్నం చేయండి.","డబ్బు ఖర్చు లేకుండా మాట్లాడండి."),
                strict=True):
                phase.update(title=title,guidance=guidance,unknowns=["అవసరం ఇంకా తెలియదు"])
        return phases

    def task(locale: str, task_id: str = "task-buyers", next_step: bool = False):
        te = locale == "te"
        return {**common,"stage":"establish","reply":"ముందు ఖర్చు లేకుండా అడగండి." if te else "Check interest before spending.",
                "interaction_kind":"task","task":{
                    "id":task_id,"title":"ఐదుగురిని భోజనం గురించి అడగండి" if te else ("Ask what the two interested buyers would need" if next_step else "Ask five nearby workers about lunch"),
                    "reason":"అవసరాన్ని తెలుసుకోండి." if te else "Interest is not a confirmed paid order.",
                    "status":"ready_to_review","requires_upfront_spend":False,"evidence_refs":["f-authored_utterance"],
                    "unknowns":["డిమాండ్ ఇంకా తెలియదు"] if te else unknown},
                "unknowns":["డిమాండ్ ఇంకా తెలియదు"] if te else unknown,"fact_updates":[],"roadmap":roadmap(locale)}
    return [q, options, follow, task("en"), task("te"), task("en", "task-review-buyers"), task("en", "task-next-buyers", True)]


def make_gateway():
    from tests.contract.test_founder_planner import _FakePlannerGateway

    class ExactMock(_FakePlannerGateway):
        async def generate_plan_turn(self, **kwargs):
            packet = kwargs["user_payload"]
            index = len(self.calls)
            if index >= len(ACTIONS) or packet["locale"] != ACTIONS[index][0] or packet["action"] != ACTIONS[index][1]:
                raise AssertionError("Unexpected mock planner action")
            if index == 5:
                assert packet["case_revision"] == 6 and packet["just_reviewed_task_id"] == "recheck-6"
            if index in (5, 6):
                confirmed = {f["field"]: f for f in packet["confirmed_founder_statements"]
                             if f["status"] == "current" and f["provenance"] == "founder_confirmed_edit"}
                assert confirmed["available_capital"]["paise_value"] == 500000
                assert confirmed["household_reserve"]["paise_value"] == 300000
                assert confirmed["cash_pool"]["value"] == "includes_household"
                assert confirmed["cash_pool"]["paise_value"] is None
                constraints = packet["founder_context_summary"]["cash_constraints"]
                assert constraints["refusal_detected_no_loan"] is True
                assert constraints["financing_requested"] is False
                assert constraints["spendable_cash_unknown"] is True
                assert constraints["available_business_cash_paise"] is None
                checks = [x for x in packet["grounding_packet"]["checked_calculations"] if x["engine_source"] == "blueprint_cash"]
                assert len(checks) == 1 and checks[0]["available_business_cash_paise"] == 200000
                assert "remaining_commitments" in checks[0]["missing_facts"]
                assert checks[0]["zero_capital_mode"] is False and checks[0]["has_cash_shortfall"] is False
            return await super().generate_plan_turn(**kwargs)

    return ExactMock(mock_responses())


def _block_external_socket_io(db_port: int = DB_PORT) -> None:
    """The fixture process may connect only to its local PG/listener."""
    connect, connect_ex, getaddrinfo, sendto = (
        socket.socket.connect, socket.socket.connect_ex, socket.getaddrinfo, socket.socket.sendto
    )

    def allowed(address):
        if isinstance(address, tuple) and (address[0] != "127.0.0.1" or address[1] != db_port):
            raise OSError("Non-fixture socket denied")

    def guarded_connect(sock, address):
        allowed(address)
        return connect(sock, address)

    def guarded_connect_ex(sock, address):
        allowed(address)
        return connect_ex(sock, address)

    def guarded_getaddrinfo(host, port, *args, **kwargs):
        if host not in ("127.0.0.1", None) or port != db_port:
            raise OSError("Non-fixture DNS denied")
        return getaddrinfo(host, port, *args, **kwargs)

    def guarded_sendto(sock, data, *args):
        if args:
            allowed(args[-1])
        return sendto(sock, data, *args)

    socket.socket.connect = guarded_connect
    socket.socket.connect_ex = guarded_connect_ex
    socket.getaddrinfo = guarded_getaddrinfo
    socket.socket.sendto = guarded_sendto
