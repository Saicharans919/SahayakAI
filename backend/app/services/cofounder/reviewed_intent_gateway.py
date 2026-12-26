"""Dormant async adapter for one closed V2 critique candidate.

The existing gateway contract returns normalized Python payloads, not raw JSON:
we cannot attest provider-side duplicate-key rejection or unmodified output.
No live provider is wired here. Do not activate with a real gateway until an
independently approved raw-output validation and cancellation boundary exists.
"""
import asyncio
import copy
import json
from uuid import uuid4

from app.services.cofounder.reviewed_intent_decision import (
    BUYER,
    PROCESS,
    Fact,
    Proposal,
    ProposedCheck,
    Report,
    reference,
)
from app.services.gateways.interfaces import LLMExtractionResponse, ModelGateway

SCHEMA_NAME="reviewed_critique_candidate_v1"
PROMPT_VERSION="v1"
TIMEOUT_SECONDS=2.0
PROMPT=(
    "Return only the specified closed JSON object. Three facts are founder-reported, not verified evidence. "
    "Propose exactly the complete feasible set: ask_buyer_current_alternative only when conversation is yes; "
    "observe_current_process_without_contact only when observation is yes. For each, reference the supplied "
    "friction and corresponding feasibility fact IDs. Do not invent refs, data, language, prose or actions. "
    "Do not make any claims about a sale, demand, spending, eligibility or actual business activity."
)
_SCHEMA={
    "type":"object","additionalProperties":False,"required":["version","checks"],
    "properties":{
        "version":{"type":"integer","const":1},
        "checks":{"type":"array","minItems":1,"maxItems":2,
            "items":{"type":"object","additionalProperties":False,
                "required":["route","friction_ref","feasible_ref"],
                "properties":{
                    "route":{"enum":[BUYER,PROCESS]},
                    "friction_ref":{"type":"string","pattern":"^f_[0-9a-f]{32}$"},
                    "feasible_ref":{"type":"string","pattern":"^f_[0-9a-f]{32}$"},
                }}},
    },
}


async def get_reviewed_intent_gateway() -> ModelGateway | None:
    """Route-local injection seam only. Never resolves a configured/provider gateway."""
    return None


def _translate(response, refs):
    # Normalized payload shape only. No model-provided prose, reason, evidence,
    # account/location, provider or token counts enter the public projection.
    if (type(response) is not LLMExtractionResponse or response.schema_name!=SCHEMA_NAME
            or response.prompt_version!=PROMPT_VERSION or type(response.model_version) is not str
            or not 1<=len(response.model_version)<=200):
        return None
    body=response.structured_payload
    if type(body) is not dict or set(body)!={"version","checks"} or type(body["version"]) is not int or body["version"]!=1:
        return None
    checks=body["checks"]
    if type(checks) is not list or len(checks) not in (1,2):
        return None
    proposals=[]
    for row in checks:
        if type(row) is not dict or set(row)!={"route","friction_ref","feasible_ref"}:
            return None
        route=row["route"];friction=row["friction_ref"];feasible=row["feasible_ref"]
        if (type(route) is not str or route not in (BUYER,PROCESS) or type(friction) is not str
                or type(feasible) is not str or friction not in refs or feasible not in refs):
            return None
        proposals.append(ProposedCheck(route,refs[friction],refs[feasible]))
    return Proposal(tuple(proposals))


class GatewayCandidate:
    """Only an explicitly injected gateway may be awaited. No retained tasks/retries."""
    def __init__(self, gateway: ModelGateway):
        self._gateway=gateway

    async def __call__(self, report: Report) -> Proposal | None:
        if type(report) is not Report:
            return None
        facts=(report.friction,report.conversation,report.observation)
        expected=(("friction",("founder_reported_current",)),
                  ("conversation",("yes","no","unknown")),("observation",("yes","no","unknown")))
        # Independent outbound shape check; canonical preparation owns all
        # public questions, and canonical reference owns feasible route set.
        if (not all(type(f) is Fact and f.role==role and f.value in allowed
                    and f.provenance=="founder_reported" for f,(role,allowed) in zip(facts,expected,strict=True))
                or not reference(report).checks):
            return None
        # Ref tokens are ephemeral and request-local, with no founder/account id.
        refs={"f_"+uuid4().hex:f for f in facts}
        if len(refs)!=3:
            return None
        user=json.dumps({"version":1,"facts":[{"ref":k,"role":f.role,"value":f.value}
                                             for k,f in refs.items()]},ensure_ascii=True,separators=(",",":"))
        task=asyncio.current_task()
        before=task.cancelling() if task is not None else 0
        if before:
            raise asyncio.CancelledError()
        try:
            # Inline await, rather than a detached/background task. A trusted
            # future adapter must also cooperate with cancellation; Python
            # cannot forcibly stop an arbitrary noncooperative coroutine.
            async with asyncio.timeout(TIMEOUT_SECONDS) as deadline:
                reply=await self._gateway.generate_structured(
                    schema_name=SCHEMA_NAME,system_prompt=PROMPT,user_input=user,
                    prompt_version=PROMPT_VERSION,response_schema=copy.deepcopy(_SCHEMA))
            if task is not None and task.cancelling()>before:
                raise asyncio.CancelledError()
            if deadline.expired():
                return None  # even if the injected coroutine swallowed timeout cancellation
            return _translate(reply,refs)
        except Exception as exc:
            if task is not None and task.cancelling()>before:
                raise asyncio.CancelledError() from exc
            return None
