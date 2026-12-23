"""Offline council rehearsal. All orders, people, approvals and releases are simulated."""

import json
from copy import deepcopy
from datetime import datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory

from .composable_demo import FACTS, SELECTORS, principal_fixture
from .composable_model import ContextError
from .composable_native import DIMENSIONS, _read_facts, execute_native
from .composable_registry import ComposableRegistry
from .taxonomy_demo import LEFT, STORE_SELECTORS, WORKSPACE, proposal_batches, seed_sources, write_json


POLICY = {"id": "POLICY_COMPLETED_ONLY", "sheet": "Postpaid", "cell": "Metrics!C7", "version": 1,
          "text": "Count completed orders. Exclude cancelled orders."}
SOURCE = "SOURCE_ORDERS"


def _denial(expected, operation, *args):
    try:
        operation(*args)
    except ContextError as exc:
        if exc.code != expected:
            raise
        return exc.code
    raise RuntimeError(f"{operation.__name__} unexpectedly succeeded")


def _proposals(registry):
    initial, _ = proposal_batches(registry, registry.clock())
    records = {row["id"]: row for row in initial
               if row["id"] == LEFT or row["kind"] in {"source", "dimension", "member", "guidance"}}
    write_json(registry.root / "policy.json", POLICY)
    for key in ("G_REVIEWED", LEFT):
        records[key]["narrative"] = POLICY["text"]
        records[key]["provenance"] = [registry.evidence("policy.json")]
    return records


def _review_and_release(registry, records, checks, revision):
    submitted = dict(zip(records, registry.submit_batch("submitter", list(records.values()))))
    refs = [{"id": key, "version": row["version"]} for key, row in records.items()]
    publish = ("releaser", WORKSPACE)
    if revision == 1:
        checks["self"] = _denial("review_blocked", registry.review, "submitter", WORKSPACE,
                                 LEFT, 1, submitted[LEFT], "approved")
        checks["wrong_hash"] = _denial("review_blocked", registry.review, "reviewer", WORKSPACE,
                                       LEFT, 1, "0" * 64, "approved")
        checks["premature"] = _denial("context_unavailable", registry.publish, *publish, refs)

    reviews = []
    for ref in refs:
        receipt = registry.review("reviewer", WORKSPACE, ref["id"], ref["version"],
                                  submitted[ref["id"]], "approved")
        reviews.append({key: receipt[key] for key in ("id", "version", "hash")})
    if revision == 1:
        for actor in ("submitter", "reviewer"):
            checks[actor + "_release"] = _denial("access_denied", registry.publish, actor, WORKSPACE, refs)
        checks["approved_only"] = _denial("context_unavailable", registry.resolve,
                                          "agent", WORKSPACE, LEFT, SELECTORS)
        wrong = [dict(ref, version=2) if ref["id"] == LEFT else ref for ref in refs]
        checks["wrong_version"] = _denial("context_unavailable", registry.publish, *publish, wrong)
    else:
        checks["partial"] = _denial("context_unavailable", registry.publish, *publish,
                                    [{"id": SOURCE, "version": 2}])
    current = registry.publish(*publish, refs, expected_revision=revision - 1)
    return {"revision": current, "reviews": reviews}


def _consume(registry, actor, cached=None):
    bundle = cached if cached is not None else registry.resolve(actor, WORKSPACE, LEFT, SELECTORS)
    result = execute_native(registry, actor, bundle, registry.root, clock=registry.clock)
    return bundle, result


def _deliver(registry, release):
    bundles = {}
    consumers = {}
    for actor in ("agent", "chatbot"):
        bundles[actor], result = _consume(registry, actor)
        evidence = result["evidence"]
        if (evidence["catalog_revision"] != release["revision"]
                or evidence["source_sha256"] != registry.source_hash("orders.json")
                or evidence["bundle_hash"] != bundles[actor]["bundle_hash"]
                or not evidence["context_rechecked_before_delivery"]
                or not evidence["source_authority_rechecked_before_delivery"]):
            raise RuntimeError("Native receipt does not match the current release and source")
        consumers[actor] = {"value": result["value"], "bundle_hash": evidence["bundle_hash"]}
    if consumers["agent"] != consumers["chatbot"]:
        raise RuntimeError("The two consumers did not reuse one release")
    # Only this fixed synthetic exercise exposes rows for the intake comparison.
    # The native consumer contract still delivers an aggregate and its evidence.
    orders = _read_facts(registry.root, evidence["source_sha256"])
    cuts = {DIMENSIONS[item["dimension"]]: item["value"] for item in evidence["selectors"]}
    ids = sorted(row["order"] for row in orders if row["status"] == "completed"
                 and all(row[k] == v for k, v in cuts.items()))
    if len(ids) != result["value"]:
        raise RuntimeError("The contributing IDs disagree with native execution")
    release.update(consumers=consumers, source_sha256=evidence["source_sha256"], orders=orders, ids=ids)
    return bundles


