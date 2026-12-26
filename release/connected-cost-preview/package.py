"""Build and verify the four connected SahayakAI practice surfaces at one pinned commit."""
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
from zipfile import BadZipFile, ZipFile, ZipInfo, ZIP_STORED


ROOT = Path(__file__).resolve().parents[2]
RELEASE = "release/connected-cost-preview/"
OUTPUT = ("frontend", "test-results", "connected-cost-preview-release")
PAGES = {
    "open-business-intake": ("intake.js", "operations.js", "operations-view.js", "app.js"),
    "local-quote-preview": ("quote.js", "app.js"),
    "first-customer-practice": ("test-plan.js", "view.js", "app.js"),
    "business-cost-practice": ("cost-handoff.js", "cost-view.js", "app.js"),
}
MAIN = "open-business-intake"
COST = "business-cost-practice"
COST_QUOTE_ENTRY = "../local-quote-preview/quote.js"
COST_QUOTE_MEMBER = "web/local-quote-preview/quote.js"
ENTRY = f"web/{MAIN}/index.html"
START = "START-HERE.txt"
FILES = {
    **{f"web/{area}/{name}": f"frontend/{area}/{name}"
       for area, scripts in PAGES.items() for name in ("index.html", "style.css", *scripts)},
    START: RELEASE + START,
}
SMOKE = {area: f"frontend/{area}/smoke.cjs" for area in PAGES}
BUILDER = RELEASE + "package.py"
LINKS = {"../local-quote-preview/index.html", "../first-customer-practice/index.html",
         "../business-cost-practice/index.html"}
INTEGRATION_PROOFS = ("integratedQuoteLink", "integratedFirstCustomerLink", "integratedOperations",
                      "integratedCostLink")
PROCESS_ENV = {
    "PATH", "PATHEXT", "SYSTEMROOT", "SYSTEMDRIVE", "COMSPEC", "WINDIR",
    "PROGRAMFILES", "PROGRAMFILES(X86)", "PROGRAMW6432", "LANG", "LC_ALL",
}
BLOB_LIMIT = 512 * 1024
ZIP_TIME = (1980, 1, 1, 0, 0, 0)
RUN_MATRIX = {("te", 360, 800), ("te", 1366, 768), ("en", 1280, 800)}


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
    def __init__(self, area):
        super().__init__()
        self.area = area
        self.lang = []
        self.scripts = []
        self.styles = []
        self.policies = []
        self.referrer = []
        self.in_script = False

    def handle_starttag(self, tag, pairs):
        attrs = dict(pairs)
        require(len(attrs) == len(pairs), f"duplicate attribute on {tag}")
        require(not any(k.startswith("on") for k in attrs), f"inline handler on {tag}")
        require(tag not in {"base", "iframe", "object", "embed", "frame", "img", "audio",
                            "video", "source", "style", "picture", "portal"},
                f"unexpected embedded content: {tag}")
        require(not set(attrs) & {"srcset", "poster", "background", "ping", "formaction", "formtarget"},
                f"unexpected delivery attribute on {tag}")
        if tag not in {"script", "link", "a"}:
            require(not set(attrs) & {"src", "href"}, f"unexpected resource attribute on {tag}")
        if tag == "html":
            self.lang.append(attrs.get("lang"))
        elif tag == "script":
            require(set(attrs) == {"defer", "src"} and attrs["defer"] is None and not self.in_script,
                    "only sibling deferred scripts are allowed")
            self.scripts.append(attrs["src"])
            self.in_script = True
        elif tag == "link":
            require(set(attrs) == {"rel", "href"} and attrs["rel"] == "stylesheet",
                    "only the sibling stylesheet is allowed")
            self.styles.append(attrs["href"])
        elif tag == "meta":
            http_equiv = (attrs.get("http-equiv") or "").lower()
            require(http_equiv in {"", "content-security-policy"}, "unexpected http-equiv")
            if http_equiv:
                self.policies.append(attrs.get("content", ""))
            if attrs.get("name") == "referrer":
                self.referrer.append(attrs.get("content"))
        elif tag == "form":
            require(not set(attrs) & {"action", "target", "method", "enctype"},
                    "forms must have no configured destination")
        elif tag == "a" and "href" in attrs:
            require(self.area == MAIN and attrs["href"] in LINKS and attrs.get("target") == "_blank"
                    and set((attrs.get("rel") or "").split()) == {"noopener", "noreferrer"},
                    "unexpected clickable destination")

    def handle_data(self, text):
        require(not self.in_script or not text.strip(), "inline script is unexpected")

    def handle_endtag(self, tag):
        if tag == "script":
            self.in_script = False


