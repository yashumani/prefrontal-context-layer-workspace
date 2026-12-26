"""Local nine-agent utility demonstration over the existing read-only MCP server."""
import argparse
import json
import subprocess
import sys
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path
from tempfile import TemporaryDirectory

from .demo import write_json
from .knowledge import KnowledgeRegistry

FIXTURE = Path(__file__).with_name("fixtures") / "utility_domains.json"
BOARD_FIXTURE = FIXTURE.with_name("board_records.json")
RELEASE = "oregon-board-2024-v2"
# Explicit membership: adding a tenth domain grants nobody access automatically.
GRANTS = {
    "coordinator": ("finance", "rates", "customers", "load", "reliability", "assets",
                    "generation", "environment", "territory"),
    "retail": ("finance", "rates", "customers"),
    "grid": ("load", "reliability", "assets", "generation"),
}
PLANS = {
    "enterprise": GRANTS["coordinator"],
    "customer-brief": ("finance", "rates", "customers", "reliability"),
    "grid-brief": ("load", "reliability", "assets", "generation"),
}


def record_id(domain):
    return "context:" + domain + ".summary"


@dataclass(frozen=True)
class DomainAgent:
    domain: str
    directory: Path

    permitted_records: tuple = ()
    callers: tuple = tuple(GRANTS)

    def consult(self, caller, requested_id):
        """One pinned MCP process per subrequest; caller is a local host-selected fixture."""
        if caller not in self.callers:
            raise ValueError("Unknown demo identity")
        command = [sys.executable, "-B", "-X", "utf8", "-m", "pilot.knowledge_mcp",
                   "--database", str(self.directory / "registry.sqlite3"),
                   "--source-root", str(self.directory / "sources"),
                   "--principals", str(self.directory / "principals.json"),
                   "--principal", self.domain + "." + caller, "--workspace", self.domain,
                   "--record-id", requested_id if requested_id in self.permitted_records else record_id(self.domain)]
        messages = [
            {"jsonrpc":"2.0", "id":1, "method":"initialize", "params":{
                "protocolVersion":"2025-11-25", "capabilities":{},
                "clientInfo":{"name":"prefrontal-domain-agent","version":"1"}}},
            {"jsonrpc":"2.0", "method":"notifications/initialized"},
            {"jsonrpc":"2.0", "id":2, "method":"tools/call", "params":{
                "name":"prefrontal_get", "arguments":{"record_ids":[requested_id]}}},
        ]
        wire = "".join(json.dumps(message) + "\n" for message in messages)
        trace = {"agent":self.domain, "requested":requested_id}
        try:
            run = subprocess.run(command, input=wire, capture_output=True, text=True,
                                 encoding="utf-8", timeout=12, check=True)
            init, reply = (json.loads(line) for line in run.stdout.splitlines())
            if init["id"] != 1 or init["result"]["protocolVersion"] != "2025-11-25" or reply["id"] != 2:
                raise ValueError("MCP exchange incomplete")
            result = reply["result"]
            response = result["structuredContent"]
            if not response["ok"]:
                if result["isError"] and response.get("error") in {"access_denied", "record_scope_denied"}:
                    return {**trace, "status":"withheld", "reason":response["error"]}
                raise ValueError("Domain context unavailable")
            bundle = response["context"]
            entry, = bundle["records"]
            row = entry["record"]
            if (result["isError"] or bundle["workspace"] != self.domain or
                    requested_id not in (record_id(self.domain), *self.permitted_records) or row["id"] != requested_id or
                    row["workspace"] != self.domain or bundle["requested_ids"] != [requested_id]):
                raise ValueError("Unexpected response scope")
            payload = row["content"]["text"]
            details = {"source":payload} if requested_id == record_id(self.domain) else json.loads(payload)
            return {**trace, "status":"returned", "release":bundle["release"], "version":row["version"],
                    "summary":row["claim"], "limit":row["content"]["limits"][0],
                    **details, "source_hash":row["evidence"][0]["sha256"]}
        except (OSError, subprocess.SubprocessError, ValueError, KeyError, TypeError, IndexError):
            return {**trace, "status":"unavailable", "reason":"domain_unavailable"}


def detail_requests(agent, caller, selectors):
    """Call the scoped Finance tool over one stdio session for this caller."""
    from .oregon_detail import GUIDANCE, METRIC, SOURCE, TOOL
    if caller not in GRANTS or agent.domain != "finance":
        raise ValueError("Unknown caller or detail domain")
    root = agent.directory
    command = [sys.executable, "-B", "-m", "pilot.knowledge_mcp", "--oregon-detail",
               "--database", str(root / "registry.sqlite3"), "--source-root", str(root / "sources"),
               "--principals", str(root / "principals.json"), "--principal", "finance." + caller,
               "--workspace", "finance"]
    for identifier in (METRIC, SOURCE, GUIDANCE):
        command.extend(["--record-id", identifier])
    messages = [{"jsonrpc":"2.0", "id":1, "method":"initialize", "params":{
        "protocolVersion":"2025-11-25", "capabilities":{}, "clientInfo":{"name":"detail-demo","version":"1"}}},
        {"jsonrpc":"2.0", "method":"notifications/initialized"}]
    for index, pov in enumerate(selectors, 2):
        messages.append({"jsonrpc":"2.0","id":index,"method":"tools/call","params":{
            "name":TOOL, "arguments":{"object_id":METRIC,"version":1,"pov":pov}}})
    wire = "".join(json.dumps(message) + "\n" for message in messages)
    run = subprocess.run(command, input=wire, capture_output=True, text=True, encoding="utf-8",
                         timeout=15, check=True)
    replies = [json.loads(line) for line in run.stdout.splitlines()]
    if ([r.get("id") for r in replies] != list(range(1, len(selectors) + 2))
            or replies[0]["result"].get("protocolVersion") != "2025-11-25"):
        raise RuntimeError("Incomplete detail tool exchange")
    return [r["result"]["structuredContent"] for r in replies[1:]]


