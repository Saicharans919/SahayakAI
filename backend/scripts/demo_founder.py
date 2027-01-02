"""Run one synthetic founder in an isolated Chrome window. Offline unless explicitly authorized."""

from __future__ import annotations

import argparse
import asyncio
import json
import logging
import os
import secrets
import shutil
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def read_approved_key():
    """Explicit operator selection only. Never load dotenv into the proof environment."""
    from dotenv.parser import parse_stream

    from scripts.prove_synthetic_gemini import require

    path = ROOT / ".env"
    require(path.is_file() and not path.is_symlink() and path.resolve() == path, "approved_key_source")
    with path.open(encoding="utf-8-sig") as source:
        keys = [item.value for item in parse_stream(source) if item.key == "GEMINI_API_KEY"]
    require(len(keys) == 1 and keys[0] and "$" not in keys[0], "approved_key_missing_or_ambiguous")
    return keys[0]


def stage(root: Path, target: Path):
    """Only code/data needed for this proof. Pydantic and Alembic see no checkout dotenv."""
    paths = [
        "features.yaml", "policy_corpus/rules_seed.json", "backend/alembic.ini", "backend/docker/init-db.sql",
        "backend/docker/hardening_triggers.sql", "backend/scripts/apply_hardening_sql.py",
        "backend/scripts/prove_synthetic_gemini.py", "backend/scripts/local_synthetic_voice.py",
        "backend/scripts/founder_browser.py", "backend/scripts/founder_react_browser.py", "backend/tests/__init__.py",
        "backend/tests/fixtures/private_planner_cash.py", "backend/tests/fixtures/private_planner_voice.py",
        "backend/tests/fixtures/planner_joined_ci.py",
        "backend/tests/contract/test_private_planner_cash_fixture.py",
        "backend/tests/contract/test_private_planner_voice_fixture.py",
    ]
    for folder, extensions in (("backend/app", {".py", ".json", ".yaml"}),
                               ("backend/alembic", {".py"}), ("domain_packs", {".json"})):
        paths.extend(p.relative_to(root) for p in (root / folder).rglob("*")
                     if p.suffix in extensions and not p.name.startswith("."))
    for rel in paths:
        src, dest = root / rel, target / rel
        if not src.is_file() or src.resolve(strict=True) != src:
            raise ValueError("unexpected_source")
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(src, dest)


def run(private):
    stage(ROOT, private)
    sys.path.insert(0, str(private / "backend"))
    from scripts import local_synthetic_voice as speech
    from scripts import prove_synthetic_gemini as runner
    from scripts.founder_browser import Browser, validate_options

    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    runner.add_provider_options(parser)
    parser.add_argument("--check", choices=("typed", "voice"), help="Headless offline browser verification")
    parser.add_argument("--react", action="store_true", help="Private real React typed operator bridge; no hosted service")
    parser.add_argument("--record", type=Path, help="New private output directory for a terminal-operated live Chrome run")
    parser.add_argument("--approved-local-key", action="store_true",
                        help="Use only the explicitly approved checkout GEMINI_API_KEY instead of the hidden prompt")
    args = parser.parse_args()
    env = runner.isolated_env()
    live = validate_options(args)
    if args.react:
        runner.require(not args.approved_local_key and not args.actual_synthetic_voice
                       and args.reviewed_voice_wav is None and args.reviewed_voice_sha256 is None
                       and ((args.check == "typed" and not live) or (live and args.record)),
                       "react_typed_hidden_key_only")
    if args.approved_local_key:
        print("Key source selected: only the repo-root GEMINI_API_KEY, without interpolation or other settings.")
    if args.record:
        print("Record admitted synthetic screens and a run report. Review each screenshot before selecting a terminal action.")
    raw = runner.authorize(args, browser=True) if live else None
    if not live:
        print("OFFLINE React transport: actual local ASGI/auth, live gate must HOLD. No provider." if args.react else
              "OFFLINE rehearsal: fixture responses and test PCM only. No provider.", flush=True)
    voice_enabled = not args.react and (args.actual_synthetic_voice or (not live and args.check != "typed"))
    db = runner.DisposableDatabase(env, voice=voice_enabled, browser=True, offline=not live)
    if args.react:
        from scripts.founder_react_browser import ReactBrowser
        browser = ReactBrowser(ROOT, env, args.check, record=args.record)
    else:
        browser = Browser(ROOT, env, args.check, record=args.record)
    try:
        barrier = private / "revocations"
        barrier.touch(mode=0o600)
        settings = db.create(barrier)
        runner.install_environment(settings, live=live,
                                   key_source=read_approved_key if args.approved_local_key else None)
        if not live and voice_enabled:
            from tests.contract.test_private_planner_voice_fixture import pcm
            raw = pcm(16000)
        voice = None
        if voice_enabled:
            digest = args.reviewed_voice_sha256 if live else speech.digest(raw)
            voice = speech.LocalVoiceProof(raw, digest, private, env)
        asyncio.run(runner.run_proof(db, settings, secrets.token_urlsafe(24), voice=voice, browser=browser))
    finally:
        completed = sys.exc_info()[0] is None
        created = db.container is not None
        try:
            db.clean()
        finally:
            if browser.record:
                removed = created and db.container is None
                browser.report.update(cleanup_confirmed=removed, complete=completed and removed)
                with (browser.record / "report.json").open("x", encoding="utf-8") as output:
                    json.dump(browser.report, output, indent=2, ensure_ascii=False, allow_nan=False)
    print("Finished one synthetic browser run. Disposable database removed.", flush=True)


def main():
    logging.disable(logging.CRITICAL)
    cwd = Path.cwd()
    with tempfile.TemporaryDirectory(prefix="sahayak-browser-") as directory:
        try:
            run(Path(directory).resolve(strict=True))
        finally:
            os.chdir(cwd)


if __name__ == "__main__":
    try:
        main()
    except (Exception, KeyboardInterrupt) as exc:
        # Never dump HTTP bodies, subprocess output, credentials, or tracebacks.
        code = type(exc).__name__
        if code in {"Held", "VoiceHeld"} and str(exc).replace("_", "").isalnum():
            code = str(exc)
        elif "--check" in sys.argv:
            import traceback
            for frame in traceback.extract_tb(exc.__traceback__):
                if Path(frame.filename).name in {"demo_founder.py", "founder_browser.py", "founder_react_browser.py", "prove_synthetic_gemini.py"}:
                    print(f"{Path(frame.filename).name} {frame.name} line {frame.lineno}", file=sys.stderr)
        print(f"HELD ({code}). No retry or completion claim.", file=sys.stderr)
        raise SystemExit(1) from None
