# ActionPay rule and HSP workflow audit

**The code audit and local regressions are complete. Actual HSP settlement and later Demo Day or prize requirements remain unverified.**

This audit starts from code checkpoint d0a1839c4d7ada8490d91c6cf9780149afb9d119. It checks the operator CLI and fixed artifact task against the official HSP guide and captured tool schemas. Simulated payment evidence is not a real payment.

## Navigation

- [Requirements and evidence](#requirements-and-evidence) — implemented controls and limits
- [Watch a payment](#watch-a-payment) — polling and recovery
- [Quote rejection](#strict-30043-recovery) — the narrow retry boundary
- [Verification](#verification) — reproducible tests
- [Event and execution gates](#event-and-execution-gates) — conditions outside this code audit

<br />

## Requirements and evidence

The protocol source is the [official Agentic Payment Guide](https://dorahacks.io/hackathon/hskchainseoul/agentic-payment-guide), revision 2026-10-30, re-read on December 3, 2026. Argument shapes come from the [captured official tool schemas](evidence/hsp-checkout-schema-20261203.json). The product supports configured QA USDC/EIP-3009 on chain 133.

| Requirement | Implemented behavior | Evidence |
| --- | --- | --- |
| Use HSP and its tool schemas | The service uses the fixed official QA endpoint. Readiness validates all eight required tools; checkout requires output schemas before starting. | [Readiness](hsp-readiness.mjs), [checkout](task-checkout.mjs) |
| Keep merchant, recipient and payer confirmations separate | The saved team is Krako. Recipient approval precedes order creation; payer confirmation is separate. The payer is not defaulted to the recipient. | [Checkout tests](task-checkout.test.mjs) |
| Use the current selected token configuration | Cart fields come from HSP configuration. Configuration and the stored order are read again before preparation. Changed or ambiguous values block progress. | [Checkout](task-checkout.mjs) |
| Keep wallet preparation manual | The checkout does not fund tokens, perform Permit2 approval transactions or operate a wallet. | [Operator flow](CHECKOUT.md) |
| Check the exact token balance before signing | A fixed read-only RPC verifies the contract, payer, chain and fresh block. Insufficient funds or unavailable reads block export. | [Balance tests](qa-token-balance.test.mjs) |
| Explain gas treatment from the order | The selected network's unique gas_fee_advanced value and base fee are saved and shown in SIGN/SUBMIT reviews. Missing or ambiguous treatment blocks preparation. | [Rule regressions](task-checkout-rules.test.mjs) |
| Preserve the locked amount | token_total_raw is compared in integer raw units. Gas treatment does not cause the client to recalculate or replace it. No native HSK balance condition is added. | [Checkout tests](task-checkout.test.mjs) |
| Preserve returned signing and finalizer inputs | The unchanged EIP-712 object is exported. EIP-3009 accepts only the documented TransferWithAuthorization type. Finalize receives returned objects unchanged; submit receives the exact finalizer string. | [Checkout](task-checkout.mjs), [CLI tests](task-checkout-cli.test.mjs) |
| Obtain separate signing and submission approvals | Approvals bind the current task, addresses, token amount, fee treatment and quote. New preparation or reconciled rejection revokes SIGN and SUBMIT. | [Checkout tests](task-checkout.test.mjs) |
| Respect quote expiry | The returned deadline is checked after asynchronous preparation and balance reads. Expired or changed authorization cannot be exported or submitted. | [Rule regressions](task-checkout-rules.test.mjs) |
| Query the same payment every 15 seconds | Default watch retains both IDs, reports pending after ten minutes and continues. Included and timeout remain polling states. | [Polling tests](hsp-payment-poll.test.mjs) |
| Stop at safe, finalized or failed | Safe stops this watcher without enabling the task. Only matching finalized evidence unlocks the fixed-file check. Failure includes the returned reason. | [Rule regressions](task-checkout-rules.test.mjs) |
| Report actual status, attribution and errors | Unknown status is retained without inventing success or failure. Inner/outer status must agree. Startup and query errors retain the saved IDs. | [CLI](task-checkout-cli.mjs), [rule regressions](task-checkout-rules.test.mjs) |
| Distinguish authorization from observations | Prepared raw authorization is labeled separately. Returned amount/pay_amount are converted to raw units only with matching token and chain metadata. Missing observations are null, meaning unavailable. | [Payment report](task-checkout.mjs) |
| Recover explicit quote rejection safely | Only the documented forwarded Gateway envelope can enter 30043 reconciliation. Fresh preparation requires the unchanged unpaid order and new approvals. | [Classifier](hsp-gateway-result.mjs), [rule regressions](task-checkout-rules.test.mjs) |
| Avoid repeated uncertain writes | Lost responses, HTTP failures, RPC-layer codes and unknown envelopes remain query-only. A payment cannot fund another task. | [Checkout](task-checkout.mjs), [settlement service](settled-task.mjs) |

The report keeps authorized terms and observed payment fields distinct. A reported amount is not a balance reservation or proof of funds received. The task is a fixed local file check, with one committed result. A crash before commit can safely repeat the read; this is not an exactly-once physical-actuation guarantee.

<br />

## Watch a payment

After an approved submission:

    node task-checkout-cli.mjs watch DATABASE ID

Default watch has no ten-minute stop. It queries at intervals of at least 15 seconds. At ten minutes it emits a payment-pending event with **Pending confirmation**, the original flow ID and payment request ID, then continues.

For an explicitly limited client session:

    node task-checkout-cli.mjs watch DATABASE ID --session-minutes 10

This session pauses as PENDING_CONFIRMATION. Resume with the same IDs. A session limit, interruption or network failure does not create a replacement order or resubmit a mandate.

- payment-submitted, payment-verified, payment-processing, payment-included and payment-timeout continue.
- payment-safe stops polling. The transaction is on-chain at half the required confirmation depth. It is not finalized and does not unlock the task.
- payment-finalized stops polling and permits only the separately validated fixed task.
- payment-failed stops polling and reports payment.status_reason. A missing reason is unavailable.
- Unknown status or query error pauses with the actual status/error and retained IDs.

The CLI reads private saved IDs before connecting. Initialize, tool-discovery and later query errors therefore retain those IDs. Saved observations keep their observation time and are not relabeled as fresh queries. Fixtures remain explicitly FIXTURE_ONLY.

<br />

## Strict 30043 recovery

The [official Gateway appendix](https://github.com/hashkey-merchant/hashkey-merchant.github.io/blob/page/docs/en/appendix.md) documents a **{code,msg,data}** envelope. The file read for this audit had Git blob ID **8d2f40af8650280a0598c873bdf18e9c77e50e6f**. The captured submit_payment output schema describes its data member as the Gateway submission result. The guide identifies numeric 30043 as requiring a fresh quote and signature.

**The adapter combines those documented contracts. It has not been verified against a live 30043 response.** It accepts only an outer object containing data, whose value has exactly code, msg and data. Code must be an integer and msg a string. Unknown nesting, numeric strings, message searches and RPC-layer codes do not open this path.

A recognized rejection enters QUOTE_REJECTED. Preparation, signing and submission stay blocked until reconciliation confirms:

1. The original payment request ID, flow ID and merchant attribution.
2. query_payment reports payment-required, with no transaction evidence or contradictory inner status.
3. If payment.request_id is present, it matches the rejected payment-details ID.
4. get_order reports payment-required and the exact stored cart digest is unchanged.

Only then does the ledger return to ORDER_VERIFIED. It discards the old prepared quote, signed mandate, SIGN approval and SUBMIT approval. Every rejected payment-details ID stays blocked after restart. The next preparation must return a new ID and receive separate new signing and submission approvals.

Preparation reads the order again before requesting the new quote. Payment progress switches it to query-only handling without calling prepare_payment. A watcher that completes rejection reconciliation returns REPREPARATION_REQUIRED; it does not prepare, sign or submit automatically.

Standard JSON-RPC error codes and bounded messages are preserved for diagnosis. RPC-layer 30043 alone is not evidence of a forwarded Gateway rejection. A different live error shape remains query-only until its contract is documented or observed.

<br />

## Verification

The full local suite passed **125/125 tests**. An independent reviewer replayed **68/68 focused tests**, with source hashes unchanged during that replay. The focused count is a subset of the full suite. This audit adds 35 regressions to the previous 90-test baseline.

    node --test --test-reporter=tap *.test.mjs
    node task-checkout-demo.mjs

- [Full regression output](evidence/tests-rule-compliance-20261203.tap)
- [Audit metadata and source hashes](evidence/rule-compliance-20261203.json)
- [Bounded gstack gate output](evidence/gstack-rule-compliance-20261203.log)
- [Workflow regressions](task-checkout-rules.test.mjs)

The installed gstack gate inventoried 5 test hunks and inspected 1 eligible test-assertion edit, with no tags and 10 unmatched files. Runtime code and documentation are outside that narrow gate coverage. Independent review and Node regressions provide the substantive code verification.

All new protocol execution used fixtures. Ten-minute polling tests use an injected clock, not a live polling session. Actual fixed-file verification and saved-result recovery still pass. No wallet operation, live balance read, HSP order, signature or payment was executed for this audit.

The polling helper and QA balance reader are contest-authored code shared with ProofWatch. The response parser and strict Gateway classifier were developed for ActionPay and shared with ProofWatch. Product commitments and fulfillment remain ActionPay-specific. No third-party runtime package was added.

<br />

## Event and execution gates

Official sources are the [DoraHacks details](https://dorahacks.io/hackathon/hskchainseoul/detail), [HSP guide](https://dorahacks.io/hackathon/hskchainseoul/agentic-payment-guide), [organizer Q&A](https://dorahacks.io/hackathon/hskchainseoul/q&a) and [event page](https://luma.com/mwn8lt3q).

- HSP integration is mandatory for the Payments track. The service integration is implemented; actual settlement remains unverified.
- Q18 permits testnet for the initial entry. Selected Demo Day teams and the prize stage require mainnet.
- Q31 requires GitHub, a demo and basic project information for the initial entry. A separate deck is not mandatory.
- Q25/Q30 allow HSP QA payments alongside HSK mainnet contracts. This QA MCP integration is not presented as a mainnet payment endpoint.
- Q13 expects progress in roadmap, website and social presence. Website and social progress were not verified in this code audit.
- Acceptance of commits after the December 3, 2026, 13:00 KST deadline is not confirmed.

The initial [ActionPay entry, Build 53061](https://dorahacks.io/build/53061), public source and submitted demo are recorded separately in current status. This update does not establish organizer acceptance, selection or an award.

Remaining execution evidence:

- A real approved QA order, wallet signature, payment and matching finalized task fulfillment.
- HSK mainnet smart-contract implementation and deployment if selected for the required stage.
- Organizer review of eligibility, submitted evidence and applicable shared-code rules.

These gates must not be replaced with fixture receipts, fabricated transaction hashes or automatic wallet preparation.
