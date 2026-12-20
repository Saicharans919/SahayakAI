"""Build and verify the offline founder-clarification SahayakAI preview at one pinned commit."""
from __future__ import annotations

import argparse
from collections import Counter
from contextlib import contextmanager
import hashlib
from html.parser import HTMLParser
from io import BytesIO
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import sys
import tempfile
from zipfile import BadZipFile, ZipFile, ZipInfo, ZIP_STORED


SCRIPT = Path(os.path.abspath(__file__))
ROOT = SCRIPT.parents[2]
RELEASE = "release/founder-clarification-preview/"
OUTPUT = ("frontend", "test-results", "founder-clarification-preview-release")
MAIN = "open-business-intake"
EVIDENCE = "evidence-checklist"
DELIVERY = "evidence-delivery-area"
CLARIFICATION = "desired-decision"
COMPANION = "companion-ui-language"
WRITTEN = "written-quote-review"
ORDER = "first-order-close"
VERNACULAR = "vernacular-clues"
TYPED_CLEAR = "typed-clear"
PRIVACY = "localized-privacy"
HANDOVER = "handover-local-numbers"
QUOTE = "local-quote-preview"
CUSTOMER = "first-customer-practice"
COST = "business-cost-practice"
EVIDENCE_OMISSIONS = ("evidence-checklist.js", "evidence-view.js")
WRITTEN_OMISSIONS = ("evidence-record.js", "evidence-record-view.js")
ORDER_OMISSIONS = ("first-order-close.js", "first-order-close-view.js")
VERNACULAR_HELPER = "vernacular-clues.js"
TYPED_CLEAR_HELPER = "typed-clear-intent.js"
HANDOVER_HELPER = "local-handover-numbers.js"
SHARED_NUMBER_HELPER = "local-numbers.js"
HANDOVER_OMISSIONS = (HANDOVER_HELPER, SHARED_NUMBER_HELPER)
OMISSIONS = {
    EVIDENCE: ("failSoftOmissions", EVIDENCE_OMISSIONS),
    WRITTEN: ("failSoftWrittenQuoteOmissions", WRITTEN_OMISSIONS),
    ORDER: ("failSoftFirstOrderCloseOmissions", ORDER_OMISSIONS),
    VERNACULAR: ("failSoftVernacularOmissions", (VERNACULAR_HELPER,)),
    TYPED_CLEAR: ("failSoftTypedClearOmissions", (TYPED_CLEAR_HELPER,)),
    HANDOVER: ("failSoftHandoverNumberOmissions", HANDOVER_OMISSIONS),
}
PAGES = {
    MAIN: (VERNACULAR_HELPER, "intake.js", "operations.js", "operations-view.js", "next-step.js",
           *EVIDENCE_OMISSIONS, *WRITTEN_OMISSIONS, *ORDER_OMISSIONS, TYPED_CLEAR_HELPER, "app.js"),
    QUOTE: ("quote.js", "app.js"),
    CUSTOMER: ("test-plan.js", "view.js", HANDOVER_HELPER, "app.js"),
    COST: ("cost-handoff.js", "cost-view.js", "app.js"),
}
QUOTE_ENTRY = "../local-quote-preview/quote.js"
QUOTE_MEMBER = "web/local-quote-preview/quote.js"
NUMBERS_ENTRY = f"../locale-readiness/{SHARED_NUMBER_HELPER}"
NUMBERS_MEMBER = f"web/locale-readiness/{SHARED_NUMBER_HELPER}"
PAGE_ORDER = {
    QUOTE: ("quote.js", NUMBERS_ENTRY, "app.js"),
    CUSTOMER: ("test-plan.js", "view.js", NUMBERS_ENTRY, HANDOVER_HELPER, "app.js"),
    COST: (QUOTE_ENTRY, "cost-handoff.js", NUMBERS_ENTRY, "cost-view.js", "app.js"),
}
SHARED_SCRIPTS = ((QUOTE, NUMBERS_ENTRY, NUMBERS_MEMBER), (CUSTOMER, NUMBERS_ENTRY, NUMBERS_MEMBER),
                  (COST, QUOTE_ENTRY, QUOTE_MEMBER), (COST, NUMBERS_ENTRY, NUMBERS_MEMBER))
