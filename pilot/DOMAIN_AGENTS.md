# Utility domain agents

From the repository root with Python 3.9 or newer:

```sh
python -B -m pilot.domain_agents --caller retail --scenario customer-brief
python -B -m pilot.domain_agents --caller coordinator --scenario enterprise
python -B -m pilot.domain_agents --caller coordinator --scenario wrong-agent
python -B -m pilot.domain_agents --caller grid --scenario generation
```

Each run provisions nine separate SQLite registries and source roots in a temporary directory. Each contains one versioned, sourced public EIA context record. Review, publication and caller identities are simulated. The router can consult one agent, a named group or all nine. Each agent starts its own read-only stdio MCP session with the operator-bound workspace, effective consumer identity and record allowlist. The orchestrator collects permitted replies with their source and reporting limits. A denial never triggers a retry through another identity or organization.

| Demo caller | Allowed organizations |
| --- | --- |
| Retail analyst | Retail Finance, Rates & Tariffs, Customer Operations |
| Grid planner | Load Planning, Grid Reliability, Asset Planning, Generation Operations |
| Enterprise coordinator | All nine, including Environmental Reporting and Service Territory |

In the customer briefing a retail analyst receives three replies and a denial from Grid Reliability. Even the enterprise coordinator must ask the agent that owns a record. An unavailable MCP process produces an unavailable result, distinct from a domain decision.

The Pages build runs the local MCP client against each caller/domain pair and records the projected replies. The browser dispatches selected requests to separate temporary workers. Each worker receives only its caller-specific receipt. All shipped receipts are public and inspectable; switching caller simulates the policy. These local deterministic agents make zero model calls. The demonstration uses trusted local process configuration. Enterprise identity, remote transport, private data isolation and production deployment require a separate service boundary.
