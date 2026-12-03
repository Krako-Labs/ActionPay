# ActionPay checkout

ActionPay now builds the task purchase itself. The operator supplies a recipient, payer and token budget. The application computes the fixed task hash, content ID and HSP cart, prepares the official signing request, preserves the finalizer's returned payment bytes, reconciles finality and fulfills the task.

The current catalog has one item: verify this repository's fixed `core.mjs` file against the hash captured at checkout. Its displayed price is $0.02. Actual HSP fees come from the locked quote and must fit the separately approved raw token budget. The checkout currently supports QA USDC with EIP-3009 on HashKey testnet.

## Navigation

- [Try the walkthrough](#try-the-complete-local-walkthrough) — run the fixture demonstration
- [Operator flow](#operator-flow) — use the complete QA checkout
- [Recovery](#recovery-and-execution-boundaries) — payment and task guarantees
- [Validation](#validation-and-remaining-work) — evidence and remaining work
- [Provenance](#provenance) — shared contest code

<br />

## Try the complete local walkthrough

```sh
node task-checkout-demo.mjs
```

This runs a clearly labeled HSP protocol fixture through all separate consent stages, payment-safe, timeout, finality, fixed-file verification and restart recovery. The Gateway, wallet signature and payment receipt are simulated. Only the fixed local file read is real. It makes zero live network calls and creates no real payment.

The fixture command is separate from the real operator CLI. Fixtures cannot credit a live HSP task database.

<br />

## Operator flow

Use a private state directory. A new checkout stores its state and signed authorization in files protected with directory mode 0700 and file mode 0600. The CLI creates a missing private directory and refuses an existing directory with broader access.

Create `.actionpay-state/terms.json` containing the real recipient and payer that the user separately confirmed, plus the maximum approved USDC amount in raw units:

```json
{
  "task": "VERIFY_PROJECT_ARTIFACT",
  "payTo": "<confirmed recipient EVM address>",
  "payer": "<confirmed payer EVM address>",
  "maxTokenRaw": "<approved integer USDC amount in 6-decimal units>"
}
```

No task hash, cart hash, content ID, token contract, payment request ID or Gateway payload needs to be written by hand. The application derives task commitments and reads the supported token configuration from HSP.

The following commands describe separate steps. They are not authorization to run a payment. The local operator sets `HSP_QA_READ_ONLY_CONFIRMED=1` only after verifying the official QA approval and registered egress. This enables the service connection; each write/sign/submit step still requires its recorded approval.

| Step | Command after `node task-checkout-cli.mjs` | Result |
| --- | --- | --- |
| Create local checkout | `new DATABASE terms.json` | Computes the task/cart and returns the checkout ID; no HSP order yet |
| Review recipient | `review DATABASE ID RECIPIENT` | Shows exact terms and their approval digest |
| Record recipient approval | `confirm DATABASE ID RECIPIENT DIGEST` | Binds consent to those terms |
| Create HSP order | `create-order DATABASE ID` | Creates at most one order attempt |
| Read it back | `read-order DATABASE ID` | Verifies cart, price, token, recipient and returned IDs |
| Review and confirm payer | `review` then `confirm DATABASE ID PAYER DIGEST` | Separate payer consent |
| Prepare quote | `prepare DATABASE ID` | Validates authoritative raw total, typed data, expiry and budget |
| Review and confirm signing | `review` then `confirm DATABASE ID SIGN DIGEST` | Separate consent for this exact quote |
| Export signing request | `signing-request DATABASE ID PRIVATE_FILE.json` | Checks current token funding, then writes the unchanged Gateway EIP-712 request in a private file |
| Finalize user signature | `finalize DATABASE ID SIGNATURE_FILE.json` | Uses the wallet-produced signature without echoing it |
| Review and confirm submission | `review` then `confirm DATABASE ID SUBMIT DIGEST` | Separate consent for the returned final mandate |
| Submit | `submit DATABASE ID` | Sends the exact finalizer-returned mandate string once |
| Query or recover | `query DATABASE ID` | Reconciles using the original payment ID; never auto-resubmits |
| Fulfill | `fulfill DATABASE ID` | Rechecks finalized payment and commits one fixed-file result |
| Inspect safe state | `status DATABASE ID` | Shows state, terms and identifiers without bearer payloads |

Use a database such as `.actionpay-state/checkout.sqlite`. The signature input file contains `{"signature":"0x..."}` from the user's wallet. The CLI does not operate or sign with a wallet.

The signing export contains a review card, the exact `eip712` object supplied by HSP, and the read-only token-balance evidence. The returned unsigned authorization, mandate contents and cart hash are passed unchanged to `finalize_payment`. The final `payment_mandate_json` string is stored privately and passed unchanged to `submit_payment`. It is not reconstructed or included in normal CLI output.


Before signing export, ActionPay reads the exact configured USDC contract at the payer address through the fixed HashKey QA RPC. It compares the raw balance with the authoritative `token_total_raw`, including applicable token-denominated fees. An insufficient balance or failed RPC blocks export. The operator must fund the payer manually. Native HSK balance is not an added condition because the Gateway broadcasts this payment.

The balance read pins the chain and block, requires token bytecode, and checks that the block hash and timestamp remain stable. A local freshness policy allows a block age of at most 120 seconds and clock skew of at most 5 seconds; these are ActionPay limits, not HSP quote terms. After the read, the application rechecks the saved approval, quote version and expiry. Finalization checks funding again. These checks observe the balance; they do not reserve tokens or guarantee a later payment will settle.

`signing-request` requires the verified QA connection. `status`, `review` and `confirm` remain available offline. For programmatic callers, `signingRequest()` is asynchronous and must be awaited.

<br />

## Watch and reconcile an existing payment

    node task-checkout-cli.mjs watch DATABASE ID
    node task-checkout-cli.mjs watch DATABASE ID --session-minutes 10

Default watch queries the same payment at 15-second intervals. At ten minutes it reports **Pending confirmation** with both saved IDs and continues. The optional session limit pauses with those IDs for later resumption. Safe, finalized and failed stop polling; safe does not unlock the task. Failed payments include the returned reason. Connection errors and unknown statuses retain the original IDs and do not trigger a replacement order or submission.

A recognized documented Gateway 30043 envelope enters QUOTE_REJECTED. Run **query DATABASE ID** or **watch DATABASE ID** to reconcile it. Only matching unpaid query/order readbacks with the unchanged cart and no transaction evidence permit ORDER_VERIFIED. The old quote, signed mandate and SIGN/SUBMIT approvals are discarded. Run prepare, review and approve SIGN again, finalize the new user signature, then review and approve SUBMIT again. Every rejected payment-details ID stays blocked. A fresh order readback must still be unpaid immediately before preparation. This path never signs or submits automatically.

RPC-layer codes, error text and unknown envelopes remain query-only. The strict forwarded-envelope mapping is based on official documentation and fixtures; no live 30043 response was observed. See [rule audit and verification](RULE_COMPLIANCE.md).

<br />

## Recovery and execution boundaries

- A changed token configuration blocks a new write.
- A fresh quote revokes earlier signing and submission consent.
- An unknown order outcome is recovered by the saved payment request ID.
- An unknown preparation/finalization is queried before requesting a new quote.
- An unknown submission is only queried. It is never automatically submitted again. The strict documented quote-rejection path above requires unpaid reconciliation and new approvals.
- `payment-safe` and `payment-timeout` do not authorize task execution.
- A finalized receipt must match the merchant, exact task, all order IDs, prepared payment-details ID, payer, recipient, chain, token, protocol, exact token total and transaction hash.
- A saved result is returned after restart without making another payment or running the task again.
- The safe file read can repeat if a process dies before its transaction commits. There is one committed result; this is not an exactly-once guarantee for physical actuation.

The task service is separate from the checkout ledger. Fulfillment derives its expected payment contract automatically, then obtains the order and receipt again through its service-owned resolver. Browser/CLI-supplied receipt JSON cannot replace that verification.

## Validation and remaining work

Tests exercise the complete protocol with fixtures, including exact token funding, stale blocks, changes during balance reads, lost responses, token changes, corrupted terms, duplicate submission prevention, signature privacy, finality and fulfillment. The MCP response parser accepts batched JSON/SSE responses and notifications, while rejecting duplicate or malformed responses. Server request IDs are correlated separately from response IDs. The current operator flow has not yet created a real HSP order, received a real wallet signature, submitted payment or fulfilled a real settled purchase.

The existing browser preview remains an isolated MOCK demo. The new complete checkout is an operator CLI. Public deployment, real payment, wallet use and final submission still follow the recorded user approvals.

## Provenance

The HSP protocol, fixed QA token-balance reader and durable state-machine pattern were adapted from the independently developed ProofWatch contest implementation. The bounded MCP response parser was developed for ActionPay and shared with ProofWatch. ActionPay has its own repository, fixed-task catalog, commitments, task ledger and fulfillment logic. This shared contest-authored protocol code is disclosed; event eligibility for shared helpers remains a separate submission check.

The official HSP QA tools/list and configuration were read on December 3, 2026. See [captured schemas](evidence/hsp-checkout-schema-20261203.json). No upstream competitor source code was imported.

For the earlier persistent mock browser and receipt-only operator path, see [settlement and recovery](SETTLEMENT.md).
