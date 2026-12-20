"""Build and check the standalone SahayakAI founder practice ZIP from a pinned commit."""
from __future__ import annotations

import argparse
from collections import Counter
import hashlib
from html.parser import HTMLParser
from io import BytesIO
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import sys
import tempfile
from zipfile import ZipFile, ZipInfo, ZIP_STORED


ROOT = Path(__file__).resolve().parents[2]
APP = "frontend/founder-mock/"
RELEASE = "release/founder-mock/"
OUTPUT = ("frontend", "test-results", "founder-mock-release")
WEB = ("app.js", "estimate.js", "index.html", "style.css")
ENTRY = "web/index.html"
FILES = {**{"web/" + name: APP + name for name in WEB}, "START-HERE.txt": RELEASE + "START-HERE.txt"}
SMOKE = APP + "smoke.cjs"
BUILDER = RELEASE + "package.py"
PROCESS_ENV = {
    "PATH", "PATHEXT", "SYSTEMROOT", "SYSTEMDRIVE", "COMSPEC", "WINDIR",
    "PROGRAMFILES", "PROGRAMFILES(X86)", "PROGRAMW6432", "LANG", "LC_ALL",
}
BLOB_LIMIT = 512 * 1024
ZIP_TIME = (1980, 1, 1, 0, 0, 0)
RUN_MATRIX = {("te", 360, 800), ("te", 1366, 768), ("hi", 390, 844), ("en", 1280, 800)}


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def process_env():
    return {k: os.environ[k] for k in PROCESS_ENV if k in os.environ}


def git(*args):
    # No externally selected repo/config, replacement refs, optional locks, or lazy fetch.
    env = process_env()
    env.update(GIT_TERMINAL_PROMPT="0", GIT_NO_LAZY_FETCH="1", GIT_OPTIONAL_LOCKS="0",
               GIT_CONFIG_NOSYSTEM="1", GIT_CONFIG_GLOBAL=os.devnull)
    p = subprocess.run(
        ["git", "--no-pager", "--no-replace-objects", "-C", str(ROOT), *args],
        env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=False, timeout=20,
    )
    require(p.returncode == 0, f"Git failed at {args[0]} (exit {p.returncode})")
    return p.stdout


def exact_revision(revision):
    require(re.fullmatch(r"[0-9a-f]{40}(?:[0-9a-f]{24})?", revision),
            "provide the full lowercase Git commit ID")
    observed = git("rev-parse", "--verify", revision + "^{commit}").decode("ascii").strip()
    require(observed == revision, "revision is not the exact commit ID")
    return revision


def blob(rev, name):
    entry = git("ls-tree", "-z", rev, "--", name)
    require(entry.count(b"\0") == 1, f"missing or ambiguous approved file: {name}")
    head, entry_name = entry[:-1].split(b"\t", 1)
    mode, kind, oid = head.decode("ascii").split(" ")
    require(mode in {"100644", "100755"} and kind == "blob" and entry_name.decode("utf-8") == name,
            f"not an ordinary approved file: {name}")
    size = int(git("cat-file", "-s", oid))
    require(0 < size <= BLOB_LIMIT, f"empty or oversized approved file: {name}")
    data = git("cat-file", "blob", oid)
    require(len(data) == size, f"Git blob size mismatch: {name}")
    return canonical_text(data, name)


def canonical_text(data, name):
    normalized = data.decode("utf-8").replace("\r\n", "\n")
    require("\0" not in normalized and "\r" not in normalized and not normalized.startswith("\ufeff"),
            f"invalid UTF-8 text asset: {name}")
    return normalized.encode("utf-8")


class Entry(HTMLParser):
    def __init__(self):
        super().__init__()
        self.scripts = []
        self.styles = []
        self.policies = []

    def handle_starttag(self, tag, pairs):
        attrs = dict(pairs)
        require(len(attrs) == len(pairs), f"duplicate attribute on {tag}")
        require(not any(key.startswith("on") for key in attrs), f"inline handler on {tag}")
        require(tag not in {"base", "form", "iframe", "object", "embed", "link-to", "frame"},
                f"unexpected embedded content: {tag}")
        if tag == "script":
            require(set(attrs) == {"defer", "src"}, "only two sibling deferred scripts are allowed")
            self.scripts.append(attrs["src"])
        elif tag == "link":
            require(set(attrs) == {"rel", "href"} and attrs["rel"] == "stylesheet",
                    "only the sibling stylesheet is allowed")
            self.styles.append(attrs["href"])
        elif tag == "meta":
            http_equiv = (attrs.get("http-equiv") or "").lower()
            require(http_equiv in {"", "content-security-policy"}, "unexpected http-equiv")
            if http_equiv:
                self.policies.append(attrs.get("content", ""))


