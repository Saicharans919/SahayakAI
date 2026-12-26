"""Startup-validated DomainPack registry loading `domain_packs/*.json`."""

import json
from functools import lru_cache
from pathlib import Path

from app.core.config import get_settings
from app.services.domain_registry.models import DomainPack

REQUIRED_CATEGORIES: tuple[str, ...] = (
    "food",
    "tailoring",
    "retail_vending",
    "care_repair",
    "tuition",
    "crafts",
    "custom",
)


def _resolve_packs_dir(packs_dir: Path | None = None) -> Path:
    candidate = packs_dir or get_settings().domain_packs_dir
    if candidate.exists():
        return candidate
    docker_fallback = Path("/domain_packs")
    if docker_fallback.exists():
        return docker_fallback
    raise FileNotFoundError(f"Domain packs directory not found at {candidate} or /domain_packs")


def load_all_domain_packs(
    *,
    packs_dir: Path | None = None,
    validate_policy_refs: bool = True,
) -> dict[str, DomainPack]:
    """Load and validate all DomainPack JSON files and cross-check policy references."""
    target_dir = _resolve_packs_dir(packs_dir)
    packs: dict[str, DomainPack] = {}
    for file_path in sorted(target_dir.glob("*.json")):
        raw = json.loads(file_path.read_text(encoding="utf-8"))
        pack = DomainPack.model_validate(raw)
        if pack.business_category != file_path.stem:
            raise ValueError(
                f"Domain pack {file_path.name} has mismatched business_category "
                f"'{pack.business_category}'."
            )
        if pack.business_category != "food" and (
            pack.requires_fssai or "FSSAI_REG_2026" in pack.compliance_rule_ids
        ):
            raise ValueError(
                f"Non-food domain pack '{pack.business_category}' must NEVER require FSSAI."
            )
        packs[pack.business_category] = pack

    missing = set(REQUIRED_CATEGORIES) - set(packs.keys())
    if missing:
        raise ValueError(f"Missing required domain packs: {sorted(missing)}")

    if validate_policy_refs:
        from app.services.policy.loader import load_policy_corpus

        known_rules = {r.rule_code for r in load_policy_corpus().rules}
        for category, pack in packs.items():
            unknown = set(pack.compliance_rule_ids) - known_rules
            if unknown:
                raise ValueError(
                    f"Domain pack '{category}' references unknown policy rules: {sorted(unknown)}"
                )
    return packs


@lru_cache(maxsize=1)
def get_domain_registry() -> dict[str, DomainPack]:
    return load_all_domain_packs()


def get_domain_pack(business_category: str | None) -> DomainPack:
    registry = get_domain_registry()
    key = (business_category or "food").strip().lower()
    if key not in registry:
        raise KeyError(f"Unknown business_category '{business_category}'.")
    return registry[key]


def find_forbidden_terms(pack: DomainPack, text: str) -> list[str]:
    """Return any domain pack forbidden_terms found (case-insensitive) inside generated text."""
    terms = getattr(pack, "forbidden_terms", ())
    if not text or not terms:
        return []
    haystack = text.lower()
    return [term for term in terms if term and term.lower() in haystack]


def contains_forbidden_terms(pack: DomainPack, text: str) -> bool:
    """True if text violates the active domain pack's forbidden_terms guardrails (A21)."""
    return bool(find_forbidden_terms(pack, text))


def clear_domain_registry_cache() -> None:
    get_domain_registry.cache_clear()
