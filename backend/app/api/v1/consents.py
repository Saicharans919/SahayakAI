"""DPDP-aligned granular consent grant, withdrawal, data export, and erasure endpoints (F01, F05, DATA-07)."""

import secrets
from datetime import UTC, datetime, timedelta
from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy import delete, desc, func, select, text, update

from app.core.database import ensure_founder_exists_in_tx, founder_rls_transaction
from app.core.exceptions import SahayakError
from app.core.guardrails import require_adult_audience
from app.core.revocation_barrier import record_erased_founder
from app.core.security import (
    clear_auth_cookies,
    get_current_founder_id,
    hash_secret,
    mark_founder_erased,
    verify_secret,
)
from app.models.audit import AuditEvent
from app.models.finance import FinancialScenario, Transaction
from app.models.founder import AuthSession, Consent, Founder, FounderContext
from app.models.ops import DailyAction, InventoryStock, Order, OrderLedgerEvent
from app.models.pilot import CompetitorObservation, PilotEvidence, PilotExperiment
from app.models.support import Document, Referral
from app.models.venture_case import (
    VentureCase,
    VentureCaseLink,
    VentureCaseRevision,
    VentureWrittenQuote,
)
from app.schemas.domain import (
    ConsentListResponse,
    ConsentRecordResponse,
    ConsentUpdateRequest,
    DpdpEraseRequest,
    DpdpEraseResponse,
    DpdpExportResponse,
)

router = APIRouter(prefix="/consents", tags=["consents"])

_ACTION_TO_STATUS = {
    "grant": "granted",
    "withdraw": "withdrawn",
    "request_deletion": "deletion_requested",
}


def _iso(val: Any) -> Any:
    if val is None:
        return None
    if hasattr(val, "isoformat"):
        return val.isoformat()
    if isinstance(val, UUID):
        return str(val)
    return val


