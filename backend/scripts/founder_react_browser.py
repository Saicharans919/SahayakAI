"""Explicit private React typed proof: actual canonical ASGI, never an HTTP server.

Only the existing reviewed synthetic Hindi corpus is admitted. The browser
never receives the provider key; every model dispatch still passes Proof.
"""
from __future__ import annotations

import asyncio
import json
import os
import re
import tempfile
import time
from http.cookies import SimpleCookie
from urllib.parse import quote

from scripts.founder_browser import Browser, cash_preview
from scripts.local_synthetic_voice import VOICE_ORIGIN
from scripts.prove_synthetic_gemini import BASE, CAP, LEASE, PHONE, SCENARIO, Held, require

PUBLIC_READS = {"/v1/config/bootstrap", "/v1/auth/session"}
OWNER_READS = {"/v1/auth/me", "/v1/context/business-profile", "/v1/context/capital-firewall", "/v1/consents"}
STATUS = BASE + "/synthetic-session-status"
LEASE_PATH = BASE + "/synthetic-session"
TURN = BASE + "/turn"
CASH = "/v1/finance/scenario-estimate"
LOGIN = "/v1/auth/login"
LOGOUT = "/v1/auth/logout"
COOKIE_NAMES = {"sahayak_session", "sahayak_csrf"}
SAFE_HEADERS = {"origin", "cookie", "x-csrf-token", "x-sahayak-audience",
                "x-sahayak-synthetic-session-id", "content-type", "sec-fetch-site",
                "authorization", "x-sahayak-input-classification", "accept-language",
                "x-sahayak-cash-case-id", "x-sahayak-cash-snapshot-id",
                "x-sahayak-cash-revision", "x-sahayak-cash-as-of",
                "x-sahayak-cash-turn-id", "x-sahayak-cash-confirmed"}


def exact_value(left, right):
    """JSON shape/value identity, not Python numeric/boolean coercion."""
    if type(left) is not type(right):
        return False
    if type(left) is dict:
        return left.keys() == right.keys() and all(exact_value(left[k], right[k]) for k in left)
    if type(left) is list:
        return len(left) == len(right) and all(exact_value(a, b) for a, b in zip(left, right, strict=True))
    return left == right


def cookie_values(header):
    if not header:
        return {}
    parsed = SimpleCookie()
    parsed.load(header)
    names = [part.strip().split("=", 1)[0] for part in header.split(";")]
    require(len(names) == len(set(names)) and set(names) == set(parsed) <= COOKIE_NAMES,
            "react_cookie_shape")
    return {key: value.value for key, value in parsed.items()}


def envelope(response, *, login=False, logout=False):
    from app.services.gateways.interfaces import strict_founder_json

    require(100 <= response.status_code <= 599 and len(response.content) <= 512000,
            "react_response_size")
    content_type = response.headers.get("content-type", "")
    require(content_type.split(";")[0].strip().lower() == "application/json",
            "react_response_type")
    strict_founder_json(response.content, 512000)
    headers = {"content-type": content_type,
               "cache-control": response.headers.get("cache-control", "private, no-store")}
    cookies = []
    if login:
        for raw in response.headers.get_list("set-cookie"):
            jar = SimpleCookie()
            jar.load(raw)
            require(len(jar) == 1, "react_cookie_response")
            name, morsel = next(iter(jar.items()))
            require(name in COOKIE_NAMES and morsel.value and not morsel["domain"]
                    and morsel["path"] == "/" and morsel["samesite"].lower() == "lax"
                    and not morsel["secure"] and bool(morsel["httponly"]) == (name == "sahayak_session")
                    and re.fullmatch(r"[A-Za-z0-9_-]{20,256}", morsel.value)
                    and morsel["max-age"].isdigit() and int(morsel["max-age"]) > 0,
                    "react_cookie_response")
            cookies.append({"name": name, "value": morsel.value, "url": VOICE_ORIGIN,
                            "httpOnly": name == "sahayak_session", "secure": False,
                            "sameSite": "Lax"})
        require(len(cookies) == 2 and {c["name"] for c in cookies} == COOKIE_NAMES,
                "react_cookie_response")
    elif not logout:
        require(not response.headers.get_list("set-cookie"), "react_unexpected_cookie")
    return {"status": response.status_code, "headers": headers,
            "body": response.content.decode("utf-8"), "cookies": cookies,
            "clearCookies": logout}


