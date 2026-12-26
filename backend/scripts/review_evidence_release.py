"""Read-only steward preflight for exact, independently checkpointed local files.

Usage (every named option is required once; no implicit clock or trust):
  market --prior-market PATH --candidate-market PATH --prior-continuity PATH
    --candidate-continuity PATH --approved-prior-market SHA256
    --approved-prior-continuity SHA256 --as-of YYYY-MM-DD
  catalogue-desk --prior-catalogue PATH --candidate-catalogue PATH
    --prior-desk PATH --candidate-desk PATH --prior-continuity PATH
    --candidate-continuity PATH --approved-prior-catalogue SHA256
    --approved-prior-desk SHA256 --approved-prior-continuity SHA256
    --as-of YYYY-MM-DD

Run in a controlled local directory with regular files. Identity checks detect
ordinary path/file drift; they are not a guarantee against hostile concurrent
filesystem changes or all operating-system mount configurations. No publishing,
rights determination, source lookup, pin generation, or installation is performed.
"""
import sys

sys.dont_write_bytecode = True

import ipaddress  # noqa: E402
import json  # noqa: E402
import os  # noqa: E402
import re  # noqa: E402
import stat  # noqa: E402
from datetime import date  # noqa: E402
from hashlib import sha256  # noqa: E402
from pathlib import Path, PureWindowsPath  # noqa: E402
from urllib.parse import urlsplit  # noqa: E402

_OPTIONS = {
    "market": (
        "prior-market", "candidate-market", "prior-continuity", "candidate-continuity",
        "approved-prior-market", "approved-prior-continuity", "as-of",
    ),
    "catalogue-desk": (
        "prior-catalogue", "candidate-catalogue", "prior-desk", "candidate-desk",
        "prior-continuity", "candidate-continuity", "approved-prior-catalogue",
        "approved-prior-desk", "approved-prior-continuity", "as-of",
    ),
}
_LIMIT = {"market": 512 * 1024, "catalogue-desk": 1_048_576}
_COUNT_KEYS = ("catalogue_count", "desk_claim_count", "retired_count", "observation_count")
_DIGEST_KEYS = ("catalogue_sha256", "desk_sha256", "market_sha256", "continuity_sha256")
_REASONS = frozenset("""
    invalid_bounded_input invalid_check_date missing_prior_pins prior_pin_mismatch
    malformed_continuity prior_continuity_mismatch wrong_predecessor candidate_pin_mismatch
    unchanged_pair unchanged_release invalid_catalogue invalid_desk_evidence
    unanchored_bootstrap old_release_reused release_history_mismatch renamed_release_only
    release_date_regressed release_window_extended_without_evidence
    retired_catalogue_identity catalogue_removals_mismatch catalogue_identity_changed
    catalogue_source_rebound desk_history_missing desk_source_or_rights_changed
    desk_revision_changed desk_source_reissued desk_claim_reissued
    candidate_catalogue_inactive desk_history_or_rights_inactive_manual_review invalid_input
    invalid_prior_market invalid_candidate_market terminal_release_withdrawn market_reset
    candidate_release_inactive market_history_missing market_revision_changed
    market_source_reissued market_source_rebound market_grant_rebound market_grant_reissued
    market_review_predates_checkpoint candidate_not_historical
""".split())
_CLI_REASONS = frozenset("""
    invalid_arguments invalid_check_date missing_prior_pins prior_pin_mismatch
    unsafe_input_path input_file_unavailable invalid_input_size input_changed
    nonproduction_source validator_result_invalid internal_hold
""".split())


class _Hold(Exception):
    pass


def _require(condition, reason):
    if not condition:
        raise _Hold(reason)


def _pin(value):
    return type(value) is str and re.fullmatch(r"[a-f0-9]{64}", value) is not None


def _digest(raw):
    return sha256(raw).hexdigest()


