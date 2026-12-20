"""Build the offline jury handoff from committed, explicitly permitted paths only."""
from __future__ import annotations

import argparse
from collections import Counter
from hashlib import sha256
from html.parser import HTMLParser
from io import BytesIO
import json
from pathlib import Path
import platform
import re
import subprocess
import sys
import tempfile
from zipfile import ZipFile, ZipInfo, ZIP_STORED

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
BASE = "frontend/blueprint-v3/"
REL = "release/blueprint-v3/"
FIX = "contracts/blueprint-v3/fixtures/home_idli.v1.json"
PROOF = REL + "tested-web.json"
PAGES = {"index.html": ("common.js", "welcome.js"),
         "lesson.html": ("lesson-data.js", "common.js", "lesson.js")}
WEB = tuple(sorted({"paper.css", "adult-data.js", "words.js", "adult.js", *PAGES, *PAGES["index.html"], *PAGES["lesson.html"]}))
SOURCES = {**{"web/" + f: BASE + f for f in WEB},
           "START-HERE.txt": REL + "START-HERE.txt", "WALKTHROUGH.txt": REL + "WALKTHROUGH.txt",
           "NOTICES.txt": REL + "NOTICES.txt", "TESTED.json": PROOF}
CHECKSUMS, MANIFEST = "SHA256SUMS.txt", "BUILD.json"
MAXFILE = 2 * 1024 * 1024
EPOCH = (1980, 1, 1, 0, 0, 0)
digest = lambda b: sha256(b).hexdigest()


def need(ok, msg):
    if not ok:
        raise ValueError(msg)


def jsonbytes(v):
    return (json.dumps(v, ensure_ascii=False, indent=2, sort_keys=True) + "\n").encode()


def canonical(b):
    # All permitted inputs are UTF-8 text. Pin the LF representation regardless of checkout filters.
    need(0 < len(b) <= MAXFILE, "empty or oversized text member")
    text = b.decode("utf-8")
    need("\x00" not in text and not text.startswith("\ufeff"), "binary/BOM text rejected")
    return text.replace("\r\n", "\n").encode()


def git(*args):
    return subprocess.run(["git", "-C", str(ROOT), *args], check=True, stdout=subprocess.PIPE).stdout


def pin(revision):
    need(re.fullmatch(r"[0-9a-f]{40}(?:[0-9a-f]{24})?", revision), "provide a full lowercase Git commit ID")
    need(git("rev-parse", "--verify", revision + "^{commit}").decode().strip() == revision, "not an exact commit")
    return revision


def blob(rev, path):
    # Reject symlinks and submodules. Never traverse a checkout, archive or broad Git tree.
    entry = git("ls-tree", "-z", rev, "--", path)
    need(entry.startswith(b"100644 blob ") or entry.startswith(b"100755 blob "), "missing or non-file input: " + path)
    header, name = entry.removesuffix(b"\0").split(b"\t", 1)
    need(name.decode() == path, "unexpected git path")
    oid = header.split()[-1].decode()
    need(int(git("cat-file", "-s", oid)) <= MAXFILE, "oversized git input")
    return canonical(git("cat-file", "blob", oid))


class Assets(HTMLParser):
    def __init__(self):
        super().__init__()
        self.scripts, self.styles, self.policy = [], [], ""
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "script":
            self.scripts.append(a.get("src", ""))
        elif tag == "link":
            need(a.get("rel") == "stylesheet", "unexpected resource link")
            self.styles.append(a.get("href", ""))
        elif tag == "meta" and a.get("http-equiv", "").lower() == "content-security-policy":
            self.policy = a.get("content", "")
        need(tag not in ("iframe", "object", "embed", "base", "form"), "unexpected embedded content")


def checkweb(web, source):
    need(set(web) == set(WEB), "incorrect web payload")
    for page, expected in PAGES.items():
        refs = Assets()
        refs.feed(web[page].decode())
        need(tuple(refs.scripts) == expected and refs.styles == ["paper.css"], "wrong resource set: " + page)
        policies = {p.strip() for p in refs.policy.split(";")}
        need({"default-src 'none'", "connect-src 'none'", "form-action 'none'"} <= policies, "CSP missing: " + page)
    fixture = json.loads(source)
    need(fixture["id"] == "home_idli.v1" and fixture["provenance"]["kind"] == "synthetic_fixture", "not demo fixture")
    adult = {k: v for k, v in fixture.items() if k not in ("child_learning", "cases")}
    for filename, prefix, expected in [
        ("adult-data.js", "const FIXTURE = ", adult),
        ("lesson-data.js", "const LESSON = ", fixture["child_learning"]),
    ]:
        script = web[filename].decode()
        need(script.startswith(prefix) and script.endswith(";\n"), "unexpected fixture projection wrapper")
        need(json.loads(script[len(prefix):-2]) == expected, "stale or mixed fixture projection: " + filename)
    return fixture


def fingerprints(web):
    return {name: digest(b) for name, b in sorted(web.items())}


def browser(web, path):
    path.mkdir()
    for name, data in web.items():
        (path / name).write_bytes(data)
    return smoke(path)


def smoke(path):
    cmd = ["node", str(HERE / "browser_smoke.cjs"), str(path)]
    result = subprocess.run(cmd, check=True, stdout=subprocess.PIPE, cwd=ROOT).stdout
    return json.loads(result.decode("utf-8"))