MEMBER_COUNT = 34
VIEWPORT_RUN_COUNT = 54
OMISSION_RUN_COUNT = 10
ENTRY = f"web/{MAIN}/index.html"
START = "START-HERE.txt"
FILES = {
    **{f"web/{area}/{name}": f"frontend/{area}/{name}"
       for area, scripts in PAGES.items() for name in ("index.html", "style.css", *scripts)},
    NUMBERS_MEMBER: "frontend/locale-readiness/local-numbers.js",
    START: RELEASE + START,
}
SUITES = {
    MAIN: (MAIN, "smoke.cjs"),
    EVIDENCE: (MAIN, "smoke-evidence.cjs"),
    DELIVERY: (MAIN, "smoke-evidence-delivery.cjs"),
    CLARIFICATION: (MAIN, "smoke-desired-decision.cjs"),
    COMPANION: (MAIN, "smoke-companion-locale.cjs"),
    WRITTEN: (MAIN, "smoke-evidence-record.cjs"),
    ORDER: (MAIN, "smoke-first-order-close.cjs"),
    PRIVACY: (MAIN, "smoke-localized-privacy.cjs"),
    VERNACULAR: (MAIN, "smoke-vernacular-clues.cjs"),
    TYPED_CLEAR: (MAIN, "smoke-typed-clear.cjs"),
    QUOTE: (QUOTE, "smoke-local-numbers.cjs"),
    CUSTOMER: (CUSTOMER, "smoke.cjs"),
    HANDOVER: (CUSTOMER, "smoke-handover-numbers.cjs"),
    COST: (COST, "smoke.cjs"),
}
SMOKE = {suite: f"frontend/{area}/{name}" for suite, (area, name) in SUITES.items()}
BUILDER = RELEASE + "package.py"
LINKS = {"../local-quote-preview/index.html", "../first-customer-practice/index.html",
         "../business-cost-practice/index.html"}
