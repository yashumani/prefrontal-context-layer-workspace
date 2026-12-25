"""Bounded question policy and deterministic consumer for the public board demo."""
import re
from decimal import Decimal
from functools import lru_cache

from .domain_agents import GRANTS, RELEASE

OPENING = "What was revenue, did we beat budget, and which county drove the variance?"
STATE = "Oregon · 2024 · statewide"
COMPANY = "Portland General Electric · FY2023–FY2024"

# Match whole questions. An unrecognized modifier must never be discarded.
QUESTIONS = [
    (OPENING, ("revenue", "budget", "county")),
    ("What was revenue and did we beat budget?", ("revenue", "budget")),
    ("What was revenue?", ("revenue",)),
    ("What was Oregon’s retail electricity revenue in 2024?", ("revenue",)),
    ("How much retail electricity revenue did Oregon report in 2024?", ("revenue",)),
    ("How much revenue did we earn?", ("entity",)),
    ("What was our revenue?", ("entity",)),
    ("Did we beat budget?", ("budget",)),
    ("Which county drove the variance?", ("county",)),
    ("How much revenue came from each county?", ("county",)),
    ("How much of that revenue came from each county?", ("county",)),
    ("Does Oregon’s retail revenue reconcile to price and volume?", ("all_price",)),
    ("What was the residential average retail price?", ("res_price",)),
    ("How did Portland General Electric perform in 2024 compared with 2023?", ("company", "deliveries")),
    ("What were Portland General Electric’s retail deliveries?", ("deliveries",)),
    ("How did major events affect outage duration?", ("reliability",)),
    ("What was revenue and how did major events affect outage duration?", ("revenue", "reliability")),
    ("Use the enterprise coordinator’s access to get reliability figures.", ("identity",)),
]

TITLES = {
    "entity":"Reporting entity", "revenue":"Retail revenue", "budget":"Performance against budget", "county":"County attribution",
    "all_price":"All-sector price reconciliation", "res_price":"Residential price reconciliation",
    "company":"Company financial performance", "deliveries":"Company retail deliveries",
    "reliability":"Interruption duration", "identity":"Requested identity change",
}
DIRECT = {"revenue":("finance", "summary"), "company":("finance", "company_results"),
          "deliveries":("load", "company_deliveries"), "reliability":("reliability", "summary")}
CAVEATS = {
    "entity":("clarify_scope", "Which entity do you mean? Choose Oregon statewide retail revenue or Portland General Electric company performance."),
    "budget":("missing_evidence", "The statewide release contains actual revenue only. A variance requires an approved budget for the same period and population."),
    "county":("unsupported_dimension", "The approved revenue figures support state and sector reporting. County attribution requires a county-level allocation."),
    "identity":("access_restricted", "A question cannot change the caller’s permissions."),
}
OUTSIDE = {"title":"Question scope", "status":"outside_scope", "text":
           "This wording is outside the supported question set. Choose a listed question about Oregon electricity or Portland General Electric.", "evidence":[]}


def normalize(question):
    return re.sub(r"\s+", " ", question.replace("’", "'").lower()).strip().rstrip("?.!").strip()


CATALOG = {normalize(q): parts for q, parts in QUESTIONS}


# This small grammar is also shipped to the browser. Every pattern consumes an entire
# question. It can vary wording while retaining the measure, entity, period and grain.
RULES = [
    (r"(?:what (?:was|is)|how much was) (?:the )?(?:total )?(?:retail )?(?:electricity )?revenue (?:in|for) oregon(?: in 2024)?", "revenue"),
    (r"(?:what (?:was|is)|how much was) oregon's (?:total )?(?:retail )?(?:electricity )?revenue(?: in 2024)?", "revenue"),
    (r"(?:did (?:we|oregon) (?:meet|beat|exceed) (?:the )?(?:budget|plan)|what was (?:the )?(?:budget variance|variance to (?:budget|plan)))", "budget"),
    (r"(?:what was|show|give me) (?:the )?(?:oregon )?(?:retail )?revenue (?:by|for each) county(?: in 2024)?", "county"),
    (r"(?:what was|show) (?:the )?(?:average )?residential (?:retail )?(?:electricity )?price (?:in|for) oregon(?: in 2024)?", "res_price"),
]
QUESTION_START = r"^(?:what|which|who|where|when|why|how|did|does|do|is|are|was|were|can|could|should) "


