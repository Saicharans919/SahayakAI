"""Synthetic A16 evidence fixtures. No network, production source or founder data."""

import unittest
from dataclasses import replace
from datetime import date, timedelta

from app.services.knowledge.blueprint_reconcile import (
    Claim,
    Document,
    Field,
    Query,
    Review,
    Scope,
    SourceKind,
    Status,
    preview_review,
    reconcile,
)

D = date.fromisoformat
NOW = D("2025-01-10")
DAY = timedelta(days=1)
S = Scope(Field.POSTAL_LOCALITY, "pin:500032", "postal_lookup", "postal")
E = "fixture:postal-branch"
Q = Query(S, E)
DOC = Document(
    "doc1",
    "issuerA",
    SourceKind.OFFICIAL,
    "https://example.invalid/fixture-order-1",
    "page 2",
    "te",
    NOW - 5 * DAY,
    "fixture-only",
    frozenset({(E, S)}),
)
ROW = Claim(
    "v1",
    E,
    S,
    DOC.id,
    "Gachibowli (synthetic postal fixture)",
    "text",
    NOW - 4 * DAY,
    None,
    NOW - 3 * DAY,
    NOW - 2 * DAY,
    NOW + 5 * DAY,
    Review.REVIEWED,
    "test-steward",
)


def decide(rows=(ROW,), docs=(DOC,), query=Q, **kwargs):
    return reconcile(query, rows, docs, as_of=kwargs.pop("as_of", NOW), **kwargs)


def scoped(field):
    scope = replace(S, field=field)
    return (
        Query(scope, E),
        replace(ROW, scope=scope),
        replace(DOC, grants=frozenset({(E, scope)})),
    )


