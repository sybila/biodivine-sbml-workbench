# AGENTS.md — working rules for agents in this repository

Derived from SPEC §10 (best practices and rules) and §11 (quality gates). `docs/SPEC.md` is the
authoritative specification; where this file and the spec differ, the spec wins and this file is
fixed in the same change set.

## Git

- This is a local repository: **no remote, no push, no pull requests, ever** (SPEC §10.1). The
  library checkout next door has a pre-existing `origin` remote; do not touch it either.
- `main` may receive commits. Keep **every commit building and every gate passing**: before you
  commit, run `scripts/verify.sh` (or at least the gates your change touches) and make them green.
- Commit messages describe *why*, not what. One purpose per commit.
- The library checkout (`../biodivine-lib-sbml`) is **read-only** for workbench tasks unless the
  task brief says otherwise: it must stay on `integration/workbench` for the path dependency to
  mean anything. Library changes happen in the library repository, on their own branches.

## TypeScript

- `strict` is on. **No `any`** without a comment saying why (the ESLint gate makes it an error).
- **No unchecked casts of worker responses**: every message crossing the worker boundary is
  validated with the zod schemas in `web/src/protocol/messages.ts` (SPEC §10.3).
- The main thread must never import or instantiate the wasm module (SPEC §4.1). Only
  `web/src/worker/` imports `src/wasm-pkg`; the e2e smoke test proves it.

## Security and privacy (SPEC §10.3)

- Sanitise all notes XHTML with DOMPurify before rendering (task C1 onward); never inject
  unsanitised notes.
- Never use `eval` or `new Function`. The CSP in `web/index.html` is
  `script-src 'self' 'wasm-unsafe-eval'` — keep it that way; widening it is a change that needs a
  written reason.
- Open links from annotations with `rel="noopener noreferrer"`.
- No third-party CDNs; bundle everything.
- No analytics or telemetry. No network requests beyond the app's own static assets and the
  explicit user actions ("Open URL", "Open from BioModels") when they land.

## Honest UI copy (SPEC §10.3)

- Never say a model "is valid". Say "no issues found by the checks this library implements", and
  link to the coverage box.
- Be honest about coverage: what the validator checks, what it skips, which packages are untyped.

## Examples and fixtures (SPEC §10.3)

- Bundle only models that may be redistributed, with source and licence recorded in
  `web/public/examples/README.md`. Check `test-inputs/README.md` in the library checkout for
  provenance before copying anything.
- Do not download models from the internet at test time.

## Performance budgets (SPEC §10.3, checked by `scripts/verify.sh`)

- initial JS under 400 KB gzipped (excluding wasm) — wired (`scripts/check-budgets.mjs`, gate 5);
- wasm under 900 KB gzipped — wired (same gate);
- time to interactive under 2.5 s cold from a local server, and the 320 KB example's
  open+validate under 1 s UI-observed — wired (`scripts/check-perf-budgets.mjs`, gate 5b; the
  methodology is documented in the script header and in `docs/ARCHITECTURE.md`);
- If a measurement exceeds a budget, report it; do not weaken the gate, trim the surface or
  exclude code to force a pass.

## Accessibility (SPEC §10.3)

- Keyboard reachable everywhere; ARIA roles on tables, trees and dialogs; colour is never the only
  carrier of meaning (severity has an icon and a label); the axe-core e2e check must show no
  serious violations.

## Definition of done (SPEC §12)

Acceptance criteria met and covered by tests, gates green (skips explained), documentation updated
(`docs/PROGRESS.md` task row, `docs/ARCHITECTURE.md` if the module map moved, `docs/DECISIONS.md`
for any new decision, `docs/API-FINDINGS.md` for any library friction met), and no unresolved TODO
without a `PROGRESS.md` or `API-FINDINGS.md` entry.