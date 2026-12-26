"""Inactive concrete SQLAlchemy repository for founder-owned venture creation.

No session factory, signing key, DB URL, application grant or route is created
here. The reviewed 0010 schema/role proof and independently pinned checkpoint
must precede composition. A receipt-first invoker trigger creates the identity
in the same transaction; the repository never INSERTs an identity directly.
"""
import asyncio
import hashlib
import hmac
import re
from dataclasses import dataclass
from uuid import UUID

from sqlalchemy import Column, DateTime, MetaData, String, Table, and_, func, select, text
from sqlalchemy.dialects.postgresql import UUID as PG_UUID

from . import venture_creation_service as service
from . import venture_definer_boundary as boundary
from . import venture_selection_repository as selection
from . import venture_storage_preview as storage

CREATOR = "sahayak_venture_creator"
READER = selection.READER
_RECEIPTS = Table(
    "venture_creation_receipts", MetaData(),
    Column("founder_id", PG_UUID(as_uuid=True), nullable=False),
    Column("creation_id", PG_UUID(as_uuid=True), nullable=False),
    Column("venture_id", PG_UUID(as_uuid=True), nullable=False),
    Column("label", String(service.MAX_LABEL_UTF16), nullable=False),
    Column("created_at", DateTime(timezone=True), nullable=False, server_default=func.pg_catalog.clock_timestamp()),
    Column("binding", String(64), nullable=False),
    schema="public",
)
_FIELDS = ("founder_id", "creation_id", "venture_id", "label", "created_at", "binding")
_SET_CREATION = """SELECT pg_catalog.set_config('app.current_creation_id', :creation, true)"""
_CHECK_CREATION = """SELECT pg_catalog.current_setting('app.current_creation_id', true) = :creation
 AND pg_catalog.current_setting('transaction_isolation') = :isolation
 AND pg_catalog.current_setting('transaction_read_only') = :read_only"""
_LOCK = "SELECT pg_catalog.pg_advisory_xact_lock(CAST(:lock_key AS bigint))"


class CreationHold(RuntimeError):
    pass


def _must(result):
    if not result:
        raise CreationHold("venture creation held")


def _command_key(owner: UUID, command: UUID) -> int:
    digest = hashlib.sha256(b"sahayak.venture-create.v1\0" + owner.bytes + command.bytes).digest()
    return int.from_bytes(digest[:8], "big", signed=True)


@dataclass(frozen=True, slots=True)
class _Stored:
    owner: UUID
    receipt: service.CreationReceipt
    binding: str


def _stored(rows, owner, command, venture):
    _must(type(rows) is tuple and len(rows) == 1 and type(rows[0]) is tuple and len(rows[0]) == 6)
    o, c, v, label, created_at, binding = rows[0]
    _must(o == owner and c == command and v == venture and service.valid_owner(o)
          and service.valid_generated_id(c) and service.valid_generated_id(v) and c != v
          and service.valid_label(label) and service.utc_time(created_at)
          and type(binding) is str and re.fullmatch("[0-9a-f]{64}", binding))
    return _Stored(o, service.CreationReceipt(c, v, label, created_at), binding)


def _receipt_statement(owner, command):
    t = _RECEIPTS
    return select(*(t.c[name] for name in _FIELDS)).where(t.c.founder_id == owner, t.c.creation_id == command)


def _identity_statement(owner, venture):
    t = storage._V
    return select(t.c.founder_id, t.c.venture_id).where(t.c.founder_id == owner, t.c.venture_id == venture)


def _named_catalogue_statement(owner):
    v, r = storage._V, _RECEIPTS
    return (select(v.c.founder_id, v.c.venture_id, r.c.venture_id, r.c.label, r.c.created_at)
            .select_from(v.outerjoin(r, and_(v.c.founder_id == r.c.founder_id,
                                           v.c.venture_id == r.c.venture_id)))
            .where(v.c.founder_id == owner).order_by(v.c.venture_id.asc()).limit(service.MAX_CATALOGUE + 1))


