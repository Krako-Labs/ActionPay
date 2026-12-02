# ActionPay settlement and recovery

This component reconciles an existing HSP QA payment with one fixed local artifact check. For order creation through fulfillment, use the [complete checkout](CHECKOUT.md). This receipt component does not operate a wallet or an external device.

## Navigation

- [Execution modes](#two-separate-execution-modes) — separate mock and HSP evidence
- [Browser demo](#persistent-browser-demo) — restart the same task
- [Existing payments](#existing-hsp-payment-reconciliation) — inspect an already approved order
- [Recovery limits](#recovery-guarantee-and-limits) — one committed result
- [Evidence](#evidence) — schemas and tests

<br />

## Two separate execution modes

| Mode | Receipt source | Task |
| --- | --- | --- |
| Persistent browser demo | Locally signed simulated receipt | Actual read of this repository's core.mjs |
| HSP QA task service | Service-owned HTTPS get_order and query_payment calls | The same fixed read-only integrity check, after payment-finalized |

Injected fixtures use a separately marked database. They cannot open or credit an HSP database. No browser route accepts a claimed live receipt or arbitrary receipt JSON.

<br />

## Persistent browser demo

Run `node order-browser.mjs`. The loopback UI saves its orders, private mock signer and results in ignored `.actionpay-state/`. Set `ACTIONPAY_STATE_DIR` to an absolute private directory to use another location.

Create an order, try execution before payment, register its simulated receipt, then execute. Restart the server and recover the same result. The page loads the most recent order after a restart. Payment remains simulated.

The private fixture signer is created with mode 0600. The service refuses an existing database whose signer is missing. Ephemeral test servers remain isolated and remove their temporary state.

<br />

## Existing HSP payment reconciliation

For a new purchase, use the [complete task checkout](CHECKOUT.md). It computes this binding automatically. The interface below remains available for inspecting a previously approved existing order.

The operator first registers the exact previously approved task and payment terms. This is local state only. The service never creates or funds an order.

```sh
node settled-task-cli.mjs register .actionpay-state/hsp.sqlite .actionpay-state/approved-order.json
HSP_QA_READ_ONLY_CONFIRMED=1 node settled-task-cli.mjs query .actionpay-state/hsp.sqlite ORDER_ID
node settled-task-cli.mjs execute .actionpay-state/hsp.sqlite ORDER_ID
node settled-task-cli.mjs result .actionpay-state/hsp.sqlite ORDER_ID
```

The read-only switch requires current official QA approval and matching egress, confirmed at 2026-12-03 08:12 KST for this installation. It grants no wallet or payment authorization.

The registered JSON contains `id`, `expectedHash`, `flowId`, `paymentRequestId`, `merchant`, `chainId`, `network`, `symbol`, `decimals`, `protocol`, `payer`, `payee`, `tokenAddress`, `tokenTotalRaw`, `cartDigest`, and `contentId`. The task content ID is computed by `taskContentId()`; the canonical cart commitment by `cartDigest()`. The original HSP cart must use that task content ID. These helpers describe local commitments; they do not invent a Gateway order.

The token total is the exact approved locked `token_total_raw`, including any payer-paid gas. HSP's `amount` and `pay_amount` are decimal token values. Conversion uses BigInt and token precision, never floating-point money.

The service checks the stored cart commitment, accepted payment method, merchant attribution, both order IDs, payer, recipient, network, token address, token symbol, protocol, task content ID, exact amount and transaction hash. Every required fulfillment field must be present even where the HSP output schema marks it optional.

`payment-safe` stays pending. `payment-timeout` can reconcile later. Unknown, incomplete or mismatched results hold execution. No retry creates another payment. Only `payment-finalized` can credit a task.

<br />

## Recovery guarantee and limits

SQLite transactions and unique payment/transaction bindings permit one committed task result. Separate processes cannot consume the same receipt twice. A process killed after the harmless file read but before commit can repeat that read on recovery. This is not an exactly-once guarantee for physical actuation.

The HSP path is implemented against the official current output schema, with strict fixture-based validation. No real HSP settled receipt or live paid task has yet been exercised. The service is ready for that approved integration check; it is not evidence that settlement has occurred.

## Evidence

- [Official query and order output schemas](evidence/hsp-settlement-schema-20261203.json) — fresh read-only capture
- `hsp-settlement.test.mjs` — identity, amount, task and finality validation
- `settled-task.test.mjs` — process death, concurrent consumption, mode separation and recovery
- `order-browser.test.mjs` — actual server process restart and persisted result
