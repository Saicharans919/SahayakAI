"""Runtime Feature Flag loader (`features.yaml` + env overrides) & slice isolation guards (A22)."""

import os
from functools import lru_cache
from pathlib import Path
from typing import Literal

import yaml
from fastapi import status
from pydantic import BaseModel, Field

from app.core.config import get_settings
from app.core.exceptions import SahayakError

SliceFlagName = Literal[
    "ENABLE_UDHAAR",
    "ENABLE_STOREFRONT",
    "ENABLE_DOC_OCR",
    "ENABLE_TEACH_BACK",
    "ENABLE_OFFLINE_SYNC",
    "ENABLE_BETA_LANGUAGES",
]


class SliceFlags(BaseModel):
    ENABLE_UDHAAR: bool = True
    ENABLE_STOREFRONT: bool = True
    ENABLE_DOC_OCR: bool = True
    ENABLE_TEACH_BACK: bool = True
    ENABLE_OFFLINE_SYNC: bool = True
    ENABLE_BETA_LANGUAGES: bool = False


class DomainFlags(BaseModel):
    food: bool = True
    tailoring: bool = True
    retail_vending: bool = True
    care_repair: bool = True
    tuition: bool = True
    crafts: bool = True
    custom: bool = True


ReleasePreset = Literal["full_os", "typed_mvp", "hackathon_focus"]

_PRESET_SLICE_DEFAULTS: dict[str, dict[str, bool]] = {
    "typed_mvp": {
        "ENABLE_UDHAAR": False,
        "ENABLE_STOREFRONT": False,
        "ENABLE_DOC_OCR": False,
        "ENABLE_TEACH_BACK": True,
        "ENABLE_OFFLINE_SYNC": False,
        "ENABLE_BETA_LANGUAGES": False,
    },
    "hackathon_focus": {
        "ENABLE_UDHAAR": False,
        "ENABLE_STOREFRONT": False,
        "ENABLE_DOC_OCR": False,
        "ENABLE_TEACH_BACK": False,
        "ENABLE_OFFLINE_SYNC": False,
        "ENABLE_BETA_LANGUAGES": False,
    },
}


class FeatureFlags(BaseModel):
    schema_version: str = "1.0.0"
    release_preset: ReleasePreset = "full_os"
    slices: SliceFlags = Field(default_factory=SliceFlags)
    domains: DomainFlags = Field(default_factory=DomainFlags)

    def is_slice_enabled(self, flag_name: str) -> bool:
        return bool(getattr(self.slices, flag_name, False))

    def is_domain_enabled(self, category: str) -> bool:
        return bool(getattr(self.domains, category, False))

    def as_flat_dict(self) -> dict[str, bool]:
        return {
            **self.slices.model_dump(),
            **{f"DOMAIN_{k.upper()}": v for k, v in self.domains.model_dump().items()},
        }


def _parse_bool_env(raw: str) -> bool:
    return raw.strip().lower() in ("1", "true", "yes", "on")


def load_feature_flags(config_path: Path | None = None) -> FeatureFlags:
    """Load `features.yaml` with optional `FEATURE_*` environment overrides."""
    path = config_path or get_settings().features_config_path
    if not path.exists():
        # Docker fallback if mounted at /features.yaml
        docker_fallback = Path("/features.yaml")
        if docker_fallback.exists():
            path = docker_fallback

    raw_data: dict = {}
    if path.exists():
        loaded = yaml.safe_load(path.read_text(encoding="utf-8"))
        if isinstance(loaded, dict):
            raw_data = loaded

    flags = FeatureFlags.model_validate(raw_data)

    # Apply release preset override (e.g., SAHAYAK_RELEASE_PRESET=typed_mvp for Blueprint v3 MVP)
    preset = os.environ.get("SAHAYAK_RELEASE_PRESET", flags.release_preset).strip().lower()
    if preset in ("full_os", "typed_mvp", "hackathon_focus"):
        preset_updates = _PRESET_SLICE_DEFAULTS.get(preset, {})
        if preset != flags.release_preset or preset_updates:
            flags = FeatureFlags(
                schema_version=flags.schema_version,
                release_preset=preset,  # type: ignore[arg-type]
                slices=flags.slices.model_copy(update=preset_updates),
                domains=flags.domains,
            )

    # Apply explicit per-flag env overrides without mutating YAML on disk
    slice_updates: dict[str, bool] = {}
    for field_name in SliceFlags.model_fields:
        for env_key in (f"FEATURE_{field_name}", field_name):
            if env_key in os.environ:
                slice_updates[field_name] = _parse_bool_env(os.environ[env_key])

    domain_updates: dict[str, bool] = {}
    for dom_name in DomainFlags.model_fields:
        env_key = f"FEATURE_DOMAIN_{dom_name.upper()}"
        if env_key in os.environ:
            domain_updates[dom_name] = _parse_bool_env(os.environ[env_key])

    if slice_updates or domain_updates:
        flags = FeatureFlags(
            schema_version=flags.schema_version,
            release_preset=flags.release_preset,
            slices=flags.slices.model_copy(update=slice_updates),
            domains=flags.domains.model_copy(update=domain_updates),
        )
    return flags


@lru_cache(maxsize=1)
def get_feature_flags() -> FeatureFlags:
    return load_feature_flags()


def clear_feature_flags_cache() -> None:
    get_feature_flags.cache_clear()


def require_feature(flag_name: SliceFlagName) -> FeatureFlags:
    """Enforce slice feature toggle, raising structured `feature_disabled` envelope (A22)."""
    flags = get_feature_flags()
    if not flags.is_slice_enabled(flag_name):
        raise SahayakError(
            code="feature_disabled",
            message_en=f"Feature '{flag_name}' is currently disabled by configuration.",
            message_te=f"'{flag_name}' ఫీచర్ ప్రస్తుతం ఆపివేయబడింది.",
            status_code=status.HTTP_403_FORBIDDEN,
            details={"feature": flag_name, "enabled": False},
        )
    return flags


def require_domain_enabled(business_category: str) -> FeatureFlags:
    """Ensure a domain pack category is enabled in features.yaml (A22)."""
    flags = get_feature_flags()
    if not flags.is_domain_enabled(business_category):
        raise SahayakError(
            code="feature_disabled",
            message_en=f"Business domain '{business_category}' is currently disabled.",
            message_te=f"'{business_category}' వ్యాపార విభాగం ప్రస్తుతం ఆపివేయబడింది.",
            status_code=status.HTTP_403_FORBIDDEN,
            details={
                "feature": f"DOMAIN_{business_category.upper()}",
                "business_category": business_category,
                "enabled": False,
            },
        )
    return flags
