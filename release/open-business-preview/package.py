"""Build and verify the two offline browser practice surfaces from a pinned revision."""

from __future__ import annotations

import argparse
from collections import Counter
from hashlib import sha256
from html.parser import HTMLParser
from io import BytesIO
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
from zipfile import BadZipFile, ZipFile, ZipInfo, ZIP_STORED

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
DIST = ROOT / "frontend" / "dist"
POOL = DIST / "open-business-preview"
RELEASE = "release/open-business-preview/"
PREFIX = "frontend/"
PAGES = {
    "open-business-intake": ("intake.js", "app.js"),
    "local-quote-preview": ("quote.js", "app.js"),
}
ENTRY = "web/open-business-intake/index.html"
COMPANION = "web/local-quote-preview/index.html"
START = "START-HERE.txt"
MANIFEST, SUMS = "BUILD.json", "SHA256SUMS.txt"
MAX_SIZE = 1_000_000
EPOCH = (1980, 1, 1, 0, 0, 0)
SOURCES = {f"web/{area}/{file}": f"{PREFIX}{area}/{file}"
           for area, scripts in PAGES.items()
           for file in ("index.html", "style.css", *scripts)}
SOURCES[START] = RELEASE + START
BROWSER_TESTS = {area: f"{PREFIX}{area}/smoke.cjs" for area in PAGES}
dig = lambda x: sha256(x).hexdigest()


def require(ok, message):
    if not ok:
        raise ValueError(message)


def as_json(value):
    return (json.dumps(value, ensure_ascii=False, sort_keys=True, indent=2) + "\n").encode("utf-8")


def canonical(raw):
    require(0 < len(raw) <= MAX_SIZE, "empty or oversized input")
    s = raw.decode("utf-8")
    require("\x00" not in s and not s.startswith("\ufeff"), "input is not plain UTF-8 text")
    return s.replace("\r\n", "\n").encode("utf-8")


def within(path, parent=DIST, *, allow_parent=False):
    """Check lexical and real paths and reject linked components, including Windows junctions."""
    p = Path(os.path.abspath(path))
    require(p == parent and allow_parent or parent in p.parents, "path must stay inside " + str(parent.relative_to(ROOT)))
    for candidate in [p, *[q for q in p.parents if q == ROOT or ROOT in q.parents]]:
        require(not candidate.is_symlink() and not getattr(candidate, "is_junction", lambda: False)(),
                "refusing a linked workspace path")
    require(p.resolve(strict=False) == p, "path resolution changed the workspace location")
    return p


def tool_env(temp=None):
    # Do not copy service credentials into subprocesses. Chrome uses temporary fresh profiles only.
    safe = {"PATH", "PATHEXT", "SYSTEMROOT", "WINDIR", "COMSPEC", "PROGRAMFILES",
            "PROGRAMFILES(X86)", "PROGRAMDATA", "USERPROFILE", "HOMEDRIVE", "HOMEPATH",
            "APPDATA", "LOCALAPPDATA", "PROCESSOR_ARCHITECTURE", "NUMBER_OF_PROCESSORS"}
    env = {k: v for k, v in os.environ.items() if k.upper() in safe}
    env.update({"GIT_CONFIG_NOSYSTEM": "1", "GIT_NO_REPLACE_OBJECTS": "1", "GIT_CONFIG_GLOBAL": os.devnull})
    if temp:
        env.update({k: str(temp) for k in ("TEMP", "TMP", "TMPDIR")})
    return env


def git(*args):
    proc = subprocess.run(["git", "-C", str(ROOT), *args], check=True, stdout=subprocess.PIPE,
                          env=tool_env(), timeout=30)
    return proc.stdout


def revision(value):
    require(re.fullmatch(r"[0-9a-f]{40}(?:[0-9a-f]{24})?", value), "pass a full lowercase Git revision")
    require(git("rev-parse", "--verify", value + "^{commit}").decode().strip() == value,
            "revision is not that exact commit")
    return value