async def _verify(session, role, owner, command, venture, read_only):
    isolation = "repeatable read" if read_only else "read committed"
    params = {"owner": str(owner), "venture": str(venture) if venture is not None else "",
              "creation": str(command) if command is not None else "", "role": role,
              "other": READER if role == CREATOR else CREATOR,
              "isolation": isolation, "read_only": "on" if read_only else "off"}
    # Creator/reader reuse the exact hardened role metadata predicate.
    # A mismatched dependency cannot silently fall back to the older guard.
    _must(boundary.RUNTIME_NO_DEFINER_EXECUTE in selection._ROLES)
    actor = await session.execute(text(selection._ROLES), params)
    _must(actor.scalar_one() is True)
    current = await session.execute(text(_CHECK_CREATION), params)
    _must(current.scalar_one() is True)


async def _bind(session, role, owner, command, venture, *, read_only):
    _must(service.valid_owner(owner) and role in (CREATOR, READER)
          and (role != READER or (read_only and command is None and venture is None))
          and ((command is None and venture is None)
               or (service.valid_generated_id(command) and service.valid_generated_id(venture) and command != venture)))
    # SET TRANSACTION must be the first operation under the new transaction.
    await session.execute(text("SET TRANSACTION ISOLATION LEVEL " +
                               ("REPEATABLE READ READ ONLY" if read_only else "READ COMMITTED READ WRITE")))
    await session.execute(text("SET LOCAL ROLE " + role))
    await session.execute(text("SET LOCAL search_path = pg_catalog, public, pg_temp"))
    await session.execute(text("SET LOCAL row_security = on"))
    await session.execute(text(selection._SET_SCOPE), {"owner": str(owner),
                                                       "venture": str(venture) if venture else ""})
    await session.execute(text(_SET_CREATION), {"creation": str(command) if command else ""})
    await _verify(session, role, owner, command, venture, read_only)


async def _clock(session):
    rows = await selection._rows(session, select(func.pg_catalog.clock_timestamp()))
    _must(type(rows) is tuple and len(rows) == 1 and type(rows[0]) is tuple
          and len(rows[0]) == 1 and service.utc_time(rows[0][0]))
    return rows[0][0]


async def _identity(session, owner, venture):
    return await selection._rows(session, _identity_statement(owner, venture))


async def _read_matching(session, owner, command, venture, binding, label=None):
    rows = await selection._rows(session, _receipt_statement(owner, command))
    if rows == ():
        return None
    found = _stored(rows, owner, command, venture)
    _must(hmac.compare_digest(found.binding, binding)
          and (label is None or found.receipt.label == label)
          and await _identity(session, owner, venture) == ((owner, venture),))
    return found


