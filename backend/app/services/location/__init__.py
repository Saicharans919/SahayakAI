"""PIN-code extraction and verified local office routing."""

from app.services.location.pincode_router import (
    CURATED_PINCODES,
    PRIMARY_PINCODES,
    extract_pincode,
    resolve_pincode_offices,
)

__all__ = [
    "CURATED_PINCODES",
    "PRIMARY_PINCODES",
    "extract_pincode",
    "resolve_pincode_offices",
]