class ReactBridge:
    """A single serial, exact-scope relay behind the already-authorized Proof."""

    def __init__(self, proof, admin, password, cash_fixture):
        self.proof = proof
        self.admin = admin
        self.password = password
        self.cash_fixture = cash_fixture
        self.logged = False
        self.logged_out = False
        self.cash_used = False
        self.retired = False
        self.busy = False

    def validate(self, row):
        from app.services.gateways.interfaces import strict_founder_json

        require(type(row) is dict and set(row) == {"method", "url", "headers", "body"}
                and type(row["method"]) is str and type(row["url"]) is str
                and len(row["url"]) <= 500 and row["url"].startswith(VOICE_ORIGIN + "/")
                and type(row["headers"]) is dict and type(row["body"]) is str
                and len(row["body"].encode("utf-8")) <= 16000, "react_request_shape")
        path = row["url"][len(VOICE_ORIGIN):]
        method, headers = row["method"], row["headers"]
        require(set(headers) <= SAFE_HEADERS and all(type(v) is str and len(v) <= 1000
                and not any(c in v for c in "\r\n") for v in headers.values()), "react_request_headers")
        require(not headers.get("authorization") and not headers.get("x-sahayak-input-classification")
                and headers.get("sec-fetch-site", "same-origin") in {"same-origin", "none"}
                and headers.get("origin", VOICE_ORIGIN) == VOICE_ORIGIN
                and (method == "GET" or headers.get("origin") == VOICE_ORIGIN),
                "react_origin_authority")
        body = strict_founder_json(row["body"].encode(), 16000) if row["body"] else None
        require(method in {"GET", "POST", "DELETE"}
                and (method == "POST" or body is None)
                and (body is None or headers.get("content-type", "").split(";")[0] == "application/json"),
                "react_method_body")
        cookies = cookie_values(headers.get("cookie"))
        known = {name: self.proof.client.cookies.get(name) for name in COOKIE_NAMES}
        if self.logged and not self.logged_out:
            require(cookies == known and all(known.values())
                    and headers.get("x-sahayak-audience") == "adult", "react_cookie_owner")
        else:
            require(not cookies and not headers.get("x-csrf-token"), "react_cookie_before_login")
            require(path in PUBLIC_READS or path == LOGIN, "react_auth_required")
        if method != "GET" and path != LOGIN:
            require(self.logged and not self.logged_out
                    and headers.get("x-csrf-token") == known["sahayak_csrf"], "react_csrf")
        lease = headers.get(LEASE.lower())
        case = self.proof.ref.case_id if self.proof.ref else None
        bound_status = STATUS + "?case_id=" + quote(case, safe="") if case else None
        case_path = BASE + "/cases/" + quote(case, safe="") if case else None
        cash_keys = {k for k in headers if k.startswith("x-sahayak-cash-")}
        require(path == CASH or not cash_keys, "react_cash_headers")
        if method == "GET" and path in PUBLIC_READS | OWNER_READS:
            require(not lease and not row["body"], "react_unscoped_read")
        elif method == "POST" and path == LOGIN:
            require(not self.logged and not self.logged_out and not lease
                    and headers.get("x-sahayak-audience") == "adult"
                    and exact_value(body, {"phone": PHONE, "password": self.password}), "react_login_scope")
        elif method == "POST" and path == LOGOUT:
            require(not lease and body is None and self.logged and not self.logged_out
                    and (self.proof.lease is None or self.proof.closed), "react_logout_scope")
        elif method == "GET" and path in {STATUS, bound_status, case_path}:
            if self.proof.lease is None:
                require(path == STATUS and lease is None, "react_status_scope")
            else:
                require(lease == self.proof.lease, "react_status_scope")
        elif method == "POST" and path == LEASE_PATH:
            require(not self.proof.offline and not lease and self.proof.lease is None
                    and self.proof.dispatched == 0 and exact_value(body, {
                        "scenario_id": SCENARIO, "ttl_seconds": 900, "max_attempts": CAP}),
                    "react_open_scope")
        elif method == "POST" and path == TURN:
            require(not self.proof.offline and lease == self.proof.lease and lease is not None
                    and not self.proof.closed and self.proof.dispatched < CAP
                    and type(body) is dict and set(body) == {"version", "locale", "case_ref", "action"}
                    and body["version"] == "founder-planner-ui-v1" and body["locale"] == "hi"
                    and exact_value(body["case_ref"], self.proof.ref.model_dump(mode="json") if self.proof.ref else None)
                    and type(body["action"]) is dict, "react_turn_scope")
        elif method == "DELETE" and path == LEASE_PATH:
            require(lease is not None and lease == self.proof.lease and not self.proof.closed,
                    "react_close_scope")
        elif method == "POST" and path == CASH:
            from tests.fixtures.private_planner_cash import approved_cash_body

            ref = self.proof.ref
            require(not self.proof.offline and not self.cash_used and ref is not None
                    and lease == self.proof.lease and not self.proof.closed
                    and exact_value(body, approved_cash_body()) and self.proof.last is not None
                    and {k: headers[k] for k in cash_keys} == {
                        "x-sahayak-cash-case-id": ref.case_id,
                        "x-sahayak-cash-snapshot-id": ref.snapshot_id,
                        "x-sahayak-cash-revision": str(ref.revision),
                        "x-sahayak-cash-as-of": str(ref.as_of),
                        "x-sahayak-cash-turn-id": self.proof.last.turn_id,
                        "x-sahayak-cash-confirmed": "true"}, "react_cash_scope")
        else:
            raise Held("react_path_denied")
        return method, path, headers, body

    async def handle(self, row, *, current=None):
        require(not self.busy and not self.retired, "react_relay_retired")
        self.busy = True
        try:
            method, path, headers, body = self.validate(row)
            captured = []

            def capture(m, p, response):
                if m == method and p == path:
                    captured.append(response)

            self.proof.wire_capture = capture
            if path == LOGIN:
                await self.proof.login(self.password)
                self.logged = True
            elif path == LEASE_PATH and method == "POST":
                await self.proof.open()
            elif path == TURN:
                # Before asking the human, independently revalidate the exact
                # current action. Proof.advance repeats authority check before send.
                status = await self.proof.status(len(self.proof.history))
                choices = self.proof.choices(status)
                label = next((label for label, action in choices if exact_value(body["action"], action)), None)
                require(label is not None, "react_action_not_offered")
                print("Reviewed fictional choice:", json.dumps(label, ensure_ascii=False), flush=True)
                started = time.monotonic()
                approved = await asyncio.to_thread(input, "Type SEND to authorize this one Gemini request: ")
                require(approved == "SEND" and time.monotonic() - started < 15
                        and current is not None and await current(), "react_operator_or_view_retired")
                await self.proof.advance(body["action"])
            elif path == LEASE_PATH and method == "DELETE":
                await self.proof.close()
            elif path == CASH:
                self.cash_used = True
                started = time.monotonic()
                approved = await asyncio.to_thread(input, "Type PREVIEW for the reviewed unsaved cash calculation: ")
                require(approved == "PREVIEW" and time.monotonic() - started < 15
                        and current is not None and await current(), "react_cash_declined")
                await cash_preview(self.proof, self.admin, self.cash_fixture, wire=captured.append)
            else:
                allowed = {k: v for k, v in headers.items() if k in {
                    LEASE.lower(), "x-csrf-token", "accept-language", "cookie"}}
                response = await self.proof.client.request(method, path, headers=allowed)
                if path.startswith(BASE):
                    require(response.headers.get("cache-control") == "private, no-store", "react_planner_cache")
                captured.append(response)
                if path == LOGOUT:
                    require(response.status_code == 200 and response.json().get("logged_out") is True
                            and all(not self.proof.client.cookies.get(name) for name in COOKIE_NAMES),
                            "react_logout_unconfirmed")
                    self.logged_out = True
            require(len(captured) == 1, "react_missing_canonical_wire")
            return envelope(captured[0], login=path == LOGIN, logout=path == LOGOUT)
        except BaseException:
            self.retired = True
            raise
        finally:
            self.proof.wire_capture = None
            self.busy = False


