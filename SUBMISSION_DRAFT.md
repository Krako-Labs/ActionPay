# ActionPay — Submission draft

> **Historical pre-submission draft.** This document preserves the earlier entry text, evidence and pending-work notes. The initial entry is now [Build 53061](https://dorahacks.io/build/53061). Use [current status](CURRENT_STATUS.md) for submission links and [the rule audit](RULE_COMPLIANCE.md) for current code controls and remaining execution gates.

HSK Chain Horizon Hackathon Seoul 2026 · Track: Payments · Team Krako

Purchase one fixed artifact check, verify payment finality, and recover its result after restart.

## Navigation

- [Problem and solution](#problem-and-solution)
- [Run the demo](#run-the-demo)
- [Evidence and limits](#evidence-and-limits)
- [Video outline](#video-outline)
- [Remaining submission work](#remaining-submission-work)

<br />

## Problem and solution

Purchase one fixed artifact check, verify payment finality, and recover its result after restart. The prototype shows the decision, its supporting evidence, and the reason a risky action is blocked.

<br />

## Run the demo

Node.js 26; Chrome for browser QA. Run from the repository root:

```sh
node --test --test-reporter=tap *.test.mjs
node task-checkout-demo.mjs
```

The command runs the full protocol fixture and the real fixed-file task. For the separate persistent MOCK browser demo, run `node order-browser.mjs` and open the printed loopback address. See the README for current evidence and requirements.

<br />

## Evidence and limits

The complete operator checkout now derives the task/cart commitment, creates and verifies an HSP order, prepares the wallet signing request, preserves finalizer data, tracks submission, reconciles final settlement and fulfills the fixed-file task. This sequence is implemented and tested against the official current HSP schemas. See [complete checkout](CHECKOUT.md).

Full regression: **72/72 PASS**. Independent focused replay: **26/26 PASS**. The protocol-fixture walkthrough reached **FINALIZED → FULFILLED**, read the actual 732-byte artifact and recovered the result after restart. The persistent MOCK browser demo separately passed **14/14** desktop/mobile checks. The new full checkout is an operator CLI, not a live browser payment flow. No actual HSP order, wallet signature or settlement has occurred. See [current evidence](CURRENT_STATUS.md).

Private fixture preview export: [instructions](JUDGE_BUNDLE.md). No public deployment.

Separate read-only chain data, synthetic inputs, actual local work, and settlement evidence. The event-authored presentation and transport patterns are shared across the four builds and must be disclosed; shared-helper eligibility remains subject to organizer rules. No copied prior winner implementation is claimed.

<br />

## Video outline

- 0–15s: explain the problem and decision.
- 15–45s: Show the fixture checkout, task blocked before finality, the real fixed-file check after simulated finality, and recovery of the same result after restart.
- 45–60s: show the actual evidence mode and remaining limits.

Use a recording of the running app. Do not depict a mock receipt as a real payment.

<br />

## Remaining submission work

The items below include internal preparation and owner approvals. They are not a verified list of mandatory fields in the event entry form. Confirm the actual form before submitting.

- GitHub repository: private until owner approves public transition.
- Demo URL and video URL: pending verification.
- License: pending explicit selection and third-party review.
- Initial submission: testnet permitted per previously recorded official Q18; mainnet deployment for selected Demo Day teams and prize receipt is separate.
- Any actual transaction, payment, signature, deployment or final submission requires separate approval.
- Check organizer rules and final submission fields before submission.
