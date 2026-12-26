"""Closed owner-private venture creation and named catalogue wire.

A creation receipt is a named identity only, not a selection, plan, money
allocation or permission. Existing unnamed identities remain explicitly null.
"""
from datetime import UTC, datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import AfterValidator, Field, model_validator

from app.schemas.venture_selection import VentureClosed, VentureConfirmation, VentureId
from app.services.blueprint import venture_creation_service as creation


def _generated_id(value: str) -> str:
    if not creation.valid_generated_id(UUID(value)):
        raise ValueError("generated reference required")
    return value


def _label(value: str) -> str:
    if not creation.valid_label(value):
        raise ValueError("invalid private label")
    return value


def utc_text(value: datetime) -> str:
    if not creation.utc_time(value):
        raise ValueError("UTC required")
    return value.isoformat().replace("+00:00", "Z")


def utc_value(value: str) -> datetime:
    # Preserve the exact server representation, including microseconds; no
    # coercion of offsets, local device time, or alternative date formats.
    if type(value) is not str or not value.endswith("Z"):
        raise ValueError("canonical UTC required")
    result = datetime.fromisoformat(value[:-1] + "+00:00")
    if result.utcoffset() != UTC.utcoffset(None) or utc_text(result) != value:
        raise ValueError("canonical UTC required")
    return result


def _utc(value: str) -> str:
    utc_value(value)
    return value


def _review_key(value: str) -> str:
    if creation.review_binding(value) is None:
        raise ValueError("invalid review reference")
    return value


CreationId = Annotated[VentureId, AfterValidator(_generated_id)]
CreationLabel = Annotated[str, Field(min_length=1, max_length=80), AfterValidator(_label)]
CreationUTC = Annotated[str, Field(min_length=20,max_length=27,
    pattern=r"^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]{6})?Z$",
    json_schema_extra={"format":"date-time"}), AfterValidator(_utc)]
CreationReviewKey = Annotated[str, Field(min_length=84,max_length=101,
    pattern=r"^venture-create-v1\.[1-9][0-9]{0,17}\.[0-9a-f]{64}$"), AfterValidator(_review_key)]


class VentureCreationPreviewRequest(VentureClosed):
    label: CreationLabel


class VentureCreationPreview(VentureClosed):
    creation_id: CreationId
    venture_id: CreationId
    label: CreationLabel
    expires_at: CreationUTC
    review_key: CreationReviewKey

    def domain(self) -> creation.CreationPreview:
        return creation.CreationPreview(UUID(self.creation_id), UUID(self.venture_id),
                                        self.label, utc_value(self.expires_at), self.review_key)

    @model_validator(mode="after")
    def exact_preview_shape(self):
        if not creation.valid_preview_shape(self.domain()):
            raise ValueError("preview mismatch")
        return self


class VentureCreationPreviewReady(VentureClosed):
    status: Literal["preview"]="preview"
    preview: VentureCreationPreview


class VentureCreationConfirmRequest(VentureConfirmation):
    preview: VentureCreationPreview


class VentureCreationStatusRequest(VentureClosed):
    creation_id: CreationId
    venture_id: CreationId
    review_key: CreationReviewKey

    @model_validator(mode="after")
    def distinct_references(self):
        if self.creation_id == self.venture_id:
            raise ValueError("distinct references required")
        return self


class VentureCreationReceipt(VentureClosed):
    creation_id: CreationId
    venture_id: CreationId
    label: CreationLabel
    created_at: CreationUTC

    @model_validator(mode="after")
    def distinct_references(self):
        if self.creation_id == self.venture_id:
            raise ValueError("distinct references required")
        return self


class VentureCreationRecorded(VentureClosed):
    status: Literal["recorded"]="recorded"
    receipt: VentureCreationReceipt


class VentureCreationAlreadyRecorded(VentureClosed):
    status: Literal["already_recorded"]="already_recorded"
    receipt: VentureCreationReceipt


class VentureCreationObserved(VentureClosed):
    status: Literal["observed"]="observed"
    receipt: VentureCreationReceipt


class VentureCatalogueNamedEntry(VentureClosed):
    # Existing opaque identities may not be generated v4 creation identities.
    venture_id: VentureId
    label: CreationLabel | None
    created_at: CreationUTC | None

    @model_validator(mode="after")
    def exact_presence(self):
        if (self.label is None) != (self.created_at is None):
            raise ValueError("incomplete naming record")
        return self


class VentureCatalogueNamedReady(VentureClosed):
    status: Literal["ready"]="ready"
    ventures: Annotated[list[VentureCatalogueNamedEntry], Field(max_length=100)]

    @model_validator(mode="after")
    def exact_order(self):
        ids=[entry.venture_id for entry in self.ventures]
        if ids != sorted(set(ids)):
            raise ValueError("ambiguous catalogue")
        return self