def blob(commit, path):
    entry = git("ls-tree", "-z", commit, "--", path)
    require(entry.startswith((b"100644 blob ", b"100755 blob ")) and entry.endswith(b"\0"),
            "missing or linked source at pinned revision: " + path)
    head, name = entry[:-1].split(b"\t", 1)
    require(name.decode("utf-8") == path, "Git returned an unexpected path")
    oid = head.split(b" ")[-1].decode("ascii")
    require(int(git("cat-file", "-s", oid)) <= MAX_SIZE, "oversized pinned source")
    return canonical(git("cat-file", "blob", oid))


class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.lang = ""
        self.styles, self.scripts, self.csp, self.referrer = [], [], [], []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        require(len(a) == len(attrs), "duplicate HTML attribute")
        require(not any(k.startswith("on") for k in a), "unexpected inline event handler")
        require(tag not in {"base", "iframe", "object", "embed", "img", "audio", "video", "source"},
                "unexpected embedded asset")
        if tag == "html":
            self.lang = a.get("lang", "")
        elif tag == "script":
            self.scripts.append(a.get("src", ""))
        elif tag == "link":
            require(a.get("rel") == "stylesheet", "unexpected link resource")
            self.styles.append(a.get("href", ""))
        elif tag == "meta":
            h = a.get("http-equiv", "").lower()
            require(not h or h == "content-security-policy", "unexpected HTTP-equivalent directive")
            if h:
                self.csp.append(a.get("content", ""))
            if a.get("name", "") == "referrer":
                self.referrer.append(a.get("content", ""))
        elif tag == "form":
            require(not a.get("action") and not a.get("target"), "unexpected form destination")
        elif tag == "a" and a.get("href"):
            require(a["href"] == "../local-quote-preview/index.html" and a.get("target") == "_blank"
                    and {"noopener", "noreferrer"} <= set(a.get("rel", "").split()), "unexpected URL link")


def validate_pages(files):
    for area, scripts in PAGES.items():
        p = Page()
        p.feed(files[f"web/{area}/index.html"].decode("utf-8"))
        p.close()
        require(p.lang == "te" and tuple(p.scripts) == scripts and p.styles == ["style.css"],
                "expected Telugu default and explicit asset list: " + area)
        require(len(p.csp) == 1 and p.referrer == ["no-referrer"], "missing document policies: " + area)
        require({"default-src 'none'", "connect-src 'none'", "form-action 'none'", "base-uri 'none'"}
                <= {v.strip() for v in p.csp[0].split(";")}, "offline policy is incomplete: " + area)


def build_payload(commit):
    files = {name: blob(commit, src) for name, src in SOURCES.items()}
    validate_pages(files)
    browser_gates = {area: dig(blob(commit, script)) for area, script in BROWSER_TESTS.items()}
    files[MANIFEST] = as_json({
        "format": 1, "product": "SahayakAI", "edition": "Open business practice",
        "source_commit": commit, "entry": ENTRY, "optional_companion": COMPANION,
        "transport": "offline files", "demo_data": "fictional", "intake": "local_rules_not_model",
        "out_of_scope": ["voice capture", "real prices or quotes", "provider activity", "financial actions",
                         "official determinations", "hosting", "Android device", "field usability certification"],
        "browser_gate_source_sha256": browser_gates,
        "asset_sha256": {n: dig(v) for n, v in files.items()},
    })
    files[SUMS] = "".join(f"{dig(files[n])}  {n}\n" for n in sorted(files)).encode("utf-8")
    return files


def zip_bytes(files):
    raw = BytesIO()
    with ZipFile(raw, "w", compression=ZIP_STORED, allowZip64=False) as z:
        for name, data in sorted(files.items()):
            i = ZipInfo(name, date_time=EPOCH)
            i.create_system = 3
            i.external_attr = 0o100644 << 16
            z.writestr(i, data)
    return raw.getvalue()


