"""Five-domain public benchmark demo with local, caller-bound MCP reads."""
import argparse
import json
from pathlib import Path
from tempfile import TemporaryDirectory

from .domain_agents import provision_domains

FIXTURE = Path(__file__).with_name("fixtures") / "enterprise_benchmarks.json"
RELEASE = "enterprise-market-benchmarks-v1"
DOMAINS = ("real_estate", "telecommunications", "banking", "sales", "customer_service")
GRANTS = {"executive": DOMAINS, **{domain: (domain,) for domain in DOMAINS}}
WAGE_PAIR = {"sales", "customer_service"}


def provision(directory):
    facts = json.loads(FIXTURE.read_text(encoding="utf-8"))
    if set(facts) != set(DOMAINS):
        raise ValueError("Unexpected benchmark domains")
    metrics = {domain: {"benchmark": {**fact, "layer": "metric"}} for domain, fact in facts.items()}
    agents, names = provision_domains(directory, facts, metrics, GRANTS, RELEASE,
                                      "public-benchmark.json", "Simulated review of a public benchmark.")
    return agents, {d: {"name": n, "type": facts[d]["type"]} for d, n in names.items()}


def read(agents, caller, domain):
    identifier = f"context:{domain}.benchmark"
    row = agents[domain].consult(caller, identifier)
    if row["status"] != "returned":
        return {"status": row["status"]}
    if (row["agent"] != domain or row["requested"] != identifier or row["version"] != 1
            or row["release"] != RELEASE or not row["source_hash"]):
        return {"status": "unavailable"}
    return row


def compare(left, right, receipts):
    """Only a difference between the two named occupational medians is admitted."""
    pair = [receipts[left], receipts[right]]
    if any(r["status"] == "withheld" for r in pair):
        return {"status":"restricted", "text":"Both domain grants are required for this comparison."}
    if any(r["status"] != "returned" for r in pair):
        return {"status":"unavailable", "text":"Both source records must be current and available."}
    if {left, right} != WAGE_PAIR:
        return {"status":"unsupported", "text":"These benchmarks measure different things. No common performance ranking is defined."}
    expected = {"unit":"USD/year", "period":"May 2023", "geography":"United States",
                "measure":"median_annual_wage", "method":"BLS OEWS"}
    for domain in WAGE_PAIR:
        data = receipts[domain]["data"]
        occupation = "SOC 41-4012" if domain == "sales" else "SOC 43-4051"
        if (any(data.get(k) != v for k,v in expected.items())
                or not data.get("population", "").endswith(occupation)
                or type(data.get("value")) is not int or data["value"] < 0):
            return {"status":"unsupported", "text":"The observations fall outside the specified wage comparison."}
    difference = receipts["sales"]["data"]["value"] - receipts["customer_service"]["data"]["value"]
    return {"status":"comparable", "text":"Sales median minus Customer Service median, in annual U.S. dollars.",
            "difference":difference, "sources":[receipts[d]["requested"] for d in ("sales","customer_service")]}


def brief(agents, caller):
    receipts = {domain: read(agents, caller, domain) for domain in DOMAINS}
    comparisons = {f"{left}/{right}": compare(left, right, receipts)
                   for i,left in enumerate(DOMAINS) for right in DOMAINS[i+1:]}
    return {"records": receipts, "comparisons": comparisons}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--caller", choices=GRANTS, default="executive")
    parser.add_argument("--snapshot", action="store_true")
    args = parser.parse_args()
    with TemporaryDirectory() as tmp:
        agents, directory = provision(Path(tmp))
        if args.snapshot:
            runs = {caller: brief(agents, caller) for caller in GRANTS}
            for caller, run in runs.items():
                for domain, record in run["records"].items():
                    expected = "returned" if domain in GRANTS[caller] else "withheld"
                    if record["status"] != expected:
                        raise RuntimeError("Incomplete enterprise capture")
            result = {"domains": directory, "runs": runs}
        else:
            result = brief(agents, args.caller)
        print(json.dumps(result, allow_nan=False))


if __name__ == "__main__":
    main()