class SQLAlchemyVentureCreationRepository:
    """Server-only command model, with separate trusted creator and reader factories.

    A durable exact replay may return the original receipt after preview expiry;
    it never creates a new ID. A missing read receipt is held, not proof of
    rollback. A lost commit acknowledgment is unknown, never a retry.
    """

    def __init__(self, creator_session_factory, reader_session_factory, *,
                 checkpoint=None, approved_pin=None, signer=None, enabled=False):
        self._creator = creator_session_factory
        self._reader = reader_session_factory
        self._checkpoint = checkpoint
        self._pin = approved_pin
        self._signer = signer
        self._enabled = enabled is True

    def ready(self):
        return (self._enabled and callable(self._creator) and callable(self._reader)
                and self._creator is not self._reader
                and service.signing_key_ready(self._signer)
                and service.checkpoint_matches(self._checkpoint, self._pin))

    async def preview(self, *, owner, label):
        if not self.ready() or not service.valid_owner(owner) or not service.valid_label(label):
            return None
        try:
            async with self._creator() as session:
                async with session.begin():
                    await _bind(session, CREATOR, owner, None, None, read_only=True)
                    now = await _clock(session)
                    await _verify(session, CREATOR, owner, None, None, True)
                return service.new_preview(owner, label, now, self._signer)
        except Exception:
            return None

    async def status(self, *, owner, creation_id, venture_id, review_key):
        binding = service.review_binding(review_key)
        if (not self.ready() or not service.valid_owner(owner) or not service.valid_generated_id(creation_id)
                or not service.valid_generated_id(venture_id) or creation_id == venture_id or binding is None):
            return service.HELD
        try:
            async with self._creator() as session:
                async with session.begin():
                    await _bind(session, CREATOR, owner, creation_id, venture_id, read_only=True)
                    found = await _read_matching(session, owner, creation_id, venture_id, binding)
                    if found is None:
                        return service.HELD
                    _must(found.receipt.created_at <= await _clock(session))
                    await _verify(session, CREATOR, owner, creation_id, venture_id, True)
                return service.CreationOutcome("observed", found.receipt)
        except Exception:
            return service.HELD

    async def confirm(self, *, owner, preview, confirmed):
        if (not self.ready() or not service.valid_owner(owner) or confirmed is not True
                or not service.valid_preview_shape(preview)):
            return service.HELD
        command, venture, label = preview.creation_id, preview.venture_id, preview.label
        binding = service.review_binding(preview.review_key)
        if binding is None:
            return service.HELD
        attempted = False
        commit_attempted = False
        try:
            async with self._creator() as session:
                tx = await session.begin()
                try:
                    await _bind(session, CREATOR, owner, command, venture, read_only=False)
                    await session.execute(text(_LOCK), {"lock_key": _command_key(owner, command)})
                    await _verify(session, CREATOR, owner, command, venture, False)
                    found = await _read_matching(session, owner, command, venture, binding, label)
                    now = await _clock(session)
                    if found is not None:
                        _must(found.receipt.created_at <= now)
                        await _verify(session, CREATOR, owner, command, venture, False)
                        await tx.commit()
                        return service.CreationOutcome("already_recorded", found.receipt)
                    _must(service.preview_authorizes_new(owner, preview, now, self._signer))
                    # Never bind a label to an existing identity. The DB
                    # receipt trigger also rejects existing/concurrent identity
                    # PK collisions at the actual insert, not just this read.
                    _must(await _identity(session, owner, venture) == ())
                    await _verify(session, CREATOR, owner, command, venture, False)
                    attempted = True
                    t = _RECEIPTS
                    statement = t.insert().values(founder_id=owner, creation_id=command,
                                                  venture_id=venture, label=label, binding=binding)
                    statement = statement.returning(*(t.c[name] for name in _FIELDS))
                    inserted = _stored(await selection._rows(session, statement), owner, command, venture)
                    _must(inserted.receipt.label == label and hmac.compare_digest(inserted.binding, binding)
                          and now <= inserted.receipt.created_at < preview.expires_at)
                    checked = await _read_matching(session, owner, command, venture, binding, label)
                    _must(checked == inserted)
                    checked_at = await _clock(session)
                    _must(inserted.receipt.created_at <= checked_at < preview.expires_at)
                    await _verify(session, CREATOR, owner, command, venture, False)
                    commit_attempted = True
                    await tx.commit()
                    return service.CreationOutcome("recorded", inserted.receipt)
                except asyncio.CancelledError:
                    # A cancellation at commit is never rollback evidence.
                    # The API caller may lose the response; recover by exact status.
                    if not commit_attempted:
                        try:
                            await tx.rollback()
                        except Exception:
                            pass
                    raise
                except Exception:
                    if commit_attempted:
                        return service.UNKNOWN
                    try:
                        await tx.rollback()
                    except Exception:
                        return service.UNKNOWN if attempted else service.HELD
                    return service.HELD
        except Exception:
            # Failure ending the outer session cannot establish a rollback
            # after an attempted mutation or commit.
            return service.UNKNOWN if attempted or commit_attempted else service.HELD

    async def catalogue(self, *, owner):
        if not self.ready() or not service.valid_owner(owner):
            return service.CATALOGUE_HELD
        try:
            async with self._reader() as session:
                async with session.begin():
                    await _bind(session, READER, owner, None, None, read_only=True)
                    rows = await selection._rows(session, _named_catalogue_statement(owner))
                    _must(type(rows) is tuple and len(rows) <= service.MAX_CATALOGUE)
                    now = await _clock(session)
                    entries = []
                    for row in rows:
                        _must(type(row) is tuple and len(row) == 5)
                        o, venture, named_venture, label, created_at = row
                        _must(service.valid_owner(o) and o == owner and service.valid_owner(venture)
                              and (not entries or entries[-1].venture_id.int < venture.int))
                        if named_venture is None:
                            _must(label is None and created_at is None)
                        else:
                            _must(service.valid_owner(named_venture) and named_venture == venture
                                  and service.valid_label(label) and service.utc_time(created_at) and created_at <= now)
                        entries.append(service.CatalogueEntry(venture, label, created_at))
                    await _verify(session, READER, owner, None, None, True)
                return service.NamedCatalogue("ready", tuple(entries))
        except Exception:
            return service.CATALOGUE_HELD
