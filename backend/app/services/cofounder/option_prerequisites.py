"""Closed, validated founder-reported prerequisites. No ranking by demographic or assumed demand."""
from collections.abc import Iterable


def prerequisites[Field: str](report: object, fields:tuple[Field,...]) -> tuple[tuple[Field,...],tuple[Field,...]]:
    return (tuple(field for field in fields if getattr(report,field) in ("no","no_one_reachable","none")),
        tuple(field for field in fields if getattr(report,field)=="unknown"))

def nearest_question[Field: str](unresolved: Iterable[tuple[Field,...]]) -> Field|None:
    # Callers exclude blocked alternatives and maintain a stable domain order.
    misses=min((fields for fields in unresolved if fields),key=len,default=None)
    return misses[0] if misses else None
