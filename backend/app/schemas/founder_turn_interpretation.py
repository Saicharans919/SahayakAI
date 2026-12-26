"""Minimum founder-selected text for transient interpretation. No authority-bearing fields."""
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

ModelName = Annotated[str, Field(pattern=r"^gemini-[0-9]+(?:\.[0-9]+)?-(?:flash|pro)(?:-lite)?(?:-[0-9]{3})?$", max_length=60)]
Script = Literal["en", "native_te", "native_hi", "roman_te", "roman_hi", "mixed", "unknown"]
Intent = Literal["critique", "discover", "operate", "clarify"]
Prompt = Literal["oneDetail","businessLink","markWords","role","ownMeaning","place","rupees","replacement","skill","time","assets","customer","intent"]
Kind = Literal["money","place","skill","time","asset","customer","idea"]
Role = Literal["budget_cap","available_cash","cost_quote","receivable","expected_revenue","work","source","sell","delivery","skill","education","experience","available_time","required_time","deadline","tool","material","help","current_customer","potential_customer","buyer_observation","business_idea","unknown"]
State = Literal["current","negated","quoted","hypothetical","superseded","unknown"]
Digits = Annotated[str, Field(pattern=r"^(0|[1-9][0-9]{0,7})$")]


class FTClosed(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid", allow_inf_nan=False)


class FTDescriptor(FTClosed):
    provider: Literal["gemini"]
    model: ModelName
    purpose: Literal["founder_turn_interpretation_v1"]
    revision: Literal[1]

    @field_validator("revision", mode="before")
    @classmethod
    def strict_revision(cls, v):
        if type(v) is not int or v != 1:
            raise ValueError("revision required")
        return v


class FTInput(FTClosed):
    expected: FTDescriptor
    consent: Literal[True]
    clause: Annotated[str, Field(min_length=1, max_length=80)]

    @field_validator("consent", mode="before")
    @classmethod
    def strict_consent(cls, v):
        if v is not True:
            raise ValueError("explicit consent required")
        return v


class FTManual(FTClosed):
    status: Literal["manual"] = "manual"


class FTReady(FTClosed):
    status: Literal["ready"] = "ready"
    descriptor: FTDescriptor


class FTSpan(FTClosed):
    start: Annotated[int, Field(ge=0, lt=80)]
    end: Annotated[int, Field(gt=0, le=80)]


class FTPaise(FTClosed):
    paise: Digits


class FTMinutes(FTClosed):
    minutes: Digits


class FTClaim(FTClosed):
    kind: Kind
    role: Role
    status: State
    span: FTSpan
    value: FTPaise | FTMinutes | None
    replaces: FTSpan | None


class FTRawClaim(FTClaim):
    literal: Annotated[str, Field(min_length=1, max_length=80)]


class FTCandidate(FTClosed):
    script: Script
    intent: Intent
    resolution: Literal["propose_review", "clarify"]
    clarification: Prompt | None
    claims: Annotated[list[FTClaim], Field(max_length=8)]


class FTRawCandidate(FTCandidate):
    claims: Annotated[list[FTRawClaim], Field(max_length=8)]


class FTProposal(FTClosed):
    status: Literal["candidate"] = "candidate"
    candidate: FTCandidate
