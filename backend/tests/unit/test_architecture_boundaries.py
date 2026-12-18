"""AST & metadata boundary tests enforcing hard architectural invariants."""

import ast
from pathlib import Path

from app.models import DOMAIN_TABLES, OPERATIONAL_TABLES, Base

BACKEND_APP_DIR = Path(__file__).resolve().parents[2] / "app"
FINANCE_DIR = BACKEND_APP_DIR / "services" / "finance"

FORBIDDEN_MULTI_AGENT_PACKAGES = frozenset({"langgraph", "crewai", "autogen", "pyautogen"})
FORBIDDEN_FINANCE_IMPORTS = frozenset(
    {
        "openai",
        "google",
        "anthropic",
        "ollama",
        "httpx",
        "requests",
        "urllib",
        "app.services.gateways",
        "langgraph",
        "crewai",
        "autogen",
    }
)


def _collect_imports(py_file: Path) -> set[str]:
    tree = ast.parse(py_file.read_text(encoding="utf-8"), filename=str(py_file))
    imports: set[str] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                imports.add(alias.name)
                imports.add(alias.name.split(".")[0])
        elif isinstance(node, ast.ImportFrom) and node.module:
            imports.add(node.module)
            imports.add(node.module.split(".")[0])
    return imports


def test_zero_multi_agent_frameworks_anywhere_in_backend() -> None:
    for py_file in BACKEND_APP_DIR.rglob("*.py"):
        imports = _collect_imports(py_file)
        violated = imports & FORBIDDEN_MULTI_AGENT_PACKAGES
        assert not violated, f"Forbidden multi-agent import {violated} in {py_file}"


def test_finance_service_has_zero_llm_or_network_imports() -> None:
    finance_files = list(FINANCE_DIR.rglob("*.py"))
    assert finance_files, "Expected pure-Python finance modules in app/services/finance/"
    for py_file in finance_files:
        imports = _collect_imports(py_file)
        violated = imports & FORBIDDEN_FINANCE_IMPORTS
        assert not violated, f"Forbidden LLM/network import {violated} in {py_file}"


def test_all_17_normalized_domain_tables_plus_telemetry_registered() -> None:
    expected = set(DOMAIN_TABLES) | set(OPERATIONAL_TABLES)
    actual = set(Base.metadata.tables.keys())
    assert len(DOMAIN_TABLES) == 17
    assert expected == actual


def test_append_only_and_dedup_unique_constraints_declared() -> None:
    txn_constraints = {c.name for c in Base.metadata.tables["transactions"].constraints}
    assert "uq_transactions_founder_operation" in txn_constraints

    evidence_constraints = {c.name for c in Base.metadata.tables["pilot_evidence"].constraints}
    assert "uq_pilot_evidence_pilot_response" in evidence_constraints
