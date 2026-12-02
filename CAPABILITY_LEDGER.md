# Capability and evidence ledger

| Operation | Runtime | State / evidence |
|---|---|---|
| Deterministic decision core | Node built-ins | Run node --test, see evidence/local-tests.log |
| AI planner and independent agents | TBD | Not implemented |
| HSK chain / DEX / registry | Official SDK/RPC, read-only initially | Target execution unverified; mainnet explicit approval |
| HSP if required | Official QA MCP after IP approval | Status blank, endpoint access forbidden |
| Wallet and settlement | User-authorized only | No wallet, funds, signatures or transfers |
| Browser demo/video | Actual runtime | Not yet built |

## 08:00 checkpoint (supersedes outdated local spike statuses)

| Operation | Evidence / gate |
|---|---|
| Deterministic core | Local fixtures; tests-08.log |
| Actual read-only observations | Actual fixed-file read and local replay check: evidence/artifact-task-06.json. No external sensor or actual settlement. |
| AI agent | No inference evidence; prior tool refusal respected |
| HSP | Krako row 48 Status blank at 08:00 check; no endpoint access |
| Wallet / settlement / mainnet | Not performed; explicit authorization required |
| Interactive demo | Loopback HTTP + Chrome; browser-08.json; demo-08.mp4 edited internal capture |
| Release / submission | HOLD; multi-award eligibility and public links unresolved |

## 09:00 checkpoint

Added order-restart.mjs, regression test, actual execution evidence. No actual trade/payment or AI inference.

- 10:00: separate-process mock order recovery; no actual payment, external sensor or abrupt termination test.

- 11:00: One order in browser across multiple HTTP requests; mock receipt, real fixed-file integrity check, recovery and replay blocking. Temporary SQLite DB only, no server restart persistence. See evidence/tests-11.log.

## 12:00 AI diagnostic checkpoint

Local inference selects bounded fixture scenario; output enum checked, unknown rejected. See evidence/ai-12.json and tests-12.log. No AI authorization or live wallet/settlement.

## 13:00 bounded workflow

Run: `node intent-task.mjs`. See evidence/run-13.json and .exit; no wallet, HSP or real settlement. Browser QA is existing UI, not the new CLI.

## 14:00 current evidence UI

POST /current-evidence uses fixed Node child command intent-task.mjs, single in-flight request, loopback origin checks, bounded output and time. No real transaction. QA evidence recorded separately.

## 15:08 current workflow update

Separate local seller model evaluates fixed catalog task before mock-paid lifecycle. Fixed artifact read only; no external device/actual payment.

- HSP QA live read-only schema and chain config adapter implemented; payment remains gated.


## 20:00 KST regression checkpoint

Reject future QA configuration, invalid clock, and ambiguous token configuration; local preview only. Reproduce with node --test *.test.mjs. Evidence: evidence/tests-2000.tap. No wallet use, order, signing, submission or settlement.

## 2026-12-03 01:00 current preview

Scenario response binding and stale result clearing; current evidence in CURRENT_STATUS.md. Previously recorded real fixed-file read with mock receipt. HSP QA connectivity/schema evidence is historical, not settlement. No external physical device or real payment.

## 02:00 portable preview

Allowlisted source copied to clean temporary directory; fixture-only preview and negative permission checks executed under Node 26. No credentials, wallet, HSP endpoint, public deployment or final video. See evidence/portable-preview-0200.json.
