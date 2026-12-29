"""Out-of-DB durable revocation and DPDP erasure barrier (DATA-07).

When `REVOCATION_BARRIER_PATH` is configured, erasure tombstones, permission epoch bumps,
and revoked session token hashes are appended durably as JSONL outside PostgreSQL so
restoring an older database backup can never resurrect erased accounts or revoked sessions.
When `REVOCATION_BARRIER_REQUIRED=true` and the barrier is absent or unreadable, callers
fail closed with HTTP 503.
"""

import json
import threading
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from uuid import UUID

from fastapi import status

from app.core.config import get_settings
from app.core.exceptions import SahayakError

_lock = threading.RLock()
_mem_erased_founders: set[str] = set()
_mem_min_epoch: dict[str, int] = {}
_mem_revoked_sessions: set[str] = set()


def reset_barrier_memory() -> None:
    """Clear in-memory barrier cache (used by tests between runs)."""
    with _lock:
        _mem_erased_founders.clear()
        _mem_min_epoch.clear()
        _mem_revoked_sessions.clear()


def _barrier_file() -> Path | None:
    raw = (get_settings().revocation_barrier_path or "").strip()
    return Path(raw) if raw else None


def _barrier_unavailable_error() -> SahayakError:
    return SahayakError(
        code="REVOCATION_BARRIER_UNAVAILABLE",
        message_en="Security revocation barrier is unavailable. Failing closed.",
        message_te="భద్రతా రద్దు వ్యవస్థ అందుబాటులో లేదు. దయచేసి తర్వాత ప్రయత్నించండి.",
        message_hi="सुरक्षा निरस्तीकरण बाधा उपलब्ध नहीं है। कृपया बाद में प्रयास करें।",
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
    )


def _load_file_state(path: Path, *, require_existing: bool = False) -> tuple[set[str], dict[str, int], set[str]]:
    erased: set[str] = set()
    min_epochs: dict[str, int] = {}
    revoked_sessions: set[str] = set()
    if not require_existing and not path.exists():
        return erased, min_epochs, revoked_sessions
    for line in path.read_text(encoding="utf-8").splitlines():
        raw = line.strip()
        if not raw:
            continue
        rec = json.loads(raw)
        kind = rec.get("kind")
        if kind == "erased_founder" and rec.get("founder_id"):
            erased.add(str(rec["founder_id"]))
        elif kind == "min_epoch" and rec.get("founder_id") and isinstance(rec.get("min_epoch"), int):
            fid = str(rec["founder_id"])
            min_epochs[fid] = max(min_epochs.get(fid, 1), int(rec["min_epoch"]))
        elif kind == "revoked_session_hash" and rec.get("token_hash"):
            revoked_sessions.add(str(rec["token_hash"]))
    return erased, min_epochs, revoked_sessions


def _append_record(record: dict[str, Any]) -> None:
    settings = get_settings()
    path = _barrier_file()
    if path is None:
        if settings.revocation_barrier_required:
            raise _barrier_unavailable_error()
        return
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        payload = json.dumps(
            {**record, "recorded_at": datetime.now(UTC).isoformat()},
            separators=(",", ":"),
        )
        with path.open("a", encoding="utf-8") as handle:
            handle.write(payload + "\n")
            handle.flush()
    except OSError as exc:
        if settings.revocation_barrier_required:
            raise _barrier_unavailable_error() from exc


def is_barrier_healthy() -> bool:
    """Return True if barrier is healthy/readable (or optional and unset)."""
    settings = get_settings()
    path = _barrier_file()
    if path is None:
        return not settings.revocation_barrier_required
    try:
        _load_file_state(path)
        return True
    except (OSError, ValueError, json.JSONDecodeError):
        return False


def is_barrier_active() -> bool:
    return _barrier_file() is not None


def record_erased_founder(founder_id: UUID) -> None:
    fid = str(founder_id)
    with _lock:
        _mem_erased_founders.add(fid)
        _append_record({"kind": "erased_founder", "founder_id": fid})


def record_min_epoch(founder_id: UUID, min_epoch: int) -> None:
    fid = str(founder_id)
    with _lock:
        _mem_min_epoch[fid] = max(_mem_min_epoch.get(fid, 1), min_epoch)
        _append_record({"kind": "min_epoch", "founder_id": fid, "min_epoch": min_epoch})


def record_revoked_session_hash(token_hash: str) -> None:
    with _lock:
        _mem_revoked_sessions.add(token_hash)
        _append_record({"kind": "revoked_session_hash", "token_hash": token_hash})


def check_barrier_allows(
    founder_id: UUID,
    *,
    epoch: int,
    session_token_hash: str | None = None,
    require_existing_file: bool = False,
) -> tuple[bool, str | None]:
    """Check in-memory + external durable barrier. Raises 503 if required barrier unreadable."""
    settings = get_settings()
    path = _barrier_file()
    fid = str(founder_id)

    file_erased: set[str] = set()
    file_epochs: dict[str, int] = {}
    file_sessions: set[str] = set()

    if path is None:
        if settings.revocation_barrier_required:
            raise _barrier_unavailable_error()
    else:
        try:
            file_erased, file_epochs, file_sessions = (_load_file_state(path, require_existing=True) if require_existing_file else _load_file_state(path))
        except (OSError, ValueError, json.JSONDecodeError) as exc:
            if settings.revocation_barrier_required:
                raise _barrier_unavailable_error() from exc
            raise _barrier_unavailable_error() from exc

    with _lock:
        if fid in _mem_erased_founders or fid in file_erased:
            return False, "ACCOUNT_ERASED_BARRIER"
        if session_token_hash and (
            session_token_hash in _mem_revoked_sessions or session_token_hash in file_sessions
        ):
            return False, "SESSION_REVOKED_BARRIER"
        min_ep = max(_mem_min_epoch.get(fid, 1), file_epochs.get(fid, 1))
        if epoch < min_ep:
            return False, "EPOCH_REVOKED_BARRIER"
    return True, None