def check_entry(data):
    parsed = Entry()
    parsed.feed(data.decode("utf-8"))
    parsed.close()
    require(parsed.scripts == ["estimate.js", "app.js"], "unexpected script dependencies/order")
    require(parsed.styles == ["style.css"], "unexpected stylesheet dependencies")
    require(len(parsed.policies) == 1, "expected precisely one Content Security Policy")
    csp = {}
    for directive in parsed.policies[0].split(";"):
        words = directive.split()
        if words:
            require(words[0] not in csp, f"duplicate Content Security Policy directive: {words[0]}")
            csp[words[0]] = set(words[1:])
    source = {"'self'", "file:"}
    expected = {
        "default-src": {"'none'"}, "script-src": source, "style-src": source,
        "connect-src": {"'none'"}, "form-action": {"'none'"}, "base-uri": {"'none'"}, "object-src": {"'none'"},
    }
    require(csp == expected, "unexpected Content Security Policy")


def hashes(files):
    return {name: sha(files[name]) for name in sorted(files)}


def assembled(revision, builder):
    payload = {dst: blob(revision, src) for dst, src in FILES.items()}
    check_entry(payload[ENTRY])
    smoke = blob(revision, SMOKE)
    metadata = {
        "format": 1, "product": "SahayakAI", "edition": "Local founder practice",
        "commit": revision, "entry_point": ENTRY, "builder_sha256": sha(builder),
        "kind": "synthetic business rehearsal, no live services",
        "scope": ["locality/customer hypothesis", "operating estimate", "optional funding rehearsal"],
        "limitations": ["not verified local facts", "not eligibility or offers", "no speech capture",
                        "no real records or submissions", "no physical phone or Android claim"],
        "browser_gate": {"required": True, "runner_source": SMOKE, "runner_sha256": sha(smoke),
                         "required_desktop_viewports": [
                             {"language": lang, "width": width, "height": height}
                             for lang, width, height in sorted(RUN_MATRIX)
                         ],
                         "claim": "See the separate run output for browser/device coverage."},
        "files_sha256": hashes(payload),
    }
    payload["BUILD.json"] = (json.dumps(metadata, indent=2, sort_keys=True) + "\n").encode()
    payload["SHA256SUMS.txt"] = "".join(
        f"{h}  {name}\n" for name, h in hashes(payload).items()
    ).encode("ascii")
    data = BytesIO()
    with ZipFile(data, "w", compression=ZIP_STORED, allowZip64=False) as zf:
        for name in sorted(payload):
            entry = ZipInfo(name, date_time=ZIP_TIME)
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            zf.writestr(entry, payload[name])
    return payload, data.getvalue(), smoke


def is_plain(path, *, directory=False):
    mode = path.lstat()
    reparse = getattr(stat, "FILE_ATTRIBUTE_REPARSE_POINT", 0)
    if getattr(mode, "st_file_attributes", 0) & reparse:
        return False
    return stat.S_ISDIR(mode.st_mode) if directory else stat.S_ISREG(mode.st_mode) and mode.st_nlink == 1


def output_directory():
    # Inspect only the known ignored path, reject links and junctions, and never
    # redirect the release to a checkout sibling or to a caller-provided folder.
    p = ROOT
    for item in OUTPUT:
        p = p / item
        try:
            p.mkdir(exist_ok=True)
        except FileExistsError:
            raise ValueError("release folder component is not a directory") from None
        require(is_plain(p, directory=True) and p.resolve() == p,
                "release folder is linked or not an ordinary directory")
    return p