def _pins(bundle):
    return {item["record"]["id"]: item["hash"] for item in bundle["records"]}


def _replay(registry, people):
    checks = {}
    records = _proposals(registry)
    first = _review_and_release(registry, records, checks, 1)
    cached = _deliver(registry, first)
    checks["store"] = _denial("context_unavailable", registry.resolve, "agent", WORKSPACE, LEFT, STORE_SELECTORS)
    candidate = registry.root / "candidate"
    candidate.mkdir()
    extra = dict(FACTS[0], order="o7")
    write_json(candidate / "orders.json", [*FACTS, dict(extra, status="pending")])
    pending_hash = registry.source_hash("candidate/orders.json")
    checks["pending"] = _denial("invalid_source", _read_facts, candidate, pending_hash)

    grant = people["chatbot"]["source_bindings"]
    people["chatbot"]["source_bindings"] = []
    checks["revoked_cached"] = _denial("access_denied", _consume, registry, "chatbot", cached["chatbot"])
    checks["revoked_fresh"] = _denial("access_denied", _consume, registry, "chatbot")
    _, unaffected = _consume(registry, "agent")
    if (unaffected["value"] != first["consumers"]["agent"]["value"]
            or unaffected["evidence"]["bundle_hash"] != cached["agent"]["bundle_hash"]):
        raise RuntimeError("Revoking the chatbot grant affected the agent")
    people["chatbot"]["source_bindings"] = grant

    # Revoke context access independently while leaving the source grant intact.
    classes = people["chatbot"]["classifications"]
    people["chatbot"]["classifications"] = []
    checks["revoked_context_cached"] = _denial("context_unavailable", registry.revalidate,
                                               "chatbot", cached["chatbot"])
    checks["revoked_context_fresh"] = _denial("context_unavailable", registry.resolve,
                                              "chatbot", WORKSPACE, LEFT, SELECTORS)
    registry.revalidate("agent", cached["agent"])
    people["chatbot"]["classifications"] = classes

    write_json(registry.root / "orders.json", [*FACTS, extra])
    checks["stale_source"] = _denial("context_unavailable", _consume, registry, "agent", cached["agent"])
    checks["stale_fresh"] = _denial("context_unavailable", _consume, registry, "agent")
    affected = registry._affected(WORKSPACE, [SOURCE])
    changes = {key: deepcopy(row) for key, row in records.items() if key in affected}
    changes[SOURCE]["provenance"] = [registry.evidence("orders.json")]
    for row in changes.values():
        row["version"] += 1
        for dep in row["dependencies"]:
            if dep["id"] in affected:
                dep["version"] += 1
    second = _review_and_release(registry, changes, checks, 2)
    current = _deliver(registry, second)
    before, after = _pins(cached["agent"]), _pins(current["agent"])
    if set(before) != set(after) or {key for key in before if before[key] != after[key]} != affected:
        raise RuntimeError("Re-reviewed records do not match the change impact")

    # A proposed change contradicts the evidence. A rejection cannot replace the live metric.
    draft = dict(changes[LEFT], version=3, narrative="Include cancelled orders.")
    draft_hash = registry.submit("submitter", draft)
    rejected = registry.review("reviewer", WORKSPACE, LEFT, 3, draft_hash, "rejected")
    checks["rejected"] = _denial("context_unavailable", registry.publish, "releaser", WORKSPACE,
                                 [{"id": LEFT, "version": 3}])
    registry.revalidate("agent", current["agent"])
    return {"policy": dict(POLICY), "releases": [first, second], "checks": checks,
            "pending_sha256": pending_hash, "rejected": {**rejected, "narrative": draft["narrative"]}}


def build_fixture():
    people = principal_fixture()
    for person in people.values():
        person["workspace"] = WORKSPACE
    # Give the maker both roles to exercise the independent-review rule itself.
    people["submitter"]["roles"].append("reviewer")
    now = datetime(2026, 10, 1, tzinfo=timezone.utc)
    with TemporaryDirectory() as root:
        seed_sources(Path(root))
        with ComposableRegistry(":memory:", root, lambda: people, clock=lambda: now) as registry:
            return _replay(registry, people)


if __name__ == "__main__":
    print(json.dumps(build_fixture(), separators=(",", ":"), allow_nan=False))
