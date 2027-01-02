"""Closed request admission policy for a private ordinary-owner browser relay.

No server, keys, provider client or filesystem access. A trusted parent owns
canonical readback, terminal approval, the single serial pipe, and the backend.
This module does not constitute a live/browser proof.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any

from scripts.prove_cloud_kitchen_owner import (
    ANSWER, BASE, CAP, OPENING, OPTIONS, PLAN, RESUMED, TASK, TOKEN, UUID,
    Held, require,
)

ORIGIN = "http://127.0.0.1:48123"
PHONE = "0000000001"
TURN = BASE + "/turn"
LOGIN = "/v1/auth/login"
LOGOUT = "/v1/auth/logout"
CONSENT = "/v1/consents"
PUBLIC_READS = {"/v1/config/bootstrap", "/v1/auth/session"}
OWNER_READS = {"/v1/auth/me", "/v1/context/business-profile",
               "/v1/context/capital-firewall", CONSENT, BASE + "/status",
               BASE + "/saved-cases", "/v1/venture-cases", "/v1/context/business-profile/reviewed-basis",
               "/v1/ops/orders","/v1/ops/inventory","/v1/ops/udhaar","/v1/finance/scenarios"}
SAFE_HEADERS = {"origin", "cookie", "x-csrf-token", "x-sahayak-audience",
                "content-type", "sec-fetch-site", "accept-language",
                "authorization", "x-sahayak-input-classification"}


def exact(left, right):
    if type(left) is not type(right):
        return False
    if type(left) is dict:
        return left.keys() == right.keys() and all(exact(left[k], right[k]) for k in left)
    if type(left) is list:
        return len(left) == len(right) and all(exact(a, b) for a, b in zip(left, right, strict=True))
    return left == right


def csrf_cookies(header):
    from http.cookies import SimpleCookie
    if not header:
        return {}
    jar = SimpleCookie()
    jar.load(header)
    names = [x.strip().split("=", 1)[0] for x in header.split(";")]
    require(len(names) == len(set(names)) and set(names) == set(jar) <= {"sahayak_session","sahayak_csrf"},
            "owner_pipe_cookie_shape")
    return {k: v.value for k, v in jar.items()}


@dataclass
class RelayState:
    password: str
    cookies: dict[str,str] = field(default_factory=dict)
    ref: dict | None = None
    latest: dict | None = None
    venture: str | None = None
    saved_rev: int = 0
    sent: int = 0
    witness: int = 0
    granted: bool = False
    edited: bool = False
    resumed: bool = False
    transitioned: bool = False
    retired: bool = False
    pending: tuple[str, str, dict | None] | None = None
    operation_ids: set[str] = field(default_factory=set)
    approved_drafts: tuple[str,...] = ()
    preferences: int = 0
    pending_witness_nonce: str | None = None
    pending_turn_id: str | None = None
    canonical_owner: str | None = None
    relogged: bool = False
    initial_case_id: str | None = None
    saved_planner_revision: int | None = None

    def validate(self, row: dict, body: Any):
        """Returns a closed semantic gate; caller must separately approve/execute/readback."""
        require(not self.retired and self.pending is None, "owner_pipe_busy_or_retired")
        require(type(row) is dict and set(row) == {"method", "url", "headers", "body"}, "owner_pipe_shape")
        method,url,headers=row["method"],row["url"],row["headers"]
        require(type(url) is str and url.startswith(ORIGIN+"/") and len(url)<500 and
                not any(k in url for k in ("?", "%", "#", "\\")) and type(headers) is dict
                and set(headers) <= SAFE_HEADERS and all(type(v) is str and len(v)<=1000 and
                    not any(ch in v for ch in "\r\n") for v in headers.values()), "owner_pipe_origin")
        path=url[len(ORIGIN):]
        require(method in {"GET","POST","PATCH"} and not headers.get("authorization")
                and not headers.get("x-sahayak-input-classification")
                and headers.get("sec-fetch-site","same-origin") in {"same-origin","none"}
                and headers.get("origin",ORIGIN)==ORIGIN and
                (method=="GET" or headers.get("origin")==ORIGIN), "owner_pipe_authority")
        require(type(row["body"]) is str and len(row["body"].encode())<=16000 and
                (body is None if method=="GET" else body is not None or path==LOGOUT)
                and (body is None or headers.get("content-type","").split(";")[0]=="application/json"),
                "owner_pipe_body")
        from app.services.gateways.interfaces import strict_founder_json
        actual_body=strict_founder_json(row["body"].encode(),16000) if row["body"] else None
        require(exact(actual_body,body),"owner_pipe_body_mismatch")
        require(csrf_cookies(headers.get("cookie"))==self.cookies, "owner_pipe_cookie_identity")
        if not self.cookies:
            require(path in PUBLIC_READS or path==LOGIN,"owner_pipe_login_required")
        else:
            require(set(self.cookies)=={"sahayak_session","sahayak_csrf"} and
                    headers.get("x-sahayak-audience")=="adult","owner_pipe_adult")
        if method in {"POST","PATCH"} and path!=LOGIN:
            require(self.cookies and headers.get("x-csrf-token")==self.cookies["sahayak_csrf"],"owner_pipe_csrf")

        case=BASE+"/cases/"+self.ref["case_id"] if self.ref else None
        if method=="GET":
            require(body is None and (path in PUBLIC_READS or (self.cookies and
                    (path in OWNER_READS or path==case or self.venture and path in {"/v1/venture-cases/"+self.venture+s for s in ("","/quotes","/reviewed-plan","/order-workspace")}))),
                    "owner_pipe_read_denied")
            return "read",path
        if method=="PATCH":
            require(path=="/v1/auth/preferences" and self.preferences<3 and
                    exact(body,{"preferred_language":("te-IN","hi-IN","en-IN")[self.preferences]}),
                    "owner_pipe_preference")
            return "preference",path
        if path==LOGIN:
            require(not self.cookies and exact(body,{"phone":PHONE,"password":self.password})
                    and headers.get("x-sahayak-audience")=="adult" and (self.sent==0 or self.saved_rev==1),
                    "owner_pipe_login_scope")
            return "login",path
        if path==LOGOUT:
            require(body is None and (self.saved_rev==1 or self.transitioned),"owner_pipe_logout_scope")
            return "logout",path
        if path==CONSENT:
            expected={"purpose":"founder_planner_egress","policy_version":"2025-11-13",
                      "action":"withdraw" if self.granted else "grant"}
            require(exact(body,expected) and (not self.granted or self.transitioned),"owner_pipe_consent")
            return expected["action"],path
        if path==TURN:
            require(self.granted and self.sent<CAP and self.witness==self.sent and
                    type(body) is dict and set(body)=={"version","locale","case_ref","action"}
                    and body["version"]=="founder-planner-ui-v1" and exact(body["case_ref"],self.ref)
                    and type(body["action"]) is dict,"owner_pipe_turn")
            a=body["action"]
            loc="te" if self.sent==4 else "en"
            require(body["locale"]==loc,"owner_pipe_locale")
            inter=self.latest["interaction"] if self.latest else None
            if self.sent==0: allowed=[{"kind":"start","text":OPENING}]
            elif self.sent==1:
                allowed=([{"kind":"answer","question_id":inter["id"],"text":ANSWER}]
                         if inter["kind"]=="question" else [{"kind":"message","text":ANSWER}])
            elif self.sent==2: allowed=[{"kind":"message","text":OPTIONS}]
            elif self.sent==3:
                require(inter["kind"]=="options","owner_pipe_no_options")
                allowed=[{"kind":"consider","hypothesis_id":o["id"]} for o in inter["options"]]
            elif self.sent==4:
                require(inter["kind"]=="task","owner_pipe_no_task")
                allowed=[{"kind":"message","text":TASK}]
            elif self.sent==5:
                require(self.edited and inter["kind"]=="task","owner_pipe_review_required")
                allowed=[{"kind":"review_task","task_id":inter["task"]["id"]}]
            else:
                require(self.resumed and self.saved_rev==1,"owner_pipe_resume_required")
                allowed=[{"kind":"message","text":RESUMED}]
            require(any(exact(a,k) for k in allowed),"owner_pipe_fixed_corpus")
            return "turn",path
        if case and path==case+"/edit":
            # Only explicit reviewed source drafts, no arbitrary field edits.
            require(self.sent==5 and self.witness==5 and not self.edited and self.approved_drafts
                    and type(body) is dict and set(body)=={"expected_revision","expected_snapshot_id",
                    "expected_as_of","locale","confirm_draft_ids","withdraw_chosen_plan","clear_dated_cash","updates"}
                    and exact(body["confirm_draft_ids"],list(self.approved_drafts))
                    and exact(body["updates"],[]) and body["withdraw_chosen_plan"] is False
                    and body["clear_dated_cash"] is False and body["locale"]=="te" and self.cas(body),
                    "owner_pipe_reviewed_drafts")
            return "edit",path
        if case and path==case+"/review-save":
            require(self.sent in {6,7} and self.witness==self.sent and self.edited
                    and self.latest["interaction"]["kind"]=="task"
                    and self.latest["interaction"]["task"]["status"]=="ready_to_review" and self.cas(body),
                    "owner_pipe_save_stage")
            common={"expected_revision","expected_snapshot_id","expected_as_of","founder_confirmed","plan_label","operation_id"}
            require(set(body)==(common if self.saved_rev==0 else common|{"link_existing_venture_id","expected_venture_case_revision"})
                    and body["founder_confirmed"] is True and body["plan_label"]==PLAN and self.valid_operation(body)
                    and (self.saved_rev==0 and self.sent==6 or
                         self.saved_rev==1 and self.sent==7 and self.resumed and body["link_existing_venture_id"]==self.venture
                         and exact(body["expected_venture_case_revision"],1)),"owner_pipe_save_scope")
            return "save",path
        if self.venture and path==BASE+"/ventures/"+self.venture+"/resume":
            require(self.saved_rev==1 and not self.resumed and self.relogged and self.cookies and exact(body,{
                "locale":"en","expected_venture_case_revision":1}),"owner_pipe_resume_scope")
            return "resume",path
        if self.venture and path==BASE+"/ventures/"+self.venture+"/transition-to-management":
            require(self.saved_rev==2 and self.resumed and not self.transitioned and self.valid_operation(body)
                    and exact(body,{"expected_venture_case_revision":2,"founder_confirmed":True,
                                    "operation_id":body["operation_id"],"locale":"en"}),
                    "owner_pipe_management_scope")
            return "transition",path
        raise Held("owner_pipe_write_denied")

    def cas(self, body):
        return type(body) is dict and self.ref and all(exact(body.get("expected_"+k),self.ref[k])
                    for k in ("revision","snapshot_id","as_of"))

    def valid_operation(self, body):
        op=body.get("operation_id") if type(body) is dict else None
        return type(op) is str and TOKEN.fullmatch(op) and op not in self.operation_ids

    def begin(self, row, body, *, terminal_approved, current_view):
        """Reserve exactly one pipe request. Retire on any invalid mutation."""
        require(not self.retired,"owner_pipe_retired")
        try:
            kind,path=self.validate(row,body)
            if kind not in {"read","login","logout","preference"}:
                require(terminal_approved is True and current_view is True and
                        self.witness==self.sent, "owner_pipe_approval")
            self.pending=(kind,path,body)
            if kind=="turn": self.sent+=1
            return kind,path
        except Exception:
            self.retired=True
            raise

    def accepted(self, result, *, detail=None, owner=None, cookies=None, nonce=None):
        """Advance from actual canonical ASGI response and independent detail readback.
        Caller verifies HTTP success, no-store, response JSON type, database owner,
        real telemetry/counters and zero money writes before invoking. Never fabricate.
        """
        require(self.pending is not None and not self.retired,"owner_pipe_no_pending")
        kind,_,body=self.pending
        try:
            if kind=="login":
                require(type(owner) is str and UUID.fullmatch(owner) and result.get("founder_id")==owner
                        and (self.canonical_owner is None or self.canonical_owner==owner)
                        and type(cookies) is dict and set(cookies)=={"sahayak_session","sahayak_csrf"}
                        and all(type(v) is str and re.fullmatch(r"[A-Za-z0-9_-]{20,256}",v) for v in cookies.values()),
                        "owner_pipe_login_readback")
                self.canonical_owner=owner; self.cookies=dict(cookies)
                if self.saved_rev==1: self.relogged=True
            elif kind=="logout":
                require(cookies=={},"owner_pipe_logout_readback")
                self.cookies.clear()
                self.ref=None
                self.latest=None
            elif kind=="grant":
                require(result.get("status")=="granted","owner_pipe_grant_readback")
                self.granted=True
            elif kind=="withdraw":
                require(result.get("status")=="withdrawn","owner_pipe_withdraw_readback")
                self.granted=False
            elif kind=="preference":
                self.preferences+=1
            elif kind=="turn":
                self.admit_turn(result,detail,nonce)
            elif kind=="edit":
                self.admit_detail(result, same_case=True)
                from scripts.prove_cloud_kitchen_owner import require_blueprint_cash
                require_blueprint_cash(result)
                self.edited=True
            elif kind=="save":
                v=result.get("venture_id"); rev=result.get("venture_case_revision")
                require(type(v) is str and UUID.fullmatch(v) and result.get("saved") is True
                        and exact(rev,self.saved_rev+1) and (self.venture is None or self.venture==v)
                        and result.get("downstream_handoff",{}).get("committed_money_or_order") is False
                        and result.get("downstream_handoff",{}).get("requires_separate_approval") is True,
                        "owner_pipe_save_readback")
                if self.saved_rev==0:
                    self.initial_case_id=self.ref["case_id"]; self.saved_planner_revision=self.ref["revision"]
                self.venture=v; self.saved_rev=rev; self.operation_ids.add(body["operation_id"])
            elif kind=="resume":
                require(result.get("venture_id")==self.venture and exact(result.get("venture_case_revision"),1)
                        and result.get("financial_records_created")==0 and
                        result.get("case_detail",{}).get("persisted_venture_id")==self.venture
                        and result.get("case_detail",{}).get("telemetry")==[],"owner_pipe_resume_readback")
                self.admit_detail(result["case_detail"],same_case=False)
                require(self.ref["case_id"].startswith("plan-resumed-") and self.ref["case_id"]!=self.initial_case_id
                        and self.ref["revision"]>self.saved_planner_revision,"owner_pipe_resume_case")
                from scripts.prove_cloud_kitchen_owner import require_blueprint_cash
                require_blueprint_cash(result["case_detail"])
                self.resumed=True
            elif kind=="transition":
                require(result.get("venture_id")==self.venture and exact(result.get("venture_case_revision"),2)
                        and result.get("transitioned") is True and exact(result.get("financial_records_created"),0)
                        and result.get("committed_money_or_order") is False,"owner_pipe_transition_readback")
                self.transitioned=True; self.operation_ids.add(body["operation_id"])
            self.pending=None
        except Exception:
            self.retired=True
            raise

    def admit_detail(self, detail, *, same_case):
        ref=detail.get("case_ref")
        require(type(ref) is dict and type(ref.get("case_id")) is str and TOKEN.fullmatch(ref["case_id"])
                and type(ref.get("revision")) is int and ref["revision"]>0 and
                type(ref.get("snapshot_id")) is str and type(ref.get("as_of")) is str,
                "owner_pipe_ref")
        if self.ref:
            require((ref["case_id"]==self.ref["case_id"])==same_case and ref["revision"]>self.ref["revision"],
                    "owner_pipe_ref_cas")
        self.ref=ref
        self.latest=detail["latest_turn"]

    def admit_turn(self, turn, detail, nonce):
        require(type(nonce) is str and re.fullmatch(r"[a-f0-9]{32}",nonce) and
                type(detail) is dict and detail.get("latest_turn",{}).get("turn_id")==turn.get("turn_id")
                and exact(turn.get("case_ref"),detail.get("case_ref")) and type(turn.get("turn_id")) is str and
                TOKEN.fullmatch(turn["turn_id"]) and turn.get("version")=="founder-planner-ui-v1"
                and turn.get("interaction",{}).get("kind") in {"question","options","task"},
                "owner_pipe_turn_readback")
        self.admit_detail(detail,same_case=True)
        if self.edited:
            from scripts.prove_cloud_kitchen_owner import require_blueprint_cash
            require_blueprint_cash(detail)
        self.pending_witness_nonce=nonce
        self.pending_turn_id=turn["turn_id"]

    def admit_witness(self, *, nonce, turn_id, current_view, same_rendered_turn, terminal_reviewed):
        """Require single-use exact current DOM witness before next model request."""
        require(not self.retired and self.pending is None and self.pending_witness_nonce is not None
                and nonce==self.pending_witness_nonce and turn_id==self.pending_turn_id
                and current_view is True and same_rendered_turn is True and terminal_reviewed is True
                and self.witness+1==self.sent,"owner_pipe_witness")
        self.witness+=1
        self.pending_witness_nonce=None
        self.pending_turn_id=None

    def reject(self):
        self.retired=True

    def authorize_drafts(self, details, ids):
        """Only review actual canonical proposals carrying the fixed three facts.
        If UI cannot confirm all in one reviewed edit, hold. Never inject edits.
        """
        require(self.sent==self.witness==5 and not self.edited and type(ids) is list
                and len(ids)==3 and len(set(ids))==3,"owner_pipe_drafts")
        require(exact(details.get("case_ref"),self.ref),"owner_pipe_draft_revision")
        proposed={x["draft_id"]:x for x in details["proposed_fact_extractions"]
                  if x["status"]=="unconfirmed_model_suggestion"}
        require(all(i in proposed and TOKEN.fullmatch(i) for i in ids),"owner_pipe_draft_ids")
        facts={proposed[i]["field"]:proposed[i] for i in ids}
        require(set(facts)=={"available_capital","household_reserve","cash_pool"} and
                exact(facts["available_capital"].get("paise_value"),500000) and
                exact(facts["household_reserve"].get("paise_value"),300000) and
                facts["cash_pool"].get("value")=="includes_household","owner_pipe_draft_values")
        self.approved_drafts=tuple(ids)
