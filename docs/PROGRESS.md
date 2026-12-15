# PROGRESS

The single place a human reads to see the state of the work (SPEC §9.3). One row per task of
SPEC §9.1; the gate results of the latest run; a milestone report at the end of each milestone.

Task ids name the workstreams: A is the WASM bindings, B the library additions, C the web
application. Library tasks build on the library repository's `integration/workbench` branch;
workbench tasks commit to this repository.

## Task table

| # | Task | Repository | Status | Review | Notes |
| --- | --- | --- | --- | --- | --- |
| 1 | **A1** sys crate skeleton, generator, document/issue/rule/list/element/`MathNode` classes, gates | lib | done | see `TASK-LOG` A1 block (run-level) | merged into `integration/workbench` (`d0bdeeb`, tip `e324a39`); 19 wasm tests; gates green except the pre-existing py-sys rustdoc-1.100 toolchain failure |
| 2 | **A2** manifest (without `refTargets`), dispatch table, attribute types | lib | done | see `TASK-LOG` A2 block (run-level) | merged (`282f557`); 26 wasm tests; `SIdRef` convention: plain `SId` + no `refTargets` until A4 |
| 3 | **C0** workbench scaffold, `verify.sh`, wasm build, worker supervisor + protocol | workbench | **done** | advisor conditions in the run-level task log | repo created (`main`, 4 commits, no remote); `scripts/verify.sh` green: 0 failed, 0 skipped; smoke e2e pins the worker round trip and zero main-thread wasm |
| 4 | **C1** opening, overview, navigator, tables, inspector (read-only) | workbench | **in progress** | part 1 (GC1A) done; see the run-level task log | C1A: shell, F-OPEN open paths, navigator, overview, hash routing; tables + inspector form are C1B |
| 5 | **C2** validation panel, badges, issue navigation | workbench | planned | — | depends on C1 |
| 6 | **C3** math display from the `MathNode` tree | workbench | planned | — | depends on C1 |
| 7 | **B1** `math::infix` printer and parser | lib | planned | — | n/a dependencies |
| 8 | **A3** infix bridge in the sys crate | lib | planned | — | depends on B1, A1 |
| 9 | **C4** attribute editing, create, delete, duplicate, undo/redo, new model, save | workbench | planned | — | depends on C1 |
| 10 | **C5** formula editing | workbench | planned | — | depends on A3, C3, C4 |
| 11 | **B2** identifier reference table, `references_to`, `rename_sid` | lib | planned | — | n/a dependencies |
| 12 | **A4** references bridge + `refTargets` in the manifest | lib | planned | — | depends on B2, A2; must update the A2 manifest test that asserts `refTargets` appears nowhere |
| 13 | **B3** helpers (investigate, then implement or record) | lib | planned | — | n/a dependencies |
| 14 | **C6** "used by", rename refactoring, safe delete, reference pickers | workbench | planned | — | depends on A4, C4 |
| 15 | **C7** network view, layout drawing | workbench | planned | — | depends on C1 |
| 16 | **C8** package views | workbench | planned | — | depends on C1, A2 (B3 for "enable package") |
| 17 | **C9** showcase features, persistence, settings, polish | workbench | planned | — | depends on C1–C8; owns the TTI/fixture-timing performance budgets |
| 18 | **C10** P2 items | workbench | planned | — | depends on everything above |

## Notes on the plan

- The spec preamble's "first step" (move the spec file out of the library checkout) was adapted by
  the run's bootstrap: the spec was staged at `/sandbox/SPEC-STAGING.md` (it never lived in the
  library checkout, so there was nothing to delete there). Task C0 copied it verbatim to
  `docs/SPEC.md` as this repository's first commit and deleted the staging file; the SHA-256
  identity evidence is in the run-level task log (`TASK-LOG.md`, GC0 block). The stale preamble
  blockquote is kept verbatim in `docs/SPEC.md` (the advisor required diff-identity); it is stale
  history, not a spec change, so no §14 changelog entry applies.
- Library task branches (reviewed by the maintainer): `feat/wasm-sys-a1`, `feat/wasm-sys-a2`,
  merged into `integration/workbench` (tip `282f557` as of C0). `main` untouched; nothing pushed.

## Latest gate results

### C0 — `scripts/verify.sh` run (2026-12-14, this machine, full log `/sandbox/verify-c0.log`)

| Gate | Result |
| --- | --- |
| 1. `cargo fmt -- --check` + `cargo clippy --target wasm32-unknown-unknown -D warnings` (`wasm/`) | **pass** (zero warnings; the library's pre-existing clippy lints do not surface when the crates are compiled as dependencies of the workbench) |
| 2. `scripts/build-wasm.sh` (wasm-pack 0.15.1, `--target web --release`) | **pass** (~53 s cold; `web/src/wasm-pkg` produced) |
| 3. `npm run lint` / `npm run typecheck` (app + worker programs) / `npm run format:check` | **pass** |
| 4. `npm test` (Vitest) | **pass — 25 tests** (protocol schemas, structural paths) |
| 5. `npm run build` + `scripts/check-budgets.mjs` | **pass** — JS **149.7 KB gz** of all emitted `.js` (superset of the initial-JS budget; entry chunk 86.3 KB, worker chunk 63.4 KB), budget 400 KB; wasm **714.3 KB gz**, budget 900 KB |
| 6. `npx playwright test` against `vite preview` | **pass — 4 tests** (smoke: cholesterol opens over the worker with level/version/model id + 300-issue count and **zero main-thread wasm instantiations**; blank document; malformed-XML parse-error path; axe-core with no serious/critical violations) |
| summary | **failed: 0, skipped: 0** |

Additional C0 verification: the built cdylib was exercised outside the browser in Node
(`/sandbox/scratch-c0-check.mjs`): blank L3V2 document (level 3, version 2, no model, 0 issues),
cholesterol (level 3 version 2, model `McAuley2012___Whole_body_Cholesterol_Metabolism`, 300
issues = 150 error + 150 info, `packages()` empty), 733 rules, 108 manifest classes, and a
serialize → re-read → re-validate round trip that preserves the 300-issue count. The star
re-export of the sys layer links every export into the `cdylib` (the linkage question the
`README.md` "how a consumer links it" section poses is answered by this).

## Milestone reports

*(M1 report at the end of task C3, M2 at C5, M3 at C9, per SPEC §9.4)*