def check_entry(area, data):
    parsed = Entry(area)
    parsed.feed(data.decode("utf-8"))
    parsed.close()
    require(not parsed.in_script and parsed.lang == ["te"], f"expected one Telugu entry for {area}")
    # Exactly one known sibling dependency is allowed on the cost surface.
    # It refers to the already-allowlisted archive member, not a new Git path.
    scripts = ((COST_QUOTE_ENTRY,) if area == COST else ()) + PAGES[area]
    require(tuple(parsed.scripts) == scripts, f"unexpected script dependencies/order for {area}")
    require(parsed.styles == ["style.css"], f"unexpected stylesheet dependencies for {area}")
    require(len(parsed.policies) == 1 and parsed.referrer == ["no-referrer"],
            f"expected exactly one offline CSP and no-referrer policy for {area}")
    csp = {}
    for directive in parsed.policies[0].split(";"):
        words = directive.split()
        if words:
            require(words[0] not in csp, f"duplicate CSP directive: {words[0]}")
            csp[words[0]] = set(words[1:])
    source = {"'self'", "file:"}
    expected = {
        "default-src": {"'none'"}, "script-src": source, "style-src": source,
        "connect-src": {"'none'"}, "form-action": {"'none'"}, "base-uri": {"'none'"}, "object-src": {"'none'"},
    }
    require(csp == expected, f"unexpected CSP for {area}")


def hashes(files):
    return {name: sha(files[name]) for name in sorted(files)}


