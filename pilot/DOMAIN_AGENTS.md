# Utility domain agents

From the repository root with Python 3.9 or newer:

```sh
python -B -m pilot.domain_agents --caller retail --scenario customer-brief
python -B -m pilot.domain_agents --caller coordinator --scenario enterprise
python -B -m pilot.domain_agents --caller coordinator --scenario wrong-agent
python -B -m pilot.domain_agents --caller grid --scenario generation
```

Each run provisions nine separate SQLite registries and source roots in a temporary directory. Each contains a versioned public EIA summary. Finance and Load Planning also publish scoped inputs for executive questions. Review, publication and caller identities are simulated. The router can consult one agent, a named group or all nine. Each agent starts its own read-only stdio MCP session with the operator-bound workspace, effective consumer identity and record allowlist. The orchestrator collects permitted replies with their source and reporting limits. A denial never triggers a retry through another identity or organization.

| Demo caller | Allowed organizations |
| --- | --- |
| Retail analyst | Retail Finance, Rates & Tariffs, Customer Operations |
| Grid planner | Load Planning, Grid Reliability, Asset Planning, Generation Operations |
| Enterprise coordinator | All nine, including Environmental Reporting and Service Territory |

In the customer briefing a retail analyst receives three replies and a denial from Grid Reliability. Even the enterprise coordinator must ask the agent that owns a record. An unavailable MCP process produces an unavailable result, distinct from a domain decision.

The Pages build runs the local MCP client against each caller/domain pair and records the projected replies. The browser dispatches selected requests to separate temporary workers. Each worker receives only its caller-specific receipt. All shipped receipts are public and inspectable; switching caller simulates the policy. These local deterministic agents make zero model calls. The demonstration uses trusted local process configuration. Enterprise identity, remote transport, private data isolation and production deployment require a separate service boundary.

## Executive briefing

Open `board.html` on the published site, or evaluate a question against fresh local MCP reads:

```sh
python -B -m pilot.domain_agents --caller retail --question "What was revenue, did we beat budget, and which county drove the variance?"
python -B -m pilot.domain_agents --caller coordinator --question "Does Oregon’s retail revenue reconcile to price and volume?"
python -B -m pilot.domain_agents --caller grid --question "How did Portland General Electric perform in 2024 compared with 2023?"
```

The question policy matches whole supported phrasings, including the compound opening question. Multiple independent questions can be separated by question marks. Unknown wording yields a caveat without reading a domain. Each answer requires the selected caller’s grants and the expected release, record, version and evidence. The deterministic consumer calculates state or residential price using Finance revenue and Load Planning sales for the same sector. The company comparison uses a separate pair of records from Portland General Electric’s FY2024 Form 10-K. The browser replays public per-caller results. Neither the selector nor the static output authenticates an enterprise user.

## POV detail extraction

On the executive briefing, **Retail revenue detail** displays the selected demo caller's captured result. Choose a sector, change the row dimension, inspect the caveats, or download the complete JSON result. Pages serves a public snapshot. Use the local runner for a fresh, permission-checked MCP call.

```sh
python -B -m pilot.domain_agents --caller retail --detail-pov 'state=OR&year=2024&rows=sector&aggregation=none&sector=Residential'
python -B -m pilot.domain_agents --caller coordinator --detail-pov 'state=OR&year=2024&rows=sector&aggregation=none'
python -B -m pilot.domain_agents --caller retail --detail-pov 'state=OR&year=2024&rows=county&aggregation=none'
```

For a provisioned demo store, enable `--oregon-detail` on the Finance knowledge MCP process and allowlist the metric and both dependencies. Call `prefrontal_extract_detail` with `object_id=context:finance.sector_revenue`, integer `version=1` and a `pov` string as above. The process binds the caller. Each read validates the active release, current grant, source evidence and versioned guidance. The readable address is a display label. Exact ID, version and release identify the delivered object. Public demo review is simulated.

A successful `prefrontal.detail.v1` result supplies rows, filters, grain, units, release, validity, source publication, evidence hashes and caveats. A county request returns an empty row set and the allocation caveat. A grid caller receives an access error with no detail. Unsupported selectors are rejected in full. The only admitted source is the 2024 Oregon public snapshot. The statewide total checks the source rows and never appears as a detail row.
