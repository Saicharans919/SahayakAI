"""Score a private in-memory synthetic speech run. CLI reads JSONL on stdin; emits aggregates only.

This does not record, synthesize, or contact any provider. A match on artificially
generated speech is not recognition quality for actual founders.
"""

import json
import math
import statistics
import sys
import unicodedata

LANGS = ("en-IN", "hi-IN", "te-IN")
SOURCES = ("independent_synthetic", "same_provider_roundtrip", "mock")
CRITICAL = ("amount", "quantity", "date", "negation", "action")


def _edit(a, b):
    prev = list(range(len(b) + 1))
    for i, item in enumerate(a, 1):
        nxt = [i]
        for j, other in enumerate(b, 1):
            nxt.append(min(nxt[-1] + 1, prev[j] + 1, prev[j - 1] + (item != other)))
        prev = nxt
    return prev[-1]


def _words(value):
    if type(value) is not str or len(value) > 600:
        raise ValueError("invalid bounded transcript")
    return unicodedata.normalize("NFC", " ".join(value.split())).casefold()


def score(rows):
    groups = {}
    seen = set()
    for row in rows:
        if (
            len(seen) >= 90
            or type(row) is not dict
            or set(row)
            != {
                "slot",
                "locale",
                "source",
                "reference",
                "transcript",
                "latency_ms",
                "critical",
            }
        ):
            raise ValueError("invalid or oversized synthetic run")
        slot, lang, source = row["slot"], row["locale"], row["source"]
        if type(slot) is not str or not slot.isascii() or not 0 < len(slot) <= 96 or slot in seen:
            raise ValueError("missing or repeated slot")
        seen.add(slot)
        ms = row["latency_ms"]
        if (
            lang not in LANGS
            or source not in SOURCES
            or type(ms) not in (float, int)
            or not math.isfinite(ms)
            or not 0 <= ms <= 120000
        ):
            raise ValueError("invalid run metadata")
        ref = _words(row["reference"])
        hyp = _words(row["transcript"])
        checks = row["critical"]
        if (
            not isinstance(checks, dict)
            or set(checks) - set(CRITICAL)
            or any(v not in {"correct", "held", "wrong", "unreviewed"} for v in checks.values())
        ):
            raise ValueError("invalid independent critical-field review")
        k = (lang, source)
        if k not in groups:
            groups[k] = {
                "cases": 0,
                "exact": 0,
                "word_edits": 0,
                "reference_words": 0,
                "char_edits": 0,
                "reference_chars": 0,
                "abstentions": 0,
                "silence_cases": 0,
                "silence_insertions": 0,
                "critical_counts": {v: 0 for v in ("correct", "held", "wrong", "unreviewed")},
                "critical_by_field": {},
                "latencies": [],
            }
        g = groups[k]
        g["cases"] += 1
        g["exact"] += int(ref == hyp)
        g["latencies"].append(ms)
        if not ref:
            g["silence_cases"] += 1
            g["silence_insertions"] += int(bool(hyp))
        else:
            g["abstentions"] += int(not hyp)
            g["word_edits"] += _edit(ref.split(), hyp.split())
            g["reference_words"] += len(ref.split())
            # Explicitly Unicode code points after NFC, excluding whitespace, not a grapheme metric.
            rc, hc = ref.replace(" ", ""), hyp.replace(" ", "")
            g["char_edits"] += _edit(rc, hc)
            g["reference_chars"] += len(rc)
        for field, outcome in checks.items():
            g["critical_counts"][outcome] += 1
            kv = field + "/" + outcome
            g["critical_by_field"][kv] = g["critical_by_field"].get(kv, 0) + 1
    out = []
    for (lang, source), g in sorted(groups.items()):
        times = sorted(g.pop("latencies"))
        out.append(
            {
                "locale": lang,
                "source": source,
                **g,
                "wer": g["word_edits"] / g["reference_words"] if g["reference_words"] else None,
                "cer": g["char_edits"] / g["reference_chars"] if g["reference_chars"] else None,
                "latency_p50_ms": statistics.median(times),
                "latency_p95_ms": times[math.ceil(len(times) * 0.95) - 1],
            }
        )
    return {
        "groups": out,
        "scope": "synthetic_only",
        "unobserved_locales": [x for x in LANGS if not any(k[0] == x for k in groups)],
    }


if __name__ == "__main__":
    try:
        # Bound each line before reading untrusted data to completion. No raw lines are echoed.
        def records():
            while line := sys.stdin.buffer.readline(32769):
                if len(line) > 32768:
                    raise ValueError("record too large")
                yield json.loads(line)

        print(json.dumps(score(records()), ensure_ascii=True, allow_nan=False))
    except (ValueError, TypeError, UnicodeError, RecursionError):
        raise SystemExit("Invalid synthetic evaluation input; no report produced.") from None
