# ActionPay — current evidence, 2026-12-03

## Rules review — December 3, 2026

**125/125 full regression tests and 68/68 independent focused checks passed.** The reviewed implementation is [6dbc0ad](https://github.com/Krako-Labs/ActionPay/commit/6dbc0ad506b61f31e3bdfeeb827dd8cb467b339d). The current source matches the independent review hashes.

The operator now follows the 15-second polling and ten-minute Pending notice rules, retains payment IDs during connection failures, reports actual status and failure reasons, and binds the selected network's gas policy to approvals and finality. Strict documented Gateway 30043 recovery requires the same unpaid order, a new quote and fresh signing/submission approvals. Earlier rejected payment-details IDs cannot be reused. The live error format and real settlement remain unobserved.

[Rules and implementation review](RULE_COMPLIANCE.md) · [Operator commands](CHECKOUT.md) · [Full test output](evidence/tests-rule-compliance-20261203.tap) · [Source hashes and verification scope](evidence/rule-compliance-20261203.json)

The checks used fixtures and local databases. No live order, signature, payment or deployment ran. Initial testnet submission and selected-team/mainnet requirements are separate; use the rules review for the official stage distinction. Treatment of commits after the 13:00 KST submission cutoff is unconfirmed. Earlier browser and network evidence below remains historical.

<br />

## Submission and source update - 2026-12-03 12:34 KST

- **Initial submission completed:** [Build 53061](https://dorahacks.io/build/53061); saved entry and track rechecked in DoraHacks at 12:11-12:15 KST.
- **Track:** Agent Payments & A2A Settlement (HSP: HashKey Settlement Platform).
- **Current demo video:** https://youtu.be/_Sa0XuxW_vw
- Judging and selection results are not confirmed.
- **Source: PUBLIC.** Anonymous requests without authentication or cookies returned HTTP 200 for repository metadata, [README.md](README.md), and [core.mjs](core.mjs); metadata confirms public visibility.
- The initial submission implementation evidence is pinned to [`2e1e5c9`](https://github.com/Krako-Labs/ActionPay/commit/2e1e5c9ada572f0961a34fbddf18fa692a90fb88). No live HSP order, wallet signature or payment has been executed.

<br />

Implemented and verified locally: the complete task checkout now runs from a fixed catalog item through recipient/payer confirmation, official signing handoff, finalization, submission-state tracking, finality reconciliation and fixed-file fulfillment.

## Navigation

- [Latest verification](#latest-verification) — 125-test result and walkthrough
- [Operator capability](#new-operator-capability) — complete task checkout
- [Evidence](#evidence) — reproduce the checks
- [Remaining work](#remaining-real-execution-gates) — actual payment and mainnet deployment

<br />

## Latest verification

- **125/125 full regression tests PASS** after the HSP rules review. The 35 added tests cover polling, status reporting, gas policy, quote timing and strict rejection recovery.
- **68/68 focused tests independently replayed and passed**, with the reviewed source hashes unchanged.
- The previous post-submission update passed **90/90 full tests** and **49/49 independent focused checks** for token balances and MCP response parsing.
- The earlier checkout checkpoint had **72/72 full tests** and **26/26 focused tests independently replayed and passed**.
- The earlier post-submission gstack gate inventoried 7 test hunks and inspected 3 eligible test-assertion edits, with no tags. Its 12 unmatched files include implementation/docs; this is a narrow test-gate check, not a security review of the runtime.
- An executable protocol-fixture walkthrough reached **FINALIZED → FULFILLED**, read the actual 732-byte `core.mjs`, and recovered the same result after reopening the checkout.
- The fixture created one order attempt and one submit attempt. Exact EIP-712 data and finalizer-returned mandate bytes were preserved.
- The walkthrough made **zero live network calls and zero real payments**.
- Previous Chrome order-demo checks remain **14/14 PASS**. This stage changed the operator CLI and backend, not browser behavior.

## Post-submission code update

This section records the preceding balance and parser update. The current rules review is linked above.

This update starts from [`67d5a61`](https://github.com/Krako-Labs/ActionPay/commit/67d5a610ff81d7bd9fcf6ccf153a0f64c60456a5). It adds a fixed read-only QA token-balance check before signing export and finalization. The check binds the configured chain, token and payer, uses exact raw units, rejects stale or changed block data, and rechecks approval and quote expiry after the asynchronous read.

The shared MCP parser now accepts valid JSON/SSE batches and notifications before the matching response. Same-ID server requests do not count as duplicate responses; malformed envelopes and duplicate responses are rejected.

All new execution evidence is local or fixture-based. No live HSP operation, live balance RPC, wallet use or payment was run for this update. Browser behavior and the submitted demo are unchanged.

<br />

## New operator capability

The operator supplies only confirmed recipient/payer addresses and a maximum token budget. ActionPay computes the task hash, content ID, cart, payment request ID and later settlement binding automatically. No manual hash construction or imported receipt JSON is needed.

The current catalog is one fixed read-only integrity check at a displayed $0.02 price. QA checkout supports USDC/EIP-3009. The exact quoted token total, including applicable fees, must stay within the approved budget.

The CLI keeps spend-capable payloads in private state. Normal output contains a safe summary. Exact typed data is exported only after signing approval and the configured-token balance check; the user signs with their wallet. Separate submission approval is still required. Timeout or a lost response leads to reconciliation, never an automatic second submission.

See [complete checkout](CHECKOUT.md) and [settlement/recovery details](SETTLEMENT.md).

## Evidence

- [Current full regression: 125 tests](evidence/tests-rule-compliance-20261203.tap)
- [Current rule review metadata and source hashes](evidence/rule-compliance-20261203.json)
- [Current bounded gstack gate output](evidence/gstack-rule-compliance-20261203.log) — selected test edits only
- [Post-submission full regression: 90 tests](evidence/tests-postsubmission-20261203.tap)
- [Earlier checkout regression: 72 tests](evidence/tests-checkout-20261203.tap)
- [Earlier bounded gstack gate output](evidence/gstack-postsubmission-20261203.log)
- [Executable fixture walkthrough result](evidence/checkout-demo-20261203.json)
- [Official current HSP schemas](evidence/hsp-checkout-schema-20261203.json)
- Run `node task-checkout-demo.mjs` for the explicitly simulated complete protocol walkthrough.

## Remaining real execution gates

No real HSP order, wallet signature, payment submission, finalized receipt or paid-task fulfillment has run in this development stage. The actual QA run needs the real confirmed addresses, token funding and the recorded user approvals.

The browser remains an isolated MOCK demo; the new complete flow is an operator CLI. The task is a fixed local file read, not an external physical device. Source publication is complete. Mainnet deployment remains a separate gate. The initial contest entry is complete as recorded above.

The HSP protocol pattern was adapted from the independently developed ProofWatch contest code. ActionPay's task commitments and fulfillment remain separate. Shared-helper disclosure is recorded; eligibility remains a submission review item.

<br />

<details>
<summary>Earlier implementation checkpoints</summary>

Submission and video-authorization statements in these dated records are historical. The submission update above is current.

## Earlier implementation checkpoint

### Persistent settlement path — 2026-12-03 08:30 KST

Implemented and locally verified: persistent task recovery and the HSP receipt reconciliation path. Real HSP settlement and external physical-device operation remain unexecuted.

## Current verification

- Full regression: **51/51 PASS**, including 11 new tests.
- Independent reviewer: **11/11 focused checks PASS**.
- Real Chrome CDP: **14/14 order lifecycle checks PASS**, 1200px and 390px.
- A real Node server was killed and restarted twice. It restored the same mock-paid order, signer and completed result.
- Two separate worker processes competed for one paid fixture task. Exactly one committed result was stored.
- An abrupt SIGKILL after the fixed file read but before commit left the task paid and recoverable. Re-reading this harmless fixed file can occur before a successful commit.

## Payment boundary

Current official HSP QA read-only access and full output schemas were confirmed at 08:12 KST. The previous approval-sheet mismatch was resolved in KM.

The new service reads the existing order and payment directly from the fixed official HSP endpoint. It binds the cart, task content ID, merchant, flow/payment IDs, payer, recipient, token, network, exact approved amount and transaction hash. Only payment-finalized permits fulfillment. Payment-safe and timeout remain pending.

No route accepts browser-supplied live receipt JSON. Injected fixtures use a separate database mode and cannot open a live HSP database. The persistent browser demo remains explicitly MOCK. The HSP service currently has a local operator CLI, not a live browser payment flow.

See [settlement integration and limits](SETTLEMENT.md).

## Reproduce and raw evidence

- `node --test --test-reporter=tap *.test.mjs`
- `node qa-order-browser.mjs`
- `node order-browser.mjs` for the persistent loopback mock demo
- [Full regression](evidence/tests-settlement-20261203.tap)
- [Chrome checks](evidence/browser-settlement-20261203.json)
- [Official HSP output schemas](evidence/hsp-settlement-schema-20261203.json)

## Remaining completion gates

Actual approved test payment, finalized HSP receipt and one paid-task fulfillment have not run. Public repository visibility, final submission, mainnet deployment and any wallet/payment steps still require the recorded approvals. No final submission or award is claimed.

<br />

## Prior checkpoint — 2026-12-03 01:00 KST


Bind a simulated payment receipt to a fixed read-only artifact task. Before payment → blocked; mock payment → actual local file check; replay → blocked.

## Reproduce

- `node --test --test-reporter=tap *.test.mjs`
- `node qa-preview.mjs` (Chrome required)
- `node preview.mjs` (loopback only)

Expected demonstration: Artifact before payment → artifact after mock payment → artifact replay.

Scenario changes clear the previous visible decision and proof; response scenario ID is checked against the selected input. The preview disables scenario changes during a request. No actual transaction is authorized.

Previously recorded real fixed-file read with mock receipt. HSP QA connectivity/schema evidence is historical, not settlement. No external physical device or real payment.

## Artifacts

- [Browser test](evidence/browser-preview-0100.json)
- [Regression test](evidence/tests-0100.tap)
- [Actual local preview screenshot](assets/judge-preview-0100.png)
- [Earlier browser recording](evidence/judge-2300.mp4) — internal sampled-frame capture, not final submission video

## Stage and approvals

Initial submission testnet permitted per prior official Q18. KM 13:00 records organizer confirmation: four distinct projects, two per track, independent prizes including within a track; one existing account. Selected Demo Day teams require mainnet; exact cutoff and current public rules still need verification. No guaranteed award.

Private repository and local preview only. No actual wallet use, funding, signing, HSP payment, mainnet deployment, public transition, or final submission authorized here. Final video filming/editing excluded per recorded 12/2 12:40 founder decision; internal proof capture only. Shared contest-authored preview pattern disclosed; shared-helper permission unresolved. No external runtime package imported by this preview, no new license grant; full license review pending.


</details>