def _parse(argv):
    _require(type(argv) in (list, tuple) and argv and all(type(x) is str for x in argv),
              "invalid_arguments")
    mode = argv[0]
    _require(mode in _OPTIONS, "invalid_arguments")
    expected = {"--" + name for name in _OPTIONS[mode]}
    _require(len(argv) == 1 + 2 * len(expected), "invalid_arguments")
    args = {}
    for option, value in zip(argv[1::2], argv[2::2], strict=False):
        _require(option in expected and option not in args, "invalid_arguments")
        args[option] = value
    _require(set(args) == expected, "invalid_arguments")
    day = args["--as-of"]
    _require(re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", day) is not None, "invalid_check_date")
    try:
        as_of = date.fromisoformat(day)
    except ValueError:
        raise _Hold("invalid_check_date") from None
    _require(as_of.isoformat() == day, "invalid_check_date")
    _require(all(_pin(v) for k, v in args.items() if k.startswith("--approved-prior-")),
              "missing_prior_pins")
    return mode, args, as_of


def _local_path(raw):
    _require(type(raw) is str and 1 <= len(raw) <= 4096 and raw == raw.strip() and
              all(32 <= ord(c) != 127 for c in raw) and not raw.startswith(("//", "\\")),
              "unsafe_input_path")
    path = Path(raw)
    _require(".." not in path.parts, "unsafe_input_path")
    if os.name == "nt":
        drive, tail = os.path.splitdrive(raw)
        _require(not drive or (len(drive) == 2 and drive[0].isascii() and drive[0].isalpha() and
                              drive[1] == ":" and path.is_absolute()), "unsafe_input_path")
        _require(not path.root or bool(drive), "unsafe_input_path")
        _require(":" not in tail and all(not PureWindowsPath(p).is_reserved() and
                  not p.endswith((" ", ".")) for p in path.parts if p != path.anchor),
                  "unsafe_input_path")
    absolute = Path(os.path.abspath(path))
    _require(absolute.is_absolute(), "unsafe_input_path")
    if os.name == "nt":
        # Fixed local drives only; do not probe UNC, device paths or mapped
        # network drives. This is not a claim about every configured mount.
        import ctypes
        _require(len(absolute.drive) == 2 and absolute.drive[1] == ":" and
                  ctypes.windll.kernel32.GetDriveTypeW(str(absolute.anchor)) == 3, "unsafe_input_path")
    return absolute


def _regular_chain(path):
    steps = (*reversed(path.parents), path)
    states = []
    for i, component in enumerate(steps):
        s = component.lstat()
        reparse = getattr(s, "st_file_attributes", 0) & getattr(stat, "FILE_ATTRIBUTE_REPARSE_POINT", 0x400)
        _require(not reparse and not stat.S_ISLNK(s.st_mode), "unsafe_input_path")
        _require(stat.S_ISREG(s.st_mode) if i == len(steps)-1 else stat.S_ISDIR(s.st_mode),
                  "unsafe_input_path")
        states.append(s)
    return states


def _identity(s):
    return s.st_dev, s.st_ino, stat.S_IFMT(s.st_mode)


def _content_stamp(s):
    return (*_identity(s), s.st_size, s.st_mtime_ns)


def _stamp(s):
    return (*_content_stamp(s), s.st_ctime_ns)


def _read_regular(raw_path, limit):
    """Read one explicit bounded regular file; never discover or cache files."""
    fd = None
    try:
        path = _local_path(raw_path)
        before = _regular_chain(path)
        last = before[-1]
        _require(0 < last.st_size <= limit, "invalid_input_size")
        # NOFOLLOW and NONBLOCK prevent final symlink/special-file surprises
        # where provided by the platform. Also recheck all component identities.
        flags = os.O_RDONLY | getattr(os, "O_BINARY", 0) | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_NONBLOCK", 0)
        fd = os.open(path, flags)
        opened = os.fstat(fd)
        # Windows path stat and handle fstat can expose different ctime
        # semantics. Compare identity/size/mtime across methods and still
        # require full same-method ctime stability before/after the read.
        cross_stamp = _content_stamp if os.name == "nt" else _stamp
        reparse = getattr(opened, "st_file_attributes", 0) & getattr(stat, "FILE_ATTRIBUTE_REPARSE_POINT", 0x400)
        _require(stat.S_ISREG(opened.st_mode) and not reparse and
                  cross_stamp(opened) == cross_stamp(last), "input_changed")
        raw = bytearray()
        while len(raw) <= limit:
            chunk = os.read(fd, min(65536, limit+1-len(raw)))
            if not chunk:
                break
            raw.extend(chunk)
        _require(0 < len(raw) <= limit, "invalid_input_size")
        after = os.fstat(fd)
        final = _regular_chain(path)
        _require(len(raw) == opened.st_size and _stamp(after) == _stamp(opened) and
                  _stamp(final[-1]) == _stamp(last) and cross_stamp(after) == cross_stamp(final[-1]) and
                  [_identity(s) for s in before] == [_identity(s) for s in final], "input_changed")
        return bytes(raw)
    except _Hold:
        raise
    except (OSError, ValueError, TypeError, OverflowError):
        raise _Hold("input_file_unavailable") from None
    finally:
        if fd is not None:
            os.close(fd)


def _verify_pair(*args, **kwargs):
    from app.services.knowledge.reviewed_release_transition import verify_transition
    return verify_transition(*args, **kwargs)


def _verify_market(*args, **kwargs):
    from app.services.knowledge.reviewed_market_transition import verify_market_transition
    return verify_market_transition(*args, **kwargs)


def _public_host(url):
    # The old pair parser keeps its fixture seam. Do not mistake those or
    # obvious local/placeholder origins for a production steward proposal.
    hostname = urlsplit(url).hostname
    if not hostname:
        return False
    host = hostname.rstrip(".").lower()
    if "." not in host or re.fullmatch(r"[0-9.]+", host):
        return False
    try:
        ipaddress.ip_address(host)
        return False
    except ValueError:
        pass
    suffixes = (".invalid", ".test", ".localhost", ".example", ".local",
                ".internal", ".onion", ".lan", ".home", ".corp", ".private", ".localdomain", ".home.arpa")
    reserved = ("example.com", "example.net", "example.org")
    return not host.endswith(suffixes) and not any(host == d or host.endswith("."+d) for d in reserved)


def _check_pair_hosts(raws):
    # Only after the existing pure verifier has accepted the exact pair.
    for raw in raws:
        for doc in json.loads(raw)["documents"]:
            _require(_public_host(doc["original_url"]), "nonproduction_source")


def _check_market_hosts(raws):
    # Match the same production preflight policy for validated market source
    # cells, including historical observations retained in the prior bundle.
    for raw in raws:
        for observation in json.loads(raw)["observations"]:
            _require(_public_host(observation["source"]["original_url"]), "nonproduction_source")

def _blank(verdict, reason):
    return {"verdict": verdict, "reason": reason,
            **{k: 0 for k in _COUNT_KEYS}, **{k: None for k in _DIGEST_KEYS}}


def _result(result, *, mode, expected):
    if result.verdict == "hold":
        _require(result.reason in _REASONS, "validator_result_invalid")
        return _blank("hold", result.reason)
    _require(result.verdict == "reviewable" and result.reason == "continuity_checks_passed",
              "validator_result_invalid")
    out = _blank("reviewable", result.reason)
    fields = ("observation_count",) if mode == "market" else (
        "catalogue_count", "desk_claim_count", "retired_count"
    )
    for key in fields:
        count = getattr(result, key)
        _require(type(count) is int and 0 <= count <= 4096, "validator_result_invalid")
        out[key] = count
    for key, raw in expected.items():
        digest = getattr(result, key)
        _require(_pin(digest) and digest == _digest(raw), "validator_result_invalid")
        out[key] = digest
    return out


def _review(mode, args, as_of):
    limit = _LIMIT[mode]
    def read(name):
        return _read_regular(args["--"+name], limit)

    prior_c = read("prior-continuity")
    _require(_digest(prior_c) == args["--approved-prior-continuity"], "prior_pin_mismatch")
    if mode == "market":
        prior = read("prior-market")
        _require(_digest(prior) == args["--approved-prior-market"], "prior_pin_mismatch")
        candidate, cand_c = read("candidate-market"), read("candidate-continuity")
        r = _verify_market(prior, candidate, prior_continuity=prior_c, candidate_continuity=cand_c,
                           approved_prior_market=args["--approved-prior-market"],
                           approved_prior_continuity=args["--approved-prior-continuity"], as_of=as_of)
        out = _result(r, mode=mode, expected={"market_sha256": candidate, "continuity_sha256": cand_c})
        if out["verdict"] == "reviewable":
            _check_market_hosts((prior, candidate))
        return out

    prior_cat, prior_desk = read("prior-catalogue"), read("prior-desk")
    _require(_digest(prior_cat) == args["--approved-prior-catalogue"] and
              _digest(prior_desk) == args["--approved-prior-desk"], "prior_pin_mismatch")
    cat, desk, cand_c = read("candidate-catalogue"), read("candidate-desk"), read("candidate-continuity")
    r = _verify_pair(prior_cat, prior_desk, cat, desk, prior_continuity=prior_c, candidate_continuity=cand_c,
                     approved_prior_catalogue=args["--approved-prior-catalogue"],
                     approved_prior_desk=args["--approved-prior-desk"],
                     approved_prior_continuity=args["--approved-prior-continuity"], as_of=as_of)
    out = _result(r, mode=mode, expected={"catalogue_sha256": cat, "desk_sha256": desk,
                                         "continuity_sha256": cand_c})
    if out["verdict"] == "reviewable":
        _check_pair_hosts((prior_cat, prior_desk, cat, desk))
    return out


def main(argv=None) -> int:
    # Import only the package associated with this script, independent of cwd.
    backend = str(Path(__file__).absolute().parents[1])
    if not sys.path or sys.path[0] != backend:
        sys.path.insert(0, backend)
    try:
        mode, args, as_of = _parse(sys.argv[1:] if argv is None else argv)
        out = _review(mode, args, as_of)
    except _Hold as exc:
        out = _blank("hold", exc.args[0] if exc.args[0] in _CLI_REASONS else "internal_hold")
    except Exception:
        # Never include exception text, paths, arguments, raw sources or rows.
        out = _blank("hold", "internal_hold")
    try:
        print(json.dumps(out, ensure_ascii=True, sort_keys=True, separators=(",", ":")))
    except OSError:
        return 2
    return 0 if out["verdict"] == "reviewable" else 2


if __name__ == "__main__":
    raise SystemExit(main())
