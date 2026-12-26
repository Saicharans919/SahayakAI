"""Closed public visit/catalogue contract. No names, money, owner IDs or action grants."""
from typing import Annotated, Literal

from pydantic import AfterValidator, AwareDatetime, BaseModel, ConfigDict, Field, field_validator

_UUID_PATTERN = r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$"


def _nonzero(value: str) -> str:
    if value == "00000000-0000-0000-0000-000000000000":
        raise ValueError("opaque reference required")
    return value


VentureId = Annotated[str, Field(min_length=36,max_length=36,pattern=_UUID_PATTERN), AfterValidator(_nonzero)]


class VentureClosed(BaseModel):
    model_config = ConfigDict(strict=True,extra="forbid")


class VentureScope(VentureClosed):
    venture_id: VentureId
    selection_id: VentureId
    version: Literal[1,2]

    @field_validator("version",mode="before")
    @classmethod
    def strict_version(cls,v):
        if type(v) is not int or v not in (1,2):
            raise ValueError("invalid selection revision")
        return v


class VentureReceipt(VentureClosed):
    scope: VentureScope
    state: Literal["active","revoked"]
    issued_at: AwareDatetime
    expires_at: AwareDatetime


class VentureConfirmation(VentureClosed):
    confirmed: Literal[True]

    @field_validator("confirmed",mode="before")
    @classmethod
    def explicit_confirmation(cls,v):
        if v is not True:
            raise ValueError("confirmation required")
        return v


class VentureIssueRequest(VentureConfirmation):
    venture_id: VentureId


class VentureReadRequest(VentureClosed):
    scope: VentureScope


class VentureRevokeRequest(VentureConfirmation):
    # Not a second venture-id field: revoke is bound to the entire exact visit.
    scope: VentureScope


class VentureHeld(VentureClosed):
    status: Literal["held"]="held"


class VentureUnknown(VentureClosed):
    status: Literal["unknown_completion"]="unknown_completion"


class VentureCatalogueReady(VentureClosed):
    status: Literal["ready"]="ready"
    venture_ids: Annotated[list[VentureId],Field(max_length=100)]


class VentureRecorded(VentureClosed):
    status: Literal["recorded"]="recorded"
    receipt: VentureReceipt


class VentureObserved(VentureClosed):
    status: Literal["observed"]="observed"
    receipt: VentureReceipt
