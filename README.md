# ActionPay

**Verify settlement before running a task. Keep the result after a restart.**

A lost response can leave an agent unsure whether it paid or completed a job. ActionPay links one purchase to one task, checks the finalized payment, and saves the result so the agent can recover it.

The current task checks whether a fixed local file matches the fingerprint recorded at checkout.

**[Watch the demo](https://youtu.be/_Sa0XuxW_vw)** · **[Run locally](#run-locally)** · **[DoraHacks submission](https://dorahacks.io/build/53061)**

**Demo scope:** HSP (HashKey Settlement Platform) and wallet responses are simulated. The local file check and saved-result recovery run real project code.

<br />

## Find what you need

- [See the result](#see-the-result) — what happens before payment, after finality, and on recovery
- [Run locally](#run-locally) — start the complete checkout demo
- [How it works](#how-it-works) — connect a purchase, payment, and task
- [Evidence and scope](#evidence-and-scope) — verified behavior and current limits
- [Explore the code](#explore-the-code) — implementation and operator guides

<br />

## See the result

The demo orders a check of this repository's `core.mjs` file. The payment lifecycle uses controlled test responses.

| Situation | ActionPay result |
| --- | --- |
| Payment is pending or times out | Keeps the task blocked and checks the original payment |
| A matching payment reaches `FINALIZED` | Reads the file, verifies its fingerprint, and saves a `FULFILLED` result |
| The saved checkout is reopened | Returns the same result without a new payment request |

The walkthrough creates one simulated order and submits it once. It makes **zero live network calls and zero real payments**.

<br />

## Run locally

Use **Node.js 26**. This demo uses Node's built-in modules; it needs no package installation, API key, wallet, or HSP access.

```sh
git clone https://github.com/Krako-Labs/ActionPay.git
cd ActionPay
node task-checkout-demo.mjs
```

The command prints JSON. Check these fields:

```json
{
  "blockedBeforeFinality": true,
  "taskMatch": true,
  "recoveredSameResult": true,
  "fixtureSubmitCount": 1,
  "realPayments": 0
}
```

For the separate browser demo, run `node order-browser.mjs` and open the local URL printed in the terminal. Create an order, try execution before payment, add the simulated receipt, and execute the file check. Restart the server to recover the saved result. Its page is labeled **MOCK**.

The complete checkout shown above is a command-line workflow. The browser demonstrates the persistent task lifecycle.

<br />

## How it works

1. **Define the task.** The fixed catalog supplies the file check. ActionPay records the file fingerprint and builds the purchase terms.
2. **Prepare the payment.** The operator workflow checks the recipient, payer, exact token amount, and approvals. It preserves HSP's signing and payment data.
3. **Wait for final settlement.** A receipt must match the stored task and payment terms. A timeout triggers a query of the original payment.
4. **Save and recover the result.** Only a matching finalized payment unlocks the file check. The task ledger stores the result and prevents reuse of the same payment for another task.

The implementation stores one committed result. If a process stops after reading the file but before saving the result, recovery may repeat that harmless file read.

<br />

## Evidence and scope

- **Implemented:** a complete HSP operator checkout, payment reconciliation, fixed-file verification, and persistent result recovery.
- **Recorded verification:** [125 regression tests and 68 independent focused checks](CURRENT_STATUS.md#latest-verification), plus earlier 14-check Chrome coverage of the MOCK browser demo. The browser checks predate the latest backend changes.
- **Demonstrated locally:** the [checkout walkthrough](evidence/checkout-demo-20261203.json) reaches `FINALIZED` → `FULFILLED`, checks the actual file, and recovers the saved result.
- **Still unverified in a live purchase:** a real HSP order, wallet signature, settled payment, and paid-task fulfillment. The task is a local file check; physical-device control and mainnet deployment are outside the demonstrated scope.

For the full verification record and remaining integration steps, see [current status](CURRENT_STATUS.md). Run the existing regression suite with `node --test --test-reporter=tap *.test.mjs`.

<br />

## Explore the code

- [Rules and implementation review](RULE_COMPLIANCE.md) — current requirements, tests, and remaining work
- [Complete checkout guide](CHECKOUT.md) — operator setup, payment steps, and recovery
- [Checkout implementation](task-checkout.mjs) — purchase state and payment binding
- [Settlement and recovery](SETTLEMENT.md) — receipt verification and persisted task results
- [Runnable checkout demo](task-checkout-demo.mjs) — simulated payment flow with a real file check
- [Isolated browser preview](PREVIEW.md) — the smaller scenario-only demo
- [Submission notes](SUBMISSION_DRAFT.md) — evidence scope and shared-code disclosure
- [Development history](docs/README_HISTORY.md) — earlier dated checkpoints

<br />

Built by **Team Krako** for **HSK Chain Horizon Hackathon Seoul 2026**, Agent Payments & A2A Settlement. The initial DoraHacks entry is submitted. Shared contest-authored HSP protocol helpers are disclosed in the [checkout provenance](CHECKOUT.md#provenance).
