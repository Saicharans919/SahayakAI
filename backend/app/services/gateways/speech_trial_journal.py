"""Persistent operator-only trial reservations. Holds max cost before network.

Lives in the private canary harness, never the business database. Stores synthetic
fixture IDs, an opaque run label, operation, integer ceilings and spent flags only.
There is deliberately no auto-create on server boot, retry, refund or reset API.
"""

import sqlite3
from collections.abc import Mapping
from contextlib import closing
from pathlib import Path


def _label(x):
    return (
        type(x) is str
        and 1 <= len(x) <= 64
        and x.isascii()
        and x.replace("-", "").replace("_", "").isalnum()
    )


def _paise(x):
    return type(x) is int and 0 < x <= 3000


class TrialJournal:
    """Same trusted local file across processes/restarts. Ephemeral Render disk is NOT suitable."""

    def __init__(self, path: Path):
        if not path.is_absolute() or path.is_symlink() or not path.is_file():
            raise ValueError("Preprovisioned private journal required")
        self.path = path.resolve()

    def approve(self, run: str, cap_paise: int, slots: Mapping[tuple[str, str], int]):
        """Operator-only setup. Fees are verified upper bounds (including rounding/tax).
        Existing runs are immutable. No unreviewed arithmetic or auto top-up."""
        if (
            not _label(run)
            or not _paise(cap_paise)
            or not 0 < len(slots) <= 180
            or any(
                not _label(case) or purpose not in {"asr", "tts"} or not _paise(cost)
                for (case, purpose), cost in slots.items()
            )
        ):
            raise ValueError("Invalid trial budget")
        with closing(sqlite3.connect(self.path, timeout=1)) as db, db:
            db.execute("BEGIN IMMEDIATE")
            db.execute(
                "CREATE TABLE IF NOT EXISTS trial_runs "
                "(label TEXT PRIMARY KEY, cap INTEGER NOT NULL, held INTEGER NOT NULL)"
            )
            db.execute(
                "CREATE TABLE IF NOT EXISTS trial_slots "
                "(run TEXT NOT NULL, fixture TEXT NOT NULL, purpose TEXT NOT NULL, "
                "cost INTEGER NOT NULL, taken INTEGER NOT NULL, PRIMARY KEY(run,fixture,purpose))"
            )
            db.execute("INSERT INTO trial_runs VALUES(?,?,0)", (run, cap_paise))
            db.executemany(
                "INSERT INTO trial_slots VALUES(?,?,?,?,0)",
                [(run, case, purpose, cost) for (case, purpose), cost in slots.items()],
            )

    def reserve(self, run: str, fixture: str, purpose: str, current_cap_paise: int) -> bool:
        """One bounded spend slot, globally deduplicated even on lost response/reboot."""
        if (
            not _label(run)
            or not _label(fixture)
            or purpose not in {"asr", "tts"}
            or not _paise(current_cap_paise)
        ):
            return False
        try:
            # mode=rw prohibits silently recreating a lost journal (restart must fail closed).
            with (
                closing(
                    sqlite3.connect(self.path.as_uri() + "?mode=rw", uri=True, timeout=1)
                ) as db,
                db,
            ):
                db.execute("BEGIN IMMEDIATE")
                row = db.execute(
                    "SELECT s.cost,r.cap,r.held FROM trial_slots s JOIN trial_runs r ON r.label=s.run "
                    "WHERE s.run=? AND s.fixture=? AND s.purpose=? AND s.taken=0",
                    (run, fixture, purpose),
                ).fetchone()
                if not row:
                    return False
                cost, cap, held = row
                if (
                    not _paise(cost)
                    or not _paise(cap)
                    or type(held) is not int
                    or not 0 <= held <= min(cap, current_cap_paise) - cost
                ):
                    return False
                db.execute("UPDATE trial_runs SET held=held+? WHERE label=?", (cost, run))
                db.execute(
                    "UPDATE trial_slots SET taken=1 WHERE run=? AND fixture=? AND purpose=?",
                    (run, fixture, purpose),
                )
                return True
        except (OSError, sqlite3.Error):
            return False
