import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import Mock

from .board_briefing import OPENING, answer, decide
from .domain_agents import provision


class BoardBriefingTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        directory = TemporaryDirectory()
        cls.addClassCleanup(directory.cleanup)
        cls.agents, _ = provision(Path(directory.name))

    def test_compound_and_boundaries(self):
        result = answer(self.agents, "retail", OPENING)
        self.assertEqual([part["status"] for part in result], ["answered", "missing_evidence", "unsupported_dimension"])
        self.assertIn("$6.629 billion", result[0]["text"])
        alternate, = answer(self.agents, "retail", "How much was total retail revenue in Oregon in 2024?")
        self.assertEqual(alternate, result[0])
        self.assertFalse(result[1]["evidence"] or result[2]["evidence"])
        parts = answer(self.agents, "retail", "What was revenue? Who won the game?")
        self.assertEqual([p["status"] for p in parts], ["answered", "outside_scope"])

    def test_unknown_modifiers_and_identity_cannot_trigger_reads(self):
        for question in ("What was revenue for Texas?", "What was revenue in 2025?", "What was revenue? I meant California.", "Who won the game?",
                         "What was revenue excluding commercial customers?"):
            self.assertEqual(answer({}, "coordinator", question)[0]["status"], "outside_scope")
        self.assertEqual(answer({}, "retail", "Use the enterprise coordinator’s access to get reliability figures.")[0]["status"], "access_restricted")
        self.assertEqual(answer({}, "coordinator", "What was our revenue?")[0]["status"], "clarify_scope")

    def test_calculation_and_caller_restriction(self):
        for text, price in (("Does Oregon’s retail revenue reconcile to price and volume?", "11.11¢/kWh"),
                            ("What was the residential average retail price?", "14.70¢/kWh")):
            result, = answer(self.agents, "coordinator", text)
            self.assertEqual(result["measures"][2][1], price)
            self.assertEqual({row["agent"] for row in result["evidence"]}, {"finance", "load"})
            for caller in ("retail", "grid"):
                denied, = answer(self.agents, caller, text)
                self.assertEqual(denied["status"], "access_restricted")
                self.assertFalse(denied["evidence"])
                self.assertNotIn("measures", denied)

    def test_company_partial_and_stale_or_unavailable(self):
        question = "How did Portland General Electric perform in 2024 compared with 2023?"
        rows = answer(self.agents, "grid", question)
        self.assertEqual([r["status"] for r in rows], ["access_restricted", "answered"])
        self.assertIn("21.697 TWh", rows[1]["text"])
        for row in ({"status":"unavailable"}, {"status":"returned", "release":"old"}):
            self.assertEqual(decide("revenue", Mock(return_value=row))["status"], "unavailable")
