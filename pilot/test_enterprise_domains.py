import unittest
from copy import deepcopy
from pathlib import Path
from tempfile import TemporaryDirectory

from .enterprise_domains import DOMAINS, GRANTS, brief, compare, provision


class EnterpriseBenchmarksTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        directory = TemporaryDirectory()
        cls.addClassCleanup(directory.cleanup)
        cls.agents, _ = provision(Path(directory.name))
        cls.runs = {caller: brief(cls.agents, caller) for caller in GRANTS}

    def test_grants_and_minimal_denial(self):
        for caller, run in self.runs.items():
            for domain, row in run["records"].items():
                if domain in GRANTS[caller]:
                    self.assertEqual(row["status"], "returned")
                    self.assertEqual(row["requested"], f"context:{domain}.benchmark")
                    self.assertTrue(row["source_hash"])
                else:
                    self.assertEqual(row, {"status":"withheld"})
            if caller != "executive":
                self.assertTrue(all(p["status"] == "restricted" for p in run["comparisons"].values()))
        wrong = self.agents["sales"].consult("executive", "context:banking.benchmark")
        self.assertEqual(wrong["reason"], "record_scope_denied")

    def test_benchmark_compatibility(self):
        run = self.runs["executive"]
        self.assertEqual(len(run["comparisons"]), len(DOMAINS)*(len(DOMAINS)-1)//2)
        outcome = run["comparisons"]["sales/customer_service"]
        self.assertEqual(outcome["difference"], 25950)
        self.assertEqual(len(outcome["sources"]),2)
        self.assertEqual(sum(p["status"] == "comparable" for p in run["comparisons"].values()),1)
        for field in ("period","unit","population","method","measure","geography"):
            rows = deepcopy(run["records"])
            rows["sales"]["data"][field] = "changed"
            self.assertEqual(compare("sales","customer_service",rows)["status"],"unsupported")