def attest():
    # For release engineers only. Proof is invalidated by any change to a packaged web byte.
    files = {f: canonical((ROOT / BASE / f).read_bytes()) for f in WEB}
    checkweb(files, canonical((ROOT / FIX).read_bytes()))
    with tempfile.TemporaryDirectory(prefix="sahayak-a27-attest-") as td:
        proof = browser(files, Path(td) / "web")
    proof["web_sha256"] = fingerprints(files)
    proof["os"] = platform.system() + " " + platform.release()
    proof["scope"] = "File URL in clean offline desktop browser contexts; phone viewports are emulation."
    proof["not_verified"] = ["physical phone", "APK", "live providers", "official policy determinations", "field usability"]
    (ROOT / PROOF).write_bytes(jsonbytes(proof))
    print("Attested offline web files; review and commit", PROOF)


def assemble(revision):
    revision = pin(revision)
    payload = {name: blob(revision, source) for name, source in SOURCES.items()}
    web = {f: payload["web/" + f] for f in WEB}
    source = blob(revision, FIX)
    fixture = checkweb(web, source)
    proof = json.loads(payload["TESTED.json"])
    need(proof["web_sha256"] == fingerprints(web), "browser proof belongs to different web bytes; rerun attest")
    need(proof.get("result") == "passed" and proof.get("browser") and proof.get("runs"), "browser evidence missing")
    ev = fixture["evidence"]
    payload[MANIFEST] = jsonbytes({
        "format": 1, "product": "SahayakAI", "edition": "Browser-first jury practice",
        "preset": "hackathon_focus", "source_commit": revision, "entry_point": "web/index.html",
        "fixture": {"id": fixture["id"], "sha256": digest(source),
                    "dates": [ev["current_demo"]["as_of"], ev["cached_demo"]["as_of"]],
                    "note": "Synthetic evidence dates; not government notice or verification dates."},
        "delivery": {"web": "offline file", "hosted_url": None, "apk": None, "recording": None,
                     "fallback": "WALKTHROUGH.txt is a text storyboard, not a video."},
        "adapters": {"simulated": ["founder dialogue", "example receipt reading", "desk guidance", "notebook exercise"],
                     "live": [], "disabled": ["microphone", "camera", "public lookup", "payments", "submissions", "messaging"]},
        "tested": "TESTED.json", "sha256": fingerprints(payload)})
    payload[CHECKSUMS] = "".join(f"{digest(payload[n])}  {n}\n" for n in sorted(payload)).encode()
    return payload


def zipbytes(payload):
    data = BytesIO()
    with ZipFile(data, "w", compression=ZIP_STORED, allowZip64=False) as z:
        for name, content in sorted(payload.items()):
            entry = ZipInfo(name, date_time=EPOCH)
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            z.writestr(entry, content)
    return data.getvalue()


def checked_extract(archive, dest, expected):
    # Explicit names and non-overwriting writes, not extractall(). Reject extra members and duplicates.
    with ZipFile(BytesIO(archive)) as z:
        names = z.namelist()
        need(Counter(names) == Counter(expected.keys()), "unexpected, missing or duplicate archive member")
        for member in z.infolist():
            need(member.compress_type == ZIP_STORED and member.file_size == len(expected[member.filename]), "unexpected ZIP metadata")
            actual = z.read(member)
            need(actual == expected[member.filename], "changed member: " + member.filename)
            target = dest / member.filename
            target.parent.mkdir(parents=True, exist_ok=True)
            with target.open("xb") as f:
                f.write(actual)


def release(revision, target=None, existing=None):
    expected = assemble(revision)
    archive = zipbytes(expected)
    if existing is not None:
        need(existing.stat().st_size == len(archive) and existing.read_bytes() == archive, "not the pinned reproducible artifact")
    with tempfile.TemporaryDirectory(prefix="sahayak-a27-extract-") as td:
        checked_extract(archive, Path(td), expected)
        result = smoke(Path(td) / "web")
        need(result["result"] == "passed", "clean extraction failed browser test")
    if target is not None:
        target.mkdir(parents=True, exist_ok=True)
        out = target / f"SahayakAI-web-{revision[:12]}.zip"
        if out.exists():
            need(out.is_file() and out.stat().st_size == len(archive) and out.read_bytes() == archive,
                 "an unrelated output file already exists")
        else:
            with out.open("xb") as f:
                f.write(archive)
        print(out.resolve())
    print(f"{digest(archive)}  bytes={len(archive)}  members={len(expected)}  commit={revision}")
    print(f"Freshly extracted entry point: {result['browser']}; {len(result['runs'])} browser journeys passed.")


def main():
    p = argparse.ArgumentParser(description=__doc__)
    sub = p.add_subparsers(dest="action", required=True)
    sub.add_parser("attest", help="Test and write fingerprinted candidate proof before committing it")
    for action, arg in [("build", "--out-dir"), ("verify", "--archive")]:
        s = sub.add_parser(action)
        s.add_argument("--revision", required=True)
        s.add_argument(arg, required=True, type=Path)
    a = p.parse_args()
    if a.action == "attest":
        attest()
    elif a.action == "build":
        release(a.revision, target=a.out_dir)
    else:
        release(a.revision, existing=a.archive)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, subprocess.CalledProcessError, KeyError) as err:
        sys.exit(f"Release refused: {err}")