@router.get(
    "",
    response_model=ConsentListResponse,
    summary="List granular DPDP-aligned consent records for the authenticated founder (F01)",
)
async def list_consents(
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> ConsentListResponse:
    async with founder_rls_transaction(founder_id) as session:
        rows = (
            await session.execute(
                select(Consent)
                .where(Consent.founder_id == founder_id)
                .order_by(desc(Consent.created_at))
            )
        ).scalars().all()
        return ConsentListResponse(
            consents=[
                ConsentRecordResponse(
                    id=row.id,
                    purpose=row.purpose,
                    policy_version=row.policy_version,
                    status=row.status,  # type: ignore[arg-type]
                    granted_at=row.granted_at,
                    withdrawn_at=row.withdrawn_at,
                )
                for row in rows
            ]
        )


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
    response_model=ConsentRecordResponse,
    summary="Grant, withdraw, or request deletion for a specific consent purpose (F01/F05)",
)
async def update_consent(
    payload: ConsentUpdateRequest,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> ConsentRecordResponse:
    now = datetime.now(UTC)
    new_status = _ACTION_TO_STATUS[payload.action]
    withdrawn_at = None if payload.action == "grant" else now

    async with founder_rls_transaction(founder_id) as session:
        if payload.purpose == "voice_transcription":
            # Serialize voice consent append with dormant authority's founder
            # SHARE lock. No new migration or provider required by this path.
            await session.execute(
                select(Founder.id).where(Founder.id == founder_id).with_for_update()
            )
            db_now = (await session.execute(text("SELECT clock_timestamp()"))).scalar_one()
            latest = (
                await session.execute(
                    select(func.max(Consent.granted_at)).where(
                        Consent.founder_id == founder_id, Consent.purpose == "voice_transcription"
                    )
                )
            ).scalar_one()
            now = max(db_now, latest + timedelta(microseconds=1)) if latest else db_now
            withdrawn_at = None if new_status == "granted" else now
        record = Consent(
            founder_id=founder_id,
            purpose=payload.purpose,
            policy_version=payload.policy_version,
            status=new_status,
            granted_at=now,
            withdrawn_at=withdrawn_at,
        )
        session.add(record)
        await session.flush()

        session.add(
            AuditEvent(
                founder_id=founder_id,
                event_type=f"consent_{new_status}",
                entity_type="consents",
                entity_id=str(record.id),
                payload_json={
                    "purpose": payload.purpose,
                    "policy_version": payload.policy_version,
                    "status": new_status,
                },
            )
        )

        return ConsentRecordResponse(
            id=record.id,
            purpose=record.purpose,
            policy_version=record.policy_version,
            status=record.status,  # type: ignore[arg-type]
            granted_at=record.granted_at,
            withdrawn_at=record.withdrawn_at,
        )


@router.get(
    "/export",
    response_model=DpdpExportResponse,
    summary="Export an owner-scoped portable DPDP JSON data bundle (DATA-07)",
)
async def export_founder_data(
    request: Request,
    response: Response,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> DpdpExportResponse:
    require_adult_audience(request)
    now = datetime.now(UTC)
    response.headers["Cache-Control"] = "private, no-store"

    async with founder_rls_transaction(founder_id) as session:
        founder = await ensure_founder_exists_in_tx(session, founder_id)

        consents = (
            await session.execute(
                select(Consent)
                .where(Consent.founder_id == founder_id)
                .order_by(desc(Consent.created_at))
            )
        ).scalars().all()
        contexts = (
            await session.execute(
                select(FounderContext).where(FounderContext.founder_id == founder_id)
            )
        ).scalars().all()
        ventures = (
            await session.execute(
                select(VentureCase).where(VentureCase.founder_id == founder_id)
            )
        ).scalars().all()
        scenarios = (
            await session.execute(
                select(FinancialScenario).where(FinancialScenario.founder_id == founder_id)
            )
        ).scalars().all()
        orders = (
            await session.execute(select(Order).where(Order.founder_id == founder_id))
        ).scalars().all()
        inventory = (
            await session.execute(
                select(InventoryStock).where(InventoryStock.founder_id == founder_id)
            )
        ).scalars().all()
        competitors = (
            await session.execute(
                select(CompetitorObservation).where(CompetitorObservation.founder_id == founder_id)
            )
        ).scalars().all()
        pilots = (
            await session.execute(
                select(PilotExperiment).where(PilotExperiment.founder_id == founder_id)
            )
        ).scalars().all()
        evidence = (
            await session.execute(
                select(PilotEvidence).where(PilotEvidence.founder_id == founder_id)
            )
        ).scalars().all()
        docs = (
            await session.execute(select(Document).where(Document.founder_id == founder_id))
        ).scalars().all()
        referrals = (
            await session.execute(select(Referral).where(Referral.founder_id == founder_id))
        ).scalars().all()
        actions = (
            await session.execute(
                select(DailyAction).where(DailyAction.founder_id == founder_id)
            )
        ).scalars().all()
        txns = (
            await session.execute(
                select(Transaction)
                .where(Transaction.founder_id == founder_id)
                .order_by(desc(Transaction.created_at))
            )
        ).scalars().all()
        audit_counts_rows = (
            await session.execute(
                select(AuditEvent.event_type, func.count(AuditEvent.id))
                .where(AuditEvent.founder_id == founder_id)
                .group_by(AuditEvent.event_type)
            )
        ).all()

        # Append zero-PII export audit event
        session.add(
            AuditEvent(
                founder_id=founder_id,
                event_type="dpdp_data_exported",
                entity_type="founders",
                entity_id=str(founder_id),
                payload_json={"export_schema_version": "dpdp_export.v1"},
            )
        )

        # Redact password_hash, pin_hash, and phone_hash strictly
        profile_bundle: dict[str, Any] = {
            "id": str(founder.id),
            "display_name": founder.display_name,
            "preferred_language": founder.preferred_language,
            "has_pin": founder.pin_hash is not None,
            "inactivity_timeout_sec": founder.inactivity_timeout_sec,
            "practice_mode_enabled": founder.practice_mode_enabled,
            "storefront_slug": founder.storefront_slug,
            "permission_epoch": founder.permission_epoch,
            "created_at": _iso(founder.created_at),
        }

        return DpdpExportResponse(
            exported_at=now,
            founder_id=founder_id,
            profile=profile_bundle,
            consents=[
                {
                    "id": str(c.id),
                    "purpose": c.purpose,
                    "policy_version": c.policy_version,
                    "status": c.status,
                    "granted_at": _iso(c.granted_at),
                    "withdrawn_at": _iso(c.withdrawn_at),
                }
                for c in consents
            ],
            founder_context=[
                {
                    "id": str(fc.id),
                    "fact_key": fc.fact_key,
                    "fact_value": fc.fact_value,
                    "status": fc.status,
                    "provenance": fc.provenance,
                    "business_category": fc.business_category,
                    "economic_archetype": fc.economic_archetype,
                    "unit_label": fc.unit_label,
                    "offering_name": fc.offering_name,
                    "entry_mode": fc.entry_mode,
                    "version": fc.version,
                    "created_at": _iso(fc.created_at),
                }
                for fc in contexts
            ],
            venture_cases=[
                {
                    "id": str(v.id),
                    "venture_id": str(v.venture_id),
                    "label": v.label,
                    "entry_mode": v.entry_mode,
                    "business_category": v.business_category,
                    "status": v.status,
                    "case_revision": v.case_revision,
                    "work_place": v.work_place,
                    "sell_place": v.sell_place,
                    "channel": v.channel,
                    "authored_text": v.authored_text,
                    "confirmed_facts": v.confirmed_facts_json,
                    "withdrawn_dependencies": v.withdrawn_dependencies_json,
                    "created_at": _iso(v.created_at),
                }
                for v in ventures
            ],
            financial_scenarios=[
                {
                    "id": str(s.id),
                    "scenario_name": s.scenario_name,
                    "scenario_type": s.scenario_type,
                    "business_category": s.business_category,
                    "outputs_json": s.outputs_json,
                    "engine_version": s.engine_version,
                    "created_at": _iso(s.created_at),
                }
                for s in scenarios
            ],
            orders=[
                {
                    "id": str(o.id),
                    "customer_label": o.customer_label,
                    "items_json": o.items_json,
                    "total_amount": str(o.total_amount),
                    "advance_paid": str(o.advance_paid),
                    "amount_paid": str(o.amount_paid),
                    "udhaar_due": str(o.udhaar_due),
                    "status": o.status,
                    "created_at": _iso(o.created_at),
                }
                for o in orders
            ],
            inventory_stock=[
                {
                    "id": str(i.id),
                    "ingredient_name": i.ingredient_name,
                    "unit": i.unit,
                    "stock_on_hand": str(i.stock_on_hand),
                    "unit_cost": str(i.unit_cost),
                }
                for i in inventory
            ],
            competitor_observations=[
                {
                    "id": str(co.id),
                    "competitor_label": co.competitor_label,
                    "item_name": co.item_name,
                    "observed_price": str(co.observed_price),
                    "observed_at": _iso(co.observed_at),
                }
                for co in competitors
            ],
            pilot_experiments=[
                {
                    "id": str(p.id),
                    "option_title": p.option_title,
                    "duration_days": p.duration_days,
                    "spend_cap": str(p.spend_cap),
                    "status": p.status,
                    "created_at": _iso(p.created_at),
                }
                for p in pilots
            ],
            pilot_evidence=[
                {
                    "id": str(e.id),
                    "pilot_id": str(e.pilot_id),
                    "offered_price": str(e.offered_price),
                    "amount_received": str(e.amount_received),
                    "payment_status": e.payment_status,
                    "fulfilment_status": e.fulfilment_status,
                    "created_at": _iso(e.created_at),
                }
                for e in evidence
            ],
            documents=[
                {
                    "id": str(d.id),
                    "doc_type": d.doc_type,
                    "confirmation_status": d.confirmation_status,
                    "redaction_summary": d.redaction_summary,
                    "created_at": _iso(d.created_at),
                }
                for d in docs
            ],
            referrals=[
                {
                    "id": str(r.id),
                    "status": r.status,
                    "created_at": _iso(r.created_at),
                }
                for r in referrals
            ],
            daily_actions=[
                {
                    "id": str(a.id),
                    "action_date": _iso(a.action_date),
                    "title_en": a.title_en,
                    "status": a.status,
                }
                for a in actions
            ],
            transactions_summary=[
                {
                    "id": str(t.id),
                    "operation_id": t.operation_id,
                    "txn_type": t.txn_type,
                    "amount": str(t.amount),
                    "currency": t.currency,
                    "committed_status": t.committed_status,
                    "created_at": _iso(t.created_at),
                }
                for t in txns
            ],
            audit_event_summary={str(evt): int(cnt) for evt, cnt in audit_counts_rows},
        )


@router.post(
    "/erase",
    response_model=DpdpEraseResponse,
    summary="Anonymize PII and tombstone account while preserving append-only ledger/audit integrity (DATA-07)",
)
async def erase_founder_account(
    payload: DpdpEraseRequest,
    request: Request,
    response: Response,
    founder_id: Annotated[UUID, Depends(get_current_founder_id)],
) -> DpdpEraseResponse:
    require_adult_audience(request)
    if not payload.confirm_erasure:
        raise SahayakError(
            code="ERASURE_CONFIRMATION_REQUIRED",
            message_en="Explicit erasure confirmation (confirm_erasure=true) is required.",
            message_te="ఖాతా తొలగింపునకు స్పష్టమైన నిర్ధారణ అవసరం.",
            message_hi="खाता मिटाने के लिए स्पष्ट पुष्टि आवश्यक है।",
            status_code=status.HTTP_400_BAD_REQUEST,
        )

    now = datetime.now(UTC)
    purged_counts: dict[str, int] = {}
    anonymized_orders_count = 0
    anonymized_ventures_count = 0
    sessions_revoked = 0

    async with founder_rls_transaction(founder_id) as session:
        founder = await ensure_founder_exists_in_tx(session, founder_id)
        if not verify_secret(payload.password, founder.password_hash):
            raise SahayakError(
                code="INVALID_PASSWORD",
                message_en="Account password verification failed for DPDP erasure.",
                message_te="ఖాతా తొలగింపు కోసం పాస్‌వర్డ్ సరిపోలలేదు.",
                message_hi="खाता मिटाने के लिए पासवर्ड मेल नहीं खाया।",
                status_code=status.HTTP_401_UNAUTHORIZED,
            )

        # 1. Remove venture written quotes & links; anonymize venture_cases that have append-only revisions
        res_quotes = await session.execute(
            delete(VentureWrittenQuote).where(VentureWrittenQuote.founder_id == founder_id)
        )
        purged_counts["venture_written_quotes"] = int(res_quotes.rowcount or 0)

        res_links = await session.execute(
            delete(VentureCaseLink).where(VentureCaseLink.founder_id == founder_id)
        )
        purged_counts["venture_case_links"] = int(res_links.rowcount or 0)

        rev_venture_ids = set(
            (
                await session.execute(
                    select(VentureCaseRevision.venture_id).where(
                        VentureCaseRevision.founder_id == founder_id
                    )
                )
            ).scalars().all()
        )
        if rev_venture_ids:
            res_anon_v = await session.execute(
                update(VentureCase)
                .where(
                    VentureCase.founder_id == founder_id,
                    VentureCase.venture_id.in_(rev_venture_ids),
                )
                .values(
                    label="Erased Venture",
                    status="revoked",
                    work_place=None,
                    sell_place=None,
                    channel=None,
                    authored_text=None,
                    confirmed_facts_json={},
                    withdrawn_dependencies_json=[],
                    updated_at=now,
                )
            )
            anonymized_ventures_count = int(res_anon_v.rowcount or 0)
            res_del_v = await session.execute(
                delete(VentureCase).where(
                    VentureCase.founder_id == founder_id,
                    VentureCase.venture_id.notin_(rev_venture_ids),
                )
            )
            purged_counts["venture_cases"] = int(res_del_v.rowcount or 0)
        else:
            res_del_v = await session.execute(
                delete(VentureCase).where(VentureCase.founder_id == founder_id)
            )
            purged_counts["venture_cases"] = int(res_del_v.rowcount or 0)

        # 2. Delete mutable private tables (FK-safe order)
        for key, model in (
            ("founder_context", FounderContext),
            ("competitor_observations", CompetitorObservation),
            ("pilot_evidence", PilotEvidence),
            ("pilot_experiments", PilotExperiment),
            ("financial_scenarios", FinancialScenario),
            ("inventory_stock", InventoryStock),
            ("documents", Document),
            ("referrals", Referral),
            ("daily_actions", DailyAction),
        ):
            res = await session.execute(delete(model).where(model.founder_id == founder_id))
            purged_counts[key] = int(res.rowcount or 0)

        # 3. Orders: delete unreferenced; anonymize orders referenced by append-only transactions or order_ledger_events
        txn_order_ids = set(
            (
                await session.execute(
                    select(Transaction.order_id).where(
                        Transaction.founder_id == founder_id,
                        Transaction.order_id.is_not(None),
                    )
                )
            ).scalars().all()
        )
        ledger_order_ids = set(
            (
                await session.execute(
                    select(OrderLedgerEvent.order_id).where(
                        OrderLedgerEvent.founder_id == founder_id
                    )
                )
            ).scalars().all()
        )
        referenced_order_ids = txn_order_ids | ledger_order_ids
        if referenced_order_ids:
            res_anon_o = await session.execute(
                update(Order)
                .where(Order.founder_id == founder_id, Order.id.in_(referenced_order_ids))
                .values(
                    customer_label="ERASED_CUSTOMER",
                    customer_phone_hint=None,
                    items_json=[],
                    updated_at=now,
                )
            )
            anonymized_orders_count = int(res_anon_o.rowcount or 0)
            res_del_o = await session.execute(
                delete(Order).where(
                    Order.founder_id == founder_id,
                    Order.id.notin_(referenced_order_ids),
                )
            )
            purged_counts["orders"] = int(res_del_o.rowcount or 0)
        else:
            res_del_o = await session.execute(delete(Order).where(Order.founder_id == founder_id))
            purged_counts["orders"] = int(res_del_o.rowcount or 0)

        # 4. Append DPDP deletion_requested consent record
        session.add(
            Consent(
                founder_id=founder_id,
                purpose="account_erasure",
                policy_version="2025-11-13",
                status="deletion_requested",
                granted_at=now,
                withdrawn_at=now,
            )
        )

        # 5. Tombstone founders row without deleting (preserves append-only FK integrity)
        founder.display_name = f"Erased Account ({str(founder_id)[:8]})"
        founder.phone_hash = f"erased:{founder_id.hex}"
        founder.password_hash = hash_secret(secrets.token_urlsafe(32))
        founder.pin_hash = None
        founder.pin_failed_attempts = 0
        founder.pin_locked_until = None
        founder.storefront_slug = None
        founder.erased_at = now
        founder.permission_epoch += 1

        # 6. Revoke all active server sessions
        res_sess = await session.execute(
            update(AuthSession)
            .where(AuthSession.founder_id == founder_id, AuthSession.revoked_at.is_(None))
            .values(revoked_at=now)
        )
        sessions_revoked = int(res_sess.rowcount or 0)

        # 7. Append zero-PII erasure audit event
        session.add(
            AuditEvent(
                founder_id=founder_id,
                event_type="dpdp_account_erased",
                entity_type="founders",
                entity_id=str(founder_id),
                payload_json={
                    "erased_at": now.isoformat(),
                    "append_only_preserved": True,
                    "purged_tables": sorted(k for k, v in purged_counts.items() if v > 0),
                    "anonymized_orders_count": anonymized_orders_count,
                    "anonymized_ventures_count": anonymized_ventures_count,
                },
            )
        )

    mark_founder_erased(founder_id)
    record_erased_founder(founder_id)
    clear_auth_cookies(response)
    response.headers["Cache-Control"] = "private, no-store"
    return DpdpEraseResponse(
        erased=True,
        founder_id=founder_id,
        erased_at=now,
        purged_record_counts=purged_counts,
        anonymized_orders_count=anonymized_orders_count,
        anonymized_ventures_count=anonymized_ventures_count,
        append_only_ledger_retained=True,
        sessions_revoked=sessions_revoked,
    )