def provision(directory):
    """Trusted demo setup. Each worker has its own store, source root and consumer identities."""
    fixtures = json.loads(FIXTURE.read_text(encoding="utf-8"))
    board_records = json.loads(BOARD_FIXTURE.read_text(encoding="utf-8"))
    return provision_domains(directory, fixtures, board_records, GRANTS, RELEASE, "eia-extract.json",
                             "Simulated review of a public EIA extract.")


def provision_domains(directory, fixtures, board_records, grants, release, source_file, review_note):
    agents = {}
    now = datetime.now(timezone.utc)
    for domain, fact in fixtures.items():
        root = directory / domain
        sources = root / "sources"
        sources.mkdir(parents=True)
        write_json(sources / source_file, fact)
        people = {role:{"workspace":domain, "roles":[role]} for role in ("submitter","reviewer","publisher")}
        for caller, granted in grants.items():
            people[domain + "." + caller] = {"workspace":domain, "roles":["consumer"],
                                            "classifications":["internal"] if domain in granted else []}
        write_json(root / "principals.json", people)
        with KnowledgeRegistry(root / "registry.sqlite3", sources, people) as registry:
            identifier = record_id(domain)
            record = {"id":identifier, "version":1, "workspace":domain, "owner":fact["name"],
                      "layer":"data", "claim":fact["summary"], "classification":"internal",
                      "valid_from":(now - timedelta(minutes=1)).isoformat(),
                      "valid_until":(now + timedelta(days=1)).isoformat(),
                      "evidence":[registry.evidence(source_file)], "dependencies":[],
                      "content":{"text":fact["source"], "topics":[domain], "assumptions":[review_note],
                                 "limits":[fact["limit"]]}}
            receipt = registry.submit("submitter", record)
            registry.approve("reviewer", domain, identifier, 1, receipt)
            manifest = {identifier:1}
            extra_ids = []
            for key, extra in board_records.get(domain, {}).items():
                extra_id = f"context:{domain}.{key}"
                write_json(sources / (key + ".json"), extra)
                details = {k: extra[k] for k in ("source", "values", "data") if k in extra}
                extra_record = {**record, "id":extra_id, "claim":extra["summary"],
                                "layer":extra.get("layer", "data"),
                                "dependencies":[{"id":f"context:{domain}.{name}", "version":1}
                                                for name in extra.get("pins", [])],
                                "evidence":[registry.evidence(key + ".json")],
                                "content":{**record["content"], "text":json.dumps(details),
                                           "limits":[extra["limit"]]}}
                digest = registry.submit("submitter", extra_record)
                registry.approve("reviewer", domain, extra_id, 1, digest)
                manifest[extra_id] = 1
                extra_ids.append(extra_id)
            registry.publish("publisher", domain, release, manifest)
        agents[domain] = DomainAgent(domain, root, tuple(extra_ids), tuple(grants))
    return agents, {domain:fact["name"] for domain, fact in fixtures.items()}


def route(agents, caller, scenario):
    if scenario == "wrong-agent":
        requests = [("finance", record_id("reliability"))]
    elif scenario in PLANS:
        requests = [(domain, record_id(domain)) for domain in PLANS[scenario]]
    elif scenario in agents:
        requests = [(scenario, record_id(scenario))]
    else:
        raise ValueError("Unknown routing plan")
    # The orchestrator receives scoped replies. It never opens a registry or retries a denial elsewhere.
    return [agents[domain].consult(caller, identifier) for domain, identifier in requests]


def browser_evidence(agents, names):
    # One observed nine-agent run and one deliberate boundary check per caller.
    runs = {}
    for caller in GRANTS:
        runs[caller] = {"enterprise":route(agents, caller, "enterprise"),
                        "wrong-agent":route(agents, caller, "wrong-agent")}
        for row in runs[caller]["enterprise"]:
            expected = "returned" if row["agent"] in GRANTS[caller] else "withheld"
            if row["status"] != expected:
                raise RuntimeError("Unexpected caller grant result")
        if runs[caller]["wrong-agent"][0].get("reason") != "record_scope_denied":
            raise RuntimeError("Agent boundary check failed")
    return {"domains":names, "plans":PLANS, "runs":runs}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--caller", choices=GRANTS, default="retail")
    parser.add_argument("--scenario", default="customer-brief",
                        choices=[*PLANS, "wrong-agent", *GRANTS["coordinator"]])
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--browser-evidence", action="store_true")
    mode.add_argument("--board-evidence", action="store_true")
    mode.add_argument("--question", help="Evaluate a board question under the selected caller")
    mode.add_argument("--detail-pov", help="Extract public Oregon revenue detail using a POV string")
    args = parser.parse_args()
    with TemporaryDirectory(prefix="prefrontal-domains-") as tmp:
        agents, names = provision(Path(tmp))
        from . import board_briefing
        if args.board_evidence:
            output = board_briefing.snapshot(agents)
        elif args.detail_pov is not None:
            output, = detail_requests(agents["finance"], args.caller, [args.detail_pov])
        elif args.question is not None:
            output = board_briefing.answer(agents, args.caller, args.question)
        elif args.browser_evidence:
            output = browser_evidence(agents, names)
        else:
            output = route(agents, args.caller, args.scenario)
        print(json.dumps(output, ensure_ascii=True, allow_nan=False))


if __name__ == "__main__":
    main()
