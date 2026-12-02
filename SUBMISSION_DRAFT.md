# ActionPay — Submission draft

HSK Chain Horizon Hackathon Seoul 2026 · Track: Payments · Team Krako

Bind a payment receipt to one permitted read-only task and block replay.

## Navigation

- [Problem and solution](#problem-and-solution)
- [Run the demo](#run-the-demo)
- [Evidence and limits](#evidence-and-limits)
- [Video outline](#video-outline)
- [Submission gates](#submission-gates)

<br />

## Problem and solution

Bind a payment receipt to one permitted read-only task and block replay. The prototype shows the decision, its supporting evidence, and the reason a risky action is blocked.

## Run the demo

Node.js 26; Chrome for browser QA. Run from the repository root:

```sh
node --test --test-reporter=tap *.test.mjs
node interactive.mjs
```

Open the printed loopback address. Local task scenarios. See the README for current evidence and requirements. Public network and local AI availability vary.

## Evidence and limits

Historical HSP QA schema read and actual HSK testnet token metadata diagnostics in Chrome on Dec 3, 04:00 KST. Actual local artifact check after mock receipt; no external device or HSP payment. See [read-only sponsor UI evidence](evidence/sponsor-ui-0400.json).

Private fixture preview export: [instructions](JUDGE_BUNDLE.md). No public deployment.

Separate read-only chain data, synthetic inputs, actual local work, and settlement evidence. The event-authored presentation and transport patterns are shared across the four builds and must be disclosed; shared-helper eligibility remains subject to organizer rules. No copied prior winner implementation is claimed.

## Video outline

- 0–15s: explain the problem and decision.
- 15–45s: Show task blocked before mock receipt, fixed-file verification after mock receipt, then replay blocked.
- 45–60s: show the actual evidence mode and remaining limits.

Use a recording of the running app. Do not depict a mock receipt as a real payment.

## Submission gates

- GitHub repository: private until owner approves public transition.
- Demo URL and video URL: pending verification.
- License: pending explicit selection and third-party review.
- Initial submission: testnet permitted per previously recorded official Q18; mainnet deployment for selected Demo Day teams and prize receipt is separate.
- Any actual transaction, payment, signature, deployment or final submission requires separate approval.
- Check organizer rules and final submission fields before submission.