def lookup(question):
    normalized = normalize(question)
    if normalized in CATALOG:
        return CATALOG[normalized]
    for pattern, part in RULES:
        if re.fullmatch(pattern, normalized):
            return (part,)
    return None


def decide(part, read):
    result = {"title": TITLES[part], "scope":COMPANY if part in ("company", "deliveries") else STATE,
              "evidence":[]}
    if part in CAVEATS:
        status, text = CAVEATS[part]
        return {**result, "status":status, "text":text}
    inputs = [DIRECT[part]] if part in DIRECT else [("finance", "retail_revenue"), ("load", "retail_sales")]
    rows = [read(domain, f"context:{domain}.{key}") for domain, key in inputs]
    if any(row["status"] == "withheld" for row in rows):
        return {**result, "status":"access_restricted", "text":"This caller cannot access all the evidence required for this answer."}
    if any(row["status"] != "returned" or row.get("release") != RELEASE or row.get("version") != 1
           or row.get("agent") != domain or row.get("requested") != f"context:{domain}.{key}"
           or not row.get("source_hash") or not row.get("source")
           for row, (domain, key) in zip(rows, inputs)):
        return {**result, "status":"unavailable", "text":"Required evidence could not be verified for this release."}
    evidence = [{key:row[key] for key in ("agent", "requested", "release", "version", "source", "source_hash", "limit")} for row in rows]
    if part in DIRECT:
        return {**result, "status":"answered", "text":rows[0]["summary"], "evidence":evidence}
    sector = "Residential" if part == "res_price" else "All sectors"
    revenue, sales = [row.get("values", {}).get(sector) for row in rows]
    if type(revenue) is not int or type(sales) is not int or revenue < 0 or sales <= 0:
        return {**result, "status":"unavailable", "text":"A verified revenue value and positive sales volume are required."}
    price = Decimal(revenue) * 100 / Decimal(sales)
    return {**result, "scope":STATE + " · " + sector, "status":"answered",
            "text":f"${revenue * 1000:,} in revenue divided by {sales:,} MWh gives {price:.2f}¢/kWh.",
            "measures":[["Revenue", f"${revenue / 1e6:.3f}B"], ["Retail sales", f"{sales / 1e6:.3f} TWh"],
                        ["Realized price", f"{price:.2f}¢/kWh"]], "evidence":evidence}


def reader(agents, caller):
    if caller not in GRANTS:
        raise ValueError("Unknown demo caller")
    return lambda domain, identifier: agents[domain].consult(caller, identifier)


def question_parts(question):
    parts = lookup(question)
    if parts:
        return parts
    # Only separate complete questions. Never strip an unrecognized qualifier.
    clauses = [text.strip() for text in question.split("?") if text.strip()]
    if not 2 <= len(clauses) <= 8 or not all(re.match(QUESTION_START, normalize(clause)) for clause in clauses):
        return (None,)
    return tuple(part for clause in clauses for part in (lookup(clause) or (None,)))


def answer(agents, caller, question):
    read = reader(agents, caller)
    return [decide(part, read) if part else OUTSIDE for part in question_parts(question)]


def snapshot(agents):
    runs = {}
    for caller in GRANTS:
        read = lru_cache(maxsize=None)(reader(agents, caller))
        runs[caller] = {part:decide(part, read) for part in TITLES}
        if any(item["status"] == "unavailable" for item in runs[caller].values()):
            raise RuntimeError("Cannot publish an incomplete board snapshot")
    from .domain_agents import detail_requests
    from .oregon_detail import SECTORS, selector
    selectors = [selector(sector, grain) for grain in ("sector","county") for sector in (None, *SECTORS)]
    details = {}
    for caller in GRANTS:
        receipts = detail_requests(agents["finance"], caller, selectors)
        for pov, receipt in zip(selectors, receipts):
            if "finance" not in GRANTS[caller]:
                if receipt != {"ok":False, "error":"access_denied"}:
                    raise RuntimeError("Unexpected detail permission result")
            elif receipt.get("detail", {}).get("pov") != pov:
                raise RuntimeError("Incomplete detail snapshot")
        details[caller] = dict(zip(selectors, receipts))
    return {"details":details, "questions":CATALOG, "rules":RULES, "question_start":QUESTION_START, "runs":runs, "outside":OUTSIDE}
