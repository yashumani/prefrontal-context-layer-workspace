import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from .domain_agents import detail_requests, provision
from .oregon_detail import GUIDANCE, METRIC, SOURCE, selector
from .knowledge_mcp import MCPServer


class RevenueDetailTest(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        agents, _ = provision(Path(tmp.name))
        self.finance = agents["finance"]

    def test_shapes_and_context(self):
        selectors = [selector("Residential"), selector(), selector(rows="county")]
        residential, sectors, county = [r["detail"] for r in detail_requests(self.finance, "retail", selectors)]
        self.assertEqual(residential["rows"], [{"sector":"Residential","revenue":2905555}])
        self.assertEqual([row["revenue"] for row in sectors["rows"]], [2905555,2494169,1226001,2779])
        self.assertEqual(county["rows"], [])
        self.assertEqual(county["status"], "unsupported_dimension")
        self.assertIn("county-level allocation", county["reason"])
        for result, pov in zip((residential,sectors,county),selectors):
            self.assertEqual(result["pov"], pov)
            self.assertEqual(result["pins"], residential["pins"])
            self.assertEqual({p["id"] for p in result["pins"]}, {METRIC,SOURCE,GUIDANCE})
            self.assertEqual(result["caveats"], residential["caveats"])
            self.assertEqual(result["units"], "thousand USD")

    def test_denial_and_invalid_selectors(self):
        self.assertEqual(detail_requests(self.finance, "grid", [selector(),selector(rows="county")]),
                         [{"ok":False, "error":"access_denied"}] * 2)
        invalid = [selector().replace("2024","2025"), selector() + "&county=Lane",
                   selector().replace("none","sum"), selector("All sectors"), selector() + "&year=2024"]
        self.assertEqual(detail_requests(self.finance, "retail", invalid),
                         [{"ok":False, "error":"invalid_request"}] * len(invalid))

    def test_pinned_scope_and_changed_source(self):
        root = self.finance.directory
        server = MCPServer(root/"registry.sqlite3", root/"sources", root/"principals.json",
                           "finance.retail", "finance", [METRIC,SOURCE], oregon_detail=True)
        payload = {"object_id":METRIC,"version":1,"pov":selector()}
        self.assertEqual(server._call("prefrontal_extract_detail",payload),
                         {"ok":False,"error":"record_scope_denied"})
        (root/"sources"/"revenue_guidance.json").write_text("changed", encoding="utf-8")
        result, = detail_requests(self.finance,"retail",[selector()])
        self.assertFalse(result["ok"])
        self.assertNotIn("detail",result)
