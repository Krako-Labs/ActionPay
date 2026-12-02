# ActionPay — current evidence, 2026-12-03 08:30 KST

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

