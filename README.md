# ActionPay

Purchase one fixed artifact check through HSP, verify final settlement, and recover the task result after restart.

HSK Chain Horizon Hackathon Seoul 2026 · Payments · Team Krako.

## Submission and source update - 2026-12-03 12:34 KST

- **Initial submission completed:** [Build 53061](https://dorahacks.io/build/53061); saved entry and track rechecked in DoraHacks at 12:11-12:15 KST.
- **Track:** Agent Payments & A2A Settlement (HSP: HashKey Settlement Platform).
- **Current demo video:** https://youtu.be/_Sa0XuxW_vw
- Judging and selection results are not confirmed.
- **Source: PUBLIC.** Anonymous requests without authentication or cookies returned HTTP 200 for repository metadata, [README.md](README.md), and [core.mjs](core.mjs); metadata confirms public visibility.
- The initial submission implementation evidence is pinned to [`2e1e5c9`](https://github.com/Krako-Labs/ActionPay/commit/2e1e5c9ada572f0961a34fbddf18fa692a90fb88). No live HSP order, wallet signature or payment has been executed.

<br />

## Navigation

- [Current implementation](#current-implementation) — implemented behavior and verification
- [Run the demo](#run-the-demo) — local commands
- [Complete task checkout](CHECKOUT.md) — operator flow from catalog to fulfillment
- [Settlement and recovery](SETTLEMENT.md) — persistent task service and receipt checks
- [Submission preparation](SUBMISSION_DRAFT.md) — entry text, evidence and remaining work
- [Judge preview](PREVIEW.md) — isolated fixture scenarios
- [Private preview export](JUDGE_BUNDLE.md) — portable fixture candidate

<br />

## Current implementation

ActionPay computes the task hash, content ID and cart from its fixed task catalog. The operator CLI connects recipient and payer confirmation, payment preparation, the wallet signing handoff, submission, settlement checks and task fulfillment.

Only a matching finalized payment can unlock the fixed-file check. Uncertain responses trigger a query of the original payment. A saved result survives restart, and a transaction cannot fund two tasks.

- **90/90 regression tests passed**, including the post-submission token-balance and MCP response-parser fixes. An independent reviewer also replayed 49 focused tests for this update.
- The complete protocol fixture reached **FINALIZED → FULFILLED** and read the actual 732-byte project artifact.
- **14/14 Chrome checks passed** for the separate persistent MOCK browser demo.
- Actual HSP orders, wallet signatures and payments remain unexecuted.

See [current results and raw evidence](CURRENT_STATUS.md).

<br />

## Run the demo

Use Node.js 26 from the repository root:

```sh
node --test --test-reporter=tap *.test.mjs
node task-checkout-demo.mjs
```

The complete checkout walkthrough uses simulated HSP responses and a simulated wallet signature. Its fixed-file task is real. To open the persistent MOCK browser demo, run `node order-browser.mjs`. The complete new checkout is an operator CLI; it is not a live browser payment flow.

For a real QA purchase, read [complete checkout steps](CHECKOUT.md). Confirmed addresses, a token budget and wallet approvals are required before any payment.

<br />

## Submission history and scope

**Historical, before initial submission:** At the implementation checkpoint on 2026-12-03 at 08:34 KST, the code and local demos supported a prototype entry, but the entry form, judge-accessible links and submitted-entry status had not yet been verified. No contest submission had been recorded at that stage. The submission update above is current; actual settlement and public deployment remain unexecuted.

The task reads a fixed local file. It does not control a physical device. The HSP protocol pattern shares contest-authored code with ProofWatch; this reuse is disclosed in the submission draft.

<br />

<details>
<summary>Dated development checkpoints</summary>

These entries describe earlier states. The current implementation and evidence above supersede old blockers and feature limits. Submission and video-authorization statements below belong to their dated checkpoints; use the submission update above for current entry and video status.

Order a safe read-only sensor task and bind a verified payment to a single execution.

HSK Seoul 2026, Track 2 Payments. Local decision spike only: not a production service, not live payment/trading. Run `node --test core.test.mjs`. See run card, concept comparison, capability ledger and evidence. Local state machine with simulated trusted receipt and read-only task; durable state, authenticated receipt, device and live HSP pending.

## Interactive local demo (December 2)

Run `node interactive.mjs` and open the loopback URL printed in your terminal. Select a scenario and press **Run scenario**. The server runs the existing local workflow again on every request; the result is not a prerecorded HTML snapshot. Inputs are controlled fixtures, not wallet or live transaction inputs. ActionPay reads local filesystem capacity only. No HSP, actual payment, wallet, AI inference or deployment is claimed by this demo.

Run the full local suite with `node --test --test-reporter=tap *.test.mjs`. Prior live-read evidence is under `evidence/`; its observations are timestamped, not current live prices. The four contest projects use a common contest-authored presentation and loopback transport pattern; business logic and test scenarios are separate. Eligibility of common helper code remains to be confirmed.

## Additional local proof (December 2, 06:00)

A real bounded artifact-integrity service on the host: verify the fixed project file against an ordered hash; mock receipt required; persistent replay protection. `node --test artifact-task.test.mjs`. No external sensor, payment or actuation.

## Additional interactive proof cases

Run the loopback demo with `node interactive.mjs`. The new scenarios exercise the latest proof module through the actual HTTP endpoint, not prerecorded outcomes. All trading inputs here are synthetic; no wallet or transaction. Payment examples use local mock receipts or signed fixtures, not HSP. ActionPay reads only the fixed contest artifact and each scenario uses an isolated order. See `evidence/browser-07.json` and `evidence/tests-07.log`.

## Reproduce the browser proof (December 2, 08:00)

Run node qa-browser.mjs with Node 26 and Chrome (standard macOS path or CHROME_BIN). The browser checks all scenarios and verifies visible evidence mode. Actual fixed-file read and local replay check: evidence/artifact-task-06.json. No external sensor or actual settlement.

The internal evidence/demo-08.mp4 is a silent edited slideshow of actual browser captures, not continuous footage or a final submission. See evidence/browser-08.json and evidence/tests-08.log. Common contest-authored UI and QA patterns are disclosed; permission for common helpers remains unconfirmed.

## 09:00 checkpoint

Run `node order-restart.mjs` for the bounded evidence workflow. No wallet or HSP calls. See evidence/run-09.json and stderr; observations may fail closed.

### Separate process recovery (Dec 2)

Run `node process-restart.mjs` for six fresh local processes against one temporary DB. Mock receipt; real fixed-file check. Normal exits only, not crash recovery.

### 12/2 11:00 KST — local integration

One order in browser across multiple HTTP requests; mock receipt, real fixed-file integrity check, recovery and replay blocking. Temporary SQLite DB only, no server restart persistence. Run `node order-browser.mjs`.

## Local AI scenario inspection (12:00 KST)

Run `node ai-inspect.mjs` with the existing local Ollama gemma3:4b model. The model selects a predefined diagnostic, not a transaction, payment, or device command. Deterministic fixture guards remain authoritative. Evidence: evidence/ai-12.json. Common small local inference adapter; separate scenario logic. Not live autonomous execution.

The initial AI diagnostic benchmark had classification errors. The revised prompt and CLI report a nonzero exit for a wrong fixture selection. The selector is not a verified user intent or decision-maker; manual selection remains the deterministic baseline. No new UI integration. See evidence/ai-12b.json for the revised results.

<br />

## Bounded workflow (local/read-only)

Run `node intent-task.mjs` and inspect `evidence/run-13.json` and its exit status. This is not a completed onchain trade or HSP payment.

## Current evidence in the browser (December 2, 14:00)

Run `node interactive.mjs`, open the printed loopback URL, and select **Execute mock-paid integrity task**. Run local AI intent and isolated fixed-file verification. Mock payment only; no external device or HSP. The server starts the current workflow on every accepted request, rather than loading an old JSON file. The raw result is shown separately from fixture scenarios. A failed request displays unavailable, not fabricated evidence. Reproduce via `node qa-current.mjs`; no wallet or HSP access.

### Current workflow update (December 2)

Separate local seller model evaluates fixed catalog task before mock-paid lifecycle. Fixed artifact read only; no external device/actual payment.

## HSP QA readiness (2026-12-02)

Run `node hsp-readiness.mjs` or click Check HSP QA in the local browser. This reads the official live tool schema and testnet configuration. No order, signature, or settlement. Confirm recipient, payer and exact amount separately before live payment. The contest-authored read-only MCP transport pattern is shared with the other Payments build; product workflows are separate.

## 17:00 checkpoint — approval-gated preparation

Run `node cart-preview.mjs` only from the approved QA egress to generate a local preview using current HSP configuration. No merchant mandate or order is created. Recipient, payer and amount are unset; no payment or task is authorized.


## Current verification checkpoint

Run `node qa-cart.mjs` after confirming the authorized QA egress. Browser order previews are local drafts only; no wallet, live order or payment.


## 20:00 KST regression checkpoint

Reject future QA configuration, invalid clock, and ambiguous token configuration; local preview only. Reproduce with node --test *.test.mjs. Evidence: evidence/tests-2000.tap. No wallet use, order, signing, submission or settlement.


## Submission preparation

See [submission draft and video outline](SUBMISSION_DRAFT.md). Initial submission testnet and later mainnet requirements are separate. No actual transaction or payment is claimed.

HSP read-only schema validation rejects duplicate names and malformed required fields. At this historical checkpoint, QA access was held for approval-sheet reconciliation. That hold was resolved on December 3 at 08:12 KST.


## 22:00 KST checkpoint

HSP live configuration checks are disabled by default. Only a local operator who has verified the official QA allowlist and matching egress may enable read-only calls using HSP_QA_READ_ONLY_CONFIRMED=1. This switch is not approval for an order, wallet use, signing or payment. Local fixtures remain available.

<br />

## Judge walkthrough (December 2, 23:00 KST)

Run `node interactive.mjs` and select the scenarios shown in the recorded walkthrough. The app runs actual local code for each click. The comparison uses controlled inputs; it is not evidence of an on-chain swap or HSP payment. The silent browser recording is `evidence/judge-2300.mp4` and the checked scenario outcomes are `evidence/judge-2300.json`. Reproduce the recording with `CAPTURE_DIR=/path/to/empty/folder node judge-record.mjs` (Chrome and Node 26). No final public video URL is claimed.

<br />

## Isolated judge preview

Run `node preview.mjs` for a fixture-only, loopback demo with operator routes removed. See [preview architecture and limits](PREVIEW.md). No external deployment or settlement is claimed.

</details>
