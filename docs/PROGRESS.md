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
| 7   | **B1** `math::infix` printer and parser                                                          | lib        | `feat/math-infix` (kept; tip `1811787`) → merged `integration/workbench` as `7b50834` (`--no-ff`)                                       | **done**                   | advisor-accepted — goal GB1 closed _done_; conditions recorded in the TASK-LOG GB1 block                                              | The libSBML-L3 formula subset: printer + parser (48 public items), UTF-8 byte-span errors, the pinned census **235/226/9** (226 lossless of 235; 9 flagged — arrays 2, distrib 5, multi 2), the ~70-pair precedence table, the property test, the grammar module page and decisions D20; `make verify` green (skips: libpython3.11, `SPEC=` checkout, `./syntactic` — all pre-existing); the pre-existing rustdoc 1.99→1.100 py-sys drift absorbed by the regeneration; all 48 items classified NOT BOUND in py-sys (WASM owns the text surface). Library-side friction: API-FINDINGS B1-1…B1-3                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 8   | **A3** infix bridge in the sys crate                                                             | lib        | `feat/wasm-sys-a3` (kept; tip `c34d022`) → merged `integration/workbench` as `7aad549` (`--no-ff`)                                      | **done**                   | advisor-accepted — goal GA3 closed _done_; conditions recorded in the TASK-LOG GA3 block                                             | `MathNode.toInfix()` (text + lossless verdict + marker + offender subtrees with raw XML) and the STATIC `MathNode.parseInfix(doc, text)` throwing `SbmlValueError` with `errors: [{start, end, message}]` in **UTF-16 code-unit offsets** (the byte→UTF-16 conversion at the boundary); `MathNode.cnUnits()` resolves C3-1 at the node; the bridge calls `math::infix` directly (B1-2's faithful path); the wasm census test pins 235/226/9 through the bridge; `make verify` green post-merge (34 wasm tests)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 9   | **C4** attribute editing, create, delete, duplicate, undo/redo, new model, save                  | workbench  | `feat/c4a-editing` (kept; tip `35aa659`) → merged `24f6961`; `feat/c4b-save` (kept; tip `d130937`) → merged `008ec10` (`--no-ff` each) | **done** (part 1 + part 2) | advisor-accepted — goals GC4A and GC4B (see the TASK-LOG GC4A/GC4B blocks for the gate records)                                       | Part 1: the edit family (`setAttribute`/`clearAttribute`/`create`/`remove`/`duplicate`/`move`) + the snapshot history (§4.6, D24) + the inspector's editable form (D23) + create/delete/duplicate dialogs + new model + dirty marker/beforeunload + the F-OPEN read-only gate (D25) + the read-only `window.sbmlWorkbench` handle (D26). Part 2 (GC4B): **F-SAVE** — save as `.xml` with the original filename (or `model.xml`), the once-per-session formatting notice (sessionStorage, D27), the File System Access write path + the download fallback (call-time feature detection), the round-trip guarantee (byte-identical re-serialisation, two fixtures), and the single Export menu (validation report CSV/JSON wired from C2, current-table CSV with filter/sort + the 10 000-row cap and honest truncation D28, graph SVG/PNG disabled naming C7). Saving is not a transaction (no history/revision/validation; dirty clears). **Deferred (recorded):** dangling-reference listing on delete → C6/B2; infix kinetic law → C5; reference pickers → C6; rename-with-preview → C6/B2; reorder UI → C10; package-object creation + namespaced-attribute editing → C8/B3; notes editing → C8/C9 (P1); graph SVG/PNG export → C7 |
| 10  | **C5** formula editing                                                                           | workbench  | `feat/c5-formula-editing` (kept; tip `8fc52a8`) → merged `75b2d7f` (`--no-ff`)                                                                      | **done**                   | advisor-accepted — goal GC5 closed _done_; the gate record and the design decisions are in the TASK-LOG GC5 block and decisions D29/D30 | F-MATH editing half as built: the CodeMirror 6 infix editor (`math/FormulaEditor.tsx`) with debounced parse-on-keystroke (`edit.checkMath`, stateless — errors are data, spans in UTF-16 offsets underlined at their exact positions), `read.mathScope` autocomplete (the object index + the kinetic law's own local parameters; data-driven), the live typeset preview, and Apply = EXACTLY ONE transaction (`edit.setMath`, field-aware op in `wasm/src/edit.rs` — `math`/`kineticLaw.math`/`trigger.math`, the kinetic-law container created when missing); the non-lossless refusal (raw-XML mode with the A3 explanation); the A3 verdict rides `read.math`; the reaction-without-a-law editor completes the deferred C4A create AC (species + reaction + kinetic law from infix → zero issues, e2e). The exhaustive sweep (`tests/formulaSweep.test.ts`) applies all 226 lossless formulas of the pinned 235/226/9 census (67 `test-inputs/` fixtures) through `DocumentSession.setMath` and re-reads them structurally equal. CSP `style-src` widened for CodeMirror's runtime styles (D29).                                                                                                                                   |
| 11  | **B2** identifier reference table, `references_to`, `rename_sid`                                 | lib        | `feat/sid-references` (kept; tip `d5493f8`) → merged `integration/workbench` as `ef15a23` (`--no-ff`)                                   | **done** | advisor-accepted — goal GB2 closed _done_; the record is the TASK-LOG GB2 block (the library task did not touch this repo)             | The library's reference table (103 rows at the time; A4 moved it to 104), `references_to`/`references_to_metaid`, `rename_sid`/`rename_metaid` (atomic, refusal enum `RenameError`), the comp-scope walk (model + comp model-definitions). Consumed by A4's bridge and this task's C6 work. |
| 12  | **A4** references bridge + `refTargets` in the manifest                                          | lib        | `feat/wasm-sys-a4` (kept; tip `5afc239`) → merged `integration/workbench` as `3ffabf2` (`--no-ff`)                                      | **done** | advisor-accepted — goal GA4 closed _done_; the record is the TASK-LOG GA4 block                                                     | `SbmlDocument.referencesTo`/`referencesToMetaid`/`renameSid`/`renameMetaid` answering PLAIN site objects; the refusal marker `{kind: invalidNewId|alreadyTaken|unknown, value, message}`; the manifest's run-time `refTargets`/`refKind`/`refTargetPackage` schema (wildcard = absence). The contract C6 consumes is the TASK-LOG GA4 "C6 contract notes" block.                                            |
| 13  | **B3** helpers (investigate, then implement or record)                                           | lib        | `feat/wasm-sys-helpers` (kept; tip `ee05a2f`) → merged `integration/workbench` as `72b15a7` (`--no-ff`)                                 | **done** | advisor-accepted — goal GB3 closed _done_; the record is the TASK-LOG GB3 block                                                     | The four §6.3 candidates investigated: `RuleDescriptor.package` implemented (the coverage box's per-package buckets; lint = `"lint"`), the other three recorded as already-covered / out-of-scope / none-needed (API-FINDINGS B3-1…B3-4).                                       |
| 14  | **C6** "used by", rename refactoring, safe delete, reference pickers                             | workbench  | `feat/c6-references` (kept; tip `36c585f`) → merged `9d2962e` (`--no-ff`) | **done** | pending advisor verification — goal GC6; the gate record is the TASK-LOG GC6 block                                                  | F-EDIT/F-INSPECT P1 reference half as built: `read.references` + `edit.renameSid` (ONE transaction on a probe document — D31) on the A4 bridge; the inspector's "Used by" (every site clickable to its owner, MathML `<ci>` sites included); the rename dialog (preview = sites + declaration, the preview-vs-outcome equality pinned at 40+1=41 on cholesterol `species_7`; the three refusal states from the MARKER, never the message); the safe delete (the confirmation lists the dangling references); the manifest-derived reference pickers (D32 — the derivation test walks every SIdRef attribute of the real manifest); the C4-4 path-parser extension (with the empirical correction: `path()` emits LOCAL names — API-FINDINGS C4-4/C6-1) and the B2-4 object-index gap (comp model definitions indexed with a scope marker — D33). Two self-authored fixtures (comp chain, qual transition), both validating 0 issues. Library untouched at `72b15a7`.                                                            |
| 15  | **C7** network view, layout drawing                                                              | workbench  | `feat/c7-network` (kept; tip `670789d`) → merged `3d6063a` (`--no-ff`)                                                          | **done**                   | pending advisor verification — goal GC7; the gate record is the TASK-LOG GC7 block                                                  | F-NET (P1) + the F-PKG layout item as built: the reaction network (`#/network` — Cytoscape.js + fcose behind a React.lazy boundary, D30/D34: species/reaction nodes, compartment compounds, modifier edges dashed, issue overlay, search highlight, hide-species + editable currency-metabolite filters (persisted list, D36), "Use model layout" from the stored glyph positions (pure, exact-match-tested mapping — D37), two-way selection sync, SVG/PNG exports — the app's own serializer + rasterisation, D38 — wiring C4 part 2's Export-menu entries); the layout drawing (`#/layout` — faithful plain-SVG rendering of the stored glyphs and curves, D37); the `read.layout` protocol read (structural walk, D36). The graph counting convention is documented in ARCHITECTURE §4h and pinned by a sweep test that derives the expected counts from `read.list` (no hardcoded numbers). Also fixes the C1B `speciesRefsOf` bug (modifier references were silently dropped — the F-TABLES `[E]` column never fired). Budget gate re-accounted per SPEC §10.3 (D34): initial **351.4 KB gz** of 400, lazy **184.0 KB gz** reported, all-JS **535.3 KB gz** reported; wasm unchanged at **772.9 KB gz** of 900. Library untouched at `72b15a7`. |
| 16  | **C8** package views                                                                             | workbench  | `feat/c8a-package-views` (kept; tip `e5ba778`) → merged `45fb44b` (`--no-ff`); `feat/c8b-comp-enable` (kept; tip `83601f4`) → merged `bd56c39` (`--no-ff`); `feat/c8b-addendum` (kept; tip `b7eb580`) → merged `9cf3065` (`--no-ff`)     | **done** (parts 1 + 2)     | pending advisor verification — goal GC8A; the gate record is the TASK-LOG GC8A block                                                 | Part 1 (GC8A): the qual/fbc/groups dedicated views (F-PKG) — `#/package/qual` (the regulatory graph as plain SVG, D39/D37 precedent; the species table with initial/maximum levels; the transition table with each functionTerm rendered through the C3 pipeline), `#/package/fbc` (flux bounds RESOLVED to the bound parameters' values worker-side; the active objective with coefficients; gene products; the gene-product associations as readable boolean expressions — the pure `geneAssociations` parser/printer, the one parenthesis rule, raw-XML fallback for out-of-grammar forms; the species charge/formula columns join the component species table's defaults when fbc is declared), `#/package/groups` (one card per group, members resolved worker-side against the object index — the sid form, the @path form for id-less rules, unclickable list containers; the membership-badge column joins every table when groups is declared, and the CSV export reads the same walk). Visibility: the navigator offers a view ONLY for a declared package (the declaration scan — API-FINDINGS C1-2); the route stays total and answers an undeclared package with the honest not-declared state (D40). The three new reads (`read.qual`/`read.fbc`/`read.groups`) are structural walks (D39, extending D36); every value crosses as the STORED text (the malformed-fixture resilience is structural). Part 2 (GC8B): the comp dedicated view (`#/package/comp` — the definition tree with ports, the external definitions, the submodels, the replacement sites with the references resolved structurally and linked through the D15 @path/sid forms, the "not flattened" note; D41), the render/spatial raw-XML sections (`#/untyped/<name>` — the library's unmodelled-package explanation + the library's own lint + every element in the package's namespace as raw XML; D43), `edit.enablePackage` (the GB3 sequence, corrected by the three-way required policy derived from the library's value rules — groups-20103/req-10103 demand "false"; API-FINDINGS C8B-1; D42) + the overview's "Enable package…" dialog, namespaced-attribute editing (the edit.rs C8 promise: `ns` on setAttribute/clearAttribute) and package-object creation (D44), and the verified generic package tables for distrib/arrays/dyn/req/multi (the C8-1 sweep discipline; multi's ci-attribute formulas answer the not-lossless verdict). REMAINING (P2, C10): the multi dedicated view (species types/features/binding sites); the layout drawing already lives at `#/layout` (C7). |
| 17  | **C9** showcase features, persistence, settings, polish                                          | workbench  | `feat/c9a-persistence-settings` (kept; tip `4606a86`) → merged into `main` as `d7fa11f`; `feat/c9b-showcase` (kept) → merged into `main` (`--no-ff`; the merge hash is recorded in the follow-up commit on `main`)                                                          | **done** (part 1 + part 2) | part 1: advisor-accepted (GC9A). Part 2: pending advisor verification — goal GC9B; the gate records are the TASK-LOG GC9B block and the C9 part 2 section above | Part 1 (GC9A) — persistence, settings, accessibility and performance polish: **F-PERSIST** (the autosave record = the last good serialisation, debounced 2 s, IndexedDB; the restore prompt on start; the recent-files list — 10 entries, name/size/date/snapshot, clearable, over-cap snapshots recorded without their text and the honest reason, D45; "clear all local data" wipes both stores + every `sbml-workbench:` key, D46); **F-SETTINGS** (the settings dialog: theme persisted + system-follows-`prefers-color-scheme`, label mode, validation on/off — OFF never hides the Validate button, debounce clamped [100, 2000] ms, currency-metabolite list, clear local data; all live + persisted, D48); **F-EDIT "Edit notes (P1)"** — the last protocol stub (`edit.setNotes`, the protocol is now TOTAL) + the inspector's textarea-with-sanitised-live-preview editor (the spec's lighter allowed shape, D45) + the byte-stable round trip; **polish** — the keyboard-only navigation e2e (all panes + dialogs + focus management), the responsive single-column e2e (< 900 px), axe over the C9 surfaces in light AND dark (zero serious), the TTI/fixture-timing budgets wired as gate 5b (`scripts/check-perf-budgets.mjs`, methodology D47); the screenshot set refreshed (22 shots, the settings dialog + the restore prompt added). Budgets: initial JS **362.8 KB gz** of 400 (entry 285.2 + worker 77.7), wasm **776.7 KB gz** of 900, TTI median **84 ms** of 2500, cholesterol open+validate median **492 ms** of 1000. Part 2 (GC9B) — the library showcase and the P1 opening extras: **F-SHOWCASE** — the "About this library" page (`#/about`, a lazy chunk: the version compiled into the app FROM THE BUILD (wasm/build.rs reads Cargo.lock → `libraryVersion()` → `read.libraryInfo`; the tests compare against cargo's metadata), the rule-table coverage numbers at RUNTIME, docs.rs (rel noopener noreferrer) and the real Rust/JS usage snippets; the API peek — the inspector's `</>` toggle generating Rust + JS snippets from the manifest and the object's structural path (golden strings cross-checked against the built `.d.ts` AND the library's sources; subtype attributes get the Rust downcast + an honest JS note, API-FINDINGS C9B-1); the repair walkthrough — the self-authored "Fix a broken model" example (three planted rules 20517/20618/10215, verified: repairing all three leaves the report EMPTY) with a rule-id-driven side panel (a fourth grid column / tab) whose completion criterion is the planted rule ids resolved; the e2e follows the panel through the real editors to the clean end state. **F-OPEN P1** — Open from URL (CORS fetch, the clear blocked message, no proxy) and Open from BioModels (implemented because the API's `Access-Control-Allow-Origin: *` was VERIFIED against the live service first — D50's curl evidence + the manual Chromium run on BIOMD0000000010); the CSP `connect-src` widening recorded (D49) and the privacy audit (`e2e/privacy.spec.ts`) gates the same-origin-only rule. Budgets: initial JS **370.2 KB gz** of 400, wasm **776.8 KB gz** of 900, TTI median **84 ms**, fixture open+validate median **506 ms**. NOT built here (P2, C10): the `window.sbmlWorkbench` console-handle expansion (the read-only serialize/historyState handle already exists, D26). |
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
  `feat/math-infix` (B1) and `feat/wasm-sys-a3` (A3), each merged `--no-ff` into
  `integration/workbench` — chain tip `7aad549` as of M2 (A1 `d0bdeeb` → A2 `282f557` → B1
  `7b50834` → A3 `7aad549`). `main` untouched; nothing pushed.

## Latest gate results

### C9 part 2 (GC9B) — `scripts/verify.sh` run (2026-12-16, this machine; full log `/sandbox/verify-c9b.log` on the feature branch's tip — failed: 0, skipped: 0)

| Gate | Result |
| --- | --- |
| 1. `cargo fmt --check` + `cargo clippy --target wasm32-unknown-unknown -- -D warnings` (`wasm/`) | **pass** (the Rust change is the workbench's own `wasm/build.rs` + `src/lib.rs` — the version-from-build constant; the library checkout stays on `integration/workbench` @ `72b15a7`, untouched) |
| 2. `scripts/build-wasm.sh` | **pass** (the `libraryVersion()` export joins the module) |
| 3. `npm run lint` / `npm run typecheck` / `npm run format:check` | **pass** |
| 3b. honest UI copy audit | **pass** (100 UI-copy files) |
| 4. `npm test` (Vitest) | **pass — 400 tests / 45 files** (37 new: `libraryVersion.test.ts` 3 — the reported version equals `wasm/Cargo.lock`'s resolved `biodivine-lib-sbml` version and `cargo metadata`'s, semver-shaped; `aboutCoverage.test.ts` 3 — the per-package counts sum to the rule total, the GB3 buckets (`core`, `lint`, qual/fbc/layout/groups/comp) present, the grouping deterministic; `apiPeek.test.ts` 9 — the golden strings for Species/QualitativeSpecies/Compartment/nested-localParameter/FbcSpecies-downcast, every JS method cross-checked against the built `.d.ts` and every Rust accessor against the library's own sources, the mutation proofs (object/index/attribute change the snippet), the honest partial results; `remoteOpen.test.ts` 14 — the URL/scheme/identifier validation, the name suggestion, the HTTP-status and the clear CORS-blocked and timeout messages, the 20 MB cap, the BioModels URL and 404 wording; `walkthrough.test.ts` 8 — the derivation (null vs clean, step closure by rule id, completion-is-the-planted-ids, other issues listed honestly), the routing (issue element, rule-ancestor truncation, fallback)) |
| 5. `npm run build` + `scripts/check-budgets.mjs` | **pass** — INITIAL JS **370.2 KB gz** of 400 (entry 292.4 + worker 77.8 — the C9 part 2 growth ~7.4 KB: the walkthrough panel/chip, the remote-open dialog + module, the API-peek panel + generator, the store additions, the TopBar items; the About page is a LAZY chunk (3.4 KB) by design); lazy **196.6 KB gz** reported not budgeted (AboutView joins the 7 chunks); wasm **776.8 KB gz** of 900 (+0.1, the version constant) |
| 5b. `scripts/check-perf-budgets.mjs` | **pass** — TTI cold median **84 ms** (84–85) of 2500; cholesterol open+validate median **506 ms** (506) of 1000 |
| 6. `npx playwright test` against `vite preview` | **pass — 133 tests** (21 new: `about.spec.ts` 6 — the top-bar + deep-link routes, the version equals the lockfile's, the coverage buckets sum to the total with `core`+`lint` present, the docs.rs link's rel, the snippets rendered; `apiPeek.spec.ts` 2 — the core and qual golden cases through the real toggle + selector; `remoteOpen.spec.ts` 4 — a model over a LOCAL CORS-allowing HTTP server opens, the CORS-blocked local server shows the clear message (no proxy promised), a refused scheme and a refused BioModels identifier make NO request; `walkthrough.spec.ts` 3 — the panel opens with the three planted rules tracked (5 issues), following it through the real editors (the absent-attribute set control, the malformed-value repair, the infix formula editor) reaches the planted-ids-resolved end state AND the clean report, another document does not carry the walkthrough; `privacy.spec.ts` 2 — the cold load and a full normal session are same-origin-only request by request (not vacuous: the wasm + example fetches are asserted; nothing went to BioModels); the 4 new axe states — About page, API peek, remote-open dialog (both modes), walkthrough panel) |
| summary | **failed: 0, skipped: 0** |

The BioModels live-API verification is a MANUAL run (the suite never touches the internet, spec
section 10.3): the curl CORS evidence and the Chromium run that opened `BIOMD0000000010`
(22 issues, one CORS-allowed request) are recorded in decision D50. The screenshot set refreshed
to 28 shots (the 6 C9 part 2 shots: about-light/dark, api-peek-light, walkthrough-light/dark,
remote-open-light).

### C9 part 1 (GC9A) — `scripts/verify.sh` run (2026-12-16, this machine; full log `/sandbox/verify-c9a.log` on the feature branch's tip — failed: 0, skipped: 0)

| Gate | Result |
| --- | --- |
| 1. `cargo fmt -- --check` + `cargo clippy --target wasm32-unknown-unknown -D warnings` (`wasm/`) | **pass** (the Rust change is the workbench's own `wasm/src/edit.rs` — the `setNotes` op; the library checkout stays on `integration/workbench` @ `72b15a7`, `git status --porcelain` empty before and after) |
| 2. `scripts/build-wasm.sh` (wasm-pack, `--target web --release`) | **pass** |
| 3. `npm run lint` / `npm run typecheck` / `npm run format:check` | **pass** |
| 3b. honest UI copy audit | **pass** (no "is valid" claim in 94 UI-copy files) |
| 4. `npm test` (Vitest) | **pass — 363 tests / 40 files** (the 28 new C9 tests: `localStore.test.ts` 10 — the recent-files cap/dedupe/trim, the over-cap snapshot rule, the autosave write/read/clear, the broken-backend degradation, the clear-all wipe of both stores + every prefixed key and only those; `storePersistence.test.ts` 10 — the 2 s autosave debounce writing the last good serialisation, save-clears-vs-cancel-keeps, the restore offer opening exactly the snapshot, discard-vs-dismiss, the recent-files recording/clearing, validation OFF scheduling nothing while the button still runs, the debounce clamp + persistence, the theme/label-mode persistence, clear-all resetting the in-memory settings; `workerSetNotes.test.ts` 8 — the one-transaction + byte-identical undo, the round-trip byte-stability, the prefixed-source and multi-element cases, the no-new-issues validation, the empty-source clear + the no-op, the malformed refusal writing nothing, the store-verbatim/render-sanitises policy) |
| 5. `npm run build` + `scripts/check-budgets.mjs` | **pass** — INITIAL JS **362.8 KB gz** of 400 (entry 285.2 + worker 77.7 — the D34 accounting; the C9 growth ~4.4 KB of the ~41.6 KB headroom: the settings dialog, the restore prompt, the notes editor, `localStore.ts` and the store additions in the entry, the `setNotes` transaction in the worker chunk); lazy **193.2 KB gz** reported not budgeted (unchanged); all-JS **556.0 KB gz** reported for continuity; wasm **776.7 KB gz** of 900 (the `setNotes` op, +2.1) |
| 5b. `scripts/check-perf-budgets.mjs` (NEW — task C9; methodology D47, ARCHITECTURE §4k) | **pass** — TTI cold: samples 85/84/84/83/84 ms, **median 84 ms** of 2500 (min 83, max 85); cholesterol open+validate UI-observed: samples 489/506/491 ms, **median 491 ms** of 1000 (min 489, max 506 — the 400 ms debounce is inside the window on purpose). Both budgets have >70% headroom on this machine; the figures are hardware-sensitive and recorded here per D47 |
| 6. `npx playwright test` against `vite preview` | **pass — 112 tests** (the 15 new: `notesEditing.spec.ts` 2 — the replace-in-one-transaction + sanitised hostile preview + undo-restore, and the add-path + the malformed refusal; `persistence.spec.ts` 4 — the reload-restore content-identity, the discard, the recent-files cap-at-ten + clear, the clear-all-local-data wipe of both stores + the prefixed keys; `settings.spec.ts` 5 — the theme live+persist+system-follows-preference, the label mode live+persist, validation-off + the request counter + the button, the debounce clamp, the currency list; `keyboardNav.spec.ts` 1 — the full keyboard-only walk; `responsive.spec.ts` 2 — the single column < 900 px and the three panes at desktop; the new axe state for the C9 surfaces in light AND dark) |

### C8 part 2 (GC8B) — `scripts/verify.sh` run (2026-12-15, this machine; full logs `/sandbox/verify-c8b.log` on the feature branch's tip, `/sandbox/verify-c8b-merged.log` on the first merged tip `bd56c39` and `/sandbox/verify-c8b-final.log` on the final merged tip after the test-pin addendum `9cf3065` — all three failed: 0, skipped: 0)

| Gate | Result |
| --- | --- |
| 1. `cargo fmt -- --check` + `cargo clippy --target wasm32-unknown-unknown -D warnings` (`wasm/`) | **pass** (the Rust change is the workbench's own `wasm/src/edit.rs` — the enable-package op + the namespaced-attribute path; the library checkout stays on `integration/workbench` @ `72b15a7`, `git status --porcelain` empty before and after) |
| 2. `scripts/build-wasm.sh` (wasm-pack, `--target web --release`) | **pass** |
| 3. `npm run lint` / `npm run typecheck` / `npm run format:check` | **pass** |
| 3b. honest UI copy audit | **pass** |
| 4. `npm test` (Vitest) | **pass — 335 tests / 37 files** (the 29 new C8 part 2 tests: the namespaced-edit + package-creation pins (the fbc:charge set/clear round trip, the unbound-URI refusal, the qual species created on a blank+enabled document validating clean, the two undos byte-identical); the enable-package suite over ALL TEN packages — the serialised root's `required` value per the three-way policy, the validation report (no declaration/reference issues; the fbc/multi content rules pinned by rule id), the either-value honouring, the rule-locking in BOTH directions, the undo byte-identity, the no-op and the refusal paths; the comp walk suite — the counts derived from the raw text AND `read.list`, the submodel/port/replacement resolution on the three fixtures; the generic-tables suite — multi's speciesTypes count derived three ways, the not-lossless ci verdict, the four packages' declaration/content/inspector surface; the open-everything sweep re-run leaves `docs/m1-sweep-results.md` byte-identical) |
| 5. `npm run build` + `scripts/check-budgets.mjs` | **pass** — INITIAL JS **358.4 KB gz** of 400 (entry 280.8 + worker 77.6 — the D34 accounting; the C8B growth ~3.9 KB of the ~45.6 KB headroom: the enable-package dialog + the navigator/route/store additions in the entry, the two new walks in the worker chunk); lazy **193.2 KB gz** reported not budgeted (NetworkGraphCanvas 177.4 + PackageView 7.6 — CompView joined the chunk — + NetworkView 3.5 + LayoutDrawingView 3.0 + **RawPackageView 1.3**); all-JS **551.6 KB gz** reported for continuity; wasm **774.6 KB gz** of 900 (the enable-package helper) |
| 6. `npx playwright test` against `vite preview` | **pass — 97 tests** (the 11 new: the comp view's definition tree/ports/replacement links/not-flattened note + the target-link click selecting the object + the carrier-link click + the external-definition fixture + the L3V1 chain-reference fixture; the render raw section on Mukandavire2020 (the explanation + the library's lint + the root attributes + the honest empty state); the spatial raw section on the self-authored fixture (the lint + the element raw); the enable-package flow (blank → enable qual → the navigator's qual section appears → undo → gone) + the rule-locked arrays flow (the serialisation oracle pins `arrays:required="true"`, the undo removes it); the generic-tables sweep (multi's speciesTypes table + the dyn event's inspector attributes + the distrib/arrays/dyn/req fixtures) — plus the new axe state for the comp view, the untyped raw section and the enable-package dialog) |

failed: 0, skipped: 0.

### C8 (GC8A) — `scripts/verify.sh` run (2026-12-15, this machine; full logs `/sandbox/verify-c8a.log` on the feature branch's tip and `/sandbox/verify-c8a-merged.log` on the merged tip `45fb44b` — both failed: 0, skipped: 0)

| Gate | Result |
| --- | --- |
| 1. `cargo fmt -- --check` + `cargo clippy --target wasm32-unknown-unknown -D warnings` (`wasm/`) | **pass** (no Rust change in C8; the library checkout stays on `integration/workbench` @ `72b15a7`, `git status --porcelain` empty before and after) |
| 2. `scripts/build-wasm.sh` (wasm-pack, `--target web --release`) | **pass** |
| 3. `npm run lint` / `npm run typecheck` / `npm run format:check` | **pass** |
| 3b. honest UI copy audit | **pass** |
| 4. `npm test` (Vitest) | **pass — 306 tests / 33 files** (the 14 new C8 tests: the association parser/printer beyond the happy path — the spec's `b3916 or (b1723 and b0001)` shape, single genes, nested and/or in every nesting, empty/degenerate/unknown-child/attributeless-ref refusals, and the library fixture's four associations through the worker's own walk; the qual/fbc/groups view data with the counts DERIVED from `read.list` (never hardcoded) over the bundled fixtures AND a sweep over the library's `test-qual/`, `test-fbc/`, `groups/` directories and the four top-level documents; the malformed-fbc fixture's raw-crossing values; the open-everything sweep re-run leaves `docs/m1-sweep-results.md` byte-identical) |
| 5. `npm run build` + `scripts/check-budgets.mjs` | **pass** — INITIAL JS **354.5 KB gz** of 400 (entry 278.4 + worker 76.1 — the D34 accounting; the C8 growth is ~3.1 KB of the ~48 KB headroom: the three walks + the association parser in the worker chunk, the navigator/store/route additions in the entry); lazy **190.2 KB gz** reported not budgeted (NetworkGraphCanvas 177.4 + **PackageView 6.2** — the new lazy chunk — + NetworkView 3.5 + LayoutDrawingView 3.0); all-JS **544.7 KB gz** reported for continuity; wasm **772.9 KB gz** of 900 (unchanged) |
| 6. `npx playwright test` against `vite preview` | **pass — 86 tests** (the 8 new C8 e2e: the qual view's graph (4 nodes, 9 edges under the counting convention, the self-loop, the arrow/bar signs) + the species levels + the 5 math-rendered function terms; the fbc view's resolved bounds + the active objective + the four readable associations; the `strict_model` source fixture rendering with its bounds resolved; the malformed fixture rendering every broken value raw while the well-formed parts keep working; the groups view's member-link navigation + the species-table membership badges; the nested fixture's unclickable list member; the visibility gate on cholesterol (no navigator entries; the typed URL answers the honest not-declared state) — plus the new axe state for the three package views) |

failed: 0, skipped: 0.

### C7 (GC7) — `scripts/verify.sh` run (2026-12-15, this machine; full log `/sandbox/verify-c7.log`)

| Gate | Result |
| --- | --- |
| 1. `cargo fmt -- --check` + `cargo clippy --target wasm32-unknown-unknown -D warnings` (`wasm/`) | **pass** (no Rust change in C7; the library checkout stays on `integration/workbench` @ `72b15a7`, `git status --porcelain` empty before and after) |
| 2. `scripts/build-wasm.sh` (wasm-pack, `--target web --release`) | **pass** |
| 3. `npm run lint` / `npm run typecheck` / `npm run format:check` | **pass** |
| 3b. honest UI copy audit | **pass** |
| 4. `npm test` (Vitest) | **pass — 292 tests / 31 files** (the 20 new C7 tests: the graph convention on crafted input + the sweep deriving the expected counts from `read.list` for every bundled example with reactions, the exact-match model-layout mapping on the library's layout fixture incl. the `__s0` case, the layout-drawing faithfulness rules in jsdom, the SVG export's XML/marker/determinism pins; the open-everything sweep re-run leaves `docs/m1-sweep-results.md` byte-identical) |
| 5. `npm run build` + `scripts/check-budgets.mjs` | **pass** — INITIAL JS **351.4 KB gz** of 400 (entry 277.0 + worker 74.4 — the D34 accounting: every emitted `.js` the manifest does not classify as lazy); lazy **184.0 KB gz** reported not budgeted (NetworkGraphCanvas 177.4 + NetworkView 3.5 + LayoutDrawingView 3.0 — Cytoscape + fcose behind the React.lazy boundary); all-JS **535.3 KB gz** reported for continuity; wasm **772.9 KB gz** of 900 (unchanged) |
| 6. `npx playwright test` against `vite preview` | **pass — 78 tests** (the 10 new C7 e2e: the network view's counts, the currency filter (hide + editable + reset), the two-way selection sync (a real canvas click through the debug handle → inspector; the component-list row → highlight), the SVG/PNG downloads with content assertions (XML markers; PNG magic bytes + plausible size), the Export menu's wired entries, "Use model layout" on the layout fixture (both placement paths, zero console errors), the layout drawing's faithful counts + screenshot, the honest no-layout state — plus the new axe states for the network and layout-drawing views and the updated tableExport menu-state test) |

failed: 0, skipped: 0.

### C6 (GC6) — `scripts/verify.sh` run (2026-12-15, this machine; full log `/sandbox/verify-c6.log`)

| Gate | Result |
| --- | --- |
| 1. `cargo fmt -- --check` + `cargo clippy --target wasm32-unknown-unknown -D warnings` (`wasm/`) | **pass** (no Rust change in C6; the library checkout stays on `integration/workbench` @ `72b15a7`, `git status --porcelain` empty before and after) |
| 2. `scripts/build-wasm.sh` (wasm-pack, `--target web --release`) | **pass** |
| 3. `npm run lint` / `npm run typecheck` / `npm run format:check` | **pass** |
| 3b. honest UI copy audit | **pass** |
| 4. `npm test` (Vitest) | **pass — 272 tests / 27 files** (the 24 new C6 tests: the manifest-driven picker derivation over the real manifest, the worker-level references/rename suite — preview==outcome 40+1=41, the issue-multiset equality on cholesterol's 300, the three refusal markers + atomicity, the comp chain on the self-authored fixture — and the dialog's marker-driven refusal states; the open-everything sweep re-run leaves `docs/m1-sweep-results.md` byte-identical) |
| 5. `npm run build` + `scripts/check-budgets.mjs` | **pass** — JS **274.1 KB gz** initial / **347.5 KB gz** all-JS of 400 KB; wasm **772.9 KB gz** of 900 KB |
| 6. `npx playwright test` against `vite preview` | **pass — 68 tests** (the 8 new C6 e2e: "Used by" 40 sites on cholesterol, the rename cycle — preview 41, ONE transaction, scoped validation at 300, one-step undo, the `alreadyTaken` refusal, the safe delete's 40-row listing, the comp chain's "not rewritten (v1 scope)", the package-object `@path` route + owner link, the picker's options/warning/pick — plus the extended axe states for the rename and safe-delete dialogs) |

failed: 0, skipped: 0.

### GM2 — `scripts/verify.sh` run (2026-12-15, this machine; full log `/sandbox/verify-gm2.log`)

The M2 milestone run, after the M2 report, the six new screenshots (and the refreshed M1 set —
the app's UI evolved under C4/C5, so the re-captured shots show the current app) and the
`take-screenshots.mjs` extension landed. **failed: 0, skipped: 0.**

| Gate                                                                                             | Result                                                                                                                                                                   |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1. `cargo fmt -- --check` + `cargo clippy --target wasm32-unknown-unknown -D warnings` (`wasm/`) | **pass** (no Rust change in GM2; the library checkout stays on `integration/workbench` @ `7aad549`, `git status --porcelain` empty before and after)                      |
| 2. `scripts/build-wasm.sh` (wasm-pack 0.15.1, `--target web --release`)                          | **pass**                                                                                                                                                                 |
| 3. `npm run lint` / `npm run typecheck` / `npm run format:check`                                  | **pass**                                                                                                                                                                 |
| 3b. honest UI copy audit                                                                         | **pass** (62 UI-copy files)                                                                                                                                               |
| 4. `npm test` (Vitest)                                                                           | **pass — 248 tests / 24 files**, including the **open-everything sweep re-run** (`openEverythingSweep.test.ts`: 70 fixtures — 67 test-inputs + 3 bundled examples — **70 pass, 0 wasm traps, 0 findings**; `docs/m1-sweep-results.md` rewritten byte-identically: `git status` shows it unmodified) |
| 5. `npm run build` + `scripts/check-budgets.mjs`                                                 | **pass** — JS **270.5 KB gz** initial chunk / **342.9 KB gz** all-JS of 400 KB; wasm **759.0 KB gz** of 900 KB                                                            |
| 6. `npx playwright test` against `vite preview`                                                  | **pass — 60 tests** (incl. the gallery sweep with its strict console-error assertion)                                                                                    |
| summary                                                                                          | **failed: 0, skipped: 0**                                                                                                                                                 |

Byte-identity guard (the advisor's condition): `git status --porcelain` + `git diff` before the
GM2 commit show **`docs/SPEC.md` and `docs/m1-sweep-results.md` unmodified** — no formatter ever
ran over `docs/` (the prettier scope stays `src tests e2e scripts` from `web/`).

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

---

### M2 — Editor (tasks 7–10: B1, A3, C4, C5) — COMPLETE; review gate WAIVED by the human's standing instruction

**Date:** 2026-12-15. **Status:** all four M2 tasks implemented, tested, reviewed (advisor
acceptance recorded in the run-level task log and cited in the task table above) and merged;
`scripts/verify.sh` green at every task boundary and for the milestone as a whole — the milestone
run (GM2) is recorded under "Latest gate results" above with its log path
(`/sandbox/verify-gm2.log`). The library chain is `integration/workbench` @ `7aad549`
(A1 `d0bdeeb` → A2 `282f557` → B1 `7b50834` → A3 `7aad549`), untouched by the workbench tasks;
the workbench app is on `main` (no remote, nothing pushed).

#### What works (the M2 promise: edit, formulas, undo, save)

- **B1 — `math::infix`, the libSBML Level 3 formula text layer (library).** A printer
  (`infix::print` → text + the lossless verdict, the opaque marker `«unsupported»` at every
  subtree the text cannot carry) and a recursive-descent parser (`infix::parse` → a `MathNode`
  tree, or errors with UTF-8 byte spans; it never panics and refuses nesting past 256). The
  subset is documented as an EBNF grammar on the module page: the full operator ladder (implies <
  and/or/xor < relational < additive < multiplicative < unary < power < postfix `!` < atoms),
  functions, `piecewise`/`lambda`, the six constants, the four csymbols, e-notation and rationals,
  `3 mole`-style units. **The pinned census: 235 formulas across the 67 `test-inputs/` fixtures —
  226 lossless round trips, 9 flagged** (arrays 2 `selector` applies, distrib 5 distribution
  csymbols, multi 2 attribute-carrying `ci` elements), zero silent skips; cholesterol is 107/107.
  A ~70-pair hand-written precedence/associativity table, the error-span table and the
  `parse(print(m)) ≡ m` property test (which joins the `./syntactic` corpus automatically when it
  is present) pin the behaviour. 48 public items, all classified NOT BOUND in py-sys with the
  written reason (the WASM layer owns the text surface). Library-side friction: API-FINDINGS
  B1-1…B1-3.
- **A3 — the infix bridge in `biodivine-lib-sbml-wasm-sys` (library).** `MathNode.toInfix()` →
  `{ text, losslesslyEditable, marker, offenders }` with the offender subtrees carrying their raw
  XML (the raw-XML offer needs no second parse) and `opaque` distinguishing marker-replaced from
  verbatim-but-lossy; the STATIC `MathNode.parseInfix(doc, text)` throws an `SbmlValueError`
  carrying `errors: [{start, end, message}]` in **UTF-16 code-unit offsets** — the byte→UTF-16
  conversion happens at the binding boundary, proven by tests that slice JS strings with the
  exposed offsets (including `α` and an astral character). `MathNode.cnUnits()` resolves the
  C3-1 units gap at the node the editor already holds. The bridge calls `math::infix` directly
  (the faithful path for `sep` positions and units — B1-2), and the wasm census test pins
  235/226/9 through the bridge itself.
- **C4 part 1 — F-EDIT (P0 half) + history (workbench).** The edit family in the worker
  (`setAttribute`, `clearAttribute`, `create`, `remove`, `duplicate`, `move` — one request = one
  transaction = one history entry), implemented as text→text helpers in the workbench's own
  `wasm/` crate (D22, because the binding layer defers every constructor — API-FINDINGS C4-1);
  snapshot-based undo/redo bounded at 100 entries / 64 MB whichever comes first, in one
  configurable place (D24), with the stale-handle path fallback; the inspector's form editable
  with type-appropriate widgets and the malformed-value repair path, committing on blur/Enter/
  toggle — never per keystroke (D23); create dialogs (manifest-driven required attributes,
  unique-id suggestions `s1`, `s2`, …) and delete with a confirmation; duplicate = deep clone
  with fresh ids; **new model** = blank L3V2 WITH model + compartment, validating at 0 issues;
  the dirty marker in the title/tab + the `beforeunload` guard; Ctrl/Cmd+Z / Shift+Z / Ctrl+Y.
  The F-EDIT acceptance cycles are pinned: edit → validate → undo → redo restores byte-identical
  serialisations for four edit kinds (unit), the 20517 README-example repair through the form
  clears the issue (e2e), and the 121-transaction cap test.
- **C4 part 2 — F-SAVE (workbench).** Save as `.xml` with the original filename (or `model.xml`);
  the first-save-per-session formatting notice (sessionStorage, acknowledged-on-confirm so a
  cancel shows it again — D27); the File System Access write path with the download fallback
  (call-time feature detection) and save-back name continuity; the **round-trip guarantee** —
  downloaded file re-opened re-serialises byte-identically, proven e2e on two fixtures (one with
  notes + annotations + MathML); the single Export menu: validation report CSV/JSON (C2's shared
  implementation), current-table CSV (WYSIWYG columns incl. the issues badge, the 10 000-row cap
  with honest truncation — D28), graph SVG/PNG disabled naming C7. Saving is not a transaction:
  no history entry, no revision move, no re-validation; the dirty marker clears.
- **C5 — F-MATH editing (workbench).** The CodeMirror 6 infix editor replaces the raw-MathML view
  for every formula site the library models. Parse-on-keystroke (debounced 250 ms) runs through
  the STATELESS `edit.checkMath` (a probe document — the document never moves on a keystroke,
  D30); parser errors are DATA underlined at their exact UTF-16 spans (the gutter marker and the
  underline decoration are painted in the browser and asserted e2e); autocomplete offers the
  in-scope identifiers (`read.mathScope` = the object index + the kinetic law's OWN local
  parameters, data-driven with a pinned negative case); a live typeset preview rides the C3
  renderer; **Apply commits exactly ONE transaction** (`edit.setMath`, field-aware, creating the
  `<kineticLaw>` container when the reaction has none — which completes the deferred-C4A clause:
  species + reaction + kinetic law from infix text → the whole document reports "no issues found
  by the checks this library implements", pinned e2e). A non-lossless formula's Infix control
  routes to the raw-XML view with the A3 explanation (e2e-pinned on a `<semantics>` rule). The
  exhaustive census sweep (`tests/formulaSweep.test.ts`) applies all 226 lossless formulas of the
  235/226/9 corpus through the REAL editor path (`DocumentSession.setMath`) and re-reads them
  structurally equal under the A3/B1 criterion.

#### The open-everything sweep re-run (the M3 DoD sweep's early evidence)

Re-run as part of the GM2 `scripts/verify.sh` run (gate 4, `openEverythingSweep.test.ts`):
**70 fixtures (67 `test-inputs/` + 3 bundled examples), 70 pass, 0 wasm traps, 0 findings**;
cholesterol's 300-issue parity holds. The artifact `docs/m1-sweep-results.md` was rewritten
byte-identically (the run's `git status` shows it unmodified — the recorded evidence that the
sweep is deterministic across the M2 code drop). The UI-side half (the e2e gallery sweep with the
strict console-error assertion) is green inside the same run.

#### Deviations from the spec, with reasons

The full ADR-style records are in `docs/DECISIONS.md` (D22–D30 for M2; the library-side D20 is
the library's own `decisions.md`); the milestone-level list:

1. **B1's subset spellings** — `rational(a, b)`, `quotient(a, b)`, `rem(a, b)`, `otherwise(v)`
   inside `piecewise` and the single-word units reading are the corners least certain against
   libSBML; they are flagged as such on the module page. The §13 Q4 "strict subset" claim is a
   DESIGN property verified against libSBML's *documented* L3 syntax, not machine-checked (no
   libSBML on this machine); the module page states what a reference run would need.
2. **A3 converts byte spans to UTF-16 code-unit offsets at the binding boundary.** The library
   parser reports UTF-8 byte spans; the JS/CodeMirror consumer needs UTF-16, so the bridge
   converts (widened to whole characters). Documented in the crate's BINDINGS.md and proven by
   non-ASCII tests.
3. **All 48 infix items stay NOT BOUND in py-sys** — one ownership decision per family: the WASM
   layer owns the text surface via the hand-written bridge (the py-sys rule's reason says so).
   The py-sys generated wrappers are byte-identical after regeneration.
4. **B1's contract regeneration absorbed the pre-existing rustdoc 1.99→1.100 py-sys drift**
   (6735 → 6787 items = +4 toolchain drift +48 this change; bound count unchanged at 3349). The
   drift predated the branch (the A1/A2 blocks record the failing gate); regeneration was
   required anyway, and the commit keeps the two kinds of change apart.
5. **The C4 edit helpers are text→text functions in the workbench's own `wasm/` crate** (D22,
   option b) — the sys crate defers every constructor (API-FINDINGS C4-1), and plumbing a
   cross-crate document handle is exactly that deferred work. The worker re-parses the answer, so
   one boundary serves transactions, history and undo alike.
6. **C4 deferrals, each recorded with its owner:** dangling-reference listing on delete → C6/B2
   (the dialog copy says so); reference pickers for `SIdRef` → C6/A4; rename-with-preview →
   C6/B2; reorder UI → C10 (the worker `move` is implemented and unit-tested); package-object
   creation + namespaced-attribute editing → C8/B3 (the helpers refuse with an honest message);
   notes editing → C8/C9; graph SVG/PNG export → C7.
7. **"New model" is a workbench helper** (blank L3V2 with model + compartment) — the library's
   `SbmlDocument.createBlank()` yields no `<model>` (the M1 report's deviation 15); B3 may make
   this a library helper later (its investigation list already carries the pattern).
8. **True save-back needs `showOpenFilePicker`** — recorded as a follow-up in D27, not implemented
   (an `<input type=file>` yields a `File`, not a handle); the FS-Access path writes to the
   remembered/picked location and keeps name continuity for subsequent saves.
9. **The CSV newline-escaping case is unit-tested with synthetic rows** — a newline cannot appear
   in an XML attribute value (the parser normalises it to a space), so the e2e exercises
   commas/quotes on a self-authored fixture and the unit test covers the RFC 4180 newline path.
10. **The CSP `style-src` carries `'unsafe-inline'`** for CodeMirror's runtime style modules
    (D29) — style-only widening; `script-src` stays strict (`'self' 'wasm-unsafe-eval'`). Without
    it the editor renders unstyled AND the strict console assertion fails; hardening it back
    needs a build-time CSS extraction plan.
11. **CodeMirror 6 is bundled statically** (initial chunk 270.5 KB gz of the 400 KB budget —
    D30); the `React.lazy` fallback boundary exists as a documented option but was not needed.
12. **The `setMath` op serves the library's FULL formula-site set**, wider than the spec's F-MATH
    list (API-FINDINGS C5-2) — recorded so the mismatch is not read as an invention; it is what
    makes the 235-formula census sweep possible through the one editing path.
13. **The whole M1 screenshot set was re-captured with GM2** — the C4/C5 drops changed the
    inspector (editable form, the Infix control), so the regenerated shots show the current app;
    a re-run of `scripts/take-screenshots.mjs` reproduces them (two shots differ by a single
    antialiasing pixel across runs).

#### Open API findings

The full log is **`docs/API-FINDINGS.md`** — now **43 entries**: the 17 seeded from A1/A2 and the
spec's known gaps (entry 16 updated: the infix text gap is FIXED by B1 + the A3 bridge), plus
C0-1…3, C1-1…4, C1B-1…3, C2-1…3, C3-1…3, and the three groups M2 added:

- **B1-1…B1-3 (NEW — library-side, for the maintainer):** the `multi` package's attribute-carrying
  `ci` elements have no text form and no `Ci` accessor (the formulas are flagged, the editor opens
  raw XML — correct); the faithful `cn` readings (`sep` position, `sbml:units`) live behind the
  raw element, which A3 resolved inside the crate (`cnUnits()` landed; the residual is a public
  `sep`-preserving payload reader, low priority); `Cn::type_().get()` panics on a malformed `type`
  (a second instance of the guarded `get`/`get_checked` pattern).
- **C4-1…C4-4 (landed with the C4 tasks):** the deferred constructors (the workbench brings its
  own Rust helpers); the typed constructors not producing L3V2-clean documents (the create dialog
  supplies the defaults); the missing detach/child-creation/deep-clone on the generic wrapper;
  the structural-path colon gap (C6/C7 will meet it — the D15 `@path` selection form fails for
  package objects until the TS parser is extended).
- **C5-1…C5-3 (landed with C5):** the untrimmed `cnValue` payload vs the documented normalisation
  (the sweep trims; the library could too); the wider-than-spec formula-site set (no change
  proposed); the list-hosted formula fields (workbench-side fix, recorded for completeness).

What M3 already carries: **B2** addresses entry 17 (no reference listing/rename) + C1-4 (rules
carry no `id`) and feeds C6; **A4** upgrades the manifest's `SId` attributes to `SIdRef` +
`refTargets` (the A2 convention; the manifest test that asserts `refTargets` appears nowhere must
be updated deliberately); **C6/C7** must pick up C4-4 (the path parser's colons). No sweep
failure produced a new API finding: the M2 sweep re-run found no breakage to attribute.

#### Screenshots (milestone evidence)

`docs/screenshots/`, captured by `scripts/take-screenshots.mjs` (reproducible; serves `web/dist`
with `vite preview` and the pinned Chromium). The six M2 shots are new; the twelve M1 shots were
re-captured in the same run and now show the post-M2 UI (deviation 13):

| Shot                       | Light                          | Dark                         | Shows                                                                                                                                                                              |
| -------------------------- | ------------------------------ | ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Formula editor **(M2)**    | `formula-editor-light.png`     | `formula-editor-dark.png`    | the inspector of cholesterol's `reaction_1` with the C5 infix editor OPEN — the stored `k1 * species_1` in CodeMirror, the "parses" status and the live typeset preview              |
| Save notice **(M2)**       | `save-notice-light.png`        | `save-notice-dark.png`       | the F-SAVE first-save formatting notice (File → Save) — the once-per-session dialog that explains the in-tag formatting change while the content is preserved                       |
| Export menu **(M2)**       | `export-menu-light.png`        | `export-menu-dark.png`       | the single Export menu over cholesterol — the validation-report items enabled by the model's 300 issues, the graph items honestly disabled naming C7                                 |
| (M1 set, re-captured)      | `overview/table/inspector/issues/network-state-*.png`, `welcome-light.png`, `navigator-search-dark.png` | — | the M1 report's table, now showing the post-C4/C5 app (the editable inspector form, the Infix control on formula fields)                                                          |

#### Gate status at the milestone

The last per-task run before this report is the C5 run (248 Vitest / 60 Playwright, wasm
759.0 KB gz of 900 KB, JS 270.5 KB gz initial / 342.9 KB gz all-JS of 400 KB). The GM2 milestone
run — after the screenshots, the script extension and this report — is recorded under "Latest
gate results" above: **failed: 0, skipped: 0**, with the open-everything sweep re-run inside it.

#### The M2 review gate — WAIVED by the human's standing instruction (no pause)

SPEC §9.4 says: "Then stop and wait for human review before starting the next milestone,
**unless the human has said to continue**." The human HAS said to continue. The standing
instruction, conveyed to this run on 2026-12-15, reads verbatim:

> "The human has explicitly instructed (2026-12-15): continue working through the whole plan
> without confirmation pauses in the middle."

Basis: the §9.4 "unless the human has said to continue" clause. Therefore **no pause happened at
the M2 boundary and M3 (B2, A4, B3, C6, C7, C8, C9) proceeds** under the same instruction. The
deliverable summary a reviewer would have seen at a pause is this section: what works (above),
the deviations with reasons, the open API findings (43 entries in `docs/API-FINDINGS.md`), the
sweep re-run (70/70) and the screenshots. The library branches (B1 `7b50834`, A3 `7aad549` on
`integration/workbench`) remain local, ready for the maintainer to review; nothing was pushed.
