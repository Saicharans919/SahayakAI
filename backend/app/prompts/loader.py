"""Versioned YAML prompt template loader (zero hardcoded prompt strings in Python)."""

from functools import lru_cache
from pathlib import Path
from typing import Any

import yaml

PROMPTS_DIR = Path(__file__).resolve().parent


@lru_cache(maxsize=16)
def load_prompt_file(name: str) -> dict[str, Any]:
    """Load and cache a YAML prompt bundle from backend/app/prompts/<name>.yaml."""
    path = PROMPTS_DIR / f"{name}.yaml"
    if not path.exists():
        raise FileNotFoundError(f"Missing prompt template YAML: {path}")
    data = yaml.safe_load(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        raise ValueError(f"Prompt file {path} must define a YAML mapping.")
    return data


def get_prompt_version(name: str) -> str:
    data = load_prompt_file(name)
    return str(data.get("prompt_version", "1.0.0"))


def render_prompt(name: str, key: str, **kwargs: Any) -> tuple[str, str]:
    """Return `(prompt_version, formatted_template)` for a named YAML key."""
    data = load_prompt_file(name)
    version = str(data.get("prompt_version", "1.0.0"))
    templates = data.get("templates", {})
    raw = templates.get(key)
    if raw is None:
        raise KeyError(f"Prompt key '{key}' not found in {name}.yaml")
    text = str(raw)
    if kwargs:
        return version, text.format(**kwargs)
    return version, text
