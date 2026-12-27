"""Read-only owner ledger projection. A receipt is not subtracted once its exact reversal is established."""
from datetime import datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import desc, select

from app.models.finance import Transaction as T

ZERO = Decimal("0.00")
MAX_STORED = Decimal("9999999999.99")  # existing Numeric(12,2) model limit


class CreditBasisUnclear(ValueError):
    """No amounts, private text, or transaction identifiers belong in the error."""


def credit_rows_statement(owner: UUID):
    # One DB statement/snapshot for sales, their payments and reversal edges.
    # An ordinary reversal deliberately need not carry is_udhaar=True. Exclude
    # unrelated cash transactions, notes, phone numbers and other private fields.
    candidate = select(T.id).where(T.founder_id == owner, (
        T.txn_type.in_(("udhaar_sale", "udhaar_settlement")) | T.is_udhaar.is_(True)
        | T.udhaar_settled_for_txn_id.is_not(None)
    )).cte("owner_credit_candidates")
    linked = select(T.id).where(T.founder_id == owner, T.reverses_txn_id.in_(select(candidate.c.id))).cte("owner_credit_edges")
    return select(T.id, T.founder_id, T.operation_id, T.txn_type, T.committed_status,
                  T.amount, T.currency, T.order_id, T.is_udhaar, T.counterparty_label,
                  T.udhaar_settled_for_txn_id, T.reverses_txn_id, T.created_at).where(
        T.founder_id == owner,
        T.id.in_(select(candidate.c.id)) | T.id.in_(select(linked.c.id))
        | T.reverses_txn_id.in_(select(linked.c.id))
    ).order_by(desc(T.created_at), T.id)


def project_credit_rows(owner: UUID, rows):
    # The legacy DTO cannot mark missing entries or an incomplete account total.
    # On unresolved history withhold the numeric response rather than silently
    # dropping the disputed part, clamping an overpayment or returning zero.
    by_id, operations, sales, payments, reversed_ids = {}, set(), {}, {}, set()
    for row in rows:
        if not (isinstance(row.id, UUID) and row.id not in by_id and row.founder_id == owner
                and isinstance(row.operation_id, str) and row.operation_id.strip() and row.operation_id not in operations
                and (row.order_id is None or isinstance(row.order_id, UUID))
                and isinstance(row.created_at, datetime) and row.created_at.utcoffset() is not None
                and isinstance(row.amount, Decimal) and row.amount.is_finite()
                and 0 < row.amount <= MAX_STORED and row.amount == row.amount.quantize(Decimal("0.01"))
                and row.currency == "INR"):
            raise CreditBasisUnclear
        operations.add(row.operation_id)
        by_id[row.id] = row
        if row.txn_type == "reversal":
            if (row.committed_status != "reversed" or row.udhaar_settled_for_txn_id is not None
                    or not isinstance(row.reverses_txn_id, UUID) or row.reverses_txn_id == row.id
                    or row.reverses_txn_id in reversed_ids):
                raise CreditBasisUnclear
            reversed_ids.add(row.reverses_txn_id)
        elif row.txn_type in ("udhaar_sale", "udhaar_settlement"):
            if row.committed_status != "committed" or row.is_udhaar is not True or row.reverses_txn_id is not None:
                raise CreditBasisUnclear
            if row.txn_type == "udhaar_sale":
                if row.udhaar_settled_for_txn_id is not None:
                    raise CreditBasisUnclear
                sales[row.id] = row
            else:
                if not isinstance(row.udhaar_settled_for_txn_id, UUID):
                    raise CreditBasisUnclear
                payments[row.id] = row
        else:
            raise CreditBasisUnclear

    for row in by_id.values():
        if row.txn_type != "reversal":
            continue
        target = by_id.get(row.reverses_txn_id)
        if (target is None or target.txn_type not in ("udhaar_sale", "udhaar_settlement")
                or target.amount != row.amount or target.order_id != row.order_id
                or target.created_at > row.created_at):
            raise CreditBasisUnclear

    paid = {}
    for pay in payments.values():
        original = sales.get(pay.udhaar_settled_for_txn_id)
        if original is None or pay.order_id != original.order_id or pay.created_at < original.created_at:
            raise CreditBasisUnclear
        if pay.id not in reversed_ids:
            paid[original.id] = paid.get(original.id, ZERO) + pay.amount

    balances = []
    for sale in sorted(sales.values(), key=lambda s: (s.created_at, str(s.id)), reverse=True):
        settled = paid.get(sale.id, ZERO)
        if settled > sale.amount or (sale.id in reversed_ids and settled):
            raise CreditBasisUnclear
        if sale.id not in reversed_ids:
            balances.append((sale, settled, sale.amount-settled))
    return balances