def extract_fresh(archive, expected, dest):
    with ZipFile(BytesIO(archive)) as zf:
        require(Counter(zf.namelist()) == Counter(expected.keys()), "unexpected or duplicated ZIP member")
        for info in zf.infolist():
            name = info.filename
            require(info.file_size == len(expected[name]) and info.compress_type == ZIP_STORED,
                    f"unexpected ZIP metadata: {name}")
            data = zf.read(info)
            require(data == expected[name], f"changed ZIP member: {name}")
            # Paths come strictly from the reviewed map above, not archive-provided input.
            path = dest / name
            path.parent.mkdir(parents=True, exist_ok=True)
            with path.open("xb") as out:
                out.write(data)


def verify_browser(archive, expected, runner, out):
    with tempfile.TemporaryDirectory(prefix="check-", dir=out) as temp:
        scratch = Path(temp)
        extracted = scratch / "extracted"
        extract_fresh(archive, expected, extracted)
        pinned_harness = scratch / "smoke.cjs"
        with pinned_harness.open("xb") as handle:
            handle.write(runner)
        private = scratch / "private-process"
        private.mkdir()
        env = process_env()
        env.update({k: str(private) for k in ("TMP", "TEMP", "TMPDIR")})
        if os.name == "nt":
            # Windows Chrome needs its real OS home metadata to recognize the
            # custom Playwright profile as non-default. The pinned harness
            # creates that new profile under the repository's ignored scratch.
            env.update({k: os.environ[k] for k in ("HOME", "USERPROFILE", "LOCALAPPDATA", "APPDATA")
                        if k in os.environ})
        else:
            env["HOME"] = str(private)
        env.update(CI="1", PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD="1")
        p = subprocess.run(
            ["node", str(pinned_harness), str(extracted / "web")], cwd=ROOT,
            env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=False, timeout=180,
        )
        if p.returncode:
            reason = p.stderr.decode("utf-8", errors="replace")
            print(reason.replace(str(scratch), "<test-scratch>")[:1400], file=sys.stderr)
            raise ValueError(f"fresh-extract browser gate failed (exit {p.returncode})")
        result = json.loads(p.stdout.decode("utf-8"))
        require(isinstance(result, dict) and result.get("result") == "passed"
                and isinstance(result.get("browser"), str) and result["browser"].strip()
                and result.get("entry") == "offline file"
                and isinstance(result.get("runs"), list) and bool(result["runs"]),
                "fresh-extract browser gate omitted the pass, browser, offline entry or run details")
        runs = result["runs"]
        require(len(runs) == len(RUN_MATRIX)
                and all(isinstance(row, dict) and isinstance(row.get("checks"), list) and row["checks"]
                        for row in runs)
                and {(row.get("language"), row.get("width"), row.get("height")) for row in runs} == RUN_MATRIX,
                "fresh-extract browser gate did not cover the required viewport matrix")
        return result


def artifact_present(path, expected):
    try:
        ordinary = is_plain(path)
    except FileNotFoundError:
        return False
    require(ordinary and path.resolve() == path, "output path is linked or not an ordinary file")
    require(path.stat().st_size == len(expected) and path.read_bytes() == expected,
            "output already exists but is not the pinned archive; do not overwrite it")
    return True


def run(action, revision):
    revision = exact_revision(revision)
    builder = blob(revision, BUILDER)
    require(canonical_text(Path(__file__).read_bytes(), BUILDER) == builder,
            "working packager does not match the nominated commit")
    expected, archive, runner = assembled(revision, builder)
    out = output_directory()
    path = out / f"SahayakAI-founder-mock-{revision[:12]}.zip"
    present = artifact_present(path, archive)
    if action == "verify":
        require(present, "pinned archive not found; run build first")
    result = verify_browser(archive, expected, runner, out)
    if action == "build" and not present:
        with path.open("xb") as handle:
            handle.write(archive)
    print(path)
    print(f"{sha(archive)}  bytes={len(archive)}  files={len(expected)}  commit={revision}")
    print(json.dumps(result, ensure_ascii=True, sort_keys=True))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="action", required=True)
    for action, help_text in (("build", "verify a fresh extraction and create the pinned archive"),
                              ("verify", "compare the archive and rerun its fresh browser gate")):
        cmd = sub.add_parser(action, help=help_text)
        cmd.add_argument("--revision", required=True, help="exact full Git commit ID")
    options = parser.parse_args()
    run(options.action, options.revision)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, subprocess.SubprocessError) as issue:
        sys.exit(f"Release refused: {issue}")
