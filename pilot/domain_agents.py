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
RELEASE = "oregon-2024-v1"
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

    def consult(self, caller, requested_id):
        """One pinned MCP process per subrequest; caller is a local host-selected fixture."""
        if caller not in GRANTS:
            raise ValueError("Unknown demo identity")
        command = [sys.executable, "-B", "-X", "utf8", "-m", "pilot.knowledge_mcp",
                   "--database", str(self.directory / "registry.sqlite3"),
                   "--source-root", str(self.directory / "sources"),
                   "--principals", str(self.directory / "principals.json"),
                   "--principal", self.domain + "." + caller, "--workspace", self.domain,
                   "--record-id", record_id(self.domain)]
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
                    requested_id != record_id(self.domain) or row["id"] != requested_id or
                    row["workspace"] != self.domain or bundle["requested_ids"] != [requested_id]):
                raise ValueError("Unexpected response scope")
            return {**trace, "status":"returned", "release":bundle["release"], "version":row["version"],
                    "summary":row["claim"], "limit":row["content"]["limits"][0],
                    "source":row["content"]["text"], "source_hash":row["evidence"][0]["sha256"]}
        except (OSError, subprocess.SubprocessError, ValueError, KeyError, TypeError, IndexError):
            return {**trace, "status":"unavailable", "reason":"domain_unavailable"}


def provision(directory):
    """Trusted demo setup. Each worker has its own store, source root and consumer identities."""
    fixtures = json.loads(FIXTURE.read_text(encoding="utf-8"))
    agents = {}
    now = datetime.now(timezone.utc)
    for domain, fact in fixtures.items():
        root = directory / domain
        sources = root / "sources"
        sources.mkdir(parents=True)
        write_json(sources / "eia-extract.json", fact)
        people = {role:{"workspace":domain, "roles":[role]} for role in ("submitter","reviewer","publisher")}
        for caller, granted in GRANTS.items():
            people[domain + "." + caller] = {"workspace":domain, "roles":["consumer"],
                                            "classifications":["internal"] if domain in granted else []}
        write_json(root / "principals.json", people)
        with KnowledgeRegistry(root / "registry.sqlite3", sources, people) as registry:
            identifier = record_id(domain)
            record = {"id":identifier, "version":1, "workspace":domain, "owner":fact["name"],
                      "layer":"data", "claim":fact["summary"], "classification":"internal",
                      "valid_from":(now - timedelta(minutes=1)).isoformat(),
                      "valid_until":(now + timedelta(days=1)).isoformat(),
                      "evidence":[registry.evidence("eia-extract.json")], "dependencies":[],
                      "content":{"text":fact["source"], "topics":[domain], "assumptions":["Simulated review of a public EIA extract."],
                                 "limits":[fact["limit"]]}}
            receipt = registry.submit("submitter", record)
            registry.approve("reviewer", domain, identifier, 1, receipt)
            registry.publish("publisher", domain, RELEASE, {identifier:1})
        agents[domain] = DomainAgent(domain, root)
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
    parser.add_argument("--browser-evidence", action="store_true")
    args = parser.parse_args()
    with TemporaryDirectory(prefix="prefrontal-domains-") as tmp:
        agents, names = provision(Path(tmp))
        output = browser_evidence(agents, names) if args.browser_evidence else route(agents, args.caller, args.scenario)
        print(json.dumps(output, ensure_ascii=True, allow_nan=False))


if __name__ == "__main__":
    main()
