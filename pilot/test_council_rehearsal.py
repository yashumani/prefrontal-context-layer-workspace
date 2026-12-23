"""Check the two synthetic council releases at the browser's CLI boundary."""

import hashlib
import json
import os
import subprocess
import sys
import unittest
from unittest.mock import patch

from .composable_demo import FACTS, principal_fixture
from .composable_model import ContextError
from .council_rehearsal import POLICY, build_fixture


class CouncilRehearsalTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        output = subprocess.check_output([sys.executable, "-B", "-m", "pilot.council_rehearsal"], text=True)
        cls.report = json.loads(output)

    def test_reproducible_snapshot_and_source_hashes(self):
        self.assertEqual(self.report, build_fixture())
        first, second = self.report["releases"]
        self.assertEqual(first["orders"], FACTS)
        self.assertEqual(second["orders"], [*FACTS, dict(FACTS[0], order="o7")])
        for release in (first, second):
            # The existing synthetic source writer uses platform text line endings.
            text = json.dumps(release["orders"], indent=2) + "\n"
            raw = text.replace("\n", os.linesep).encode("utf-8")
            self.assertEqual(release["source_sha256"], hashlib.sha256(raw).hexdigest())

    def test_second_consumer_requires_its_own_source_grant(self):
        people = principal_fixture()
        people["chatbot"]["source_bindings"] = []
        with patch("pilot.council_rehearsal.principal_fixture", return_value=people):
            with self.assertRaisesRegex(ContextError, "^access_denied$"):
                build_fixture()

    def test_independent_reviews_and_affected_versions(self):
        first, second = self.report["releases"]
        expected = {"SOURCE_ORDERS", "M_GROSS_ADDS", "G_REVIEWED", "CHANNEL", "CHANNEL_ONLINE",
                    "PRODUCT", "PRODUCT_POSTPAID", "PERIOD", "PERIOD_2026_09"}
        for release, revision, keys in [(first, 1, expected), (second, 2, {"SOURCE_ORDERS", "M_GROSS_ADDS"})]:
            self.assertEqual(release["revision"], revision)
            self.assertCountEqual([item["id"] for item in release["reviews"]], keys)
            for review in release["reviews"]:
                self.assertEqual(review["version"], revision)
                self.assertRegex(review["hash"], "^[a-f0-9]{64}$")
        self.assertNotEqual(first["source_sha256"], second["source_sha256"])
        pending = self.report["pending_sha256"]
        self.assertRegex(pending, "^[a-f0-9]{64}$")
        self.assertNotIn(pending, (first["source_sha256"], second["source_sha256"]))
        self.assertNotEqual(first["consumers"]["agent"]["bundle_hash"], second["consumers"]["agent"]["bundle_hash"])

    def test_policy_identity_is_bound_to_the_reviewed_content(self):
        self.assertEqual(self.report["policy"], {
            "id": "POLICY_COMPLETED_ONLY", "sheet": "Postpaid", "cell": "Metrics!C7", "version": 1,
            "text": "Count completed orders. Exclude cancelled orders.",
        })
        original = {item["id"]: item["hash"] for item in self.report["releases"][0]["reviews"]}
        for field, value in (("id", "OTHER_POLICY"), ("cell", "Metrics!C8"), ("version", 2)):
            with self.subTest(field=field), patch.dict(POLICY, {field: value}):
                other = build_fixture()["releases"][0]
                changed = {item["id"] for item in other["reviews"] if item["hash"] != original[item["id"]]}
                self.assertEqual(changed, {"M_GROSS_ADDS", "G_REVIEWED"})

    def test_both_consumers_use_the_same_release_and_contributing_orders(self):
        for release, ids in zip(self.report["releases"], [["o1", "o2"], ["o1", "o2", "o7"]]):
            self.assertEqual(release["ids"], ids)
            consumers = release["consumers"]
            self.assertEqual(set(consumers), {"agent", "chatbot"})
            self.assertEqual(set(consumers["agent"]), {"value", "bundle_hash"})
            self.assertEqual(consumers["agent"], consumers["chatbot"])
            self.assertEqual(consumers["agent"]["value"], len(ids))
            self.assertRegex(consumers["chatbot"]["bundle_hash"], "^[a-f0-9]{64}$")

    def test_actual_denials(self):
        checks = self.report["checks"]
        refusal = self.report["rejected"]
        self.assertEqual((refusal["id"], refusal["version"], refusal["decision"]), ("M_GROSS_ADDS", 3, "rejected"))
        self.assertEqual(checks["rejected"], "context_unavailable")
        for name in ("self", "wrong_hash"):
            self.assertEqual(checks[name], "review_blocked")
        for name in ("premature", "wrong_version", "approved_only", "partial", "store",
                     "stale_source", "stale_fresh", "revoked_context_cached", "revoked_context_fresh"):
            self.assertEqual(checks[name], "context_unavailable")
        self.assertEqual(checks["pending"], "invalid_source")
        for name in ("revoked_cached", "revoked_fresh", "submitter_release", "reviewer_release"):
            self.assertEqual(checks[name], "access_denied")