class ReconcileTests(unittest.TestCase):
    def test_postal_only_and_citation(self):
        r = decide()
        self.assertEqual((r.status, r.value), (Status.COMPATIBLE, ROW.value))
        self.assertFalse(r.usable_for_action)
        self.assertEqual(
            (
                r.citations[0].original_url,
                r.citations[0].locator,
                r.citations[0].published,
                r.citations[0].retrieved,
                r.citations[0].language,
                r.citations[0].verified,
            ),
            (DOC.original_url, "page 2", DOC.published, ROW.retrieved, "te", ROW.checked),
        )

    def test_no_pin_to_administrative_or_policy_inference(self):
        for field in (
            Field.ADMIN_DISTRICT,
            Field.MUNICIPAL_WARD,
            Field.SERVICE_AREA,
            Field.ELIGIBILITY_RULE,
            Field.INTAKE,
            Field.HOURS,
            Field.FEE,
        ):
            with self.subTest(field=field):
                q, row, _ = scoped(field)
                self.assertEqual(decide(query=q).status, Status.ABSTAIN)
                self.assertEqual(decide(rows=[row], query=q).status, Status.ABSTAIN)

    def test_weed_out_wrong_activity_place_role_jurisdiction_and_entity(self):
        for q in (
            Query(replace(S, activity="tailoring"), E),
            Query(replace(S, place_role="production"), E),
            Query(replace(S, jurisdiction="pin:500033"), E),
            Query(S, "another-branch"),
            Query(replace(S, jurisdiction=""), E),
        ):
            with self.subTest(query=q):
                self.assertIsNone(decide(query=q).value)

    def test_competing_institutions_are_not_votes(self):
        other = replace(ROW, id="another", entity="another-branch")
        doc = replace(DOC, grants=DOC.grants | {(other.entity, S)})
        r = decide([ROW, other], [doc], Query(S, None))
        self.assertEqual(
            (r.status, r.reason, r.value), (Status.CONFLICT, "clarify_institution", None)
        )
        self.assertEqual(decide([ROW, other], [doc]).status, Status.COMPATIBLE)

    def test_copied_translations_do_not_vote(self):
        cp = replace(DOC, id="translation", original_url=DOC.original_url + "#page=2")
        remap = replace(ROW, id="v1-derived", document_id=cp.id)
        alone = decide()
        merged = decide([remap, ROW], [DOC, cp])
        self.assertEqual(merged, alone)
        self.assertEqual(decide([ROW, remap], [cp, DOC]), merged)

    def test_newer_crawl_is_not_supersession(self):
        other = replace(ROW, id="v2", retrieved=NOW, checked=NOW, value="other")
        for rows in ((ROW, other), (other, ROW)):
            r = decide(rows)
            self.assertEqual((r.status, r.value), (Status.CONFLICT, None))

    def test_committee_votes_do_not_pick_winner(self):
        d2 = replace(DOC, id="doc2", original_url="https://example.invalid/doc2")
        other = replace(ROW, id="v2", document_id=d2.id, value="other")
        r = decide([ROW, replace(ROW, id="copy"), other], [DOC, d2])
        self.assertIsNone(r.value)
        self.assertEqual(len(r.citations), 2)

    def new_order(self):
        doc = replace(
            DOC, id="doc2", original_url="https://example.invalid/new-order", published=NOW - DAY
        )
        row = replace(
            ROW,
            id="v2",
            document_id=doc.id,
            value="new value",
            retrieved=NOW - DAY,
            checked=NOW - DAY,
            effective=NOW,
            supersedes=(ROW.id,),
        )
        return doc, row

    def test_new_competent_reviewed_order_supersedes_at_effective_date(self):
        d, new = self.new_order()
        self.assertEqual(decide([new, ROW], [DOC, d], as_of=NOW - DAY).value, ROW.value)
        r = decide([new, ROW], [DOC, d])
        self.assertEqual((r.value, r.citations[0].original_document), ("new value", d.id))

    def test_cross_authority_or_backdated_supersession_must_not_win(self):
        d, new = self.new_order()
        for doc, row in (
            (replace(d, authority="other issuer"), new),
            (replace(d, published=DOC.published - DAY), new),
            (d, replace(new, effective=ROW.effective)),
        ):
            with self.subTest(doc=doc.id, row=row.id):
                self.assertEqual(decide([ROW, row], [DOC, doc]).status, Status.CONFLICT)

    def test_expired_successor_and_old_copy_never_resurrect_old_value(self):
        d, new = self.new_order()
        expired = replace(new, expires=NOW)
        r = decide([ROW, replace(ROW, id="v1-copy"), expired], [DOC, d], as_of=NOW + DAY)
        self.assertEqual((r.status, r.value), (Status.ABSTAIN, None))

    def test_withdrawn_successor_does_not_reactivate_old_record(self):
        d, new = self.new_order()
        r = decide([replace(new, state=Review.WITHDRAWN), ROW], [DOC, d])
        self.assertEqual(r.status, Status.ABSTAIN)

    def test_withdrawn_original_also_retires_derived_copies(self):
        r = decide([replace(ROW, state=Review.WITHDRAWN), replace(ROW, id="copy")])
        self.assertEqual((r.status, r.value), (Status.ABSTAIN, None))

    def test_conflicts_with_one_source_keep_all_revision_refs(self):
        r = decide([ROW, replace(ROW, id="v2", value="disputed")])
        self.assertEqual(r.affected_revisions, ("v1", "v2"))
        self.assertEqual(len(r.citations), 1)

    def test_homonymous_units_do_not_match(self):
        r = decide([ROW, replace(ROW, id="v2", unit="each", value=ROW.value)])
        self.assertEqual(r.status, Status.CONFLICT)

    def test_unreviewed_live_result_is_a_reference_only(self):
        pending = replace(
            ROW, state=Review.PENDING, checked=None, reviewer="", review_by=None, retrieved=NOW
        )
        r = decide([pending])
        self.assertEqual((r.status, r.value, r.usable_for_action), (Status.LEAD, None, False))
        self.assertIsNone(r.citations[0].verified)
        self.assertEqual(decide([pending], offline=True).status, Status.ABSTAIN)
        self.assertEqual(decide([pending], as_of=NOW + DAY).status, Status.ABSTAIN)

    def test_unresolved_official_change_blocks_existing_field_online_and_offline(self):
        d, new = self.new_order()
        new = replace(new, state=Review.PENDING, retrieved=NOW, checked=None)
        for offline in (False, True):
            for today in (NOW, NOW + DAY):
                r = decide([ROW, new], [DOC, d], as_of=today, offline=offline)
                self.assertEqual((r.status, r.value), (Status.CONFLICT, None))

    def test_maps_and_listings_cannot_attest_rules_hours_or_fees(self):
        for field in (
            Field.PUBLIC_PHONE,
            Field.HOURS,
            Field.FEE,
            Field.INTAKE,
            Field.ELIGIBILITY_RULE,
        ):
            q, row, doc = scoped(field)
            for kind in (SourceKind.MAP, SourceKind.LISTING):
                with self.subTest(field=field, kind=kind):
                    self.assertEqual(
                        decide([row], [replace(doc, kind=kind)], q).status, Status.ABSTAIN
                    )

    def test_map_navigation_is_lead_only(self):
        q, row, doc = scoped(Field.NAVIGATION)
        r = decide([row], [replace(doc, kind=SourceKind.MAP)], q)
        self.assertEqual(
            (r.status, r.reason, r.usable_for_action), (Status.LEAD, "navigation_only", False)
        )

    def test_offline_fresh_cache_names_its_date(self):
        r = decide(offline=True)
        self.assertEqual(
            (r.status, r.cached, r.citations[0].verified), (Status.COMPATIBLE, True, ROW.checked)
        )
        for field in (Field.HOURS, Field.FEE, Field.INTAKE, Field.ELIGIBILITY_RULE):
            q, row, doc = scoped(field)
            self.assertEqual(
                decide([row], [doc], q, offline=True).reason, "online_recheck_required"
            )

    def test_ttl_inclusive_then_expired(self):
        for key in ("expires", "review_by"):
            with self.subTest(key=key):
                bound = replace(ROW, **{key: NOW})
                self.assertIsNotNone(decide([bound]).value)
                r = decide([bound], as_of=NOW + DAY, offline=True)
                self.assertIsNone(r.value)
                self.assertEqual(r.citations[0].verified, ROW.checked)

    def test_unregistered_or_unusable_documents(self):
        for doc in (
            replace(DOC, id="other"),
            replace(DOC, reuse=""),
            replace(DOC, locator=""),
            replace(DOC, original_url="http://example.invalid/x"),
            replace(DOC, original_url="https://user:password@example.invalid/x"),
            replace(DOC, grants=frozenset()),
            replace(DOC, published=NOW + DAY),
        ):
            self.assertEqual(decide(docs=[doc]).status, Status.ABSTAIN)
        self.assertEqual(decide(docs=[DOC, replace(DOC, authority="other")]).status, Status.ABSTAIN)

    def test_malformed_or_future_reviews_fail_closed(self):
        for row in (
            replace(ROW, reviewer=""),
            replace(ROW, checked=None),
            replace(ROW, checked=ROW.retrieved - DAY),
            replace(ROW, checked=NOW + DAY),
            replace(ROW, review_by=None),
            replace(ROW, retrieved=NOW + DAY),
            replace(ROW, effective=NOW + DAY),
            replace(ROW, expires=ROW.effective - DAY),
        ):
            self.assertIsNone(decide([row]).value)
        self.assertEqual(
            decide([ROW, replace(ROW, value="conflict")]).reason, "ambiguous_claim_revision"
        )

    def test_manual_update_is_pure_and_rollback_cannot_drop_lineage(self):
        d, new = self.new_order()
        old, after = [ROW], [ROW, new]
        p = preview_review(
            "update",
            "release1",
            "release2",
            "new reviewed order",
            Q,
            old,
            after,
            [DOC, d],
            as_of=NOW,
        )
        self.assertTrue(p.requires_manual_review)
        self.assertEqual((p.before.value, p.after.value), (ROW.value, new.value))
        self.assertEqual(old, [ROW])
        with self.assertRaises(ValueError):
            preview_review(
                "rollback", "release2", "release3", "restore", Q, after, old, [DOC, d], as_of=NOW
            )
        rb = preview_review(
            "rollback",
            "release2",
            "release3",
            "no evidence edit",
            Q,
            after,
            after,
            [DOC, d],
            as_of=NOW,
        )
        self.assertTrue(rb.requires_manual_review)
        self.assertFalse(rb.after.usable_for_action)

    def test_partial_snapshot_cannot_restore_superseded_translation(self):
        doc, successor = self.new_order()
        successor = replace(successor, expires=NOW)
        alias = replace(ROW, id="old-translation")
        truncated = [successor, alias]
        complete = [*truncated, ROW]
        for offline in (True, False):
            result = decide(truncated, [DOC, doc], as_of=NOW + DAY, offline=offline)
            self.assertEqual(
                (result.status, result.reason, result.value),
                (Status.ABSTAIN, "incomplete_supersession_history", None),
            )
        for op in ("update", "rollback"):
            with self.assertRaisesRegex(ValueError, "history"):
                preview_review(
                    op,
                    "full",
                    "truncated",
                    "fixture",
                    Q,
                    complete,
                    truncated,
                    [DOC, doc],
                    as_of=NOW + DAY,
                )

    def test_manual_preview_validates_revision_and_explanation(self):
        for op, a, b, why in (
            ("apply", "a", "b", "x"),
            ("update", "a", "a", "x"),
            ("update", "", "b", "x"),
            ("rollback", "a", "b", ""),
        ):
            with self.assertRaises(ValueError):
                preview_review(op, a, b, why, Q, [ROW], [ROW], [DOC], as_of=NOW)