class ReactBrowser(Browser):
    react_session = True

    def install_mock_fixtures(self, app, db, voice):
        # Deliberately no mock-injected status or provider attestation. Actual
        # offline React must hydrate real ASGI then refuse the live lease.
        from tests.fixtures.planner_joined_ci import _block_external_socket_io

        require(db.offline and voice is None and not os.environ.get("GEMINI_API_KEY"), "react_offline_config")
        _block_external_socket_io(int(db.mapping.split(":")[-1]))

    async def run_react(self, proof, admin, password):
        with tempfile.TemporaryDirectory(prefix="sahayak-react-build-") as build_dir:
            await self._run_react(proof, admin, password, build_dir)

    async def _run_react(self, proof, admin, password, build_dir):
        require(proof.offline == bool(self.check), "react_mode_mismatch")
        child = await asyncio.create_subprocess_exec(
            self.node, str(self.root / "frontend/scripts/founder-react-bridge.cjs"),
            "check" if proof.offline else "actual",
            cwd=self.root / "frontend", env=self.env,
            stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE,
            stderr=None if proof.offline else asyncio.subprocess.DEVNULL, limit=800000,
        )
        exchange = ReactBridge(proof, admin, password, self.cash)
        self.report.update(profile="private_actual_react_asgi", ui_admitted_turns=0,
                           offline_live_gate_held=False, logout_verified=False)
        last_id = 0
        try:
            init = {"password": password, "record": str(self.record) if self.record else None, "dist": build_dir}
            child.stdin.write((json.dumps(init) + "\n").encode())
            await child.stdin.drain()
            while True:
                line = await asyncio.wait_for(child.stdout.readline(), timeout=180 if proof.offline else 930)
                require(line and len(line) <= 800000, "react_pipe_closed")
                row = json.loads(line)
                require(type(row) is dict and type(row.get("id")) is int and row["id"] == last_id + 1,
                        "react_pipe_sequence")
                last_id = row["id"]
                kind = row.get("kind")
                if kind == "request":
                    require(set(row) == {"id", "kind", "request"}, "react_pipe_shape")
                    async def current(probe_id=last_id):
                        child.stdin.write((json.dumps({"id": probe_id, "probe": True}) + "\n").encode())
                        await child.stdin.drain()
                        answer = await asyncio.wait_for(child.stdout.readline(), timeout=3)
                        return json.loads(answer) == {"id": probe_id, "ready": True}

                    if row["request"].get("url") == VOICE_ORIGIN + TURN:
                        require(self.report["ui_admitted_turns"] == len(proof.history), "react_previous_ui_not_admitted")
                    reply = await exchange.handle(row["request"], current=current)
                    self.report["logout_verified"] = exchange.logged_out
                    if proof.history and len(self.report["turns"]) < len(proof.history):
                        self.report["turns"].append(dict(proof.projection))
                elif kind == "witness":
                    require(set(row) == {"id", "kind", "turns", "held", "screen"}
                            and type(row["turns"]) is int and type(row["held"]) is bool
                            and (row["screen"] is None or re.fullmatch(r"react-[a-z0-9-]+\.png", row["screen"])),
                            "react_ui_witness")
                    if row["held"]:
                        require(proof.offline and row["turns"] == 0 and exchange.logged and proof.lease is None,
                                "react_offline_witness")
                        self.report["offline_live_gate_held"] = True
                    else:
                        require(not proof.offline and row["turns"] == len(proof.history)
                                and row["turns"] == self.report["ui_admitted_turns"] + 1,
                                "react_ui_turn_witness")
                        self.report["ui_admitted_turns"] = row["turns"]
                    if row["screen"]:
                        self.report["screens"].append(row["screen"])
                    reply = {"ok": True}
                elif kind == "done":
                    require(set(row) == {"id", "kind"} and exchange.logged_out,
                            "react_exit_not_verified")
                    child.stdin.write((json.dumps({"id": last_id, "ok": True}) + "\n").encode())
                    await child.stdin.drain()
                    require(await asyncio.wait_for(child.wait(), timeout=15) == 0, "react_browser_failed")
                    break
                else:
                    raise Held("react_pipe_kind")
                child.stdin.write((json.dumps({"id": last_id, "reply": reply}, ensure_ascii=False,
                                              allow_nan=False) + "\n").encode("utf-8"))
                await child.stdin.drain()
        finally:
            if child.returncode is None:
                child.terminate()
                try:
                    await asyncio.wait_for(child.wait(), timeout=5)
                except TimeoutError:
                    child.kill()
                    await child.wait()