def assembled(revision, builder):
    require(FILES.get(COST_QUOTE_MEMBER) == "frontend/local-quote-preview/quote.js",
            "the only shared quote script must be the pinned sibling member")
    payload = {dst: blob(revision, src) for dst, src in FILES.items()}
    for area in PAGES:
        check_entry(area, payload[f"web/{area}/index.html"])
    runners = {area: blob(revision, source) for area, source in SMOKE.items()}
    metadata = {
        "format": 1, "product": "SahayakAI", "edition": "Offline connected cost preview",
        "commit": revision, "entry_point": ENTRY, "builder_sha256": sha(builder),
        "optional_entries": [f"web/{area}/index.html" for area in PAGES if area != MAIN],
        "scope": ["user-authored business intake", "in-page operating rehearsal",
                  "fictional delivered-quote comparison", "fictional first-customer exercise",
                  "fictional business cost practice with explicit quote use or removal"],
        "shared_local_script": {"consumer": f"web/{COST}/index.html",
                                "relative_src": COST_QUOTE_ENTRY, "member": COST_QUOTE_MEMBER,
                                "source": FILES[COST_QUOTE_MEMBER]},
        "privacy": "Fictional input; no ongoing account, auth, networking or founder records.",
        "limits": ["local rules, not a live model", "no live voice or sensor capture",
                   "no verified local prices, rules, demand or eligibility",
                   "no payments, applications, contacting or orders",
                   "no physical phone, Android or field research claim"],
        "browser_gate": {
            "required": True,
            "expected_integration": list(INTEGRATION_PROOFS),
            "runners": {area: {"source": SMOKE[area], "sha256": sha(runners[area])} for area in PAGES},
            "required_desktop_viewports": [
                {"language": lang, "width": width, "height": height}
                for lang, width, height in sorted(RUN_MATRIX)
            ],
            "claim": "The release command reports actual Chrome evidence separately.",
        },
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
    return payload, data.getvalue(), runners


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


def check_report(area, report):
    require(isinstance(report, dict) and report.get("result") == "passed"
            and isinstance(report.get("browser"), str) and report["browser"].startswith("Chrome ")
            and report.get("entry") == "offline file"
            and isinstance(report.get("runs"), list) and report["runs"],
            f"fresh-extract gate lacks actual Chrome file-entry proof: {area}")
    runs = report["runs"]
    require(len(runs) == len(RUN_MATRIX)
            and all(isinstance(row, dict) and isinstance(row.get("checks"), list) and row["checks"]
                    and all(isinstance(item, str) and item.strip() for item in row["checks"])
                    for row in runs)
            and {(row.get("language"), row.get("width"), row.get("height")) for row in runs} == RUN_MATRIX,
            f"fresh-extract browser gate missed the required viewport matrix: {area}")
    if area == MAIN:
        for key in INTEGRATION_PROOFS:
            require(report.get(key) is True and all(row.get(key) is True for row in runs),
                    f"intake integration proof absent in one or more runs: {key}")
    return report


def verify_browser(archive, expected, runner, area, out):
    # Re-extract all three surfaces for each independent gate: a suite never
    # inherits DOM, browser profile, or extracted file edits from another suite.
    with tempfile.TemporaryDirectory(prefix=f"gate-{area}-", dir=out) as temp:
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
            # Windows Chrome needs OS home metadata to recognize a nondefault
            # Playwright profile. Pinned suites create their own repo scratch.
            env.update({k: os.environ[k] for k in ("HOME", "USERPROFILE", "LOCALAPPDATA", "APPDATA")
                        if k in os.environ})
        else:
            env["HOME"] = str(private)
        env.update(CI="1", PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD="1")
        p = subprocess.run(
            ["node", str(pinned_harness), str(extracted / "web" / area)], cwd=ROOT,
            env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=False, timeout=180,
        )
        if p.returncode:
            reason = p.stderr.decode("utf-8", errors="replace")
            print(reason.replace(str(scratch), "<test-scratch>")[:1700], file=sys.stderr)
            raise ValueError(f"fresh-extract Chrome gate failed for {area} (exit {p.returncode})")
        report = json.loads(p.stdout.decode("utf-8"))
        return check_report(area, report)


def existing_bytes(path, expected):
    try:
        ordinary = is_plain(path)
    except FileNotFoundError:
        return None
    require(ordinary and path.resolve() == path, "output path is linked or not an ordinary file")
    require(path.stat().st_size == len(expected), "existing artifact size differs; refusing overwrite")
    archive = path.read_bytes()
    require(archive == expected, "existing artifact differs from the pinned archive; refusing overwrite")
    return archive


def run(action, revision):
    revision = exact_revision(revision)
    builder = blob(revision, BUILDER)
    require(canonical_text(Path(__file__).read_bytes(), BUILDER) == builder,
            "working packager does not match the nominated commit")
    expected, candidate, runners = assembled(revision, builder)
    out = output_directory()
    path = out / f"SahayakAI-connected-cost-{revision[:12]}.zip"
    existing = existing_bytes(path, candidate)
    if action == "verify":
        require(existing is not None, "pinned archive not found; run build first")
    archive = candidate if existing is None else existing
    reports = {}
    for area in PAGES:
        reports[area] = verify_browser(archive, expected, runners[area], area, out)
    if action == "build" and existing is None:
        with path.open("xb") as handle:
            handle.write(archive)
    print(json.dumps({
        "result": "passed", "archive": str(path), "sha256": sha(archive), "bytes": len(archive),
        "members": len(expected), "revision": revision, "browser_verification": reports,
    }, ensure_ascii=True, sort_keys=True))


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
    except (ValueError, OSError, subprocess.SubprocessError, BadZipFile) as issue:
        sys.exit(f"Release refused: {issue}")
