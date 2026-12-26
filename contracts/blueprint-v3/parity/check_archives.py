"""Compare existing archives to the exact tested source assets without extraction."""

from __future__ import annotations

import argparse
from hashlib import sha256
import json
from pathlib import Path
import re
from zipfile import BadZipFile, ZipFile

ROOT = Path(__file__).resolve().parents[3]
CANONICAL = ROOT / "contracts/blueprint-v3/fixtures/home_idli.v1.json"
WEB = ROOT / "frontend/blueprint-v3"
ANDROID = ROOT / "android/src/main/web"
DOCS = ROOT / "release/blueprint-v3"
WEB_NAMES = (
    "index.html", "welcome.js", "common.js", "adult-data.js", "words.js",
    "adult.js", "paper.css", "lesson.html", "lesson-data.js", "lesson.js",
)
DOC_NAMES = ("START-HERE.txt", "WALKTHROUGH.txt", "NOTICES.txt")
ANDROID_NAMES = ("index.html", "journey.css", "journey.js")


def insist(ok: bool, message: str) -> None:
    if not ok:
        raise ValueError(message)


def digest(data: bytes) -> str:
    return sha256(data).hexdigest()


def text_bytes(path: Path) -> bytes:
    # The web packager canonicalizes UTF-8 text to LF.
    return path.read_bytes().decode("utf-8").replace("\r\n", "\n").encode("utf-8")


def bounded_read(z: ZipFile, name: str) -> bytes:
    insist(z.getinfo(name).file_size <= 2 * 1024 * 1024, "archive member too large: " + name)
    return z.read(name)


def read_web(path: Path) -> dict:
    expected = {**{"web/" + n: text_bytes(WEB / n) for n in WEB_NAMES},
                **{n: text_bytes(DOCS / n) for n in DOC_NAMES},
                "TESTED.json": text_bytes(DOCS / "tested-web.json")}
    with ZipFile(path) as z:
        order = z.namelist()
        names = set(order)
        insist(len(order) == len(names), "duplicate member")
        insist(names == {*expected, "BUILD.json", "SHA256SUMS.txt"}, "unexpected web archive member set")
        contents = {n: bounded_read(z, n) for n in names}
        for name, data in expected.items():
            insist(contents[name] == data, "web archive does not match this checkout: " + name)
        found = {}
        for line in contents["SHA256SUMS.txt"].decode("utf-8").splitlines():
            match = re.fullmatch(r"([0-9a-f]{64})  ([a-zA-Z0-9_./-]+)", line)
            insist(bool(match), "invalid archive checksum entry")
            hexdigest, name = match.groups()
            insist(name not in found, "duplicate checksum line")
            found[name] = hexdigest
        insist(found == {n: digest(v) for n, v in contents.items() if n != "SHA256SUMS.txt"},
                "archive checksum list mismatch")
        build = json.loads(contents["BUILD.json"])
        insist(build["entry_point"] == "web/index.html", "unexpected release entry point")
        insist(build["fixture"]["sha256"] == digest(text_bytes(CANONICAL)), "web canonical fixture hash mismatch")
        fingerprints = {n: digest(contents["web/" + n]) for n in WEB_NAMES}
        attest = json.loads(contents["TESTED.json"])
        insist(attest["web_sha256"] == fingerprints and attest["result"] == "passed",
                "source-byte browser attestation mismatch")
    return {"package": "web ZIP", "archive": str(path), "entry": "web/index.html",
            "source_commit_claim": build["source_commit"], "checked_web_assets": len(WEB_NAMES),
            "fixture_sha256": build["fixture"]["sha256"], "note": "Asset and checksum check only; not new browser evidence."}


def read_apk(path: Path) -> dict:
    raw = CANONICAL.read_bytes()
    child = json.loads(raw.decode("utf-8-sig"))["child_learning"]
    lesson = {k: child[k] for k in ("question", "answer_cash_paise", "remaining_units")}
    lesson["question"] = {lang: lesson["question"][lang] for lang in ("te", "hi", "en")}
    assets = "assets/"
    with ZipFile(path) as z:
        names = z.namelist()
        insist(len(names) == len(set(names)), "duplicate APK member")
        insist({"AndroidManifest.xml", "classes.dex"} <= set(names), "missing APK structure")
        expected = {assets + n for n in ANDROID_NAMES} | {assets + "home_idli.v1.json", assets + "lesson.v1.json"}
        insist({n for n in names if n.startswith(assets) and not n.endswith("/")} == expected,
                "unexpected APK asset set")
        for n in ANDROID_NAMES:
            insist(bounded_read(z, assets + n) == (ANDROID / n).read_bytes(), "APK asset differs: " + n)
        insist(bounded_read(z, assets + "home_idli.v1.json") == raw, "APK did not package exact canonical bytes")
        insist(json.loads(bounded_read(z, assets + "lesson.v1.json")) == lesson, "non-minimal lesson fixture")
    return {"package": "APK", "archive": str(path), "checked_assets": len(expected),
            "fixture_sha256": digest(raw), "note": "Asset bytes only: not signature, install or native runtime verification."}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--web-zip", type=Path)
    parser.add_argument("--apk", type=Path)
    args = parser.parse_args()
    if not (args.web_zip or args.apk):
        parser.error("provide --web-zip, --apk, or both")
    try:
        reports = [check(path) for path, check in ((args.web_zip, read_web), (args.apk, read_apk)) if path]
    except (OSError, KeyError, ValueError, BadZipFile) as err:
        parser.exit(1, f"Artifact validation failed: {err}\n")
    print(json.dumps(reports, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
