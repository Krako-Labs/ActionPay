# ActionPay — Isolated judge preview

![Project mark](assets/project-mark.svg)

**Run:** `node preview.mjs` (Node.js 26), then open the printed loopback URL.

Mock receipt → one-time authorization → fixed-file integrity check.

This preview executes the existing project-specific decision code on every click. It excludes all operator network, wallet, HSP and live-evidence routes. It is not a substitute for actual settlement or trading evidence. No public deployment is authorized or performed.

## Architecture

```mermaid
flowchart LR
 Browser -->|Fixed scenario ID| Preview
 Preview --> Guard[Project decision code]
 Guard --> Result[Decision and evidence mode]
 Result --> Browser
```

Only a fixed scenario ID is accepted. No user-controlled filesystem paths, external service URLs, shell commands or payment parameters. ActionPay preview exposes only the fixed contest artifact, never host capacity. Local operator app remains separate.

## Verification

`node --test preview.test.mjs`

The preview server binds to loopback and rejects cross-origin requests. Any future external deployment requires a separate isolated environment, exposure review and owner approval; this is not a production security claim.

## Attribution

The mark and preview transport are contest-authored for this build. Similar presentation and transport patterns are disclosed across four separate builds; common-helper eligibility remains unresolved. No license is granted by this note.