PROOFS = {
    MAIN: ("integratedQuoteLink", "integratedFirstCustomerLink", "integratedOperations",
           "integratedCostLink", "integratedNextStep"),
    EVIDENCE: ("integratedEvidenceChecklist",),
    DELIVERY: ("integratedDeliveryArea",),
    CLARIFICATION: ("integratedClarificationChoices",),
    COMPANION: ("companionUiLanguage",),
    WRITTEN: ("integratedWrittenQuoteReview",),
    ORDER: ("integratedFirstOrderClose",),
    PRIVACY: ("integratedLocalizedPrivacy",),
    VERNACULAR: ("integratedVernacularClues", "integratedColloquialPlanningOffice"),
    TYPED_CLEAR: ("integratedTypedClear",),
    HANDOVER: ("integratedHandoverLocalNumbers",),
    QUOTE: ("integratedQuoteLocalNumbers",),
    COST: ("integratedLocalNumbers",),
}
PROCESS_ENV = {
    "PATH", "PATHEXT", "SYSTEMROOT", "SYSTEMDRIVE", "COMSPEC", "WINDIR",
    "PROGRAMFILES", "PROGRAMFILES(X86)", "PROGRAMW6432", "LANG", "LC_ALL",
}
BLOB_LIMIT = 512 * 1024
ZIP_TIME = (1980, 1, 1, 0, 0, 0)
BASE_MATRIX = frozenset({("te", 360, 800), ("te", 1366, 768), ("en", 1280, 800)})
NATIVE_MATRIX = BASE_MATRIX | {("hi", 390, 844)}
RUN_MATRICES = {suite: BASE_MATRIX if suite in {MAIN, CUSTOMER} else NATIVE_MATRIX for suite in SUITES}
NARROW_ZOOMS = {suite: {("te", 360, 800): 200} for suite in (WRITTEN, ORDER)}
NARROW_TEXT = {suite: {("te", 360, 800): 200} for suite in (HANDOVER, TYPED_CLEAR, DELIVERY, CLARIFICATION)}
COMPANION_CASE_TOTALS = {
    "directLoads": 39, "reloadDefaults": 3, "forcedHistoryRefusals": 3, "normalBackReturns": 3,
}
DELIVERY_MOBILE = frozenset({("te", 360, 800)})
NUMERAL_SUITES = (PRIVACY, QUOTE, HANDOVER, COST)
DIGIT_SCRIPTS = {"te": "telugu", "hi": "devanagari", "en": "latin"}
SAFE_QUESTION_PROOF = {"afterOrder": "retained_exact", "afterEvidence": "retained_exact"}
VERNACULAR_FALLBACK = [
    {"language": lang, "legacy": "ready/first_customer", "kind": kind, "fallback": "clarify/open_question"}
    for lang in ("te", "hi", "en") for kind in ("newFirstBuyer", "newLocalRate")
]
COLLOQUIAL_PROOF = {
    "workflow": "ready/operating_plan", "setup": "ready/cost_plan",
    "officialOffice": "evidence_needed/location_evidence",
    "mixedOfficePolicy": "evidence_needed/multiple_intents", "heldOut": "clarify/open_question",
    "noAutomaticLauncher": True, "missingOperatingRole": True, "referenceNotVerified": True,
    "ordinaryResetNoDialog": True,
}
COLLOQUIAL_FALLBACK = [
    {"language": lang, "kind": kind, "fallback": "clarify/open_question"}
    for lang in ("te", "hi", "en")
    for kind in (("workflow", "setup") if lang == "en" else ("workflow", "setup", "officialOffice"))
]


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
        ["git", "--no-pager", "--no-replace-objects", "-C", str(ROOT),
         "--git-dir", str(ROOT / ".git"), *args],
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
    # Quote, first customer and cost may load only their exact allowlisted sibling scripts.
    scripts = PAGE_ORDER.get(area, PAGES[area])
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
    require(FILES.get(QUOTE_MEMBER) == "frontend/local-quote-preview/quote.js"
            and FILES.get(NUMBERS_MEMBER) == "frontend/locale-readiness/local-numbers.js",
            "shared script references must match the exact pinned members")
    require(len(FILES) + 2 == MEMBER_COUNT, "approved member count drifted")
    require(len(SUITES) == 14 and sum(map(len, RUN_MATRICES.values())) == VIEWPORT_RUN_COUNT
            and len({name for _, names in OMISSIONS.values() for name in names}) == OMISSION_RUN_COUNT,
            "approved browser coverage drifted")
    payload = {dst: blob(revision, src) for dst, src in FILES.items()}
    for area in PAGES:
        check_entry(area, payload[f"web/{area}/index.html"])
    runners = {suite: blob(revision, source) for suite, source in SMOKE.items()}
    metadata = {
        "format": 8, "product": "SahayakAI", "edition": "Offline founder-clarification preview",
        "commit": revision, "entry_point": ENTRY, "builder_sha256": sha(builder),
        "optional_entries": [f"web/{area}/index.html" for area in PAGES if area != MAIN],
        "scope": ["user-authored business intake and fictional next-step cue",
                  "bounded everyday te/hi/en buyer, rate, setup, workflow and office clues; no verified local facts",
                  "an accepted unclassified question alongside a business idea can keep the original clarification or explicitly choose a first-buyer rehearsal or local-price reference; not a relevance judgment",
                  "companion links carry only a one-use te/hi/en interface preference; no draft, locality, receipt or purchase",
                  "explicit typed reset request asks before clearing only this local practice",
                  "localized identifier-shaped input is refused; previously safe form text stays separate",
                  "opt-in in-page checklist for a source type and relevant place role; never a verified fact",
                  "rate-only broad delivery-area entry is separate from selling, operating and sourcing; no raw area handed to an independent sample",
                  "quote-only option to review the terms of a prewritten fictional quote without verified or priced evidence",
                  "in-page operating rehearsal; one optional in-memory fictional first-order close at Finish",
                  "fictional delivered-quote comparison",
                  "fictional first-customer exercise with exact typed time and quantities",
                  "fictional business cost practice",
                  "exact quote and cost numbers in the current Telugu, Hindi and English preview"],
        "preview_languages": ["te", "hi", "en"],
        "shared_local_scripts": [
            {"consumer": f"web/{area}/index.html", "relative_src": ref,
             "member": member, "source": FILES[member]}
            for area, ref, member in SHARED_SCRIPTS
        ],
        "privacy": "Fictional input; no ongoing account, auth, networking or founder records.",
        "limits": ["local rules, not a live model", "no live voice or sensor capture",
                   "no verified local prices, rules, demand or eligibility",
                   "no real payments, orders, ledger entries, applications or contacting",
                   "no physical phone, Android or field research claim"],
        "browser_gate": {
            "required": True,
            "expected_integration": {suite: list(PROOFS.get(suite, ())) for suite in SUITES},
            "runners": {suite: {"source": SMOKE[suite], "sha256": sha(runners[suite]),
                                "entry_point": f"web/{area}/index.html"}
                        for suite, (area, _) in SUITES.items()},
            "required_desktop_viewports": {
                suite: [{"language": lang, "width": width, "height": height}
                        for lang, width, height in sorted(RUN_MATRICES[suite])]
                for suite in SUITES
            },
            "required_digit_scripts": {suite: DIGIT_SCRIPTS for suite in NUMERAL_SUITES},
            "required_safe_question_after_rejected_followup": SAFE_QUESTION_PROOF,
            "required_vernacular_baseline_fallback": VERNACULAR_FALLBACK,
            "required_colloquial_planning_office": COLLOQUIAL_PROOF,
            "required_colloquial_planning_office_fallback": COLLOQUIAL_FALLBACK,
            "required_companion_url_and_history_cases": COMPANION_CASE_TOTALS,
            "required_viewport_run_count": VIEWPORT_RUN_COUNT,
            "required_separate_omission_run_count": OMISSION_RUN_COUNT,
            "required_narrow_zoom": {
                suite: [{"language": lang, "width": width, "height": height, "css_zoom_percent": zoom}
                        for (lang, width, height), zoom in sorted(zooms.items())]
                for suite, zooms in NARROW_ZOOMS.items()
            },
            "required_narrow_text": {
                suite: [{"language": lang, "width": width, "height": height, "root_text_percent": scale}
                        for (lang, width, height), scale in sorted(scales.items())]
                for suite, scales in NARROW_TEXT.items()
            },
            "required_mobile_emulation_and_keyboard_hint": {
                DELIVERY: [{"language": lang, "width": width, "height": height}
                           for lang, width, height in sorted(DELIVERY_MOBILE)]
            },
            "required_fail_soft_omissions": {suite: list(names) for suite, (_, names) in OMISSIONS.items()},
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


def check_dir(path):
    require((path == ROOT or ROOT in path.parents) and is_plain(path, directory=True)
            and path.resolve() == path, "release folder is linked or outside checkout")


def make_child(parent, child):
    check_dir(parent)
    require(child and Path(child).name == child and child not in {".", ".."},
            "invalid path component")
    p = parent / child
    try:
        p.mkdir(exist_ok=True)
    except FileExistsError:
        raise ValueError("release folder component is not a directory") from None
    check_dir(p)
    return p


def output_directory(*, create):
    p = ROOT
    for component in OUTPUT:
        if create:
            p = make_child(p, component)
        else:
            p = p / component
            check_dir(p)
    return p


@contextmanager
def fresh_directory(parent, prefix):
    check_dir(parent)
    p = Path(tempfile.mkdtemp(dir=parent, prefix=prefix))
    require(p.parent == parent and p.name.startswith(prefix), "unexpected scratch directory")
    check_dir(p)
    try:
        yield p
    finally:
        # Do not follow a substituted link or move outside the checked parent.
        check_dir(parent)
        check_dir(p)
        require(p.parent == parent and p.name.startswith(prefix), "scratch path changed; leaving untouched")
        shutil.rmtree(p)


def extract_fresh(archive, expected, dest):
    check_dir(dest)
    with ZipFile(BytesIO(archive)) as zf:
        require(Counter(zf.namelist()) == Counter(expected.keys()), "unexpected or duplicated ZIP member")
        for info in zf.infolist():
            name = info.filename
            require(info.file_size == len(expected[name]) and info.compress_type == ZIP_STORED,
                    f"unexpected ZIP metadata: {name}")
            data = zf.read(info)
            require(data == expected[name], f"changed ZIP member: {name}")
            # Paths come strictly from the reviewed map above, not archive-provided input.
            target = dest
            parts = Path(name).parts
            for part in parts[:-1]:
                target = make_child(target, part)
            path = target / parts[-1]
            with path.open("xb") as out:
                out.write(data)


def unique_json_object(pairs):
    out = {}
    for key, value in pairs:
        require(key not in out, "duplicate key in fresh Chrome report")
        out[key] = value
    return out


def check_report(suite, report):
    require(isinstance(report, dict) and report.get("result") == "passed"
            and isinstance(report.get("browser"), str)
            and re.fullmatch(r"Chrome [0-9]+\.[0-9]+\.[0-9]+\.[0-9]+", report["browser"])
            and report.get("entry") == "offline file"
            and isinstance(report.get("runs"), list) and report["runs"],
            f"fresh-extract gate lacks actual Chrome file-entry proof: {suite}")
    runs = report["runs"]
    matrix = RUN_MATRICES[suite]
    require(len(runs) == len(matrix)
            and all(isinstance(row, dict) and isinstance(row.get("checks"), list) and row["checks"]
                    and all(isinstance(item, str) and item.strip() for item in row["checks"])
                    and isinstance(row.get("language"), str)
                    and type(row.get("width")) is int and type(row.get("height")) is int
                    for row in runs)
            and {(row["language"], row["width"], row["height"]) for row in runs} == matrix,
            f"fresh-extract browser gate missed the required viewport matrix: {suite}")
    for key in PROOFS.get(suite, ()):
        require(report.get(key) is True and all(row.get(key) is True for row in runs),
                f"integration proof absent in one or more runs: {suite}/{key}")
    if suite in NUMERAL_SUITES:
        require(all(row.get("testedDigitScript") == DIGIT_SCRIPTS[row["language"]] for row in runs),
                f"gate lacks the tested digit script in one or more locale runs: {suite}")
    if suite == PRIVACY:
        require(all(row.get("priorSafeQuestionAfterRejectedFollowup") == SAFE_QUESTION_PROOF for row in runs),
                "localized privacy gate lacks exact safe-question preservation after order and evidence")
    if suite == VERNACULAR:
        require(report.get("baselineFallback") == VERNACULAR_FALLBACK,
                "vernacular gate lacks the six exact helper-absent comparisons")
        for row in runs:
            observed = row.get("colloquialPlanningOffice")
            require(isinstance(observed, dict) and observed.keys() == COLLOQUIAL_PROOF.keys()
                    and all(observed[key] is expected if type(expected) is bool else observed[key] == expected
                            for key, expected in COLLOQUIAL_PROOF.items()),
                    "vernacular gate lacks exact planning, office and ordinary-reset proof")
        require(report.get("colloquialPlanningOfficeFallback") == COLLOQUIAL_FALLBACK,
                "vernacular gate lacks the eight exact helper-absent planning and office comparisons")
    if suite == DELIVERY:
        require(all("mobileKeyboardHint" in row and
                    row["mobileKeyboardHint"] is ((row["language"], row["width"], row["height"]) in DELIVERY_MOBILE)
                    for row in runs),
                "delivery-area gate lacks exact mobile emulation and keyboard hint proof")
    if suite == COMPANION:
        require(all(type(report.get(key)) is int and report[key] == count
                    for key, count in COMPANION_CASE_TOTALS.items()),
                "companion gate lacks exact clean URL, reload, refused history, or Back cases")
    if suite in OMISSIONS:
        key, names = OMISSIONS[suite]
        require(report.get(key) == list(names),
                f"gate did not verify every required separate missing-script case: {suite}")
    for field, settings in (("narrowZoomPercent", NARROW_ZOOMS), ("narrowTextPercent", NARROW_TEXT)):
        if suite not in settings:
            continue
        for row in runs:
            view = (row["language"], row["width"], row["height"])
            expected = settings[suite].get(view)
            observed = row.get(field)
            require(field in row and
                    (observed is None if expected is None else type(observed) is int and observed == expected),
                    f"{suite} gate lacks exact {field} proof at {view}")
    return report


def verify_browser(archive, expected, runner, suite, out):
    area, _ = SUITES[suite]
    # Every suite opens a newly extracted copy, with its own temporary profile.
    with fresh_directory(out, f"gate-{suite}-") as scratch:
        extracted = make_child(scratch, "extracted")
        extract_fresh(archive, expected, extracted)
        pinned_harness = scratch / "smoke.cjs"
        with pinned_harness.open("xb") as handle:
            handle.write(runner)
        private = make_child(scratch, "private-process")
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
            raise ValueError(f"fresh-extract Chrome gate failed for {suite} (exit {p.returncode})")
        report = json.loads(p.stdout.decode("utf-8"), object_pairs_hook=unique_json_object)
        return check_report(suite, report)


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
    check_dir(ROOT)
    check_dir(ROOT / "release")
    check_dir(ROOT / RELEASE)
    check_dir(ROOT / ".git")
    check_dir(ROOT / ".git" / "objects")
    require(not os.path.lexists(ROOT / ".git" / "objects" / "info" / "alternates"),
            "external Git object alternates are not allowed")
    require(SCRIPT == ROOT / BUILDER and is_plain(SCRIPT) and SCRIPT.resolve() == SCRIPT,
            "packager must be the ordinary pinned project file")
    revision = exact_revision(revision)
    builder = blob(revision, BUILDER)
    require(canonical_text(SCRIPT.read_bytes(), BUILDER) == builder,
            "working packager does not match the nominated commit")
    expected, candidate, runners = assembled(revision, builder)
    out = output_directory(create=action == "build")
    path = out / f"SahayakAI-founder-clarification-{revision[:12]}.zip"
    archive = existing_bytes(path, candidate)
    if action == "verify":
        require(archive is not None, "pinned archive not found; run build first")
    if archive is None:
        with fresh_directory(out, "seed-") as scratch:
            pending = scratch / "candidate.zip"
            with pending.open("xb") as handle:
                handle.write(candidate)
            archive = existing_bytes(pending, candidate)
    require(archive is not None, "archive readback missing")
    reports = {suite: verify_browser(archive, expected, runners[suite], suite, out) for suite in SUITES}
    check_dir(out)
    if action == "build" and existing_bytes(path, candidate) is None:
        with path.open("xb") as handle:
            handle.write(archive)
    final = existing_bytes(path, candidate)
    require(final is not None and sha(archive) == sha(final), "emitted archive readback differs")
    print(json.dumps({
        "result": "passed", "archive": str(path), "sha256": sha(archive), "bytes": len(archive),
        "members": len(expected), "revision": revision,
        "viewport_runs": sum(len(report["runs"]) for report in reports.values()),
        "separate_omission_runs": sum(len(reports[suite][key]) for suite, (key, _) in OMISSIONS.items()),
        "browser_verification": reports,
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
