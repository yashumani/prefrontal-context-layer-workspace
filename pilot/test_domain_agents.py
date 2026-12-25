"""Exercise routing, caller/agent scope and current grant readback with public fixtures."""
import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from .demo import write_json
from .domain_agents import browser_evidence, provision, record_id, route


class DomainAgentsTest(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.agents, self.names = provision(Path(temp.name))

    def test_nine_domains_and_partial_brief(self):
        captured = browser_evidence(self.agents, self.names)
        self.assertEqual(len(self.agents), 9)
        for caller, expected in (("retail", 3), ("grid", 4), ("coordinator", 9)):
            rows = captured["runs"][caller]["enterprise"]
            self.assertEqual({r["agent"] for r in rows}, set(self.agents))
            self.assertEqual(sum(r["status"] == "returned" for r in rows), expected)
            for row in rows:
                if row["status"] == "returned":
                    self.assertEqual(row["requested"], record_id(row["agent"]))
                    self.assertTrue(row["source"].startswith("https://www.eia.gov/"))
                    self.assertTrue(row["limit"])
                else:
                    self.assertEqual(set(row), {"requested", "agent", "reason", "status"})
        partial = route(self.agents, "retail", "customer-brief")
        self.assertEqual([r["status"] for r in partial], ["returned"] * 3 + ["withheld"])

    def test_all_specialists_reject_other_domain_record(self):
        domains = list(self.agents)
        for i, domain in enumerate(domains):
            foreign = record_id(domains[(i + 1) % len(domains)])
            result = self.agents[domain].consult("coordinator", foreign)
            self.assertEqual(result, {"agent":domain, "requested":foreign,
                                      "reason":"record_scope_denied", "status":"withheld"})

    def test_withdraw_grant_without_affecting_other_caller_or_domain(self):
        path = self.agents["finance"].directory / "principals.json"
        self.assertEqual(route(self.agents, "retail", "finance")[0]["status"], "returned")
        principals = json.loads(path.read_text(encoding="utf-8"))
        principals["finance.retail"]["classifications"] = []
        write_json(path, principals)
        denied, = route(self.agents, "retail", "finance")
        self.assertEqual(denied["reason"], "access_denied")
        self.assertNotIn("summary", denied)
        self.assertEqual(route(self.agents, "coordinator", "finance")[0]["status"], "returned")
        self.assertEqual(route(self.agents, "retail", "rates")[0]["status"], "returned")

    def test_unavailable_is_not_a_denial_or_an_answer(self):
        (self.agents["finance"].directory / "registry.sqlite3").unlink()
        rows = route(self.agents, "retail", "customer-brief")
        self.assertEqual([r["status"] for r in rows], ["unavailable","returned","returned","withheld"])
        self.assertNotIn("summary", rows[0])
