"""Wire-v1 expense equality label. Authentication and preview confirmation are separate."""

import hashlib
import json
from decimal import Decimal
from uuid import UUID

SCHEME = "compiler-expense-v1"


def expense_recovery_digest(
    *,
    owner: UUID,
    nonce: UUID,
    operation_id: str,
    action_id: str,
    action_type: str,
    revision: int,
    amount: Decimal,
    items: list[dict],
    counterparty: str | None,
    note: str | None,
) -> str:
    if (
        nonce.version != 4
        or action_type != "expense"
        or type(revision) is not int
        or not 0 <= revision <= 9_007_199_254_740_991
        or not amount.is_finite()
        or not Decimal(0) < amount <= Decimal("9999999999.99")
        or amount * 100 != (amount * 100).to_integral_value()
        or any(set(row) != {"item"} or type(row["item"]) is not str for row in items)
    ):
        raise ValueError("unsupported recovery shape")
    # Compact JSON array, UTF-8, no Unicode folding; paise are a base-10 integer string.
    # No local timestamp, preview lifetime, backend-generated row id or nonportable float.
    fields = [
        SCHEME,
        str(owner),
        str(nonce),
        operation_id,
        action_id,
        "expense",
        revision,
        str(int(amount * 100)),
        [row["item"] for row in items],
        counterparty,
        note,
    ]
    octets = json.dumps(fields, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode(
        "utf-8"
    )
    return hashlib.sha256(octets).hexdigest()
