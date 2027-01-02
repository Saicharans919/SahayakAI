"""Private serial relay protocol; no executable entry and no external network.

Only a reviewed parent may instantiate this, after private TTY, staged clean
checkout, disposable DB, hidden-key and quota gates. The supplied transport
must be actual ASGITransport; no HTTP listeners or arbitrary destination.
The companion browser child remains an independent integration prerequisite.
"""
from __future__ import annotations

import asyncio
import secrets
import sys
import time
from typing import Callable, Awaitable, Any

from scripts.prove_cloud_kitchen_owner import Held, require
from scripts.private_normal_owner_relay_policy import RelayState

MAX_MESSAGE=800000
MAX_REQUESTS=500
MAX_APPROVAL_SECONDS=30

class SerialRelay:
    def __init__(self,state: RelayState, canonical: Callable[...,Awaitable[dict]],
                 pipe_read:Callable[...,Awaitable[dict]], pipe_write:Callable[...,Awaitable[None]],
                 terminal_approve:Callable[...,Awaitable[bool]], verify_witness:Callable[...,Awaitable[bool]], close_private:Callable[...,Awaitable[bool]], *, mode):
        require(mode in {"actual","mock","provider-off"},"owner_pipe_mode")
        self.mode=mode
        self.state=state
        self.canonical=canonical
        self.read=pipe_read
        self.write=pipe_write
        self.approve=terminal_approve
        self.verify_witness=verify_witness
        self.close_private=close_private
        self.last_id=0
        self.request_histogram={}
        self.busy=False
        self.completed=False

    async def _probe(self, ident):
        nonce=secrets.token_hex(16)
        await self.write({"id":ident,"probe":True,"nonce":nonce})
        result=await asyncio.wait_for(self.read(),timeout=3)
        require(type(result) is dict and result=={"id":ident,"nonce":nonce,"ready":True},
                "owner_pipe_view_probe")
        return True

    async def _terminal(self,kind,body,ident):
        require(self.mode!="provider-off","owner_pipe_egress_off")
        if self.mode=="actual":
            require(sys.stdin.isatty() and sys.stdout.isatty() and sys.stderr.isatty(),
                    "interactive_tty_required")
        start=time.monotonic()
        approved=await self.approve(kind,body)
        require(approved is True and time.monotonic()-start<MAX_APPROVAL_SECONDS,
                "owner_pipe_terminal_hold")
        return await self._probe(ident)

    async def handle(self,row):
        """Single serial request; poisoned on any fault, including stale view."""
        require(not self.busy and not self.state.retired and not self.completed,"owner_pipe_closed")
        self.busy=True
        try:
            require(type(row) is dict and type(row.get("id")) is int
                    and row["id"]==self.last_id+1,
                    "owner_pipe_sequence_gap")
            require(row["id"]<=MAX_REQUESTS,"owner_pipe_request_cap")
            ident=row["id"];self.last_id=ident
            kind=row.get("kind")
            if kind=="request":
                require(set(row)=={"id","kind","request"},"owner_pipe_envelope")
                from app.services.gateways.interfaces import strict_founder_json
                request=row["request"]
                require(type(request) is dict and type(request.get("body")) is str
                        and len(request["body"].encode())<=16000,"owner_pipe_request_body")
                body=strict_founder_json(request["body"].encode(),16000) if request["body"] else None
                gate,path=self.state.validate(request,body)
                tail=path.rsplit("/",1)[-1]
                category=tail if tail in {"bootstrap","session","login","logout","me","status","turn","edit","review-save","resume","transition-to-management","preferences","consents","saved-cases","business-profile","capital-firewall","inventory","orders","udhaar","scenarios","reviewed-basis","quotes","reviewed-plan","order-workspace","venture-cases"} else "bound-read"
                key=request["method"]+":"+category
                self.request_histogram[key]=self.request_histogram.get(key,0)+1
                approved=gate in {"read","login","logout","preference"} or await self._terminal(gate,body,ident)
                self.state.begin(request,body,terminal_approved=approved,current_view=approved)
                # The reviewed canonical callback must independently assert exact
                # owner/session, HTTP and no-store, provider mode/attestation,
                # current canonical detail, and zero-money database invariants.
                actual=await self.canonical(request,body,gate,path)
                require(type(actual) is dict and actual.get("strict_verified") is True
                        and type(actual.get("result")) in ({dict,list} if gate=="read" else {dict}) and type(actual.get("wire")) is dict,
                        "owner_pipe_canonical_hold")
                nonce=secrets.token_hex(16) if gate=="turn" else None
                self.state.accepted(actual["result"],detail=actual.get("detail"),
                                    owner=actual.get("owner"),cookies=actual.get("cookies"),nonce=nonce)
                await self.write({"id":ident,"reply":actual["wire"],"witness_nonce":nonce})
            elif kind=="witness":
                require(set(row)=={"id","kind","nonce","turn_id","screen"} and
                        type(row["screen"]) is str and row["screen"] in {"question","options","task"},
                        "owner_pipe_witness_envelope")
                # Independently compare exact current view with admitted canonical
                # reply. The trusted child does not get to set the review bit.
                verified=await self.verify_witness(row,self.state.latest)
                require(verified is True,"owner_pipe_dom_mismatch")
                approval=await self._terminal("witness",{"screen":row["screen"]},ident)
                self.state.admit_witness(nonce=row["nonce"],turn_id=row["turn_id"],current_view=approval,
                                         same_rendered_turn=verified,terminal_reviewed=approval)
                await self.write({"id":ident,"ok":True})
            elif kind=="offline-held":
                require(self.mode=="provider-off" and set(row)=={"id","kind"} and self.state.sent==self.state.witness==0
                        and not self.state.venture and not self.state.transitioned,"owner_pipe_offline_hold")
                require(await self.close_private(),"owner_pipe_closure")
                self.completed=True
                await self.write({"id":ident,"ok":True})
            elif kind=="management-witness":
                require(set(row)=={"id","kind","venture_id","revision"} and
                        self.state.transitioned and self.state.saved_rev==2 and row["venture_id"]==self.state.venture
                        and type(row["revision"]) is int and row["revision"]==2
                        and self.state.sent==self.state.witness==7,"owner_pipe_management_witness")
                require(await self.verify_witness(row,{"venture_id":self.state.venture,"revision":2}),"owner_pipe_management_dom")
                require(await self._terminal("management-witness",{"revision":2},ident),"owner_pipe_management_review")
                require(await self.close_private(),"owner_pipe_closure")
                self.state.cookies.clear();self.state.granted=False
                await self.write({"id":ident,"ok":True,"clearCookies":True})
            elif kind=="done":
                require(set(row)=={"id","kind"} and self.state.sent==self.state.witness==7
                        and self.state.saved_rev==2 and self.state.transitioned and
                        not self.state.cookies and not self.state.granted,"owner_pipe_incomplete")
                self.completed=True
                await self.write({"id":ident,"ok":True})
            else:
                raise Held("owner_pipe_kind")
        except BaseException:
            self.state.reject()
            raise
        finally:
            self.busy=False
