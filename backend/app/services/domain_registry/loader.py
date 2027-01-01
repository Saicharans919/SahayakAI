"""Startup-validated DomainPack registry loading `domain_packs/*.json`."""

import json
import re
import unicodedata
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


# These terms are inventory, not forbidden strings by themselves. For example
# a tailor may sew a tiffin bag and a repairer may fix a fan in a restaurant.
HINDI_FOOD_TERMS = frozenset({"टिफिन", "भोजन", "खाना"})
_FOOD_WORD = re.compile(r"टिफ़?िन|भोजन|खाना")
# Bound the match to a food noun directly used as the object of an action.
# Do not stem बनाने/पकाने: "खाना पकाने के बर्तन की मरम्मत" is repair work.
_FOOD_ACTION = re.compile(
    r"^[ \t]*(?:को[ \t]+)?(?:"
    r"(?:बनाकर|पकाकर|तैयार करके)[ \t]+)?"
    r"(?:बेचें|बेचिए|बेचिये|बेचो|बेचना शुरू करें|बेचने लगें|"
    r"पकाएँ|पकाएं|पकाइए|पकाओ|बनाएँ|बनाएं|बनाइए|बनाओ|"
    r"परोसें|परोसिए|तैयार करें|तैयार कीजिए|की सेवा शुरू करें)"
    r"(?=$|[\s।,;:!?.])"
)
# Permit a few explicit joined forms found in typed Hindi, but never treat the
# final syllables of कारखाना or सिखाना as a food noun merely because they match.
_JOINED_FOOD_PREFIX = re.compile(r"(?:^|[\s।,;:!?])(?:गर्मागर्म|गरमागरम|ताज़ा|ताजा|बजाय|बदले|छोड़कर)$")
_RETAIL_PACKAGED = re.compile(r"(?:^|[\s।,;:!?])(?:पैक|पैक्ड|पैकेटबंद|डिब्बाबंद|पैक किया हुआ|पैक किए हुए|पैक की हुई)$")


def _hindi_food_actions(category: str, text: str) -> set[str]:
    text = unicodedata.normalize("NFC", text)
    hits: set[str] = set()
    for match in _FOOD_WORD.finditer(text):
        prior = text[max(0, match.start() - 64):match.start()]
        if prior and not (
            prior[-1].isspace() or prior[-1] in "।,;:!?()“‘/'\"-" or _JOINED_FOOD_PREFIX.search(prior)
        ):
            continue
        following = text[match.end():match.end() + 96]
        action = _FOOD_ACTION.match(following)
        if not action or re.match(r"^[ \t]+(?:नहीं|मत)(?:$|[\s।,;:!?.])", following[action.end():]):
            continue
        # Selling already-packaged groceries is a legitimate retail action,
        # not a switch to preparing meals. A separate cooking action is still checked.
        if (
            category == "retail_vending" and "बेच" in action.group()
            and _RETAIL_PACKAGED.search(prior.rstrip())
            and not re.search("बनाकर|पकाकर|तैयार करके", action.group())
        ):
            continue
        hits.add(match.group().replace("़", ""))
    return hits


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
        if pack.business_category != "food" and not HINDI_FOOD_TERMS.issubset(pack.forbidden_terms):
            raise ValueError(f"Missing Hindi food guard terms in {file_path.name}")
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
    hindi = (
        _hindi_food_actions(getattr(pack, "business_category", ""), haystack)
        if HINDI_FOOD_TERMS.intersection(terms) else set()
    )
    return [
        term for term in terms
        if term and (term in hindi if term in HINDI_FOOD_TERMS else term.lower() in haystack)
    ]


def contains_forbidden_terms(pack: DomainPack, text: str) -> bool:
    """True if text violates the active domain pack's forbidden_terms guardrails (A21)."""
    return bool(find_forbidden_terms(pack, text))


def clear_domain_registry_cache() -> None:
    get_domain_registry.cache_clear()
