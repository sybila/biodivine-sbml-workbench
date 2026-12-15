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
| 4 | **C1** opening, overview, navigator, tables, inspector (read-only) | workbench | **done** | parts GC1A + GC1B done; advisor conditions in the run-level task log | C1A: shell, F-OPEN open paths, navigator, overview, hash routing. C1B: virtualised F-TABLES (one request per page, worker-side filter/sort, equation + rate-law columns, column picker), read-only F-INSPECT (manifest-driven form, malformed-value resilience, sanitised notes, RDF annotations, SBO labels, issues-on-element, raw XML), the 5 000-species scroll budget, the inspector sweep |
| 5 | **C2** validation panel, badges, issue navigation | workbench | **done** | advisor conditions in the run-level task log | F-VALIDATE as built: debounced auto-validation (400 ms) with revision-tagged, stale-discarded results; the issues drawer (grouping + filters on all three axes, kind marking, notValidated explanations, unmodelled explanations, CSV/JSON export of the visible list); status bar with the severity summary; navigator + table issue badges; F8/Esc navigation; object routes resolve to the owning group's table scrolled to the row (D16); raw-XML gutter markers with the documented §6.4 limitation; count-parity test (recorded + live) |
| 6 | **C3** math display from the `MathNode` tree | workbench | **done** | advisor conditions in the run-level task log | F-MATH display half as built: `read.math` (the worker walks the A1 `MathNode` wrapper to a JSON tree, read-convert-drop, with the representability verdict — `semantics`/out-of-subset/`cn`-with-`sep` fall back to the stored XML with an explanation); the TS renderer (DOM-built presentation MathML — injection-free: fractions, superscripts, roots, `piecewise` cases, upright function names, ci-operator function calls, distinct csymbols `t`/`N_A`, `cn` with units in L3 style, the six constants, presentation precedence parentheses); the operator-exhaustiveness gate (checked-in `Record` tables + the wasm layer's name lists + a source parse of the library's `operator.rs`, demonstrated failing against a synthetic variant); the inspector's maths fields wired (typeset/raw views, the C5 infix placeholder, the label-mode toggle, D19); failure isolation pinned on a self-authored fixture |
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

### C1B — `scripts/verify.sh` run (2026-12-14/15, this machine; full log `/sandbox/verify-c1b.log`)