def extract_exact(path, expected, *, pristine=None):
    stamped = zip_bytes(expected)
    require(path.is_file() and path.stat().st_size == len(stamped), "unexpected archive size")
    raw = path.read_bytes()
    require(stamped == raw, "not the exact reproducible archive for this commit")
    with ZipFile(BytesIO(raw)) as z:
        require(Counter(z.namelist()) == Counter(expected.keys()), "unexpected or duplicate archive members")
        for i in z.infolist():
            require(i.file_size == len(expected[i.filename]) and i.compress_type == ZIP_STORED,
                    "archive member mismatch")
            data = z.read(i)
            require(data == expected[i.filename], "archive content changed")
            if pristine is not None:
                dest = within(pristine / i.filename, pristine)
                dest.parent.mkdir(parents=True, exist_ok=True)
                with dest.open("xb") as f:
                    f.write(data)
    return dig(raw)


def chrome_checks(commit, pristine, temp):
    out = {}
    for area, relative in BROWSER_TESTS.items():
        script = within(ROOT / relative, ROOT)
        require(script.is_file() and script.stat().st_size <= MAX_SIZE
                and canonical(script.read_bytes()) == blob(commit, relative),
                "working browser test differs from the pinned revision: " + area)
        check = subprocess.run(["node", str(script), str(pristine / "web" / area)], cwd=ROOT,
                               env=tool_env(temp), check=True, timeout=180, stdout=subprocess.PIPE)
        report = json.loads(check.stdout.decode("utf-8"))
        require(report.get("result") == "passed" and report.get("entry") == "offline file"
                and isinstance(report.get("browser"), str) and report["browser"].startswith("Chrome ")
                and isinstance(report.get("runs"), list) and report["runs"],
                "missing actual Chrome file-entry evidence: " + area)
        if area == "open-business-intake":
            require(report.get("integratedQuoteLink") is True,
                    "intake browser evidence did not verify the isolated companion link")
        out[area] = report
    return out


def verify_or_build(commit, output=None, existing=None):
    files = build_payload(commit)
    staging_pool = within(POOL)
    staging_pool.mkdir(parents=True, exist_ok=True)
    # Dedicated in-repo scratch, never an installed browser's existing profile.
    scratch = within(Path(tempfile.mkdtemp(prefix="gate-", dir=staging_pool)), staging_pool)
    try:
        pristine = within(scratch / "extract", scratch)
        pristine.mkdir()
        temp = within(scratch / "tmp", scratch)
        temp.mkdir()
        if existing is None:
            candidate = within(scratch / "candidate.zip", scratch)
            candidate.write_bytes(zip_bytes(files))
        else:
            candidate = existing
        expected_hash = extract_exact(candidate, files, pristine=pristine)
        proof = chrome_checks(commit, pristine, temp)
        if output is not None:
            output.mkdir(parents=True, exist_ok=True)
            deliverable = within(output / f"SahayakAI-open-business-{commit[:12]}.zip")
            if deliverable.exists():
                require(extract_exact(deliverable, files) == expected_hash, "existing artifact differs")
            else:
                with deliverable.open("xb") as f:
                    f.write(candidate.read_bytes())
                require(extract_exact(deliverable, files) == expected_hash, "deliverable copy differs")
        else:
            deliverable = candidate
        print(json.dumps({"result": "passed", "archive": str(deliverable), "sha256": expected_hash,
                          "bytes": deliverable.stat().st_size, "members": len(files), "revision": commit,
                          "browser_verification": proof}, ensure_ascii=False, indent=2))
    finally:
        # Revalidate computed absolute directory before recursive scratch cleanup.
        if within(scratch, staging_pool) == scratch and scratch.parent == staging_pool and scratch.name.startswith("gate-"):
            shutil.rmtree(scratch)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    actions = p.add_subparsers(dest="command", required=True)
    for label, argument in (("build", "--out-dir"), ("verify", "--archive")):
        a = actions.add_parser(label)
        a.add_argument("--revision", required=True)
        a.add_argument(argument, required=True, type=Path)
    a = p.parse_args()
    if a.command == "build":
        output = within(a.out_dir, allow_parent=True)
        verify_or_build(revision(a.revision), output=output)
    else:
        archive = within(a.archive)
        verify_or_build(revision(a.revision), existing=archive)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, BadZipFile, KeyError, OSError, subprocess.SubprocessError) as exc:
        sys.exit("Release refused: " + str(exc))
