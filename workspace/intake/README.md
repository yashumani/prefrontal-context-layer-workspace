# Reuse a reviewed metric in two applications

**How many Online × Postpaid orders were completed in September 2026?**
The report counts **2**. A second calculation also gives **2**. Check which
orders contributed before you trust the result.

## Walk through the report

Choose **Context rehearsal** in the assembled workspace header. It opens a
new tab with synthetic data and simulated roles. No import is required.
Switching cases resets the decisions.

1. **Compare the evidence.** Check Postpaid · `Metrics!C7` v1 against Council
   intake · `Metric!D4` v1. The source policy is `POLICY_COMPLETED_ONLY`.
   The rule reads “Count completed orders. Exclude cancelled orders.”
   Both sides should show `o1` and `o2`. Mark **Exact copy**.
2. **Submit once.** As the product owner, select **Submit for review**.
   Try self-approval or a different hash. Both attempts should fail.
3. **Check and release.** The independent council reviewer checks the exact
   evidence and selects **Approve v1**. Select **Try use before release**
   to see access blocked. The release owner then selects **Release v1**.
4. **Replay and reuse.** Select **Replay report**, then **Reuse as chatbot**.
   Compare versions, bundle hashes and counts. Each consumer passes its own
   access checks. The chatbot needs zero remapping.
5. **Revoke chatbot access.** Try cached and fresh retrieval. Both are
   withheld. The report agent retains its own access.

## Try the boundaries

| Case | What to check |
| --- | --- |
| Line break only | Select **Formatting only** for the single line break in the preview. Submission retains the original text and version. |
| Same count, different orders | Counting placements including cancellations substitutes `o6` for `o2`. The example places `o2` in August and completes it in September. The changed text and IDs fail verification even though both totals are 2. |
| Conflicting guidance | A second cell says “Include cancelled orders.” Select **Unresolved** and **Flag for owner clarification**. This records a question locally without granting approval or sending a message. |
| Store outside scope | A matching fact exists, but Store is outside the released selection. Withhold the result without returning zero. |
| Unsupported pending order | An order with status `pending` invalidates the entire candidate before counting. |
| Changed source · v2 | A separate candidate adds completed order `o7`. Old results become stale. Review `SOURCE_ORDERS` and `M_GROSS_ADDS` again. Seven unchanged approvals carry forward. Release v2 to count 3. |
| Rejected amendment · v3 | The v3 wording contradicts the source. Rejection leaves v2 in force. |

## How one intake reaches both consumers

The six layers organize meaning and use internally. Shared knowledge supplies
reusable material such as the product policy, glossary and business events.
The owner provides one rule with evidence. Only the records needed for this
question enter review.

```mermaid
flowchart TD
    S["Product rule · cell, ID, version and exact text"] --> K["Shared knowledge · source policy"]
    X["Changed orders · reopen source and metric only"] --> D["Data · orders and grain"]
    K --> I["Interpretation · exclusions"]
    D --> G["Metric · completed orders"]
    I --> G
    T["Taxonomy · period, channel and product"] --> G
    G -.-> O["Ontology · metric pairs for separate comparisons"]
    G --> P{"Intake matches source, scope and order IDs?"}
    P -->|Verified| M["Product owner submits one intake"]
    P -->|Mismatch or conflict| H["Hold for the owner"]
    M --> C{"Independent council checks version and hash"}
    C -->|Self-review or mismatch| B["Block this action"]
    C -->|Approved| L["Release owner publishes the reviewed set"]
    L --> U["Consumption · same version, independent checks"]
    U --> A["Report agent · check context and source access"]
    U --> Q["Chatbot · check context and source access"]
    A -->|Allowed| V["Replay the same count"]
    Q -->|Allowed| V
    Q -->|Revoked| W["Withhold fresh and cached results"]
```

The [registry example](../../pilot/TAXONOMY.md) models the first five layers
as record types. A single metric needs no cross-metric Ontology record.
Consumption describes how each application checks and uses the released set.
The browser editor retains its existing v1 labels.

## What the rehearsal verifies

The build runs the [synthetic registry and native adapter checks](../../pilot/council_rehearsal.py)
with distinct fixture identities. The browser compares a separate intake copy
with the demo policy and replays the evidence. Contributing order IDs are
illustrative evidence for this exercise. Native delivery returns an aggregate.

All sample data is visible in the static file. Simulated browser actions have
no authority over a registry, user workspace or source system. The rehearsal
has no connection to live spreadsheets, ingestion services or enterprise
identity systems. Its fixed checks cannot certify arbitrary wording.

Both timers start at submission, after the initial comparison, and include
pauses. One stops at the council decision and one at the first permitted
replay. Automated runs measure synthetic browser clicks. The separate counts
show records reviewed, decisions, clarification rounds and remappings.
Human review effort and time savings remain unmeasured.

## Reproduce locally

From the repository root with Node.js 22+ and Python 3.9+, run these commands.
The build uses `python3` by default. Set `PYTHON` to the executable if needed.

```sh
node scripts/build-pages.cjs
python -m http.server 8192 --bind 127.0.0.1 --directory _site
```

Open [the local workspace](http://127.0.0.1:8192/) and follow the walkthrough.
For the browser test, use Playwright with Chromium. Run the checks from a
second terminal after the build.

```sh
python -B -m unittest pilot.test_council_rehearsal
node scripts/test-workspace-intake.mjs
node scripts/verify-workspace-browser.cjs
```