| Gate | Result |
| --- | --- |
| 1. `cargo fmt -- --check` + `cargo clippy --target wasm32-unknown-unknown -D warnings` (`wasm/`) | **pass** (the Rust crate is untouched by C1B) |
| 2. `scripts/build-wasm.sh` (wasm-pack, `--target web --release`) | **pass** (`web/src/wasm-pkg` produced) |
| 3. `npm run lint` / `npm run typecheck` (app + worker) / `npm run format:check` | **pass** (the first run flagged two unformatted test/spec files; prettier fixed them and the gates were re-run clean) |
| 3b. honest UI copy audit | **pass** |
| 4. `npm test` (Vitest) | **pass — 97 tests** (protocol schemas incl. the C1B additions, structural paths, navigator helpers incl. the D15 `@path` route, outline counts, element data reads against the built wasm module, the group query, the equation formatter, the DOMPurify sanitising, the annotation/SBO helpers) |
| 5. `npm run build` + `scripts/check-budgets.mjs` | **pass** — JS **208.2 KB gz** of all emitted `.js` (entry 139.4, worker 68.8), budget 400 KB; wasm **714.3 KB gz**, budget 900 KB |
| 6. `npx playwright test` against `vite preview` | **pass — 24 tests** (the C1A suite green, plus: the tables' one-request-per-page/filter/sort/equation/package-visibility/malformed-cell suite, the 5 000-species scroll budget, the inspector sweep over two fixtures, the malicious-notes neutralisation, and the axe gate extended to the table and inspector states) |
| summary | **failed: 0, skipped: 0** (the re-run after the formatting fix; the first run's only failure was gate 3's format check) |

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

| Gate | Result |
| --- | --- |
| 1. `cargo fmt -- --check` + `cargo clippy --target wasm32-unknown-unknown -D warnings` (`wasm/`) | **pass** (zero warnings; the Rust crate is untouched by C1A) |
| 2. `scripts/build-wasm.sh` | **pass** (`web/src/wasm-pkg` produced; incremental) |
| 3. `npm run lint` / `npm run typecheck` (app + worker programs) / `npm run format:check` | **pass** |
| 3b. `scripts/check-honest-copy.mjs` (new; spec §10.3 audit) | **pass** — no "is valid" claim in 33 UI-copy files |
| 4. `npm test` (Vitest) | **pass — 39 tests** (protocol schemas, structural paths, navigator helpers, and the library-derived outline counts) |
| 5. `npm run build` + `scripts/check-budgets.mjs` | **pass** — JS **172.1 KB gz** of all emitted `.js` (entry 106.3 KB, worker 65.8 KB), budget 400 KB; wasm **714.3 KB gz**, budget 900 KB |
| 6. `npx playwright test` against `vite preview` | **pass — 13 tests** (smoke ×3, opening paths ×6, hash navigation ×2, the 10 MB open ×1, axe-core ×1) |
| summary | **failed: 0, skipped: 0** |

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

| Gate | Result |
| --- | --- |
| 1. `cargo fmt -- --check` + `cargo clippy --target wasm32-unknown-unknown -D warnings` (`wasm/`) | **pass** (the Rust crate is untouched by C2) |
| 2. `scripts/build-wasm.sh` (wasm-pack 0.15.1, `--target web --release`) | **pass** (`web/src/wasm-pkg` produced) |
| 3. `npm run lint` / `npm run typecheck` (app + worker) / `npm run format:check` | **pass** |
| 3b. honest UI copy audit | **pass** (one self-inflicted failure: a StatusBar doc comment quoting the prohibition as `never "the model is valid"` — the audit's negation allowance requires "never say"; reworded, then green) |
| 4. `npm test` (Vitest) | **pass — 143 tests / 13 files** (the C1B 97 + 46 new: the panel's pure helpers, the gutter-marker scanner incl. real serialisations, the store's validation lifecycle under a mocked supervisor, and the count-parity test) |
| 5. `npm run build` + `scripts/check-budgets.mjs` | **pass** — JS **214.4 KB gz** (entry 145.6, worker 68.8), budget 400 KB; wasm **714.3 KB gz**, budget 900 KB |
| 6. `npx playwright test` against `vite preview` | **pass — 33 tests** (the C1B suite + the 8-test C2 issues suite + the axe gate extended to the open drawer and the gutter-marker state) |
| summary | **failed: 0, skipped: 0** |

### C3 — `scripts/verify.sh` run (2026-12-15, this machine; full log `/sandbox/verify-c3.log`)

| Gate | Result |
| --- | --- |
| 1. `cargo fmt -- --check` + `cargo clippy --target wasm32-unknown-unknown -D warnings` (`wasm/`) | **pass** (the Rust crate is untouched by C3; the library checkout stays on `integration/workbench` @ `282f557`, `git status` clean) |
| 2. `scripts/build-wasm.sh` (wasm-pack, `--target web --release`) | **pass** (`web/src/wasm-pkg` produced) |
| 3. `npm run lint` / `npm run typecheck` (app + worker) / `npm run format:check` | **pass** |
| 3b. honest UI copy audit | **pass** |
| 4. `npm test` (Vitest) | **pass — 180 tests / 16 files** (the C2 143 + 37 new: 23 renderer tests incl. the 52-operator sweep and the injection-safety suite, 7 operator-coverage tests, 7 `read.math` worker-path tests) |
| 5. `npm run build` + `scripts/check-budgets.mjs` | **pass** — JS **218.5 KB gz** (entry 149.0, worker 69.6), budget 400 KB; wasm **714.3 KB gz**, budget 900 KB |
| 6. `npx playwright test` against `vite preview` | **pass — 39 tests** (the C2 33 + the 6-test C3 formula suite) |
| summary | **failed: 0, skipped: 0** |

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

*(M1 report at the end of task C3, M2 at C5, M3 at C9, per SPEC §9.4)*