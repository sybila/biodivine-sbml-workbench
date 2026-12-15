# PROGRESS

The single place a human reads to see the state of the work (SPEC §9.3). One row per task of
SPEC §9.1; the gate results of the latest run; a milestone report at the end of each milestone.

Task ids name the workstreams: A is the WASM bindings, B the library additions, C the web
application. Library tasks build on the library repository's `integration/workbench` branch;
workbench tasks commit to this repository.

## Task table

One row per task of SPEC §9.1. Branch names, merge commits and verdicts are sourced from the
run-level task log (`/sandbox/TASK-LOG.md`); a verdict that is the advisor's acceptance of the
goal is cited as such. Workbench commits go to `main` directly except where a feature branch was
used (§10.1); library tasks branch from `integration/workbench`.

| #   | Task                                                                                             | Repository | Branch → merge                                                                                                                         | Status                     | Reviewer verdict                                                                                                                      | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| --- | ------------------------------------------------------------------------------------------------ | ---------- | -------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **A1** sys crate skeleton, generator, document/issue/rule/list/element/`MathNode` classes, gates | lib        | `feat/wasm-sys-a1` (kept; tip `e324a39`) → merged `d0bdeeb` (`--no-ff`, fast-forwarded to `e324a39`)                                   | done                       | advisor-accepted — goal GA1 closed _done_; conditions recorded in the TASK-LOG A1 block                                               | 19 wasm tests; gates green except the pre-existing py-sys rustdoc-1.100 toolchain failure; the implementer performed the Integrator step (recorded deviation — the orchestrator is read-only in this harness)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 2   | **A2** manifest (without `refTargets`), dispatch table, attribute types                          | lib        | `feat/wasm-sys-a2` (kept; tip `e9b5ba4`) → merged `282f557` (`--no-ff`)                                                                | done                       | advisor-accepted — goal GA2 closed _done_; conditions recorded in the TASK-LOG A2 block                                               | 26 wasm tests; `SIdRef` convention: plain `SId` + no `refTargets` until A4 (A4 must update the manifest test that asserts `refTargets` appears nowhere)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 3   | **C0** workbench scaffold, `verify.sh`, wasm build, worker supervisor + protocol                 | workbench  | `main` directly (initial scaffold, §10.1; commits `0c342b7`…`5993dec`, no remote)                                                      | **done**                   | advisor-accepted — goal GC0 closed _done_; conditions recorded in the TASK-LOG C0 block                                               | repo created; `scripts/verify.sh` green: 0 failed, 0 skipped (in place and on a clean sibling clone); smoke e2e pins the worker round trip and zero main-thread wasm                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 4   | **C1** opening, overview, navigator, tables, inspector (read-only)                               | workbench  | `feat/c1a-shell` → merged `888ab1d`; `feat/c1b-tables-inspector` (kept; tip `f952da6`) → merged `5ce6514` (`--no-ff` each)             | **done**                   | advisor-accepted — goals GC1A and GC1B closed _done_; conditions recorded in the TASK-LOG GC1A/GC1B blocks                            | C1A: shell, F-OPEN open paths, navigator, overview, hash routing (D8). C1B: virtualised F-TABLES (one request per page, worker-side filter/sort, equation + rate-law columns, column picker), read-only F-INSPECT, the 5 000-species scroll budget (D14), the inspector sweep                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 5   | **C2** validation panel, badges, issue navigation                                                | workbench  | `feat/c2-validation-panel` → merged `bdbe47f` (`--no-ff`)                                                                              | **done**                   | advisor-accepted — goal GC2 closed _done_; conditions recorded in the TASK-LOG GC2 block                                              | F-VALIDATE as built: debounced auto-validation with revision-tagged, stale-discarded results; the issues drawer (grouping + filters on all three axes, kind marking, notValidated/unmodelled explanations, CSV/JSON export); status bar; navigator + table badges; F8/Esc; D16 object-route → owning table; raw-XML gutter markers with the documented §6.4 limitation; count-parity test (recorded + live)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| 6   | **C3** math display from the `MathNode` tree                                                     | workbench  | `feat/c3-math-display` (kept; tip `4f3319a`) → merged `d2ae427` (`--no-ff`)                                                            | **done**                   | advisor-accepted — goal GC3 closed _done_; conditions recorded in the TASK-LOG GC3 block                                              | F-MATH display half as built: `read.math` + the representability verdict (D21); the DOM-built presentation MathML renderer with the three-way operator-exhaustiveness gate (D20); the inspector's maths fields, the label-mode toggle (D19); failure isolation pinned on a self-authored fixture                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 7   | **B1** `math::infix` printer and parser                                                          | lib        | —                                                                                                                                      | planned                    | —                                                                                                                                     | n/a dependencies                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 8   | **A3** infix bridge in the sys crate                                                             | lib        | —                                                                                                                                      | planned                    | —                                                                                                                                     | depends on B1, A1                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 9   | **C4** attribute editing, create, delete, duplicate, undo/redo, new model, save                  | workbench  | `feat/c4a-editing` (kept; tip `35aa659`) → merged `24f6961`; `feat/c4b-save` (kept; tip `d130937`) → merged `008ec10` (`--no-ff` each) | **done** (part 1 + part 2) | advisor-accepted — goals GC4A and GC4B (see the TASK-LOG GC4A/GC4B blocks for the gate records)                                       | Part 1: the edit family (`setAttribute`/`clearAttribute`/`create`/`remove`/`duplicate`/`move`) + the snapshot history (§4.6, D24) + the inspector's editable form (D23) + create/delete/duplicate dialogs + new model + dirty marker/beforeunload + the F-OPEN read-only gate (D25) + the read-only `window.sbmlWorkbench` handle (D26). Part 2 (GC4B): **F-SAVE** — save as `.xml` with the original filename (or `model.xml`), the once-per-session formatting notice (sessionStorage, D27), the File System Access write path + the download fallback (call-time feature detection), the round-trip guarantee (byte-identical re-serialisation, two fixtures), and the single Export menu (validation report CSV/JSON wired from C2, current-table CSV with filter/sort + the 10 000-row cap and honest truncation D28, graph SVG/PNG disabled naming C7). Saving is not a transaction (no history/revision/validation; dirty clears). **Deferred (recorded):** dangling-reference listing on delete → C6/B2; infix kinetic law → C5; reference pickers → C6; rename-with-preview → C6/B2; reorder UI → C10; package-object creation + namespaced-attribute editing → C8/B3; notes editing → C8/C9 (P1); graph SVG/PNG export → C7 |
| 10  | **C5** formula editing                                                                           | workbench  | `feat/c5-formula-editing` (kept; tip `8fc52a8`) → merged `75b2d7f` (`--no-ff`)                                                                      | **done**                   | advisor verification pending — goal GC5; the gate record and the design decisions are in the TASK-LOG GC5 block and decisions D29/D30 | F-MATH editing half as built: the CodeMirror 6 infix editor (`math/FormulaEditor.tsx`) with debounced parse-on-keystroke (`edit.checkMath`, stateless — errors are data, spans in UTF-16 offsets underlined at their exact positions), `read.mathScope` autocomplete (the object index + the kinetic law's own local parameters; data-driven), the live typeset preview, and Apply = EXACTLY ONE transaction (`edit.setMath`, field-aware op in `wasm/src/edit.rs` — `math`/`kineticLaw.math`/`trigger.math`, the kinetic-law container created when missing); the non-lossless refusal (raw-XML mode with the A3 explanation); the A3 verdict rides `read.math`; the reaction-without-a-law editor completes the deferred C4A create AC (species + reaction + kinetic law from infix → zero issues, e2e). The exhaustive sweep (`tests/formulaSweep.test.ts`) applies all 226 lossless formulas of the pinned 235/226/9 census (67 `test-inputs/` fixtures) through `DocumentSession.setMath` and re-reads them structurally equal. CSP `style-src` widened for CodeMirror's runtime styles (D29).                                                                                                                                   |
| 11  | **B2** identifier reference table, `references_to`, `rename_sid`                                 | lib        | —                                                                                                                                      | planned                    | —                                                                                                                                     | n/a dependencies                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 12  | **A4** references bridge + `refTargets` in the manifest                                          | lib        | —                                                                                                                                      | planned                    | —                                                                                                                                     | depends on B2, A2; must update the A2 manifest test that asserts `refTargets` appears nowhere                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 13  | **B3** helpers (investigate, then implement or record)                                           | lib        | —                                                                                                                                      | planned                    | —                                                                                                                                     | n/a dependencies                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 14  | **C6** "used by", rename refactoring, safe delete, reference pickers                             | workbench  | —                                                                                                                                      | planned                    | —                                                                                                                                     | depends on A4, C4                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 15  | **C7** network view, layout drawing                                                              | workbench  | —                                                                                                                                      | planned                    | —                                                                                                                                     | depends on C1                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 16  | **C8** package views                                                                             | workbench  | —                                                                                                                                      | planned                    | —                                                                                                                                     | depends on C1, A2 (B3 for "enable package")                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| 17  | **C9** showcase features, persistence, settings, polish                                          | workbench  | —                                                                                                                                      | planned                    | —                                                                                                                                     | depends on C1–C8; owns the TTI/fixture-timing performance budgets; refreshes `docs/screenshots/`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 18  | **C10** P2 items                                                                                 | workbench  | —                                                                                                                                      | planned                    | —                                                                                                                                     | depends on everything above                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |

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

### C5 (GC5) — `scripts/verify.sh` run (2026-12-15, this machine; full log `/sandbox/verify-c5.log`)

**failed: 0, skipped: 0** — see the TASK-LOG GC5 block for the gate table, the census-sweep
per-fixture counts and the bundle measurements. Highlights: the wasm crate grew the `setMath` op
and the stateless `checkMathSyntax` diagnostic (wasm budget 759.0 KB gz of 900 KB); the JS budget
passes with CodeMirror 6 bundled statically (**270.5 KB gz** initial, **342.9 KB gz** all-JS of
400 KB — decision D30); Vitest **248 tests** (the 14 new: `workerSetMath.test.ts` 8 — the
field-aware setMath over seven formula-site types + the refusals, the one-transaction Apply with
undo/redo, the diagnostics with the non-ASCII span proofs, the autocomplete scope with its
negative case; `formulaSweep.test.ts` 1 — the 235/226/9 census sweep; `infixEditor.test.ts` 5 —
the span mapping incl. non-ASCII + the CodeMirror lint integration + the scope options);
Playwright **60 tests** (the 4 new: `formulaEditing.spec.ts` 3 — the deferred-C4A create AC to
zero issues, the non-lossless refusal, the underline + autocomplete + one-transaction Apply — and
the axe state for the open editor).

### C4 part 2 (GC4B) — `scripts/verify.sh` run (2026-12-15, this machine; full log `/sandbox/verify-c4b.log`)

**failed: 0, skipped: 0** — every gate ran. Highlights: cargo fmt + clippy `-D warnings` (wasm32)
clean; the wasm build unchanged at **757.1 KB gzipped of the 900 KB budget** (no wasm change —
saving and exporting are pure UI-side, on the existing `session.serialize` / `read.list`
messages); the JS budget passes (**229.2 KB gzipped of 400 KB**); the honest-copy audit clean over
61 UI-copy files; Vitest **234 tests** (the 42 new: `saveFile.test.ts` 13 — the filename rules, the
sessionStorage notice flag, the call-time feature detection, the picker/cancel/fallback/error write
paths; `tableExport.test.ts` 17 — WYSIWYG cell text, RFC 4180 quoting of commas/quotes/newlines,
the paged collector with the 10 000-row cap and honest truncation; `storeSave.test.ts` 12 — the
notice gating, "saving is not a transaction" (only `session.serialize` is requested), the dirty
marker, the save-back name continuity, and the export's filter/sort/columns + revision guard +
truncation notice); Playwright **56 tests** (the 11 new: `save.spec.ts` 7 — the byte-identical
round trip on two fixtures, the File System Access picker branch, the download fallback branch, the
once-per-session notice in both directions, the filename logic for picker/paste/drop/new, and
"saving is not a transaction" end-to-end; `tableExport.spec.ts` 3 — the filtered RFC 4180 export,
the honest menu states, and the truncated export on a generated 11 000-species model; plus the
extended axe gate over the Export menu and the save-notice dialog).

### C4 part 1 (GC4A) — `scripts/verify.sh` run (2026-12-15, this machine; full log `/sandbox/verify-c4a.log`)

**failed: 0, skipped: 0** — every gate ran. Highlights: cargo fmt + clippy `-D warnings` (wasm32)
clean; the wasm build grew to **757.1 KB gzipped of the 900 KB budget** (the edit helpers +
serde_json; the JS budget passes too); Vitest **192 tests** (the 11 new `workerEdits.test.ts`
carry the AC cycles: byte-identical undo/redo for attribute set, create, delete and move; the
100-entry cap over 121 transactions; the lowered-byte-cap eviction — "whichever comes first"; the
handle path fallback after the re-parse undo causes); Playwright **45 tests** (the 5 new
`editing.spec.ts` + the extended axe gate + the updated smoke blank-document expectation).
Library checkout untouched at `7aad549` (A1+A2+B1+A3); nothing pushed.

### GM1 — `scripts/verify.sh` run (2026-12-15, this machine; full log `/sandbox/verify-gm1.log`)

The milestone run, after the M1 report, the open-everything sweep test, the e2e console
assertion and the screenshot set landed (commit `c3db407`).

| Gate                                                                                             | Result                                                                                                                                                                   |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1. `cargo fmt -- --check` + `cargo clippy --target wasm32-unknown-unknown -D warnings` (`wasm/`) | **pass** (the Rust crate is untouched by GM1; the library checkout stays on `integration/workbench` @ `282f557`, `git status --porcelain` empty before and after)        |
| 2. `scripts/build-wasm.sh` (wasm-pack 0.15.1, `--target web --release`)                          | **pass** (`web/src/wasm-pkg` produced)                                                                                                                                   |
| 3. `npm run lint` / `npm run typecheck` (app + worker) / `npm run format:check`                  | **pass**                                                                                                                                                                 |
| 3b. honest UI copy audit                                                                         | **pass**                                                                                                                                                                 |
| 4. `npm test` (Vitest)                                                                           | **pass — 181 tests / 17 files** (the C3 180 + the new `openEverythingSweep.test.ts`, which re-wrote `docs/m1-sweep-results.md` byte-identically — the tree stayed clean) |
| 5. `npm run build` + `scripts/check-budgets.mjs`                                                 | **pass** — JS **218.5 KB gz** of all emitted `.js`, budget 400 KB; wasm **714.3 KB gz**, budget 900 KB                                                                   |
| 6. `npx playwright test` against `vite preview`                                                  | **pass — 39 tests** (including the gallery sweep with its new strict console-error assertion)                                                                            |
| summary                                                                                          | **failed: 0, skipped: 0**                                                                                                                                                |

### C0 — `scripts/verify.sh` run (2026-12-14, this machine, full log `/sandbox/verify-c0.log`)

| Gate                                                                                             | Result                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1. `cargo fmt -- --check` + `cargo clippy --target wasm32-unknown-unknown -D warnings` (`wasm/`) | **pass** (zero warnings; the library's pre-existing clippy lints do not surface when the crates are compiled as dependencies of the workbench)                                                                                                         |
| 2. `scripts/build-wasm.sh` (wasm-pack 0.15.1, `--target web --release`)                          | **pass** (~53 s cold; `web/src/wasm-pkg` produced)                                                                                                                                                                                                     |
| 3. `npm run lint` / `npm run typecheck` (app + worker programs) / `npm run format:check`         | **pass**                                                                                                                                                                                                                                               |
| 4. `npm test` (Vitest)                                                                           | **pass — 25 tests** (protocol schemas, structural paths)                                                                                                                                                                                               |
| 5. `npm run build` + `scripts/check-budgets.mjs`                                                 | **pass** — JS **149.7 KB gz** of all emitted `.js` (superset of the initial-JS budget; entry chunk 86.3 KB, worker chunk 63.4 KB), budget 400 KB; wasm **714.3 KB gz**, budget 900 KB                                                                  |
| 6. `npx playwright test` against `vite preview`                                                  | **pass — 4 tests** (smoke: cholesterol opens over the worker with level/version/model id + 300-issue count and **zero main-thread wasm instantiations**; blank document; malformed-XML parse-error path; axe-core with no serious/critical violations) |
| summary                                                                                          | **failed: 0, skipped: 0**                                                                                                                                                                                                                              |

Additional C0 verification: the built cdylib was exercised outside the browser in Node
(`/sandbox/scratch-c0-check.mjs`): blank L3V2 document (level 3, version 2, no model, 0 issues),
cholesterol (level 3 version 2, model `McAuley2012___Whole_body_Cholesterol_Metabolism`, 300
issues = 150 error + 150 info, `packages()` empty), 733 rules, 108 manifest classes, and a
serialize → re-read → re-validate round trip that preserves the 300-issue count. The star
re-export of the sys layer links every export into the `cdylib` (the linkage question the
`README.md` "how a consumer links it" section poses is answered by this).

### C1B — `scripts/verify.sh` run (2026-12-14/15, this machine; full log `/sandbox/verify-c1b.log`)

| Gate                                                                                             | Result                                                                                                                                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. `cargo fmt -- --check` + `cargo clippy --target wasm32-unknown-unknown -D warnings` (`wasm/`) | **pass** (the Rust crate is untouched by C1B)                                                                                                                                                                                                                                                                           |
| 2. `scripts/build-wasm.sh` (wasm-pack, `--target web --release`)                                 | **pass** (`web/src/wasm-pkg` produced)                                                                                                                                                                                                                                                                                  |
| 3. `npm run lint` / `npm run typecheck` (app + worker) / `npm run format:check`                  | **pass** (the first run flagged two unformatted test/spec files; prettier fixed them and the gates were re-run clean)                                                                                                                                                                                                   |
| 3b. honest UI copy audit                                                                         | **pass**                                                                                                                                                                                                                                                                                                                |
| 4. `npm test` (Vitest)                                                                           | **pass — 97 tests** (protocol schemas incl. the C1B additions, structural paths, navigator helpers incl. the D15 `@path` route, outline counts, element data reads against the built wasm module, the group query, the equation formatter, the DOMPurify sanitising, the annotation/SBO helpers)                        |
| 5. `npm run build` + `scripts/check-budgets.mjs`                                                 | **pass** — JS **208.2 KB gz** of all emitted `.js` (entry 139.4, worker 68.8), budget 400 KB; wasm **714.3 KB gz**, budget 900 KB                                                                                                                                                                                       |
| 6. `npx playwright test` against `vite preview`                                                  | **pass — 24 tests** (the C1A suite green, plus: the tables' one-request-per-page/filter/sort/equation/package-visibility/malformed-cell suite, the 5 000-species scroll budget, the inspector sweep over two fixtures, the malicious-notes neutralisation, and the axe gate extended to the table and inspector states) |
| summary                                                                                          | **failed: 0, skipped: 0** (the re-run after the formatting fix; the first run's only failure was gate 3's format check)                                                                                                                                                                                                 |

C1B acceptance criteria and how each was met (details in the run-level task log, `TASK-LOG.md`,
GC1B block):

1. **e2e sweep over every object type in two fixtures** — `inspectSweep.spec.ts`, driven from the
   outline: cholesterol swept 7 object types (assignmentRule, compartment, functionDefinition,
   parameter, reaction, species, unitDefinition), the qual fixture 3 (compartment,
   qualitativeSpecies, species) — contributing `qualitativeSpecies`, which cholesterol cannot
   have; zero console errors asserted.
2. **5 000-species scroll budget** — `speciesScroll.spec.ts`: median 16.70 ms, p95 16.7–16.8 ms,
   worst 16.8 ms over 240 driven frames against the D14 thresholds (median ≤ 17.5, p95 ≤ 20,
   worst < 250); no retries.
3. **Equation formatter unit tests** — `tests/reactionEquation.test.ts` covers the four spec'd
   cases (stoichiometry 1, non-integer, missing, reversible/irreversible) plus modifiers and
   broken sides.
4. **One request per page incl. equations; package visibility** — `tables.spec.ts` hooks
   `Worker.prototype.postMessage`: a reaction page arrives in exactly ONE `read.list` request, a
   filter change issues exactly ONE bounded request, a sort toggle ONE; the qual fixture shows
   `initialLevel`/`maxLevel` by default, cholesterol hides `speciesType` (the picker says
   "multi — not declared").
5. **DOMPurify malicious-XHTML test** — `tests/sanitize.test.ts` (jsdom) neutralises the fixture
   payloads; `inspectSweep.spec.ts` renders them in the app and proves the injected script never
   ran (`window.__xssFired` unset) and the DOM carries no payload.
6. **Malformed-value resilience** — `tests/elementData.test.ts` (one malformed attribute breaks
   only its own field, the rest of the object usable) + the tables e2e (the broken-values
   fixture: `⛔ oops` in one cell, the row still selectable).
7. **`scripts/verify.sh` green; the library checkout untouched** — above;
   `git -C ../biodivine-lib-sbml status --porcelain` empty, `integration/workbench` @ `282f557`.

### C1A — `scripts/verify.sh` run (2026-12-14/15, this machine; full log `/sandbox/verify-c1a.log`)

| Gate                                                                                             | Result                                                                                                                                  |
| ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| 1. `cargo fmt -- --check` + `cargo clippy --target wasm32-unknown-unknown -D warnings` (`wasm/`) | **pass** (zero warnings; the Rust crate is untouched by C1A)                                                                            |
| 2. `scripts/build-wasm.sh`                                                                       | **pass** (`web/src/wasm-pkg` produced; incremental)                                                                                     |
| 3. `npm run lint` / `npm run typecheck` (app + worker programs) / `npm run format:check`         | **pass**                                                                                                                                |
| 3b. `scripts/check-honest-copy.mjs` (new; spec §10.3 audit)                                      | **pass** — no "is valid" claim in 33 UI-copy files                                                                                      |
| 4. `npm test` (Vitest)                                                                           | **pass — 39 tests** (protocol schemas, structural paths, navigator helpers, and the library-derived outline counts)                     |
| 5. `npm run build` + `scripts/check-budgets.mjs`                                                 | **pass** — JS **172.1 KB gz** of all emitted `.js` (entry 106.3 KB, worker 65.8 KB), budget 400 KB; wasm **714.3 KB gz**, budget 900 KB |
| 6. `npx playwright test` against `vite preview`                                                  | **pass — 13 tests** (smoke ×3, opening paths ×6, hash navigation ×2, the 10 MB open ×1, axe-core ×1)                                    |
| summary                                                                                          | **failed: 0, skipped: 0**                                                                                                               |

The 10 MB open measured **831 ms** (budget: 5 s) with a worst main-thread frame gap of **16.8 ms**
(rAF recorder; the parse and validation run in the worker). The large-model test is tagged
`@large` but **included** in the default run, so `verify.sh` exercises it on every gate run.

Notes on C1A's shape of work:

- The Level 1 document is read-only **by construction today** (no edit UI exists yet); the
  unmodelled-level notice says so to the user, and the **edit gating** (disabling edit affordances
  per document when they exist) lands with **C4**.
- `read.object`/`read.children`/`read.rawXml` stay `notImplemented`: the inspector's typed form is
  C1B's. The hash scheme (decision D8) is the contract C1B builds on.

### C2 — `scripts/verify.sh` run (2026-12-15, this machine; full log `/sandbox/verify-c2.log`)

| Gate                                                                                             | Result                                                                                                                                                                                                                      |
| ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. `cargo fmt -- --check` + `cargo clippy --target wasm32-unknown-unknown -D warnings` (`wasm/`) | **pass** (the Rust crate is untouched by C2)                                                                                                                                                                                |
| 2. `scripts/build-wasm.sh` (wasm-pack 0.15.1, `--target web --release`)                          | **pass** (`web/src/wasm-pkg` produced)                                                                                                                                                                                      |
| 3. `npm run lint` / `npm run typecheck` (app + worker) / `npm run format:check`                  | **pass**                                                                                                                                                                                                                    |
| 3b. honest UI copy audit                                                                         | **pass** (one self-inflicted failure: a StatusBar doc comment quoting the prohibition as `never "the model is valid"` — the audit's negation allowance requires "never say"; reworded, then green)                          |
| 4. `npm test` (Vitest)                                                                           | **pass — 143 tests / 13 files** (the C1B 97 + 46 new: the panel's pure helpers, the gutter-marker scanner incl. real serialisations, the store's validation lifecycle under a mocked supervisor, and the count-parity test) |
| 5. `npm run build` + `scripts/check-budgets.mjs`                                                 | **pass** — JS **214.4 KB gz** (entry 145.6, worker 68.8), budget 400 KB; wasm **714.3 KB gz**, budget 900 KB                                                                                                                |
| 6. `npx playwright test` against `vite preview`                                                  | **pass — 33 tests** (the C1B suite + the 8-test C2 issues suite + the axe gate extended to the open drawer and the gutter-marker state)                                                                                     |
| summary                                                                                          | **failed: 0, skipped: 0**                                                                                                                                                                                                   |

### C3 — `scripts/verify.sh` run (2026-12-15, this machine; full log `/sandbox/verify-c3.log`)

| Gate                                                                                             | Result                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. `cargo fmt -- --check` + `cargo clippy --target wasm32-unknown-unknown -D warnings` (`wasm/`) | **pass** (the Rust crate is untouched by C3; the library checkout stays on `integration/workbench` @ `282f557`, `git status` clean)                                                             |
| 2. `scripts/build-wasm.sh` (wasm-pack, `--target web --release`)                                 | **pass** (`web/src/wasm-pkg` produced)                                                                                                                                                          |
| 3. `npm run lint` / `npm run typecheck` (app + worker) / `npm run format:check`                  | **pass**                                                                                                                                                                                        |
| 3b. honest UI copy audit                                                                         | **pass**                                                                                                                                                                                        |
| 4. `npm test` (Vitest)                                                                           | **pass — 180 tests / 16 files** (the C2 143 + 37 new: 23 renderer tests incl. the 52-operator sweep and the injection-safety suite, 7 operator-coverage tests, 7 `read.math` worker-path tests) |
| 5. `npm run build` + `scripts/check-budgets.mjs`                                                 | **pass** — JS **218.5 KB gz** (entry 149.0, worker 69.6), budget 400 KB; wasm **714.3 KB gz**, budget 900 KB                                                                                    |
| 6. `npx playwright test` against `vite preview`                                                  | **pass — 39 tests** (the C2 33 + the 6-test C3 formula suite)                                                                                                                                   |
| summary                                                                                          | **failed: 0, skipped: 0**                                                                                                                                                                       |

Notes on C3's shape of work:

- **The exhaustiveness mechanism** (decision D20) is three readings forced to agree by
  `tests/operatorCoverage.test.ts`: the checked-in `Record<Name, Spec>` tables (compile-time),
  the built wasm module's `mathOperatorNames()`/`mathConstantNames()` (the A1 wrapper's exports
  of `MathOperator::ALL`/`MathConstant::ALL`), and a source parse of the library's
  `src/math/operator.rs` (fires without a wasm rebuild). The source parser throws on zero
  matches — a reshaped macro fails loudly instead of comparing against an empty list. The
  failure mode is demonstrated against a SYNTHETIC copy of the library source with an invented
  variant by `web/scripts/demo-operator-exhaustiveness.mjs` (temp file; the sibling checkout is
  never modified); its output is recorded in the run-level TASK-LOG.
- **Representability** (ARCHITECTURE §4c): a formula is not representable when the `<math>` is
  outside the library's subset, when the subtree contains `semantics`/`annotation`/
  `annotation-xml`, when a raw child is outside the subset (`MathNode::children` skips those
  SILENTLY — the walk checks the raw children), or when a `cn` carries a `<sep/>` (the tree API's
  `cnValue` concatenates the tokens without the separator's position — API-FINDINGS C3-2). The
  fallback shows the stored XML with the explanation; `e2e/math.spec.ts` pins the failure
  isolation (the rest of the object's form keeps working) on the self-authored
  `math_fallbacks_selfauthored.xml` fixture.
- **The label-mode setting** (decision D19) lands with C3 ahead of the C9 settings view: the
  store carries `labelMode: 'name' | 'id'` (persisted), the inspector's maths section carries the
  toggle, and both modes are pinned by unit test and e2e. The worker's `read.math` resolves each
  `ci` to the object's `name` through the per-revision object index (the Mukandavire e2e proves
  the chain in the browser: the `Rate_Law_for_reaction` call renders as "Rate Law for reaction").
- **The tables' rate-law/`mathXml` columns stay source text** (decision D21): typeset rendering
  lives in the inspector; an infix/rate-law column is C5's (it needs the B1/A3 bridge).
- C3 completes the M1 task list (rows 1–6); the milestone report is the orchestrator's.

Notes on C2's shape of work:

- **The count-parity chain**: `tests/issueCountParity.test.ts` compares THREE readings of the
  cholesterol fixture in one run — the library directly, the worker's `DocumentSession.validate()`
  (the UI's exact code path, every issue schema-checked), and the recorded constant in
  `tests/recordedIssueCounts.ts` (total 300; 150 error / 0 warning / 150 info; 150 spec / 150
  lint; 150 notValidated; per-rule 51/99/150). `e2e/issues.spec.ts` pins the UI's status bar
  against the same constant. A silent validator change — a count OR a distribution shift — fails a
  gate.
- **The stale-result discipline** is proven at store level (`tests/storeValidation.test.ts`,
  supervisor mocked so the test controls response order): a validate response that arrives after
  the document moved on is dropped; the debounce (400 ms) coalesces; `validateNow()` fires
  immediately; `afterEditTransaction()` — task C4's marked hook — schedules like the open path.
- **A latent e2e race, found and fixed (test-side, intent preserved)**: `inspectSweep`'s
  row-count read raced two real states — (1) the click resolving before `hashchange` moved the
  store's route (the OLD table's rows satisfied the waits, then the remount cleared them), and
  (2) the virtualised table rendering no rows until its scroll element was measured (an async
  ResizeObserver step that lags seconds under 6-worker parallel load; instrumented diagnosis:
  sizer height 2210 px = 65×34 with zero rendered rows). The baseline (C1B code) passed 3/3 under
  the same load — C2's re-render fan-out (status bar, navigator badges, the always-on issues
  column) exposed it. Fix: wait for the navigator's `aria-current` (the route has moved) and for
  one of the table's honest settled states before reading the row count. Six consecutive
  full-suite runs green afterwards (`--workers=6`).
- **The table's issues column is now always on** (decision D18): C1B's column picker presented it
  as checked AND disabled, but the default column sets never included it — the badge column was
  invisible unless picked. The C2 AC ("issue badges in the tables") made that inconsistency
  impossible to keep.

## Milestone reports

_(M2 at C5, M3 at C9, per SPEC §9.4. The M1 report follows.)_

### M1 — Viewer (tasks 1–6: A1, A2, C0, C1, C2, C3) — COMPLETE, paused for human review

**Date:** 2026-12-15. **Status:** all six M1 tasks implemented, tested, reviewed (advisor
acceptance recorded in the run-level task log and cited in the task table above) and merged;
`scripts/verify.sh` green at every task boundary and for the milestone as a whole (the latest
run is recorded under "Latest gate results" below).

#### What works (the M1 promise: open, browse, validate, read-only)

- **F-OPEN** — all four open paths (file picker, drag-and-drop, pasted XML, the bundled example
  gallery) with the 20 MB cap; a document that is not well-formed XML shows the parser-error
  dialog with the parser's own wording verbatim (no invented line/column — API-FINDINGS C1-1); a
  Level 1 document opens with the library's `unmodelled-level` notice prominent (the edit gating
  that makes "read-only" non-trivial lands with C4 — there is no edit UI yet); bundled examples
  ship with their licence chain recorded (decision D4). The 10 MB generated model opens in 831 ms
  with a 16.8 ms worst main-thread frame gap (budget: 5 s).
- **F-OVERVIEW** — level/version, model id/name, declared packages with typed/untyped/
  not-modelled badges (the root's xmlns declarations classified against the manifest — the
  `packages()` gap is API-FINDINGS C1-2), counts per component type (proved equal to the library's
  typed list lengths for every fixture), the "What the validator checked" coverage box built from
  the 733-rule table, sanitised model notes, creators/dates from the annotation.
- **F-TABLES** — one virtualised, manifest-driven table per component group; one worker request
  per page (filter/sort worker-side); the equation column (`2 A + B ⇌ C`, modifiers `[E]`) and the
  rate-law column; the column picker with package-visibility tagging; malformed attribute values
  shown raw with the parse error while the rest of the row stays usable; the 5 000-species scroll
  budget measured at median 16.70 ms / p95 16.7–16.8 ms per frame (decision D14).
- **F-INSPECT (read-only)** — the manifest-driven typed form showing only the declared packages'
  attributes ("show all" reveals the rest), sanitised XHTML notes (DOMPurify; the malicious-notes
  e2e proves the injected script never runs), RDF annotations as qualifier → URI lists with
  identifiers.org links, static OLS-verified SBO labels, the issues-on-element list, the collapsible
  raw XML.
- **F-VALIDATE** — automatic validation after open (400 ms debounce) with revision-tagged,
  stale-discarded results; the issues drawer with grouping and filters on severity/rule/package,
  the spec-rule vs library-lint marking, the notValidated and unmodelled explanations, and CSV/JSON
  export of the visible list; navigator and table issue badges; F8 next-issue and Esc navigation;
  clicking an issue selects the element and scrolls its group's table to the row (D16); the
  count-parity test pins the cholesterol fixture's 300 issues (and their severity/kind/per-rule
  distribution) against a live library reading and the recorded constant.
- **F-MATH (display half)** — the worker's `read.math` walks the library's `MathNode` tree to a
  JSON payload with a representability verdict; the TypeScript renderer produces presentation
  MathML for the closed operator set (52 operators, 6 constants, 4 csymbol URLs — the
  three-way exhaustiveness gate of decision D20 fails loudly if the library gains one); formulas
  the tree cannot carry faithfully (e.g. a `cn` with `<sep/>`) fall back to the stored XML with an
  explanation (D21); the name/id label-mode toggle (D19) resolves `ci` labels through the object
  index (the Mukandavire `Rate_Law_for_reaction` e2e proves the chain in the browser).
- **The foundations under all of it** — all library calls in one dedicated Web Worker (the main
  thread never instantiates the wasm module — the e2e smoke test pins it); the supervisor's
  trap/timeout restart-from-snapshot failure model; the zod-validated request/response protocol
  (D2); hash routing with working back/forward (D8/D15/D16); dark mode; the axe-core gate over
  every main state; the bundle-size budgets (JS 218.5 KB gz of all emitted JS, wasm 714.3 KB gz).

#### The open-everything sweep (early warning for the M3 DoD sweep)

`web/tests/openEverythingSweep.test.ts` enumerates — at runtime, never from a hardcoded list —
every `.xml`/`.sbml` file under the library's `test-inputs/` **and** `web/public/examples/`, and
puts each through the app's exact read path (`DocumentSession`: open → summary → outline →
validate → serialize → re-read → re-validate). Result: **70 fixtures (67 test-inputs + 3 bundled
examples), 70 pass, 0 wasm traps, 0 findings**; the committed per-fixture artifact is
**`docs/m1-sweep-results.md`** (deterministic content; the M3 DoD sweep re-runs the test and diffs
it). Validation issues found along the way (409 across the corpus, cholesterol's 300 among them)
are the library's checks reporting on the documents, not app breakage. The UI-side half of the
sweep is the e2e gallery sweep (`e2e/opening.spec.ts`), extended in GM1 with the strict
console-error assertion over every bundled example. No fixture broke: nothing to fix, nothing to
defer (the test's `EXCLUSIONS` map is empty).

#### Deviations from the spec, with reasons

The full ADR-style records are in `docs/DECISIONS.md` (D1–D21); the milestone-level list:

1. **Hash routes are namespaced** (`#/overview`, `#/group/<js>`, `#/object/<kind>/<id>`) instead
   of §7.1's literal `#/species/glucose` — a group and an object selection cannot collide; the
   §7.1 example is honoured in spirit and the deviation is pinned by a unit test (D8, extended by
   D15's `@path` form for the id-less rules).
2. **The parser-error UI is a modal dialog, not an inline banner** — the parser's wording is shown
   verbatim (C1A deviation; the banner remains for supervisor incidents).
3. **Self-authored fixtures** for the Level 1, malformed, qual, broken-values, malicious-notes,
   formula-fallback and inspector-demo cases (D11 + the GM1 addition): `test-inputs/` has no Level
   1 document and no clean licence chain for the edge cases, so those documents were written for
   this repository and labelled as such.
4. **Navigator counts come from a structural walk**, not the typed lists — the typed layer
   resolves no model for an unmodelled level; the F-OVERVIEW AC is honoured at the strongest level
   by the equality test against the typed lengths (D9).
5. **Search is substring + subsequence**, no fuzzy dependency (D10) — §7.1 says "fuzzy"; the
   protocol shape leaves room for real scoring later.
6. **The navigator is a list, not an ARIA tree** — the first tree attempt failed the axe gate;
   `aria-current` carries the selection (D12).
7. **The object route renders the owning group's table** instead of swapping in the overview
   (D16) — required by F-VALIDATE's "selects in the inspector AND scrolls the table"; side effect:
   clicking a row keeps the table visible.
8. **The issues panel is an in-flow labelled drawer**, not an overlay dialog (D17), and renders
   its full visible list without windowing (300 issues is trivial; windowing joins if five-figure
   lists ever open the panel).
9. **The table's issues column is always on**, and badges count issues on the row's element OR
   inside it (D18) — C1B had presented the column as checked AND disabled while the default
   column sets never included it.
10. **The label-mode setting landed with C3**, ahead of the C9 settings view (D19); C9 folds it in.
11. **The operator-exhaustiveness mechanism needs no library change** — it reads the A1 wrapper's
    existing `mathOperatorNames()`/`mathConstantNames()` exports plus a source parse of
    `operator.rs` (D20); the alternative (the manifest carrying the closed sets) is recorded as
    API-FINDINGS C3-3 for C5/C6 to decide on.
12. **A `cn` with `<sep/>` is not representable** and the table's rate-law/`mathXml` columns stay
    source text until C5 (D21) — typesetting a formula the tree reads back as `12` would render
    wrong math; a per-row `read.math` fan-out per table page is not acceptable.
13. **The 60 fps criterion was made precise** (D14: rAF inter-frame gaps, median/p95/worst
    thresholds) because "scrolls at 60 fps" is not measurable as written; measured numbers and
    the justification are recorded, no retries, no loosened assertions.
14. **Styling is CSS Modules and the RPC is a hand-written discriminated union + zod** — both
    choices §4.2/§4.1 explicitly permit; reasons in D1/D2.
15. **The blank document has no `<model>`** (`SbmlDocument.createBlank()` as the library builds
    it); F-EDIT's "blank L3V2 with a model and a compartment" is library-side (B3/C4 territory);
    the overview shows an honest em dash (C0 note).
16. **The spec preamble's stale "first step" blockquote is kept verbatim** in `docs/SPEC.md`
    (diff-identity condition of C0); the spec never lived in the library checkout (G0 staged it),
    so there was nothing to delete there. Not a §14 spec change.
17. **The implementer performed the Integrator step** for the library tasks (the orchestrator is
    read-only in this harness): each task branch was merged into `integration/workbench` by the
    implementing agent, with the merge recorded in the task log; `main` was never touched and
    nothing was pushed (A1/A2 deviation notes).
18. **The M1 screenshot set includes one self-authored fixture** (`inspector_notes_math_selfauthored.xml`,
    GM1): the AC asks for an inspector shot of "an object with a formula + notes"; no bundled
    example and no `test-inputs/` fixture has an object with both (the only candidate — the qual
    `transition` of `apoptosis_stable.sbml` — has no recorded redistribution chain, D4, so it is
    not used for committed screenshots). The fixture is minimal, valid (0 issues) and labelled.

#### Open API findings

The full log is **`docs/API-FINDINGS.md`** — 33 entries: 17 seeded from A1/A2 and the spec's own
known gaps, plus C0-1…3, C1-1…4, C1B-1…3, C2-1…3, C3-1…3. The ones the M3 plan already carries:

- **B2** (planned) addresses finding 17 (no identifier-reference listing / rename), finding C1-4
  (rules carry no `id`) and feeds C6's "used by" + rename refactoring.
- **B3** (planned) addresses finding 6 / C2-2 (`RuleDescriptor` has no package; the library's own
  `not-validated` lint derives the package `not`), and investigates the remaining helpers.
- **A4** (planned) upgrades the manifest's `SId` attributes to `SIdRef` + `refTargets` (the A2
  convention) — C6's reference pickers wait for it.
- **C5** will need a faithful `cn` payload reading (C3-2) and possibly the closed operator sets in
  the manifest (C3-3).
- The medium-priority candidates for a later A-task or the maintainer: C1B-1 (typed dispatch
  answers the most specific class; core attributes need `upcast()`), C1-2 (a `declared_namespaces()`
  accessor), C1-1 (a public parse-failure byte offset), seeded 2/3 (`SId::try_get` reads malformed
  as absent; `XmlList` has no checked set).
- Out of scope, recorded for the maintainer: finding 15 / C2-3 (no source line/column — needs
  `biodivine-lib-xml-dom` changes in another repository) and C0-1 (the §4.4 path example should be
  corrected in the next spec revision or the binding's doc comment).

No sweep failure produced a new API finding: the sweep found no breakage to attribute.

#### Screenshots (milestone evidence)

`docs/screenshots/`, captured by `scripts/take-screenshots.mjs` (reproducible; serves `web/dist`
with `vite preview` and the pinned Chromium):

| Shot            | Light                     | Dark                     | Shows                                                                                                                                                                                                                                                                           |
| --------------- | ------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Overview        | `overview-light.png`      | `overview-dark.png`      | the F-OVERVIEW dashboard of the cholesterol model (300-issue badges, package/coverage state)                                                                                                                                                                                    |
| Component table | `table-light.png`         | `table-dark.png`         | the F-TABLES reactions table of cholesterol (equation + rate-law columns, issue badges)                                                                                                                                                                                         |
| Inspector       | `inspector-light.png`     | `inspector-dark.png`     | the F-INSPECT form of reaction `r1` of the self-authored fixture — an object with a formula AND notes (deviation 18)                                                                                                                                                            |
| Issues panel    | `issues-light.png`        | `issues-dark.png`        | the F-VALIDATE drawer over cholesterol (300 issues, severity summary in the status bar)                                                                                                                                                                                         |
| Network state   | `network-state-light.png` | `network-state-dark.png` | **the honest pre-C7 state**: the main area where the network view (task C7, P1) would live, on Mukandavire2020 — the model that declares the layout package and would drive "Use model layout". No placeholder view was built for this shot; the overview IS the current state. |

Extras kept from C1A: `welcome-light.png` (the landing state), `navigator-search-dark.png` (the
search UI). C9's milestone report refreshes the whole set.

#### Gate status at the milestone

The last full `scripts/verify.sh` run before this report is the C3 run recorded above (180 unit
tests, 39 e2e tests, budgets, 0 failed / 0 skipped). The GM1 run — after the sweep test, the
e2e console assertion, the screenshots and this report — is recorded under "Latest gate results"
below, with its log path.

#### Pause for human review (SPEC §9.4)

**M1 is complete. The run is PAUSED for human review before starting M2** (recorded
2026-12-15). Per SPEC §9.4 the next milestone does not start until the human has reviewed the
milestone, unless the human has said to continue. Deliverable summary for the review:

- **Built:** the read-only viewer — open (4 paths + gallery), overview, navigator + search,
  virtualised component tables, read-only inspector, validation panel with badges/navigation/
  export, formula display — on the A1/A2 WASM bindings in the library's `integration/workbench`
  (tip `282f557`, untouched by the workbench tasks) and the workbench app on `main` (no remote,
  nothing pushed).
- **Evidence:** `scripts/verify.sh` green (latest run recorded below); the open-everything sweep
  (70/70 fixtures, `docs/m1-sweep-results.md`); the count-parity chain; the 5 000-species and
  10 MB performance measurements; the axe gate; the screenshots above.
- **Open items handed forward:** the 33 API findings (B2/B3/A4/C5 carry most of the medium ones);
  the pre-existing py-sys `public_surface.py --check` toolchain failure on rustdoc 1.100 in the
  library (not this run's; recorded in the TASK-LOG A1/A2 blocks); the M3 DoD sweep will diff
  `docs/m1-sweep-results.md`.
- **Next (not started):** M2 — B1 (`math::infix`), A3 (the infix bridge), C4 (editing), C5
  (formula editing), per the task table above.
