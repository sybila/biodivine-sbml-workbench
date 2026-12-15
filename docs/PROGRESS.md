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
| 14  | **C6** "used by", rename refactoring, safe delete, reference pickers                             | workbench  | `feat/c6-references` (kept; tip `36c585f`) → merged `9d2962e` (`--no-ff`) | **done** | advisor-accepted — goal GC6 closed _done_; the gate record is the TASK-LOG GC6 block                                                  | F-EDIT/F-INSPECT P1 reference half as built: `read.references` + `edit.renameSid` (ONE transaction on a probe document — D31) on the A4 bridge; the inspector's "Used by" (every site clickable to its owner, MathML `<ci>` sites included); the rename dialog (preview = sites + declaration, the preview-vs-outcome equality pinned at 40+1=41 on cholesterol `species_7`; the three refusal states from the MARKER, never the message); the safe delete (the confirmation lists the dangling references); the manifest-derived reference pickers (D32 — the derivation test walks every SIdRef attribute of the real manifest); the C4-4 path-parser extension (with the empirical correction: `path()` emits LOCAL names — API-FINDINGS C4-4/C6-1) and the B2-4 object-index gap (comp model definitions indexed with a scope marker — D33). Two self-authored fixtures (comp chain, qual transition), both validating 0 issues. Library untouched at `72b15a7`.                                                            |
| 15  | **C7** network view, layout drawing                                                              | workbench  | `feat/c7-network` (kept; tip `670789d`) → merged `3d6063a` (`--no-ff`)                                                          | **done**                   | advisor-accepted — goal GC7 closed _done_; the gate record is the TASK-LOG GC7 block                                                  | F-NET (P1) + the F-PKG layout item as built: the reaction network (`#/network` — Cytoscape.js + fcose behind a React.lazy boundary, D30/D34: species/reaction nodes, compartment compounds, modifier edges dashed, issue overlay, search highlight, hide-species + editable currency-metabolite filters (persisted list, D36), "Use model layout" from the stored glyph positions (pure, exact-match-tested mapping — D37), two-way selection sync, SVG/PNG exports — the app's own serializer + rasterisation, D38 — wiring C4 part 2's Export-menu entries); the layout drawing (`#/layout` — faithful plain-SVG rendering of the stored glyphs and curves, D37); the `read.layout` protocol read (structural walk, D36). The graph counting convention is documented in ARCHITECTURE §4h and pinned by a sweep test that derives the expected counts from `read.list` (no hardcoded numbers). Also fixes the C1B `speciesRefsOf` bug (modifier references were silently dropped — the F-TABLES `[E]` column never fired). Budget gate re-accounted per SPEC §10.3 (D34): initial **351.4 KB gz** of 400, lazy **184.0 KB gz** reported, all-JS **535.3 KB gz** reported; wasm unchanged at **772.9 KB gz** of 900. Library untouched at `72b15a7`. |
| 16  | **C8** package views                                                                             | workbench  | `feat/c8a-package-views` (kept; tip `e5ba778`) → merged `45fb44b` (`--no-ff`); `feat/c8b-comp-enable` (kept; tip `83601f4`) → merged `bd56c39` (`--no-ff`); `feat/c8b-addendum` (kept; tip `b7eb580`) → merged `9cf3065` (`--no-ff`)     | **done** (parts 1 + 2)     | advisor-accepted — goals GC8A and GC8B closed _done_; the gate records are the TASK-LOG GC8A/GC8B blocks                                                 | Part 1 (GC8A): the qual/fbc/groups dedicated views (F-PKG) — `#/package/qual` (the regulatory graph as plain SVG, D39/D37 precedent; the species table with initial/maximum levels; the transition table with each functionTerm rendered through the C3 pipeline), `#/package/fbc` (flux bounds RESOLVED to the bound parameters' values worker-side; the active objective with coefficients; gene products; the gene-product associations as readable boolean expressions — the pure `geneAssociations` parser/printer, the one parenthesis rule, raw-XML fallback for out-of-grammar forms; the species charge/formula columns join the component species table's defaults when fbc is declared), `#/package/groups` (one card per group, members resolved worker-side against the object index — the sid form, the @path form for id-less rules, unclickable list containers; the membership-badge column joins every table when groups is declared, and the CSV export reads the same walk). Visibility: the navigator offers a view ONLY for a declared package (the declaration scan — API-FINDINGS C1-2); the route stays total and answers an undeclared package with the honest not-declared state (D40). The three new reads (`read.qual`/`read.fbc`/`read.groups`) are structural walks (D39, extending D36); every value crosses as the STORED text (the malformed-fixture resilience is structural). Part 2 (GC8B): the comp dedicated view (`#/package/comp` — the definition tree with ports, the external definitions, the submodels, the replacement sites with the references resolved structurally and linked through the D15 @path/sid forms, the "not flattened" note; D41), the render/spatial raw-XML sections (`#/untyped/<name>` — the library's unmodelled-package explanation + the library's own lint + every element in the package's namespace as raw XML; D43), `edit.enablePackage` (the GB3 sequence, corrected by the three-way required policy derived from the library's value rules — groups-20103/req-10103 demand "false"; API-FINDINGS C8B-1; D42) + the overview's "Enable package…" dialog, namespaced-attribute editing (the edit.rs C8 promise: `ns` on setAttribute/clearAttribute) and package-object creation (D44), and the verified generic package tables for distrib/arrays/dyn/req/multi (the C8-1 sweep discipline; multi's ci-attribute formulas answer the not-lossless verdict). REMAINING (P2, C10): the multi dedicated view (species types/features/binding sites); the layout drawing already lives at `#/layout` (C7). |
| 17  | **C9** showcase features, persistence, settings, polish                                          | workbench  | `feat/c9a-persistence-settings` (kept; tip `4606a86`) → merged into `main` as `d7fa11f`; `feat/c9b-showcase` (kept; tip `241cf04`) → merged into `main` as `764f78b` (`--no-ff`)                                                          | **done** (part 1 + part 2) | part 1: advisor-accepted (GC9A closed _done_). Part 2: advisor-accepted — goal GC9B closed _done_; the gate records are the TASK-LOG GC9B block and the C9 part 2 section above | Part 1 (GC9A) — persistence, settings, accessibility and performance polish: **F-PERSIST** (the autosave record = the last good serialisation, debounced 2 s, IndexedDB; the restore prompt on start; the recent-files list — 10 entries, name/size/date/snapshot, clearable, over-cap snapshots recorded without their text and the honest reason, D45; "clear all local data" wipes both stores + every `sbml-workbench:` key, D46); **F-SETTINGS** (the settings dialog: theme persisted + system-follows-`prefers-color-scheme`, label mode, validation on/off — OFF never hides the Validate button, debounce clamped [100, 2000] ms, currency-metabolite list, clear local data; all live + persisted, D48); **F-EDIT "Edit notes (P1)"** — the last protocol stub (`edit.setNotes`, the protocol is now TOTAL) + the inspector's textarea-with-sanitised-live-preview editor (the spec's lighter allowed shape, D45) + the byte-stable round trip; **polish** — the keyboard-only navigation e2e (all panes + dialogs + focus management), the responsive single-column e2e (< 900 px), axe over the C9 surfaces in light AND dark (zero serious), the TTI/fixture-timing budgets wired as gate 5b (`scripts/check-perf-budgets.mjs`, methodology D47); the screenshot set refreshed (22 shots, the settings dialog + the restore prompt added). Budgets: initial JS **362.8 KB gz** of 400 (entry 285.2 + worker 77.7), wasm **776.7 KB gz** of 900, TTI median **84 ms** of 2500, cholesterol open+validate median **492 ms** of 1000. Part 2 (GC9B) — the library showcase and the P1 opening extras: **F-SHOWCASE** — the "About this library" page (`#/about`, a lazy chunk: the version compiled into the app FROM THE BUILD (wasm/build.rs reads Cargo.lock → `libraryVersion()` → `read.libraryInfo`; the tests compare against cargo's metadata), the rule-table coverage numbers at RUNTIME, docs.rs (rel noopener noreferrer) and the real Rust/JS usage snippets; the API peek — the inspector's `</>` toggle generating Rust + JS snippets from the manifest and the object's structural path (golden strings cross-checked against the built `.d.ts` AND the library's sources; subtype attributes get the Rust downcast + an honest JS note, API-FINDINGS C9B-1); the repair walkthrough — the self-authored "Fix a broken model" example (three planted rules 20517/20618/10215, verified: repairing all three leaves the report EMPTY) with a rule-id-driven side panel (a fourth grid column / tab) whose completion criterion is the planted rule ids resolved; the e2e follows the panel through the real editors to the clean end state. **F-OPEN P1** — Open from URL (CORS fetch, the clear blocked message, no proxy) and Open from BioModels (implemented because the API's `Access-Control-Allow-Origin: *` was VERIFIED against the live service first — D50's curl evidence + the manual Chromium run on BIOMD0000000010); the CSP `connect-src` widening recorded (D49) and the privacy audit (`e2e/privacy.spec.ts`) gates the same-origin-only rule. Budgets: initial JS **370.2 KB gz** of 400, wasm **776.8 KB gz** of 900, TTI median **84 ms**, fixture open+validate median **506 ms**. NOT built here (P2, C10): the `window.sbmlWorkbench` console-handle expansion (the read-only serialize/historyState handle already exists, D26). |
| 17+ | **GHGAPS** close the §8 P0/P1 gaps: GAP-1/2 (table math columns) + GAP-3 (reaction editor) | workbench | `feat/gh-gaps` (kept; tip `06ce0c4`) → merged into `main` as `268725f` (`--no-ff`; docs addendum `ca8f9c2`) | **done** | pending advisor acceptance — goal GHGAPS; the gate record is the GHGAPS section below and the TASK-LOG GHGAPS block | The three GAPS the M3 report listed, IMPLEMENTED (nothing descoped; `docs/SPEC.md` untouched): GAP-1 — the rate-law column shows the A3 bridge's infix text (worker-side, inside the one-request-per-page batch; flagged formulas keep the honest marker; the stored MathML stays reachable through the new `math (stored)` column; D54 closes D21's deferral; row-build measured: median 3.44 ms for cholesterol's 52-reaction page, ~9 µs per kinetic law — no cache needed); GAP-2 — the `mathFormula` column renders `x = f(...)` / `d(x)/dt = f(...)` (`lib/ruleFormula.ts`, the pure formatter; the no-left-hand-side kinds answer the honest empty state; coverage pinned against the real manifest); GAP-3 — the inspector's reaction-reference section (D55): `read.object`'s reaction-only `reactionSides` field, add/remove through the generic `edit.create`/`edit.remove` (ONE undoable transaction each; new references carry `constant="false"` — rule 21116, API-FINDINGS C4-2), stoichiometry through the inspector's `EditableAttribute`, the C6 manifest-driven species picker; the equation column and issue badges refresh through the revision-tagged discipline. Tests: `tests/ruleFormula.test.ts`, `tests/rateLawInfix.test.ts`, `tests/workerReactionSides.test.ts`, `e2e/reactionEditing.spec.ts`, the updated `e2e/tables.spec.ts` + `tests/tableExport.test.ts`. Budgets: initial JS 373.0/400 KB gz, wasm 776.8/900, TTI 84 ms, fixture open+validate 506 ms — all green. Library untouched at `72b15a7`. |
| 18  | **C10** P2 items                                                                                 | workbench  | six sub-tasks, rows 18a–18f (`--no-ff` merges into `main`) | **done** | each sub-task advisor-accepted (goals GC10.1.1 … GC10.3.2) | all eight P2 items implemented (F-DIFF, F-SHARE, layout-position saving, the multi dedicated view, annotation editing, list reordering, the HTML report, the console handle); the protocol is 43 messages and TOTAL; `docs/SPEC.md` untouched (no descopes) — details in rows 18a–18f |
| 18a | **C10.1.1** F-DIFF document comparison (stateless `diff.compare` + pure `lib/docDiff.ts` + lazy `DiffView`) | workbench  | `feat/c10-diff` (kept; tip `2d3d9e0`) → merged into `main` as `b4fad52` (`--no-ff`)                                                    | **done** (pending advisor acceptance) | —  | SPEC §8 F-DIFF (P2) implemented: the comparison document loads through the view's own file input or paste; the worker parses it into a TEMPORARY document, indexes both sides (attributes with their ok/malformed/untyped typed reads) and diffs them with the pure `lib/docDiff.ts` — matching by id, then metaid, then structural path within the component group, duplicate ids positional + reported (decisions D56/D57). The live document is never touched: the invariant (serialisation byte-identical, revision unchanged, history depth/cursor unchanged — success AND failure paths) is pinned at the worker level (`tests/workerDiff.test.ts`) and in the browser (`e2e/diff.spec.ts`, the `window.sbmlWorkbench` oracle); the comparison never reaches the autosave/recent-files/console handle (it never passes the store's open path). Malformed comparison text → the binding layer's parse message as reported (`parseError`), app stays usable. The view is a lazy chunk (2.6 KB gz); initial JS **374.6/400 KB gz** at the merge (entry 295.2 + worker 79.4; +1.6 vs GHGAPS — the diff logic rides the worker chunk). Tests: `tests/docDiff.test.ts` (17), `tests/workerDiff.test.ts` (3), `e2e/diff.spec.ts` (3) + the `tests/protocol.test.ts` minimal-message entry (message 39). Library untouched at `72b15a7`. |
| 18b | **C10.1.2** F-SHARE copy share link (gzip + base64url into the URL fragment, round-trip e2e) | workbench | `feat/c10-share` (kept; tip `d137915`) → merged into `main` as `dc9e8d3` (`--no-ff`) | **done** (pending advisor acceptance) | — | SPEC §8 F-SHARE (P2) implemented with ZERO library/wasm changes and NO new protocol message (still 39): the pure `lib/shareLink.ts` (the `#share-<base64url(gzip(serialisation))>` fragment scheme, hand-written unpadded base64url, the browser's own `CompressionStream`/`DecompressionStream` — no dependency, D58) + the lazy `ShareLinkDialog` (the size, the "anyone with this link can read the model" warning, the link in a selectable field + the clipboard Copy with an honest fallback, D60) + the store's `computeShareLink()` (serialise via the existing `session.serialize`) and `bootstrapShareLink()` — an INITIAL-LOAD path, not a navigation (the GM2 reopen-race lesson): the router never parses the fragment, `navigate()` never writes it; on success the open path replaces the fragment with `#/overview` (`replaceState`, no history entry), on ANY failure (bad base64url, non-gzip, non-SBML) the fragment is cleared and an honest error shows — the app stays usable (decisions D58/D59/D60). The threshold is the GZIP BYTE COUNT of the serialisation, strictly under 204 800 bytes — not the ~4/3-larger base64url fragment (D58; both sides unit-tested). e2e (`e2e/share.spec.ts`, 4 tests, strict zero-console-error): the near-threshold round trip (the deterministic high-entropy generator `web/scripts/generate-share-model.mjs`, 1410 species → 203 858 gzip bytes = 99.5% of the limit; serialisation compared through the `window.sbmlWorkbench` oracle; the REAL clipboard via granted permissions; ordinary hash navigation after the share open; no cross-origin request on the share-open page), the oversized refusal with the size shown (1420 species → 205 298 bytes), the three corrupt-payload cases, the refresh consistency. Budgets at the merge: initial JS **375.8/400 KB gz** (entry 296.4 + worker 79.4; +1.2 vs C10.1.1 — the pure share logic rides the entry, the dialog is a 1.2 KB lazy chunk), wasm 776.8/900 unchanged, TTI 84/2500 ms, open+validate 505/1000 ms. Tests: `tests/shareLink.test.ts` (19). Library untouched at `72b15a7`.
| 18c | **C10.2.1** F-NET P2 layout position saving (node dragging + save the on-screen positions into Layout glyphs) | workbench | `feat/c10-layout-save` (kept; tip `c1d3bc3`) → merged into `main` as `0bd7085` (`--no-ff`) | **done** (pending advisor acceptance) | — | SPEC §8 F-NET P2 "Saving positions back into the layout package" implemented: node dragging in the network view (Cytoscape's free drag, UI-only until the save) + "Save positions…" (the placement group's button → a confirmation dialog stating the document state and the one-undo guarantee) → the new protocol message `edit.saveLayoutPositions` (transactional) → the `wasm/src/edit.rs` helper's `saveLayoutPositions` op: enables the layout package when absent (the C8B sequence, `required="false"`) AND creates/updates the glyphs in ONE `editApply` call — so case (c)'s enable-and-create is ONE undo (the e2e pins that the undo removes BOTH). The save stores EXACTLY the on-screen positions (`GraphExporter.nodePositions()` reads the canvas at save time — never a re-run layout: fcose's seed-42 determinism is not pixel stability, GM3); the mapping is D37's convention read backwards (centre → glyph box `centre − extent/2`, existing extents kept; re-read through the C7 walk the node lands where it was shown). Compartment drags update the compartment glyph AND the child glyphs together (Cytoscape moves the descendants and stores child positions absolute — D62's source trail); text glyphs/curves are not moved (the dialog says so). The library's strict content model is honoured (the reactionGlyph's REQUIRED species-reference glyph list — API-FINDINGS C10-2; the canonical-URL rebind + stale-`required` removal for the unpublished-URL declaration — C10-3). Tests: `tests/layoutSave.test.ts` (7: the three document states, the mapping round trip, one-transaction + byte-identical undo/redo, the no-op second save, the compartment-drag payload, the honest refusals incl. the no-species reaction case), `e2e/layoutSave.spec.ts` (3: the REAL pointer drag → save → mapped read-back through the serialisation oracle AND the "Use model layout" machinery → byte-identical undo; case (c) enable+create+one-undo; case (b) Mukandavire creation + undo), `tests/protocol.test.ts` (message 40). Budgets at the merge: initial JS **376.0/400 KB gz** (entry 296.6 + worker 79.5; +0.2 vs C10.1.2 — the protocol schema + store action ride the entry, the dialog rides the NetworkView lazy chunk 3.5→4.8), wasm **783.2/900 KB gz** (+6.4 — the helper op), TTI 84/2500 ms, open+validate 506/1000 ms. Library untouched at `72b15a7`. |
| 18d | **C10.2.2** F-PKG multi dedicated view (species types / features / possible values / binding sites + compartment + ci annotations) | workbench | `feat/c10-multi-view` (kept; tip `1c3b9bf`) → merged into `main` as `148bf94` (`--no-ff`) | **done** (pending advisor acceptance) | — | SPEC §8 F-PKG multi (P2) implemented with ZERO library/wasm changes: the new protocol message `read.multi` (message 41 — a structural walk, the GC8A registration pattern extended exactly: `PACKAGE_VIEW_NAMES` + the navigator's `PACKAGE_VIEW_LABELS` together, the result schema in `messages.ts` with EVERY field declared, `ResultTypeMap` + `resultSchemaByType` + the worker dispatch + the store's `fetchMulti`, a total switch in `PackageView`; the visibility gate free via `declaredPackagesOf`) → the pure `lib/multiWalk.ts` (D39 discipline: every value crosses as the STORED text; package attributes read by local name with the namespace-tolerance scan) collecting the species types (BOTH spellings, `kind` verbatim) with their instances / component indexes / in-type bonds / feature types + possible values, the recursive species feature trees (subList relations verbatim) + outward binding sites, the compartment type annotations, and the ci annotations of the package's MathML extension (`multi:speciesReference` / `multi:representationType`, rules multi-10201..10203) read off the RAW elements with nearest-enclosing-reaction attribution. The view (`views/MultiView.tsx`, joins the PackageView lazy chunk — D34) shows the four spec-named sections with honest per-section empty states + the conditional compartment/ci sections; the ci formulas DEGRADE HONESTLY (the library's text form drops ci attributes → the A3 verdict flags exactly these: `losslesslyEditable: false`, pinned per annotation in the unit suite — the view never claims an infix; the raw-XML view is the sanctioned fallback, linked per reaction). Resolution is structural and exactly as far as unambiguous (speciesType refs vs the collected type ids — the partial-model fixtures get the honest ⚠ marker; `multi:compartment` vs the model's compartment ids; component / feature-type / bond-site / value refs stay stored text — validation territory, D63); the speciesType links carry the target's REAL local name as the route kind. Fixtures (D64): `multi_example4_library.xml` REUSED after byte-identity verification (cmp + SHA `572880ec…` — no duplicate), `multi_example2_library.xml` copied byte-identically (SHA `cd5e57de…` matching the library README's record — the richest: subLists, feature types with possible values U/P, the partial model's unresolved refs), `multi_empty_selfauthored.xml` SELF-AUTHORED (declares multi with `required="true"`, ZERO content — the honest absent state; the library's own multi-20303 + not-validated findings on it pinned BY RULE ID). The advisor's possible-values premise corrected WITH EVIDENCE (D64): the grep searched for the literal `possibleValue` (not an element of this package); the package's element is `possibleSpeciesFeatureValue`, and multi_example2 contains two — the possible-values section is populated from the byte-identical library fixture, no invented content. Tests: `tests/multiViews.test.ts` (10 — every count DERIVED: species types three ways (walk / `read.list` / independent text scan), the rest against the independent text derivation — stated in the test header; the `multiResultSchema` boundary round trip; the unresolved markers; the ci verdict tie-in; the empty fixture; a sweep over ALL FOUR library `test-inputs/multi/` documents incl. composed-species.sbml's `bindingSiteSpeciesType` + NAMED possible values and multi_example1's dangling compartment refs), `e2e/multiView.spec.ts` (4, strict zero-console-error: the four sections populated + the speciesType/species link clicks; the ci section + degradation note + the honest empty states; the absent state; the visibility gate), the axe state (populated + absent). Budgets at the verified tip: initial JS **377.6/400 KB gz** (entry 296.9 + worker 80.7; +1.6 vs C10.2.1 — the protocol schema + store action ride the entry; the view rides the PackageView lazy chunk 7.6→10.8 KB gz, reported not budgeted), wasm **783.2/900 KB gz** unchanged, TTI 84/2500 ms, open+validate 505/1000 ms. Library untouched at `72b15a7`; no new API findings (the walk is structural; `read.list` addressing agrees for multi — the C8-1 divergence is qual-specific). |
| 18e | **C10.3.1** F-EDIT P2: annotation editing (qualifier URIs + raw annotation XML) and list reordering wired to `edit.move` | workbench | `feat/c10-annot-reorder` (kept; tip `77da205`) → merged into `main` as `2955cf9` (`--no-ff`) | **done** (pending advisor acceptance) | — | SPEC §8 F-EDIT P2 implemented: (1) **annotation editing** — the new protocol messages `edit.setAnnotation` (the raw-XML swap of the whole `<annotation>` element; ONE transaction; the source is parsed BEFORE anything is touched, so a malformed source is a clean `valueError` with the parser's message and NOTHING moves — no history entry, no revision move, no half-applied swap, the advisor's condition proved for both halves in `tests/annotationEdits.test.ts`) and `edit.annotationQualifier` (add/remove ONE `bqbiol:`/`bqmodel:` statement; the helper creates or prunes the RDF structure — `rdf:RDF`/`rdf:Description`/the property/`rdf:Bag`/`rdf:li` — reuses the document's existing prefix bindings (C8B) and prunes emptied containers but never past surviving content (a `Description` keeping its `dc:creator` stays); the no-op cases make NO history entry); the swap keeps position and re-binds every namespace URI the subtree uses that is not in scope (D66's `ensure_subtree_namespaces` — the C9 per-node-declarations lesson). The UI: the annotation section moved into `components/AnnotationSection.tsx` with its C1B read side UNCHANGED (identifiers.org links + `rel="noopener noreferrer"` regression-pinned) and the edit controls on top (a Remove button per statement, the add-qualifier form targeting the URI variant the document already spells, the advanced raw-XML textarea). (2) **list reordering** — `edit.move` (unused since C0) wired into the inspector's object-actions up/down buttons (native, keyboard reachable — the e2e drives one move by focus+Enter): EVERY sibling-bearing list is reorderable (D65's rationale: SBML assigns no semantics to sibling order in these lists); ONE transaction per move; `op_move` now answers the NEW structural path (the `path` field create/duplicate already carried) and gained a no-op guard (a same-position move does not even churn whitespace, D65); a successful move re-routes the selection to the new path (the index-sensitive D15 @path machinery + the handle path-fallback are pinned AFTER a move in `tests/listReorder.test.ts`, with the issue-badge mapping following the element — rule 20623's path carries the NEW index); `read.object` carries `indexInParent`/`siblingCount` (declared — the C6 lesson). Also fixed: `edit.setNotes` was MISSING from the worker's `TRANSACTIONAL_EDITS` snapshot-notification list since C9 (a worker restart after a notes edit rolled it back — D66). The protocol is now 43 messages. Tests: `tests/annotationEdits.test.ts` (15), `tests/listReorder.test.ts` (6), `e2e/annotationReorder.spec.ts` (3, strict zero-console-error: the add/remove cycle with the undo/redo walk + the identifiers.org regression pin; the raw swap + the malformed refusal with nothing moved; move → undo → redo byte-identity through the `window.sbmlWorkbench` oracle with the selection and the issue badge surviving), the `tests/protocol.test.ts` minimal-message entries (42, 43). Fixture: `annotation_reorder_selfauthored.xml` (self-authored; `beta` deliberately omits `constant` — rule 20623 is the badge the reorder tests watch). Budgets at the verified tip: initial JS **379.3/400 KB gz** (entry 298.4 + worker 80.9; +1.7 vs C10.2.2 — the protocol schemas + store actions + the AnnotationSection ride the entry; no lazy chunk needed), wasm **787.5/900 KB gz** (+4.3 — the two ops + the move guard), TTI 85/2500 ms, open+validate 504/1000 ms. Library untouched at `72b15a7`; one new API finding (C10.3.1-1: the CORE package has no reference-existence rules — a dangling `compartment`/speciesReference validates with zero issues; a coverage note for the maintainer, low priority). |
| 18f | **C10.3.2** F-SAVE/F-SHOWCASE P2: the self-contained HTML model report + the documented read-only `window.sbmlWorkbench` console proxy | workbench | `feat/c10-report-console` (kept; tip `ee6830e`) → merged into `main` as `ed8b1cb` (`--no-ff`) | **done** (pending advisor acceptance) | — | Both P2 items implemented with NO new protocol message (still 43) and no library/wasm change. (1) **The self-contained HTML report** (F-SAVE P2, D67): the Export menu's "Model report… HTML" entry → the store's `exportHtmlReport` (LAZY-LOADS `lib/modelReport.ts`, a ~3.9 KB gz chunk — D34's pattern, the initial-JS budget never sees it) → ONE capped `read.list` page per non-empty group (`min(200, total)` rows; the store's revision-guarded wrapper — a document that moved downloads NOTHING) → the pure `lib/reportHtml.ts` builder: inline CSS only, NO JavaScript at all, every model-sourced string escaped (`escapeHtml`: ids/names/metaids, attribute + equation text, issue messages, rule summaries, element paths, annotation URIs, creators/dates, package fields, file names), the model notes SANITISED with the inspector's DOMPurify config PLUS `style` forbidden (`sanitizeNotesForReport` — a `style` attribute can carry `url(http://…)`, the report must load NOTHING external), capped tables with honest truncation notes ("Showing the first N of M rows" — 200/group, 1 000 issues), the honest copy rails ("No issues found by the checks this library implements.", never "valid"; the coverage note; the "validation has not produced results" state). The export rides the existing download machinery (`lib/download.ts`). Tests: `tests/reportHtml.test.ts` (jsdom; 19 — the escaping of every hostile surface, the notes representation, the truncation rule, the honest copy, the builder-level self-containedness), `tests/modelReport.test.ts` (4 — the collection rules over a faked fetcher + mocked download), `e2e/report.spec.ts` (2, strict zero-console-error; the hostile fixture `report_hostile_selfauthored.xml` — self-authored, provenance in the fixtures README — self-containedness asserted TAG BY TAG on the downloaded file AND the file LOADED from `file://` proving the payload is inert text + the clean bill on a fresh blank model). Fixture note: the `style="url(...)"` surface is deliberately kept OUT of the fixture — the app's own notes rendering (config unchanged by D67) would log a CSP-blocked console error on the page that opens it; the report's extra strictness is unit-pinned. (2) **The developer console handle** (F-SHOWCASE P2, D68): `window.sbmlWorkbench` expanded from the D26 subset into the full read surface, read-only BY ENFORCEMENT — `lib/consoleProxy.ts`'s `CONSOLE_READ_ONLY_ALLOWLIST` gate (the `read.*` family + `session.serialize` + `validate` + `history.state`); a caller-constructed `edit.*` pushed through the documented `request(type, args)` passthrough is REFUSED before the sender is called. Named methods mirror the read protocol one-to-one (summary/outline/list/object/children/rawXml/math/references/search/issues/rules/manifest/layout/libraryInfo) + the D26 pair (shapes unchanged — the editing e2e oracles keep passing) + `readOnlyRequestTypes` introspection. Documented in README.md (method table, devtools examples, the guarantee) + ARCHITECTURE §4r. Tests: `tests/consoleProxy.test.ts` (8 — the refusal for EVERY edit-family type + the session state-changers + the history movers + unknown types with the sender-never-called assertion, the allowlist-vs-protocol agreement, the D26 shapes, the error propagation), `e2e/consoleHandle.spec.ts` (3, strict zero-console-error — the refusal in the browser with the document byte-identical + the history unmoved afterwards, representative read calls, the D26 pair, the allowlist). Budgets at the merge: initial JS **380.1/400 KB gz** (entry 299.1 + worker 80.9; +0.8 vs C10.3.1 — the proxy + the menu item ride the entry, the report builder+collector ride the new lazy chunk), wasm **787.5/900 KB gz** unchanged (no Rust change), all-JS 589.1. Library untouched at `72b15a7`; no new API findings. |

## Notes on the plan

- The spec preamble's "first step" (move the spec file out of the library checkout) was adapted by
  the run's bootstrap: the spec was staged at `/sandbox/SPEC-STAGING.md` (it never lived in the
  library checkout, so there was nothing to delete there). Task C0 copied it verbatim to
  `docs/SPEC.md` as this repository's first commit and deleted the staging file; the SHA-256
  identity evidence is in the run-level task log (`TASK-LOG.md`, GC0 block). The stale preamble
  blockquote is kept verbatim in `docs/SPEC.md` (the advisor required diff-identity); it is stale
  history, not a spec change, so no §14 changelog entry applies.
- Library task branches (reviewed by the maintainer): `feat/wasm-sys-a1`, `feat/wasm-sys-a2`,
  `feat/math-infix` (B1), `feat/wasm-sys-a3`, `feat/sid-references` (B2), `feat/wasm-sys-a4` and
  `feat/wasm-sys-helpers` (B3), each merged `--no-ff` into `integration/workbench` — chain tip
  `72b15a7` as of M3 (A1 `d0bdeeb` → A2 `282f557` → B1 `7b50834` → A3 `7aad549` → B2 `ef15a23` →
  A4 `3ffabf2` → B3 `72b15a7`). `main` untouched; nothing pushed.

## Latest gate results

### C10.3.2 — `scripts/verify.sh` run (2026-12-15, this machine; full log `/sandbox/verify-c10-3-2.log` on the feature branch's tip — failed: 0, skipped: 0)

| Gate | Result |
| --- | --- |
| 1. cargo fmt + clippy (`wasm/`) | pass (NO Rust change — both items are pure TypeScript; the wasm crate is untouched) |
| 2. build-wasm.sh | pass |
| 3. lint / typecheck / format:check | pass |
| 3b. honest-copy audit | pass (the report's clean bill says "No issues found by the checks this library implements."; the coverage note states what is NOT checked; no "is valid" claim anywhere) |
| 4. Vitest | pass — **525 tests / 58 files** (+31: `tests/reportHtml.test.ts` 19 + `tests/modelReport.test.ts` 4 + `tests/consoleProxy.test.ts` 8) |
| 5. build + budgets | pass — INITIAL JS **380.1/400 KB gz** (entry 299.1 + worker 80.9; +0.8 vs C10.3.1's 379.3 — the console proxy + the Export-menu item ride the entry; the report builder+collector ride the NEW lazy chunk `modelReport` **3.9 KB gz**, D34's pattern), lazy **209.0 KB gz** (11 chunks; NetworkGraphCanvas 177.5), all-JS 589.1; wasm **787.5/900 KB gz** unchanged |
| 5b. perf budgets | pass — TTI median **84 ms** of 2500; cholesterol open+validate median **506 ms** of 1000 |
| 6. Playwright | pass — **161 tests** (+5: `e2e/report.spec.ts` 2 — the hostile fixture's self-contained file (tag-by-tag parse) + the `file://` load proving the payload is inert text, and the blank model's honest clean bill; `e2e/consoleHandle.spec.ts` 3 — the edit-family refusal with the document byte-identical + the history unmoved, the representative read calls + the D26 pair, the allowlist introspection; strict zero-console-error in all) |

The report's hostile coverage is end-to-end on `report_hostile_selfauthored.xml` (self-authored;
provenance in the fixtures README): hostile ids/names/metaids, a `<script>` payload as a species
ID, hostile annotation URIs and creator text, malicious notes — every one of them appears in the
exported file ONLY in escaped form, the notes are sanitised (the report's DOMPurify config plus
`style`, D67), and the loaded file runs nothing (`window.__reportXss` undefined, zero script/
link/img-src elements). The console handle's read-only guarantee is pinned as ENFORCEMENT
(D68): every edit-family type of the 43-message protocol is refused at the client boundary with
the sender-never-called assertion, in the unit suite and again in the browser (where the
serialisation and the history are also proven unmoved). The D26 oracles (save/share/
annotationReorder/layoutSave/keyboardNav/packageViewsC8b) keep passing untouched.


### C10.3.1 — `scripts/verify.sh` run (2026-12-15, this machine; full log `/sandbox/verify-c10-3-1.log` on the feature branch's tip — failed: 0, skipped: 0)

| Gate | Result |
| --- | --- |
| 1. cargo fmt + clippy (`wasm/`) | pass (the two new ops + the move guard/path extension in `wasm/src/edit.rs`) |
| 2. build-wasm.sh | pass |
| 3. lint / typecheck / format:check | pass |
| 3b. honest-copy audit | pass (the add/remove buttons state the one-transaction guarantee; the raw editor states the well-formedness refusal; no "is valid" claim anywhere) |
| 4. Vitest | pass — **494 tests / 55 files** (+21: `tests/annotationEdits.test.ts` 15 + `tests/listReorder.test.ts` 6; the `tests/protocol.test.ts` map extended to 43 messages — its length assertion makes the extension mandatory) |
| 5. build + budgets | pass — INITIAL JS **379.3/400 KB gz** (entry 298.4 + worker 80.9; +1.7 vs C10.2.2's 377.6 — the protocol schemas + the store actions + `AnnotationSection` ride the entry; no lazy chunk needed, the headroom stays ~21 KB), wasm **787.5/900 KB gz** (+4.3 vs 783.2 — the two annotation ops + the move guard), all-JS 584.6; lazy chunks unchanged (205.2 KB gz) |
| 5b. perf budgets | pass — TTI median **85 ms** of 2500; cholesterol open+validate median **504 ms** of 1000 |
| 6. Playwright | pass — **156 tests** (+3: `e2e/annotationReorder.spec.ts` — the qualifier add/remove cycle with the identifiers.org regression pin; the raw swap + the malformed-source refusal with nothing moved; the move → undo → redo byte-identity with the selection and the issue badge surviving; one move driven by focus+Enter) |

The annotation ops are pinned at the WORKER level against the real wasm (`DocumentSession`, the
`workerEdits.test.ts` pattern): the add/remove cycles with byte-identical undo/redo, the C8B
prefix reuse, the cascade's content-stop, the idempotent no-add / missing-remove
no-transactions, and the advisor's raw-swap condition (a malformed source leaves the
serialisation, the revision AND the history depth untouched — proved for both halves). The
index-sensitive machinery is pinned AFTER a move (`tests/listReorder.test.ts`): the move result's
new path, the old path resolving to whatever slid into the slot, the handle path-fallback
mid-move and after the undo re-parse, and the issue-badge mapping following the element.


### C10.2.2 — `scripts/verify.sh` run (2026-12-15, this machine; full log `/sandbox/verify-c10-multi-view.log` on the feature branch's tip — failed: 0, skipped: 0)

| Gate | Result |
| --- | --- |
| 1. cargo fmt + clippy (`wasm/`) | pass (NO Rust change — the task ships no wasm edit; the walk is pure TypeScript) |
| 2. build-wasm.sh | pass |
| 3. lint / typecheck / format:check | pass |
| 3b. honest-copy audit | pass (the ci note states the library's verdict and the sanctioned raw-XML fallback; the empty states say the content is absent — no "is valid" claim anywhere) |
| 4. Vitest | pass — **473 tests / 53 files** (+10: `tests/multiViews.test.ts` — every count DERIVED (species types three ways: walk / `read.list` / independent text scan; features / possible values / binding sites against the independent text derivation — the library exposes no model-level list for them), the `multiResultSchema` boundary round trip (the C6 lesson), the partial model's unresolved markers, the ci annotations + the A3-verdict tie-in on both enclosing kinetic laws, the empty fixture (`present: false` + the library's multi-20303 + not-validated findings pinned BY RULE ID), and a sweep over ALL FOUR library `test-inputs/multi/` documents (incl. composed-species.sbml's `bindingSiteSpeciesType` + NAMED possible values + all-resolving references, and multi_example1's dangling `multi:compartment` refs)) |
| 5. build + budgets | pass — INITIAL JS **377.6/400 KB gz** (entry 296.9 + worker 80.7; +1.6 vs C10.2.1's 376.0 — the protocol schema + the store action ride the entry; `MultiView` rides the PackageView lazy chunk, 7.6→**10.8 KB gz**, D34: reported not budgeted), lazy **205.2 KB gz** (10 chunks; NetworkGraphCanvas 177.5), all-JS 582.9; wasm **783.2/900 KB gz** unchanged (no Rust change) |
| 5b. perf budgets | pass — TTI median **84 ms** of 2500; cholesterol open+validate median **505 ms** of 1000 |
| 6. Playwright | pass — **153 tests** (+5: `e2e/multiView.spec.ts` 4 — the four sections populated on multi_example2 with the unresolved markers + the speciesType/species link clicks into the inspector; the ci section with the degradation note + the honest empty states on multi_example4 + the reaction-link click; the honest absent state on the self-authored fixture; the cholesterol visibility gate — plus the multi axe state in `accessibility.spec.ts` (populated + absent) — strict zero-console-error in all) |

The multi view's counts are DERIVED, never hardcoded (the criterion's "state which you did":
the species types three ways — the walk, `read.list('listOfSpeciesTypes')` (the library's typed
list through the object index) and an independent regex scan of the fixture text; the features /
possible values / binding sites against the independent text derivation, the library exposing no
model-level list for them). The ci degradation is pinned at the data level: every annotated ci's
enclosing kinetic law answers the library's own A3 verdict `losslesslyEditable: false` with the
`multi:` offenders — the view's note is a claim the library backs, not an assertion.

### C10.2.1 — `scripts/verify.sh` run (2026-12-15, this machine; full log `/sandbox/verify-c10-layout-save.log` on the feature branch's tip — failed: 0, skipped: 0)

| Gate | Result |
| --- | --- |
| 1. cargo fmt + clippy (`wasm/`) | pass (the Rust change is the workbench's own `wasm/src/edit.rs` — the `saveLayoutPositions` op) |
| 2. build-wasm.sh | pass |
| 3. lint / typecheck / format:check | pass |
| 3b. honest-copy audit | pass (the dialog states the on-screen rule, the document state and the one-undo guarantee; no "is valid" claim) |
| 4. Vitest | pass — **463 tests / 52 files** (+7: `tests/layoutSave.test.ts` — the three document states through the real worker code, the mapping round trip through the C7 walk, the one-transaction + byte-identical undo/redo cycle, the no-op second save, the compartment-drag payload, the honest refusals) |
| 5. build + budgets | pass — INITIAL JS **376.0/400 KB gz** (entry 296.6 + worker 79.5; +0.2 vs C10.1.2's 375.8 — the protocol schema + the store action ride the entry; the save dialog rides the NetworkView lazy chunk, 3.5→4.8 KB gz), lazy **201.9 KB gz** (10 chunks; NetworkGraphCanvas 177.5), all-JS 578.0; wasm **783.2/900 KB gz** (+6.4 — the helper op) |
| 5b. perf budgets | pass — TTI median **84 ms** of 2500; cholesterol open+validate median **506 ms** of 1000 |
| 6. Playwright | pass — **148 tests** (+3 `e2e/layoutSave.spec.ts`: the REAL pointer drag through the canvas → save → the MAPPED read-back (serialisation oracle + "Use model layout") → byte-identical undo; case (c) enable+create in ONE undo (the undo removes BOTH); case (b) the Mukandavire creation + undo — strict zero-console-error in all three) |

The drag is driven with REAL mouse events at the coordinates the `window.sbmlNetworkGraph`
handle reports (the advisor's condition — the positions are never injected programmatically);
the handle gained `nodePosition(nodeId)` (the model position — the space the saved glyphs live
in). The e2e's read-back asserts MAPPED coordinates (the glyph box re-centres on the dragged
position), never raw pixel equality (D61's tolerance rule).

### C10.1.2 — `scripts/verify.sh` run (2026-12-15, this machine; full log `/sandbox/verify-c10-share.log` on the feature branch's tip — failed: 0, skipped: 0)

| Gate | Result |
| --- | --- |
| 1. cargo fmt + clippy (`wasm/`) | pass (no Rust change — the task ships no wasm edit) |
| 2. build-wasm.sh | pass |
| 3. lint / typecheck / format:check | pass |
| 3b. honest-copy audit | pass (the dialog's copy carries the spec's warning and refuses honestly; no "is valid" claim) |
| 4. Vitest | pass — **456 tests / 51 files** (+19: `tests/shareLink.test.ts` — the base64url round trip + the corrupted-tail refusals, the real-CompressionStream gzip round trip + the zlib cross-interop both directions, the threshold on BOTH sides (204 799 ok / 204 800 + 1 refused) and the gzip-vs-fragment distinction, the fragment readers' honest errors) |
| 5. build + budgets | pass — INITIAL JS **375.8/400 KB gz** (entry 296.4 + worker 79.4; +1.2 vs C10.1.1's 374.6 — the pure share logic + the store's bootstrap ride the entry, `ShareLinkDialog` is a **1.2 KB gz lazy chunk**), lazy **200.4 KB gz** (9 chunks), all-JS 576.2; wasm **776.8/900 KB gz** unchanged |
| 5b. perf budgets | pass — TTI median **84 ms** of 2500; cholesterol open+validate median **505 ms** of 1000 |
| 6. Playwright | pass — **145 tests** (+4 `e2e/share.spec.ts`: the near-threshold round trip — generated high-entropy document at 99.5% of the limit, byte-exact serialisation through the oracle, the real clipboard (granted permissions), the payload cleared to `#/overview`, ordinary navigation after the share open, no cross-origin request on the share-open page; the oversized refusal with the size shown; the three corrupt payloads with the app staying usable; the small-document round trip — strict zero-console-error in all four) |

The privacy audit (`e2e/privacy.spec.ts`) is unchanged and green: a fragment never reaches a
server, and the share e2e records the share-open page making no cross-origin request (spec
section 10.3; decisions D58–D60).

### C10.1.1 — `scripts/verify.sh` run (2026-12-15, this machine; full log `/sandbox/verify-c10-diff.log` on the feature branch's tip — failed: 0, skipped: 0)

| Gate | Result |
| --- | --- |
| 1. cargo fmt + clippy (`wasm/`) | pass (no Rust change — the task ships no wasm edit) |
| 2. build-wasm.sh | pass |
| 3. lint / typecheck / format:check | pass |
| 3b. honest-copy audit | pass (the view's copy states the invariant instead of claiming more) |
| 4. Vitest | pass — **437 tests / 50 files** (+20: `tests/docDiff.test.ts` 17 — the crafted pair incl. the attribute-level change and the malformed-value case, the D57 matching rules incl. duplicate ids and the path-shift caveat; `tests/workerDiff.test.ts` 3 — the real-wasm pair, the single-document invariant through success AND failure, the parse-error mapping; the `tests/protocol.test.ts` minimal-message entry, message 39 of 39) |
| 5. build + budgets | pass — INITIAL JS **374.6/400 KB gz** (entry 295.2 + worker 79.4; +1.6 vs GHGAPS's 373.0 — the diff logic + `compare` ride the worker chunk, the route/store/menu the entry), lazy **199.3 KB gz** (8 chunks; `DiffView` 2.6), all-JS 573.8; wasm **776.8/900 KB gz** unchanged |
| 5b. perf budgets | pass — TTI median **84 ms** of 2500; cholesterol open+validate median **490 ms** of 1000 |
| 6. Playwright | pass — **141 tests** (+3 `e2e/diff.spec.ts`: the diff table through the File menu + the browser-side invariant, the paste path, the malformed comparison's honest parse error with the app staying usable; strict zero-console-error assertion in all three) |

The single-document invariant (the advisor's condition) is pinned at both levels:
`tests/workerDiff.test.ts` — serialisation byte-identical, revision unchanged, history depth and
cursor unchanged around a successful diff AND a failing one; `e2e/diff.spec.ts` — the same
through the `window.sbmlWorkbench` oracle. The comparison document structurally cannot reach
the IndexedDB autosave/recent-files (it never passes the store's open path) nor the console
handle (no comparison surface there) — decision D56.

### GHGAPS — `scripts/verify.sh` run (2026-12-15, this machine; full logs `/sandbox/verify-ghgaps.log` on the feature branch's tip, `/sandbox/verify-ghgaps-main.log` on the merged `main` and `/sandbox/verify-ghgaps-final.log` after the modifier-e2e addendum — all three failed: 0, skipped: 0)

| Gate | Result |
| --- | --- |
| 1. cargo fmt + clippy (`wasm/`) | pass (no Rust change) |
| 2. build-wasm.sh | pass |
| 3. lint / typecheck / format:check | pass |
| 3b. honest-copy audit | pass |
| 4. Vitest | pass — **417 tests / 48 files** (the 17 new: `tests/ruleFormula.test.ts` 8, `tests/rateLawInfix.test.ts` 4, `tests/workerReactionSides.test.ts` 4, + the `tests/tableExport.test.ts` infix-export test; the open-everything sweep re-run leaves `docs/m1-sweep-results.md` byte-identical) |
| 5. build + budgets | pass — initial JS **373.0/400 KB gz** (entry 294.8 + worker 78.2; +2.8 KB from C9B's 370.2), lazy 196.6 (7 chunks), wasm **776.8/900 KB gz** unchanged |
| 5b. perf budgets | pass — TTI median **84 ms** of 2500; cholesterol open+validate median **506 ms** of 1000 |
| 6. Playwright | pass — **138 tests** (the 5 new `e2e/reactionEditing.spec.ts`; the updated `e2e/tables.spec.ts` rate-law-infix assertion). The addendum run after the modifier e2e landed: `/sandbox/verify-ghgaps-final.log` (failed: 0, skipped: 0; row-build median 3.71 ms that run) |

The row-build timing the advisor asked for is measured inside gate 4 (`tests/rateLawInfix.test.ts`
logs it): the cholesterol reactions page (52 rows, all with kinetic laws) rebuilds in a median
**3.44 ms** on the branch run (5 runs, 3.10–5.31) and **4.00 ms** on the merged-`main` run
(3.88–5.28; log `/sandbox/verify-ghgaps-main.log`) — machine-load variance, the same order;
a scratch 2 000-reaction model with a kinetic law on every
reaction (`/sandbox/scratch-ghgaps/measure.mjs`) measures a median **18.5 ms** for all 2 000 laws
(~9 µs each) — a full 200-row page of reactions adds ~2 ms. No per-(revision, reaction) cache was
needed; the C1B scroll test, the budgets and the open+validate budget stay green.

One new API finding: **GH-1** (low; `docs/API-FINDINGS.md`) — a `<math>` with bare-text content
(an implicit `cn`) is invisible to the formula tree AND prints as empty text; the table's cells
degrade honestly, the inspector typesets empty math for that shape (a pre-existing C3 gap for a
document shape no fixture uses). The consolidated findings count moves 56 → **57** (GFINAL's input).

### GM3 — `scripts/verify.sh` run (2026-12-16, this machine; full log `/sandbox/verify-gm3.log` on the milestone tree — failed: 0, skipped: 0)

The M3 milestone run: after the six new screenshots, the screenshot script's determinism fixes
(commit `3f128a3`), the task-table verdict updates and the M3 report above. The library checkout
stays on `integration/workbench` @ `72b15a7`, untouched (`git status --porcelain` empty before
and after); nothing pushed; `docs/SPEC.md` byte-identical (`git diff` empty over the whole run).

| Gate | Result |
| --- | --- |
| 1. `cargo fmt --check` + `cargo clippy --target wasm32-unknown-unknown -- -D warnings` (`wasm/`) | **pass** (no Rust change in GM3 — the run touches `scripts/take-screenshots.mjs` and `docs/` only) |
| 2. `scripts/build-wasm.sh` | **pass** |
| 3. `npm run lint` / `npm run typecheck` / `npm run format:check` | **pass** |
| 3b. honest UI copy audit | **pass** (102 UI-copy files — GM3 changed no UI copy) |
| 4. `npm test` (Vitest) | **pass — 400 tests / 45 files**, including the **open-everything sweep re-run** (`openEverythingSweep.test.ts`: 71 fixtures — 67 test-inputs + 4 bundled examples — **71 pass, 0 wasm traps, 0 findings**; `docs/m1-sweep-results.md` rewritten byte-identically: the tree stays clean) |
| 5. `npm run build` + `scripts/check-budgets.mjs` | **pass** — INITIAL JS **370.2 KB gz** of 400 (entry 292.4 + worker 77.8); lazy **196.6 KB gz** reported not budgeted (8 chunks); wasm **776.8 KB gz** of 900 (all unchanged from the C9 part 2 run — GM3 ships no app code) |
| 5b. `scripts/check-perf-budgets.mjs` | **pass** — TTI cold median **84 ms** (83–85) of 2500; cholesterol open+validate median **506 ms** (489–507) of 1000 (the C9B figures reproduced on the milestone tree) |
| 6. `npx playwright test` against `vite preview` | **pass — 133 tests** (the gallery sweep with its strict console-error assertion included) |
| summary | **failed: 0, skipped: 0** |

Screenshot reproducibility (GM3's own check, outside the gates): two consecutive runs of
`scripts/take-screenshots.mjs` produce identical bytes for 32 of 34 shots; the two residuals
(`formula-editor-light.png`, `save-notice-light.png`) differ by 2–4 antialiasing pixels in a
2×3-pixel region — the GM2 band. The pre-GM3 drift (table badges racing the debounced
validation; the restore prompt's `Date.now()` seed; the fcose placement drift) is fixed in the
script (deviation 17 in the M3 report).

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

_(One report per milestone, per SPEC §9.4: M1 after C3, M2 after C5, M3 after C9. The M4/C10 stretch has no milestone report of its own; the final product DoD pass (GFINAL) closes the product.)_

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

---

### M3 — Showcase (tasks 11–17: B2, A4, B3, C6, C7, C8, C9) — COMPLETE; review gate WAIVED by the human's standing instruction

**Date:** 2026-12-16. **Status:** all seven M3 tasks (B2, A4, B3, C6, C7, C8 parts 1–2, C9 parts
1–2) implemented, tested, reviewed (advisor acceptance recorded in the run-level task log and
cited in the task table above) and merged; `scripts/verify.sh` green at every task boundary and
for the milestone as a whole — the milestone run (GM3) is recorded under "Latest gate results"
above with its log path (`/sandbox/verify-gm3.log`). The library chain is
`integration/workbench` @ `72b15a7` (… → B1 `7b50834` → A3 `7aad549` → B2 `ef15a23` → A4
`3ffabf2` → B3 `72b15a7`), untouched by the workbench tasks; the workbench app is on `main`
(no remote, nothing pushed). **M3 is the last build milestone: M4 (C10, the P2 stretch items)
follows, then the final DoD pass (GFINAL).**

#### What works (the M3 promise: references, network + layout, every package view, persistence, settings, the showcase)

- **B2 — the library's identifier-reference layer (library).** The static reference table (104
  rows after A4's follow-up fixes: every `SIdRef`/`metaid`-ref attribute of core, qual, fbc,
  layout, groups, comp and the rest, reconciled with the validator's own reference checks — the
  agreement test holds the two together), `references_to`/`references_to_metaid` (every element
  and attribute that spells an identifier, MathML `<ci>` texts and comp replacement/port
  references included) and `rename_sid`/`rename_metaid` (atomic; the refusal enum
  `RenameError::{InvalidNewId, AlreadyTaken, Unknown}`; the changed-sites list). Scope honesty is
  in the API: comp-chain (`SBaseRef`) references are **listed but not rewritten** in v1 — the C6
  dialog shows them as "not rewritten (v1 scope)" (pinned e2e).
- **A4 — the references bridge + the manifest's `refTargets` (library).**
  `SbmlDocument.referencesTo`/`referencesToMetaid`/`renameSid`/`renameMetaid` answer PLAIN site
  objects (wasm-bindgen's class instances cannot ride inside plain objects); a refusal throws a
  marker `{kind, value, message}` that maps 1:1 to the dialog's three states — the message is
  never parsed. The manifest grows `refKind`/`refTargets`/`refTargetPackage` (88 of 104 table rows
  marked; the 16 unmarked have no typed manifest member). Two library fixes came out of A4's
  tests and are for the maintainer's branch review: the `RenameSite.new` field contract and the
  reference table's missing `deletion comp:metaIdRef` row (104 rows now; the pinned figures moved
  together).
- **B3 — the four §6.3 helpers, investigated (library).** One became code: `RuleDescriptor`
  gains `package: Option<&'static str>` (all 733 rows; the agreement test pins it against the id
  convention; the coverage box's buckets are now `core: 138` + ten packages + `lint: 5`, and the
  issues panel groups lints under "lint" instead of the invented "not"/"unmodelled"/"unused"
  buckets). The other three are recorded with evidence (API-FINDINGS B3-1…B3-4): enable-package
  is already covered by `Sbml::activate_package` (the C8B flow consumes it), the declaration list
  needs no new enumerator, and the structural path stays a sys-crate concern per §6.3 itself.
- **C6 — references in the app (F-EDIT/F-INSPECT P1 half).** The inspector's "Used by" (every
  site of the library's scan — reference attributes AND `<ci>` texts — each clickable to its
  owner; cholesterol's `species_7` shows all 40), the rename refactoring (preview = the sites +
  the declaration; ONE transaction on a probe document, D31; preview-vs-outcome equality pinned
  at 40+1=41; the three refusal states from the marker, never the message), the safe delete
  (the confirmation lists the dangling references), and the manifest-derived reference pickers
  (D32 — a derivation test walks every `SIdRef` attribute of the real manifest). Plus the C4-4
  path-parser extension (with the empirical correction: `path()` emits LOCAL names — package
  objects were already selectable by `@path`) and the object index's comp-definitions scope
  marker (D33, closing TASK-LOG B2-4's "check the workbench for the same gap").
- **C7 — the network view and the layout drawing (F-NET P1 + the F-PKG layout item).** The
  bipartite reaction network (`#/network`: species/reaction nodes, compartment compounds,
  modifier edges dashed, the issue overlay, search highlight, the hide-species and the editable
  currency-metabolite filters — persisted, D36 — two-way selection sync, SVG/PNG exports via the
  app's own serializer, D38); "Use model layout" places nodes from the stored glyph bounding
  boxes with an exact-match-tested mapping (D37, including its no-flip y convention); the layout
  drawing (`#/layout`) is a faithful plain-SVG render of the stored glyphs and curves,
  independent of the network. The graph counting convention is documented (ARCHITECTURE §4h) and
  pinned by a sweep that derives the expected counts from `read.list` — never hardcoded. C7 also
  fixed a C1B bug the `[E]`-column work exposed (modifier references were silently dropped).
- **C8 — every package view (F-PKG).** Dedicated views for **qual** (the regulatory graph as
  plain SVG with arrow/bar sign heads, the transition table with every functionTerm rendered
  through the C3 pipeline, initial/maximum levels), **fbc** (bounds resolved to the bound
  parameters' values worker-side, the active objective with coefficients, gene products, the
  gene-product associations as readable boolean expressions with a raw-XML fallback for
  out-of-grammar forms, charge/formula columns joining the species table), **groups** (a card per
  group, members resolved against the object index — sid and `@path` forms — membership badges
  in every table) and **comp** (the definition tree with ports, external definitions,
  replacement/replaced-by links, the not-flattened explanation). **render/spatial** get the
  untyped raw-XML section with the library's `unmodelled-package` explanation (D43);
  **distrib/arrays/dyn/req/multi** ship the generic manifest-driven tables + inspector (P0);
  **enable-package** (F-EDIT P1) ships with the THREE-WAY `required` policy derived from the
  library's own value rules — arrays/comp/distrib/dyn/multi locked `true`, groups/req locked
  `false`, qual/fbc/layout either (D42, correcting B3-1's two-way reading, API-FINDINGS C8B-1).
  Visibility is the declaration scan (D40): the navigator offers a view only for a declared
  package, and the route stays total with an honest not-declared state.
- **C9 — persistence, settings, polish, the showcase (F-PERSIST, F-SETTINGS, F-SHOWCASE, the
  P1 opening extras).** The autosave record (last good serialisation, debounced 2 s, IndexedDB)
  with the restore prompt on start and the recent-files list (10 entries, clearable, over-cap
  snapshots recorded without their text and the honest reason — D45); the settings dialog (theme
  live + persisted, label mode, validation on/off — OFF never hides the Validate button, the
  debounce clamped to [100, 2000] ms, the currency list, clear all local data — D46/D48); the
  notes editor (the spec's lighter allowed shape: a textarea with sanitised live preview, D45 —
  the last protocol stub, the protocol is now TOTAL); the keyboard-only navigation and
  responsive single-column e2e; the TTI/fixture-timing budgets as gate 5b (D47); the
  **"About this library"** page (the version from the BUILD, the coverage numbers from the
  RUNTIME rule table — D51); the **API peek** (Rust + JS snippets generated from the manifest and
  the path, never hand-written — D52, with the honest no-downcast note, C9B-1); **Open from
  URL** and **Open from BioModels** (the CORS support VERIFIED first — the live evidence is
  D50's; the CSP widening is D49); the **repair walkthrough** ("Fix a broken model" + the guided
  side panel; the planted rule ids are the completion criterion — D53); and the **privacy
  audit** (a normal session is same-origin-only, request by request, and the audit asserts it is
  not vacuous).

#### The open-everything sweep re-run (the §12 DoD sweep's early evidence)

Re-run inside the GM3 `scripts/verify.sh` run (gate 4, `openEverythingSweep.test.ts`):
**71 fixtures (67 `test-inputs/` + 4 bundled examples — the walkthrough fixture joined at C9
part 2 by design), 71 pass, 0 wasm traps, 0 findings**; cholesterol's 300-issue parity holds and
the walkthrough fixture passes with its 5 planted issues. The artifact `docs/m1-sweep-results.md`
was regenerated by the C9B change and a re-run leaves it byte-identical (the run's `git status`
shows it unmodified). The UI-side half (the e2e gallery sweep with the strict console-error
assertion) is green inside the same run. **GFINAL's DoD sweep is this test re-run + the artifact
diff.**

#### Deviations from the spec, with reasons

The full ADR-style records are in `docs/DECISIONS.md` (D31–D53 for M3); the milestone-level list:

1. **The rename refactoring runs on a PROBE document** (parse snapshot → rename → serialise →
   commit; D31) — the bridge's refusal writes nothing, and the probe shape makes "a refusal is
   not a transaction" structural. Its dialog lives above the route branching (the inspector
   remounts on every route move — D31's lesson).
2. **`read.references` is sid-only** (D33): the metaid pair stays unbound in the protocol (no
   consumer needs it yet); the bridge exposes it. The object index covers the comp model
   definitions with a scope marker so the tables stay model-scoped while search/references reach
   the definitions.
3. **The bundle budget gate measures the INITIAL JS** (D34, §10.3's wording); the lazy chunks
   (Cytoscape 177.4 KB gz et al.) are reported, not budgeted.
4. **The graph's accessibility story** (D35): the canvas is supplementary; the summary line and
   the component lists carry selection and counts (aria-live/aria-current).
5. **The layout read, the qual graph and the layout drawing are structural walks / plain SVG**
   (D36/D37/D39) — no graph library for the package views; the network's fcose parameters are
   tuned so nodes never overlap (the e2e clicks node centres like a user).
6. **The layout drawing's coordinate convention does not flip y** (D37): the stored bounding
   boxes are drawn as-is; a flip would invent a coordinate system the package does not define.
7. **The dedicated views' visibility is the declaration scan; the route stays total** (D40) — a
   hand-typed URL for an undeclared package answers the honest not-declared state (e2e-pinned on
   cholesterol).
8. **The enable-package `required` policy is THREE-WAY** (D42, correcting B3-1's probe, which
   tested only the default value): the helper ENFORCES the locked values in both directions
   (parameterised test over all ten packages). Enabling fbc/multi on a blank document is NOT
   issue-free (fbc-20209, multi-20303 fire) — the dialog says so; the other eight stay clean.
9. **The untyped packages (render/spatial) get a raw-XML section at `#/untyped/<name>`** (D43),
   not a typed view — the library does not type them and the app must not pretend (spec §1.2).
   The spatial path is covered by a self-authored fixture: no `test-inputs/` document declares
   spatial (C8B-2).
10. **Package-object creation writes non-core manifest members namespaced** (D44), derived from
    the member's package — the library's own write path, verified against the fixtures; the
    manifest carries no explicit namespacing flag (C8B-3 proposes one, low priority).
11. **The notes editor is the spec's lighter allowed shape** (D45): "a plain textarea for XHTML
    source with live preview" — the spec offers it explicitly; the rich-text editor was not
    built. The restore record stays until the work is saved (D45's lifetime rule).
12. **The CSP `connect-src` widened to `'self' http: https:`** (D49) for the two explicit
    network actions (Open URL, Open from BioModels) — nothing else; `script-src` stays strict.
13. **Open from BioModels was IMPLEMENTED, not dropped** (D50): the spec made it conditional on
    verifying the API's CORS support; the verification succeeded (the live evidence, including
    the redirect-hop trap — address `biomodels.org` directly — and the non-credentialed-fetch
    requirement, are in D50).
14. **The timing budgets are medians of fresh-context samples** with the debounce inside the
    fixture window and a strict port (D47); the figures are hardware-sensitive and recorded per
    run, never adjusted silently.
15. **C7 fixed a C1B bug** (modifier references dropped from the equation data — the F-TABLES
    `[E]` column never fired): recorded because it changes a previously-shipped behaviour.
16. **C6 corrected C4-4's premise** (the finding claimed qualified path segments; measured:
    `path()` emits LOCAL names — the parser extension landed anyway as robustness, tested).
17. **GM3's screenshot reproducibility fixes** (this report): the badge-bearing shots wait for
    the automatic validation to land; the restore prompt's seeded timestamp is fixed; `shoot()`
    retries until two captures are pixel-identical; and the network shot uses "Use model
    layout" on the layout fixture because the plain fcose placement drifts across runs despite
    its `seed: 42` (measured: ~18k pixels of placement drift — a finding for C10 if the
    automatic layout's determinism is ever wanted as a feature). The residual is 2–4
    antialiasing pixels in 2 of 34 shots (the GM2 band).

#### The §8 feature-by-feature checklist (P0/P1) — the §12 product-DoD input

Status per bullet of SPEC §8: **done** (with a test that EXISTS in the tree and passes in the
recorded run — the GM3 run for the M3 report's own rows, the GHGAPS run for the three bullets
task GHGAPS closed), **deviation** (a recorded D-entry), or — historically — **GAP** (a spec bullet
that was not fully shipped when the M3 report was written; task GHGAPS IMPLEMENTED all three,
nothing is descoped and `docs/SPEC.md` is untouched). Unit tests live in `web/tests/`, e2e in
`web/e2e/`.

**F-OPEN (P0) — complete.**

| Bullet | Status | Evidence |
| --- | --- | --- |
| File picker, drag-and-drop, pasted XML, example gallery | done | `e2e/opening.spec.ts`: "the file picker opens a well-formed document and a malformed one shows the parser error", "a pasted XML string opens", "a dropped file opens", "every bundled example opens with no error state" (strict console assertion) |
| Files up to 20 MB open; parse progress shown | done | `e2e/opening.spec.ts`: "a file over the 20 MB cap is refused with a clear message"; `e2e/largeModel.spec.ts`: "opens in under 5 s with the main thread responsive" (831 ms measured); progress: `App.tsx`'s `ProgressOverlay` on `store.busy` (§7.2's >300 ms rule — no dedicated test; the busy path runs in every open e2e) |
| Open from URL (P1), clear CORS message, no proxy | done | `e2e/remoteOpen.spec.ts`: "a model over HTTP opens through the dialog", "a CORS-blocked response shows the clear message — and no workaround is promised"; `tests/remoteOpen.test.ts` (14: schemes, statuses, the 20 MB cap, timeouts) |
| Open from BioModels by identifier (P1) | done | D50 (CORS verified first — implemented, not dropped); `tests/remoteOpen.test.ts`: "the BioModels identifier validation and URL", `fetchBioModels`, the 404 wording; `e2e/remoteOpen.spec.ts`: "the dialog validates the identifier before any request (a bad id never reaches the API)"; the live manual run is recorded in D50 |
| Malformed XML → the parser error as reported, no crash | done | `e2e/opening.spec.ts` (the malformed test); the parser's own wording is shown verbatim (API-FINDINGS C1-1; no invented line/column) |
| Well-formed but invalid SBML opens normally | done | `tests/openEverythingSweep.test.ts` (71 fixtures, incl. invalid ones, 0 traps) |
| Level 1 opens with the unmodelled-level notice + read-only generic views | done | `e2e/opening.spec.ts`: "the Level 1 example opens with the unmodelled-level notice and read-only views"; edit gating D25 |

**F-OVERVIEW (P0) — complete.**

| Bullet | Status | Evidence |
| --- | --- | --- |
| Level/version, model id/name, declared packages with required flag + typed/untyped/not-modelled badges | done | the declaration scan (C1A; API-FINDINGS C1-2's workaround); `e2e/packageViewsC8b.spec.ts`: "declaring qual makes its types visible"; badges classified against the manifest |
| Counts per component type | done | `tests/outlineCounts.test.ts`: "the navigator outline counts equal the library's typed list lengths" (the AC, for every fixture) |
| Validation summary, rendered notes, creators/dates | done | `src/views/OverviewView.tsx` (`model-creators`; Dublin Core reads in `lib/outline.ts`); sanitised notes `tests/sanitize.test.ts`; `e2e/inspectSweep.spec.ts`: "malicious notes are neutralised…" |
| "What the validator checked" box + the honest not-performed note | done | C1A's coverage box over the 733-rule table; the GB3 buckets (`core:138` + ten packages + `lint:5`) checked by `tests/aboutCoverage.test.ts`: "the buckets sum to the rule total" (shared with the About page) |

**F-TABLES (P0) — complete (the two math bullets closed by task GHGAPS; D54).**

| Bullet | Status | Evidence |
| --- | --- | --- |
| One virtualised table per component type; package types when declared | done | `e2e/tables.spec.ts` (6 tests); `tests/packageTablesC8b.test.ts` (multi/distrib/arrays/dyn/req); `e2e/packageViewsC8b.spec.ts`: "multi: the speciesTypes table renders the library's four species types", "distrib, arrays, dyn, req: their fixtures render with the package sections and no errors" |
| Columns from the manifest; defaults + column picker; sort/filter over id and name | done | `e2e/tables.spec.ts`: "a declared package shows its attributes; an undeclared one does not", "a filter change issues exactly one bounded request; the rows follow", "a sort toggle issues one worker-side request with the sort" |
| Reactions: equation column `2 A + B ⇌ C`, modifiers `[E]` | done | `tests/reactionEquation.test.ts` (4 describes; the spec example and the four cases); the C1B modifier-drop bug fixed in C7 (deviation 15) |
| Reactions: a **rate law column in infix** | done (GHGAPS closed GAP-1) | D54; `tests/rateLawInfix.test.ts`: "cholesterol: every reaction row carries the A3 verdict; reaction_1 is `k1 * species_1`" + "an ACTUAL flagged formula (the census's multi ci-attribute case) drops the verdict honestly" (the honest raw fallback against a real flagged kinetic law, `test-inputs/multi/multi_example4.xml`); `e2e/tables.spec.ts`: "a reaction page — equation column included — arrives in exactly one request" (the infix cell on cholesterol's `reaction_1`); the row-build timing is measured and bounded (median 3.44 ms for the 52-reaction page — the GHGAPS TASK-LOG block) |
| Rules and assignments show `x = f(...)` / `d(x)/dt = f(...)` | done (GHGAPS closed GAP-2) | D54; `tests/ruleFormula.test.ts`: "formatRuleFormula (spec section 8 F-TABLES; task GHGAPS gap GAP-2)" — every kind the manifest exposes (the completeness walk over the real manifest; the no-lhs kinds — algebraicRule, constraint, delay, localParameter — answer the honest empty state, stated in a test); `tests/rateLawInfix.test.ts`: "every rule kind renders its honest form; the constraint (no lhs) answers absent; mathXml stays reachable" |
| AC: 5 000-species scroll at 60 fps | done | `e2e/speciesScroll.spec.ts`: "scrolls the species table within the 60 fps frame budget" (median 16.7 ms/frame vs the D14 thresholds) |
| AC: the equation formatter covers stoichiometry 1, non-integer, missing, reversible/irreversible | done | `tests/reactionEquation.test.ts`: "formatStoichiometry (the four spec cases start here)", "formatReactionEquation (the spec example and the four cases)" |

**F-INSPECT (P0) — complete.**

| Bullet | Status | Evidence |
| --- | --- | --- |
| Typed form from the manifest; only declared packages' attributes; "show all" reveals the rest + unknown raw attributes | done | `e2e/inspectSweep.spec.ts`: "declared package shows its attributes in the form; an undeclared one does not"; `e2e/tables.spec.ts` same for the tables |
| Malformed values shown raw with the parse error; correctable | done | `tests/elementData.test.ts`: "typed attribute reads (spec section 5.1 rule 3: no panic crosses the boundary)"; `e2e/tables.spec.ts`: "a malformed attribute breaks only its own cell…"; the repair path: `e2e/editing.spec.ts`: "repairing the README example (missing constant) through the form clears rule 20517" |
| MathML fields as typeset math, toggles to infix and raw XML | done | `e2e/math.spec.ts`: "the raw-XML view shows the stored source, and the infix control opens the C5 editor for a lossless formula" |
| Notes: sanitised XHTML | done | `tests/sanitize.test.ts`: "sanitizeNotes (spec section 10.3)"; `e2e/inspectSweep.spec.ts` (the injected script never runs) |
| Annotations: qualifier → URI with readable names, identifiers.org links | done | `tests/annotations.test.ts`: "renderStatement (the inspector's qualifier → URI rows)", "identifiersOrgLink (the link table; no network calls in the app)" |
| SBO term with a bundled label table, no network calls | done | `tests/annotations.test.ts`: "the bundled SBO label table (no network calls)" (`SBO:0000291` = "empty set", OLS-verified) |
| "Used by" (P1): reference sites from B2, each clickable | done | `e2e/references.spec.ts`: "the inspector's 'Used by' lists all 40 sites of species_7, MathML included, and they are clickable"; `tests/workerReferences.test.ts`: "the references bridge at the worker level" |
| Issues on this element, each with its rule summary | done | the inspector's issues section (C2); `e2e/issues.spec.ts` (rule summary + element link) |
| AC: e2e sweep over all objects of two fixture models, no runtime errors | done | `e2e/inspectSweep.spec.ts`: "selecting every object type of cholesterol and of the qual fixture shows a form, with no console errors" |

**F-VALIDATE (P0) — complete.**

| Bullet | Status | Evidence |
| --- | --- | --- |
| Auto-validate after open and after each edit transaction, 400 ms debounce | done | `tests/storeValidation.test.ts`: "the automatic validation (spec section 8 F-VALIDATE)"; C4's `afterEditTransaction()` hook feeds every transaction incl. undo/redo |
| Results tagged with the revision; stale discarded | done | `tests/storeValidation.test.ts`: "the stale-result discipline" |
| Group by severity/rule/package; filter by any | done | `tests/issues.test.ts`: "groupIssues…", "filterIssues…"; `e2e/issues.spec.ts`: "the panel groups by severity, rule and package, and filters by all three" |
| Rule id, rule-table summary, message, element link | done | C2; `e2e/issues.spec.ts` (the element link + selection test below) |
| Spec-rule vs library-lint marking, visibly | done | C2 (the `kind` marking; the lint bucket relabelled by GB3) |
| The "not validated" marker explained inline | done | C2 (the inline explanation of skipped further checks) |
| Unmodelled packages and levels explained | done | `tests/issues.test.ts`: "unmodelledExplanation…"; `e2e/issues.spec.ts`: "the unmodelled-level and unmodelled-package lints carry plain-words explanations" |
| Badges in the navigator and the tables | done | `e2e/issues.spec.ts`: "the navigator groups and the table carry issue badges" (D18's counting rule) |
| Gutter markers in the raw-XML view | done | `tests/issueLines.test.ts` (13 tests over real serialisations); the §6.4 limitation (markers are lines of the library's re-serialisation) is stated in the UI and ARCHITECTURE §4b (C2-3) |
| "Next issue" navigation | done | `e2e/issues.spec.ts`: "F8 cycles the issues and selects their elements; Esc closes the panel" |
| Export the issue list as CSV and JSON | done | `e2e/issues.spec.ts`: "the CSV and JSON exports match the visible list — and a filter changes the export"; `tests/issues.test.ts`: "issuesToCsv under adversarial content", "issuesToJson" |
| AC: cholesterol shows the library's native issue count | done | `tests/issueCountParity.test.ts`: "the cholesterol fixture: library-direct == worker conversion == recorded constant" (300; the severity/kind/per-rule distribution too); `e2e/issues.spec.ts`: "the status bar shows exactly the recorded issue counts (recorded AND live-checked)" |
| AC: clicking an issue selects the element and scrolls the table | done | `e2e/issues.spec.ts`: "clicking an issue selects the element: inspector AND the table scrolled to the row" |

**F-EDIT (P0 core; P1 reference half) — complete (the Reaction-editor bullet closed by task GHGAPS; D55).**

| Bullet | Status | Evidence |
| --- | --- | --- |
| Attribute editing with type-appropriate widgets (checkboxes, scientific-notation numbers, enum dropdowns, reference pickers) | done | `tests/workerEdits.test.ts`: "the C4 edit transactions"; `e2e/editing.spec.ts`: "an invalid SId does not commit: the field shows the syntax error inline"; pickers: `tests/referencePickers.test.ts`: "the reference pickers derive from the manifest", `e2e/references.spec.ts`: "the reference picker is manifest-driven: options from refTargets, warning on a non-match, pick commits" |
| Create objects with required attributes + unique-id suggestions; delete with confirmation | done | `tests/workerEdits.test.ts` (the create/delete transactions); `e2e/editing.spec.ts`: "create species -> create reaction -> delete -> undo -> redo, serialisation matching at each step" |
| Delete confirmation lists dangling references (P1, B2) | done | `e2e/references.spec.ts`: "deleting a referenced species lists its dangling references in the confirmation" |
| Duplicate = deep clone with fresh ids | done | `tests/workerEdits.test.ts`; `e2e/editing.spec.ts` (the cycle above) |
| Reorder within a list (P2) | done (C10.3.1) | the worker `move` op (C4A) + the inspector's up/down buttons (D65): `tests/listReorder.test.ts` (6 — the new-path re-route, the issue badge following the element, the no-op guard, the serialisation oracle), `e2e/annotationReorder.spec.ts` (the keyboard-driven move with the undo/redo walk) |
| **Reaction editor (P1): add/remove reactants, products, modifiers with species pickers and stoichiometry** | done (GHGAPS closed GAP-3) | D55; `tests/workerReactionSides.test.ts`: "the reaction reference sides (task GHGAPS gap GAP-3)" — the sides read, add/remove = ONE undoable transaction each (history +1, undo restores byte-identical serialisation), `constant="false"` asserted in the serialised output (rule 21116; API-FINDINGS C4-2); `e2e/reactionEditing.spec.ts`: the five tests on cholesterol's `reaction_1` (the species picker + stoichiometry add with the equation column updating, the product removal, the MODIFIER side add via the picker — the equation shows it as `[E]` — and remove, the stoichiometry edit, each with the history/serialisation oracle and zero console errors) |
| Edit notes (P1) — the spec's lighter allowed shape | done (deviation 11) | D45; `tests/workerSetNotes.test.ts`: "the notes editing (task C9, F-EDIT 'Edit notes')"; `e2e/notesEditing.spec.ts`: "the notes editor replaces the notes in one transaction, sanitised, and undo restores them" |
| Edit annotations (P2) | done (C10.3.1) | `tests/annotationEdits.test.ts` (15 — the qualifier add/remove with the RDF structure pruning, the raw-XML swap with the parse-before-mutate refusal, the no-op cases); `e2e/annotationReorder.spec.ts` (the add/remove cycle with the undo/redo walk + the identifiers.org regression pin; the raw swap + the malformed refusal with nothing moved) |
| New model = blank L3V2 with model + compartment | done | D25-era C4A helper; `e2e/smoke.spec.ts` (the blank document) + the overview's honest em dash before it (M1 deviation 15) |
| Enable package (P1) | done | `tests/enablePackage.test.ts`: "enable-package over all ten typed packages" (the three-way policy, both lock directions); `e2e/packageViewsC8b.spec.ts`: "declaring qual makes its types visible; undo removes them again", "the rule-locked rows enforce their required value" |
| Undo/redo for every edit; dirty marker + beforeunload | done | `tests/workerEdits.test.ts`: "the bounded snapshot history (decision D24)" (100 entries / 64 MB caps); `e2e/editing.spec.ts`: "the dirty marker appears after an edit and the beforeunload guard is registered and fires" |
| AC: edit → validate → undo → redo restores identical serialisations | done | `tests/workerEdits.test.ts` (byte-identical for four edit kinds); `e2e/editing.spec.ts` (the cycle) |
| AC: species + reaction + kinetic law from infix → no issues | done | `e2e/formulaEditing.spec.ts`: "species + reaction + kinetic law from infix -> zero validation issues; Apply is one transaction" |
| AC: the README's 20517 repair through the form clears the rule | done | `e2e/editing.spec.ts`: "repairing the README example (missing constant) through the form clears rule 20517" |

**F-MATH (P0 display, P1 editing) — complete.**

| Bullet | Status | Evidence |
| --- | --- | --- |
| Display: presentation MathML — fractions, powers, roots, piecewise, upright names, styled csymbols | done | `tests/mathRender.test.ts` (23 tests, incl. the operator sweep); `e2e/math.spec.ts`: "a cholesterol rule with divide and exp renders as MathML, with no console errors" |
| Editing: CodeMirror infix, parse-on-keystroke with span-underlined errors, autocomplete, live preview, Apply = one transaction | done | `tests/infixEditor.test.ts`: "the editor span mapping", "the autocomplete scope options"; `tests/workerSetMath.test.ts`: "the C5 formula editing"; `e2e/formulaEditing.spec.ts` (Apply is one transaction) |
| Non-lossless formulas open in raw-XML mode with the explanation | done | `e2e/formulaEditing.spec.ts`: "a non-lossless formula opens in raw-XML mode with the explanation" |
| AC: the renderer handles every operator of `MathOperator` | done | `tests/operatorCoverage.test.ts`: "the operator table covers the library exactly" (the three-way gate, D20) |
| AC: infix → apply → re-read preserves structure on the examples' formulas | done | `tests/formulaSweep.test.ts`: "the C5 formula sweep" — all 226 lossless formulas of the 235/226/9 census through the real edit path, structurally equal |

**F-NET (P1) — complete, including the P2 position-saving (C10.2.1).**

| Bullet | Status | Evidence |
| --- | --- | --- |
| Bipartite graph; reactant/product/modifier edges by role, modifiers dashed; compartments as compounds; type styling + issue overlay | done | `tests/networkGraph.test.ts`: "the network graph convention (crafted input)"; `e2e/network.spec.ts`: "the graph renders with the counts the model implies" |
| "Use model layout" from glyph bounding boxes, else fcose | done | `tests/modelLayout.test.ts`: "the model-layout position mapping (the library's layout fixture)" (exact match, D37); `e2e/network.spec.ts`: "'Use model layout' places the nodes at the stored glyph positions", "a document without a layout offers only the automatic layout (honest)" |
| Selection syncs both ways with inspector and tables | done | `e2e/network.spec.ts`: "selection syncs both ways: graph click → inspector; row click → graph highlight" |
| Filters: hide species; editable currency-metabolite list | done | `e2e/network.spec.ts`: "the currency-metabolite filter hides the default list and is editable"; persisted (D36) |
| Search and highlight | done | `tests/networkGraph.test.ts`: "search: the hits are the case-insensitive id/name substring matches"; the view's `network-search` input |
| Export SVG and PNG | done | `tests/networkSvg.test.ts`: "the network SVG export"; `e2e/network.spec.ts`: "the SVG and PNG exports download with real content", "the Export menu wires the graph entries" |
| Saving positions back into the layout package (P2) | done (C10.2.1) | D62; `tests/layoutSave.test.ts` (7 — the three document states, the D37 mapping round trip, one-transaction + byte-identical undo/redo incl. the enable-and-create case, the compartment-drag payload, the honest refusals), `e2e/layoutSave.spec.ts` (3 — the REAL pointer drag → save → mapped read-back AND "Use model layout" re-read, case (c) enable+create+one-undo, the Mukandavire creation + undo) |
| AC: node/edge counts match the model for the examples | done | `tests/networkGraph.test.ts`: "the graph counts equal the library's lists for every bundled example" (derived from `read.list`, never hardcoded) |
| AC: "Use model layout" positions match the glyph coordinates of `layout_example.xml` | done | `tests/modelLayout.test.ts` (exact-match mapping on the library fixture, incl. the `__s0` case) |

**F-PKG — complete, including the P2 multi dedicated view (C10.2.2).**

| Bullet | Status | Evidence |
| --- | --- | --- |
| Every typed package: generic manifest-driven tables + inspector (P0) | done | `tests/packageTablesC8b.test.ts` (the five generic-table packages' describes); `e2e/packageViewsC8b.spec.ts`: "the dyn event's inspector carries the package attributes (the manifest-gated form)" |
| qual: regulatory graph (signs as arrow/bar), transition table with math terms, levels | done | `tests/packageViews.test.ts`: "qual view data (test-qual/basic_example.xml)"; `e2e/packageViews.spec.ts`: "renders the library fixture with the graph, the levels and the math terms" (4 nodes / 9 edges / the self-loop / the signs / 5 math-rendered terms) |
| fbc: resolved flux bounds, objectives with coefficients, gene products + readable GPRs, charge/formula | done | `tests/packageViews.test.ts`: "fbc view data (test-fbc/example_fbc.xml)"; `tests/geneAssociations.test.ts` (printer + parser + the fixture's four associations); `e2e/packageViews.spec.ts`: "renders the library fixture: resolved bounds, the active objective, readable GPRs", "the malformed fixture renders every broken value raw" |
| comp: definition tree, ports, replacements as links, the not-flattened explanation | done | `tests/compViews.test.ts` (the three comp fixtures); `e2e/packageViewsC8b.spec.ts`: "renders eg-replacement…", "renders eg-ports…", "renders comp-21001 (L3V1): the chain reference resolves into the definition" |
| groups: cards with kind + resolved members, membership badges | done | `tests/packageViews.test.ts`: "groups view data (the groups fixtures)"; `e2e/packageViews.spec.ts`: "renders the fixture: the member link navigates, the species table badges", the nested-fixture test |
| layout: faithful read-only SVG drawing | done | `tests/layoutDrawing.test.ts`: "the layout drawing (faithfulness rules)"; `e2e/layoutDrawing.spec.ts`: "renders the fixture's glyphs with the faithful counts and a screenshot" |
| multi dedicated view (P2); distrib/arrays/dyn/req generic-only (P0); render/spatial raw sections | done (all) | the generic views per row 1; `e2e/packageViewsC8b.spec.ts`: "Mukandavire2020 declares render: the section carries the explanation and the honest empty state", "the self-authored spatial fixture: the section carries the lint and the element raw" (D43); the multi dedicated view (C10.2.2): `tests/multiViews.test.ts` (10 — every count DERIVED, incl. the sweep over ALL FOUR library `test-inputs/multi/` documents), `e2e/multiView.spec.ts` (4, strict zero-console-error), D63/D64 |
| AC: each dedicated view renders its fixture with no runtime error; counts match the library | done | `tests/packageViews.test.ts`: "the sweep: walk counts equal read.list totals on the library package fixtures"; every package e2e suite asserts ZERO console errors |

**F-SAVE (P0) — complete, including the P2 HTML report (C10.3.2).**

| Bullet | Status | Evidence |
| --- | --- | --- |
| Download as `.xml` with the original filename (or `model.xml`) | done | `tests/saveFile.test.ts`: "saveFileNameFor (the filename rules, decision D27)"; `e2e/save.spec.ts`: "paste and drag-drop opens save as model.xml; a new document does too" |
| The first-save-per-session formatting notice | done | `e2e/save.spec.ts`: "the formatting notice appears exactly once per session, and again in a fresh tab session" (D27) |
| File System Access where available; download fallback | done | `e2e/save.spec.ts`: "the File System Access picker is used when the browser offers it", "the download fallback runs when the picker is absent — with the exact serialisation" |
| Export: validation report CSV/JSON; tables CSV; graph SVG/PNG | done | `e2e/issues.spec.ts` (report exports); `tests/tableExport.test.ts` + `e2e/tableExport.spec.ts`: "exports the current table with its filter, quoting commas and quotes per RFC 4180", "an export over the row cap downloads the capped file AND says so"; the graph exports per F-NET above |
| Self-contained HTML report (P2) | done (C10.3.2) | D67; `tests/reportHtml.test.ts` (19 — the escaping of every hostile surface, the notes representation, the truncation rule, the honest copy, the builder-level self-containedness), `tests/modelReport.test.ts` (4), `e2e/report.spec.ts` (2 — the hostile fixture's download asserted TAG BY TAG and loaded from `file://` proving the payload is inert; the clean bill on a fresh blank model) |
| AC: the downloaded file re-opens with the same serialisation (byte-equal after a second round trip) | done | `e2e/save.spec.ts`: "the downloaded file re-opens with the same serialisation — ${fixture.name}" (two fixtures, one with notes + annotations + MathML) |

**F-SHOWCASE (P1) — complete, including the P2 console-handle expansion (C10.3.2).**

| Bullet | Status | Evidence |
| --- | --- | --- |
| "About this library" page: version compiled in, coverage numbers, code snippets, docs.rs link | done | `tests/libraryVersion.test.ts`: "the compiled library version (read.libraryInfo)"; `tests/aboutCoverage.test.ts`: "the About page coverage numbers (runtime rule table)"; `e2e/about.spec.ts` (6 tests, incl. "the coverage numbers are the rule table's: the buckets sum to the total", "the usage snippets are rendered") — D51 |
| API peek: Rust + JS snippets generated from the manifest + path | done | `tests/apiPeek.test.ts`: "the API peek generator" (golden strings + the `.d.ts`/library-source cross-checks); `e2e/apiPeek.spec.ts` (the core and the qual golden cases) — D52, with the honest no-downcast note (C9B-1) |
| Developer console handle (P2) | done (C10.3.2) | D68 (superseding the D26 subset): the enforced read-only allowlist — `tests/consoleProxy.test.ts` (8 — the refusal for EVERY edit-family type with the sender-never-called assertion, the allowlist-vs-protocol agreement, the D26 shapes kept), `e2e/consoleHandle.spec.ts` (3, strict zero-console-error — the refusal in the browser with the document byte-identical + the history unmoved); documented in README.md + ARCHITECTURE §4r |
| Repair walkthrough ("Fix a broken model") | done | `tests/walkthrough.test.ts`: "the walkthrough derivation"; `e2e/walkthrough.spec.ts`: "following the panel repairs all three planted issues until the report is clean" — D53 |

**F-PERSIST (P1) — complete.**

| Bullet | Status | Evidence |
| --- | --- | --- |
| Autosave (2 s debounce) + the restore offer on start | done | `tests/storePersistence.test.ts`: "the autosave (spec section 4.6)"; `e2e/persistence.spec.ts`: "reload with unsaved edits offers the restore, and restoring is content-identical", "discarding the offer deletes the record" |
| Recent files (10 entries, name/size/date/snapshot, clearable) | done | `tests/localStore.test.ts`: "the recent-files list (F-PERSIST)"; `e2e/persistence.spec.ts`: "the recent-files list caps at ten entries and can be cleared" (over-cap snapshots keep their metadata + the honest reason, D45) |
| Clear all local data from settings | done | `e2e/persistence.spec.ts`: "'clear all local data' wipes the IndexedDB stores and the workbench localStorage keys"; `tests/localStore.test.ts`: "clearing all local data (F-SETTINGS)" |

**F-SETTINGS (P1) — complete.**

| Bullet | Status | Evidence |
| --- | --- | --- |
| Theme (system/light/dark) | done | `e2e/settings.spec.ts`: "the theme pins live and persists; system follows prefers-color-scheme" |
| Labels by name or id | done | `e2e/settings.spec.ts`: "the label mode switches the rendered formula live and persists" (D19) |
| Validation on/off; the debounce interval | done | `e2e/settings.spec.ts`: "validation off stops the automatic runs; the Validate button still works" (D48), "the debounce clamps to the sane range and persists" |
| The currency-metabolite list | done | `e2e/settings.spec.ts`: "the currency-metabolite list edits, persists and resets" (D36) |

**P2 items — ALL EIGHT implemented in task C10 (rows 18a–18f), nothing descoped** (GFINAL
update; the M3-era note below is kept as the historical record): F-SHARE (compressed share links,
C10.1.2), F-DIFF (document comparison, C10.1.1), the multi dedicated view (C10.2.2),
layout-position saving (C10.2.1), the annotation editor (C10.3.1), the reorder UI (C10.3.1),
the console-handle expansion (C10.3.2) and the self-contained HTML report (C10.3.2). The table
rows above now carry the C10 test references.

#### The three GAPS — RESOLVED by task GHGAPS (2026-12-15): all three implemented, none descoped

> **Resolution (GHGAPS).** The orchestrator chose "implement" for all three (the human's standing
> instruction: complete everything; no §14 descope was recorded and `docs/SPEC.md` stays
> byte-identical). GAP-1 + GAP-2 share the worker-side A3-bridge path (decision D54, D21's
> deferral closed); GAP-3 is the inspector's reaction-reference section (decision D55). The
> §8 checklist rows above carry the test references; the gate record is the GHGAPS section under
> "Latest gate results" and the GHGAPS block of `/sandbox/TASK-LOG.md`. The audit text below is
> kept unchanged as the historical record.

No P0/P1 item was descoped by this report and `docs/SPEC.md` is byte-identical (verified with
`git diff` before the commit). The three bullets below are NOT fully shipped; each needs either
a small implementation task or a recorded §14 descope with a reason (the orchestrator's call,
not this report's):

- **GAP-1 — F-TABLES: "a rate law column in infix".** What the spec requires: the reactions
  table's rate-law column shows the law as infix text. What shipped: the column exists and shows
  the STORED MathML XML, whitespace-collapsed and truncated at 64 characters with the full value
  on hover (`web/src/components/GroupTableView.tsx`'s `RATE_LAW_COLUMN` branch rendering
  `row.rateLawXml`; the worker fills it in `web/src/worker/document.ts` — `kineticLawMathXml`).
  Where the gap is: D21 (C3) recorded the deferral — "an infix/rate-law column is C5's (it needs
  the B1/A3 bridge)" — and C5 shipped the formula EDITOR but never changed the table column, so
  the deferral's owner dropped it. The A3 bridge (`MathNode.toInfix`) makes a worker-side infix
  column feasible per row (one typed read per row, inside the existing one-request-per-page
  batch); the alternative is recording a §14 descope. Cost estimate: small (the worker's row
  builder already walks the kinetic law; the census pins the bridge over all 235 formulas).
- **GAP-2 — F-TABLES: "Rules and assignments show `x = f(...)` or `d(x)/dt = f(...)`".** What
  the spec requires: the rules/assignments tables present the law attached to the variable. What
  shipped: the default columns for `assignmentRule`/`rateRule`/`initialAssignment`/`constraint`
  are `variable`, `mathXml` (the raw `<math>…</math>` source), `name`
  (`web/src/lib/tableColumns.ts` lines 69–70 and the `MATH_XML_COLUMN` definition); no
  `x = …`/`d(x)/dt = …` formatter exists anywhere in `web/src`. Where the gap is: no task owned
  this bullet (C1B built the `mathXml` column; C3's D21 kept the columns source-text; C5 owned
  the editor, not the columns). The infix printer (GAP-1's dependency) would also serve this
  bullet; the alternatives are the same (implement, or §14 descope with a reason).
- **GAP-3 — F-EDIT: "Reaction editor (P1): add and remove reactants, products and modifiers
  with species pickers and stoichiometry".** What the spec requires: editing an EXISTING
  reaction's reference sides through the UI. What shipped: (a) at CREATE time the reaction dialog
  carries reactant/product/modifier rows — species inputs with the document's species ids as
  suggestions and a stoichiometry field, all in ONE transaction
  (`web/src/components/CreateObjectDialog.tsx`, its header documents the shape; the
  `edit.create` `items` tree, `web/src/protocol/messages.ts`); (b) the kinetic law edits as infix
  through the inspector (C5, `e2e/formulaEditing.spec.ts`); (c) stoichiometry of an existing
  reference is NOT editable either — `speciesReference` elements carry no id, appear in no
  component table, and `web/src/views/InspectorPane.tsx` has no reactant/product section (its
  "reference" surface is the object's own "Used by" scan). Where the gap is: no task owned a
  post-creation reaction editor (C4A's row records "Reaction editor" only via the create dialog;
  no test anywhere adds or removes a reference of an existing reaction). The protocol already
  supports the fix generically (`edit.create` with `parentHandle` + `listName`, `edit.remove` by
  path); the missing piece is the UI surface (a reaction section in the inspector with the three
  reference sides, pickers and stoichiometry). Cost estimate: medium (the pieces exist; the
  surface does not).

#### The §12 product-DoD checklist — CLOSED by GFINAL (2026-12-16)

- [x] **Every P0/P1 feature implemented with its ACs covered, or marked descoped in SPEC.md's
  changelog with a reason.** Status (GHGAPS, 2026-12-15; re-verified by GFINAL, 2026-12-16):
  every P0/P1 bullet of §8 is done with a passing test — the three GAPS the M3 report listed are
  IMPLEMENTED (not descoped; `docs/SPEC.md` untouched, no §14 entries): GAP-1/GAP-2 by task
  GHGAPS (D54) and GAP-3 by the same task (D55); see the §8 checklist rows above for the test
  references (every cited test file exists in the tree — GFINAL checked each; the final
  `scripts/verify.sh` run below executes all of them green). **All eight P2 items are also
  implemented** (task C10, rows 18a–18f; the §8 table's P2 rows updated by GFINAL). Nothing is
  descoped anywhere: `docs/SPEC.md` §14 has no new entries because no spec change was ever needed.
- [x] **The app opens, validates, edits and saves every model in `public/examples/` and every
  `test-inputs/` fixture without a wasm trap.** The e2e "open everything" sweep =
  `tests/openEverythingSweep.test.ts`: **71/71 fixtures (67 test-inputs + 4 bundled examples),
  0 traps, 0 findings**, the artifact `docs/m1-sweep-results.md` deterministic (GFINAL re-ran it:
  the artifact's SHA-256 `64b1ac42…` is byte-identical before and after the run; the tree stays
  clean). The UI-side half — the e2e gallery sweep over `public/examples/` with the strict
  console-error assertion (`e2e/opening.spec.ts`: "every bundled example opens with no error
  state") — passes in the GFINAL `scripts/verify.sh` run (161 Playwright tests, zero console
  errors anywhere in the suite). The edit/save halves are the per-feature AC tests (F-EDIT,
  F-SAVE rows above), all green in the same run.
- [x] **The library branches (A1–A4, B1–B3) pass `make verify` and are ready for review.**
  `integration/workbench` @ `72b15a7`; each task branch kept (`feat/wasm-sys-a1/a2/a3/a4`,
  `feat/math-infix`, `feat/sid-references`, `feat/wasm-sys-helpers`); `make verify` green at each
  merge (skips recorded per block in TASK-LOG: libpython3.11, `SPEC=`, `./syntactic` — all
  environmental). GFINAL re-ran `make verify` at the final state (`72b15a7`, tree clean) — the
  result is under "Latest gate results" below; the branch chain with its gate results and the
  §5.7 **Book follow-up** list is in the GFINAL report at the bottom of this file. Nothing
  pushed; `main` untouched at `e0900b6`.
- [x] **README, ARCHITECTURE, DECISIONS, API-FINDINGS and PROGRESS current.** GFINAL
  (2026-12-16) re-verified all five against the as-built state: README gained a feature overview
  naming every §8 feature including the eight P2 items (its stale "A1+A2" dependency note now
  says A1–A4 + B1–B3); ARCHITECTURE carries the C10 sections §4n–4r (diff, share, multi,
  annotation/reorder, report + console handle); DECISIONS runs D1–D68 (D65–D68 are the C10
  entries); API-FINDINGS holds **61 entries** (56 at M3 + GH-1, C10-1/2/3, C10.3.1-1); PROGRESS
  is this file. `docs/SPEC.md` is **byte-identical** to the copy C0 committed (SHA-256
  `6798d77c84b59e7f48e8b6125a14e1dfe64e3def67da9839e8e64ab9e9b75cf7`, matching the TASK-LOG C0
  record; `git diff` empty) — **no modification was made to the spec during the run**, so its §14
  changelog correctly carries no new entries.
- [x] **The final report: what was built, what was not, known issues, the API-findings summary,
  screenshots of each main view in light and dark.** The report is the GFINAL section at the
  bottom of this file; the screenshot half was DONE at GM3 and re-verified by GFINAL: **34 shots**
  in `docs/screenshots/`, every main view in light AND dark (the inventory table is in the M3
  report above; nothing was stale — C10's views are documented in ARCHITECTURE §4n–4r and their
  e2e suites, and the shot inventory is the agreed GM3 set).

#### Open API findings — the consolidated summary (the §12 input)

The full log is **`docs/API-FINDINGS.md`** — **56 entries** at the end of M3 (43 at M2 + 13:
B3-1…4, C6-1…4, C8-1, C8B-1…3, C9B-1). Counts by area:

| Area | Entries | State at M3 |
| --- | --- | --- |
| Seeded from A1/A2 + the spec's known gaps | 17 (1–17) | 16 and 17 FIXED (B1+A3; B2+A4+C6); 6 FIXED (B3-4); 15 out of scope (§6.4, another repository); the rest open for the maintainer |
| C0–C3 (the viewer) | 13 | workarounds pinned; C1-1/C1-2 are the medium-priority library asks |
| B1/A3 (the infix layer, LIBRARY-side) | 3 (B1-1…3) | for the maintainer's branch review |
| C4/C5 (the editor) | 7 | C4-1…3 are the medium-priority library asks; C4-4 corrected+hardened; C5-1 low |
| B3 (the §6.3 investigation) | 4 | B3-4 implemented (library); B3-1 corrected by C8B-1; B3-2/3 no change |
| C6 (references in the app) | 4 | C6-1 fixed workbench-side; C6-2/4 deliberate; C6-3 low |
| C8/C8B (package views) | 4 | C8-1 (the qual list-name divergence) low; C8B-1 corrects B3-1; C8B-2/3 recorded |
| C9B (showcase) | 1 | C9B-1 (no downcast binding) low |

**Maintainer-actionable (library-side, for the `integration/workbench` branch review):**

- **Resolved by this run's library branches** (the review payload): entry 16 (no infix text —
  B1 `7b50834` + A3 `7aad549`), entry 17 + C1-4 (no reference listing/rename — B2 `ef15a23` +
  A4 `3ffabf2`), entry 6 + C2-2 (no rule package — B3 `72b15a7`, `RuleDescriptor.package`),
  C3-1 (no `cnUnits` — resolved by A3's bridge), plus the two fixes that came out of A4's tests
  (the `RenameSite.new` contract; the missing `deletion comp:metaIdRef` table row) and the
  B2-4 workbench-side gap closure.
- **Open library asks, medium priority** (each with its finding's proposed change): C4-1 (the
  deferred constructors — a second consumer would need them), C4-2 (the typed constructors do not
  produce L3V2-clean documents), C4-3 (detach/child-creation/deep-clone on the generic wrapper),
  C1B-1 (the dispatch answers the most specific class; consumers must know `upcast()`), C1-2 (a
  `declared_namespaces()` accessor), C1-1 (a public parse-failure byte offset), seeded 2
  (`SId::try_get` reads malformed as absent), seeded 3 (`XmlList` has no checked set).
- **Open library asks, low priority:** C9B-1 (no downcast binding), B1-1 (multi attribute-
  carrying `ci` accessors), B1-2 residual (a `sep`-preserving `cn` payload reader), B1-3
  (`Cn::type_().get()`'s panic pattern), C5-1 (the untrimmed `cnValue`), C3-2 residual, C6-3
  (`RenameSite` has no attribute namespace), seeded 4/5/9/10/11/12/13/14.
- **Out of scope, recorded:** entry 15 / C2-3 (source line/column — needs
  `biodivine-lib-xml-dom`, another repository), C0-1 (the §4.4 path example is misleading — a
  spec-wording follow-up), C3-3/C5-2/C5-3/C6-2/C6-4/C8B-2 (workbench-side or informational).

No sweep failure produced a new API finding: the M3 sweep re-run found no breakage to attribute.

#### Screenshots (milestone evidence) — every main view, light and dark

`docs/screenshots/`, captured by `scripts/take-screenshots.mjs` (reproducible; serves `web/dist`
with `vite preview` and the pinned Chromium). **GM3 added the six shots that closed the coverage
gaps** (the C9 refresh predated dedicated C7/C8 shots) and made the whole set deterministic
(deviation 17): **34 shots**, every main view in light AND dark:

| Main view | Light | Dark | Shows |
| --- | --- | --- | --- |
| Overview **(M3 pair verified)** | `overview-light.png` | `overview-dark.png` | the F-OVERVIEW dashboard of cholesterol (300-issue badges, coverage state) |
| Component table | `table-light.png` | `table-dark.png` | the F-TABLES reactions table (equation + rate-law columns, issue badges) |
| Inspector | `inspector-light.png` | `inspector-dark.png` | the F-INSPECT form of an object with a formula AND notes (the self-authored fixture, M1 deviation 18) |
| Issues panel | `issues-light.png` | `issues-dark.png` | the F-VALIDATE drawer over cholesterol (300 issues, severity summary) |
| **Network view (M3, NEW)** | `network-light.png` | `network-dark.png` | the F-NET graph over the library's layout fixture with "Use model layout" ON — all 12 nodes at their stored glyph positions (the deterministic placement; the spec's layout-driven mode shown) |
| **Layout drawing (M3, NEW)** | `layout-light.png` | `layout-dark.png` | the F-PKG layout item — the faithful plain-SVG render of the stored glyphs and curves (D37) |
| **Package view (M3, NEW)** | `packageview-light.png` | `packageview-dark.png` | the F-PKG qual dedicated view — the regulatory graph (arrow/bar signs), the species levels and the math-rendered function terms |
| Formula editor | `formula-editor-light.png` | `formula-editor-dark.png` | the C5 infix editor over cholesterol's `reaction_1` (M2) |
| About **(M3 pair verified)** | `about-light.png` | `about-dark.png` | the F-SHOWCASE About page (version + runtime coverage) |
| Walkthrough | `walkthrough-light.png` | `walkthrough-dark.png` | the repair walkthrough panel over the planted-issues example (D53) |
| Settings | `settings-light.png` | `settings-dark.png` | the F-SETTINGS dialog (C9A) |
| Restore prompt | `restore-prompt-light.png` | `restore-prompt-dark.png` | the F-PERSIST restore offer over a seeded record (now a fixed timestamp — deviation 17) |

Extras kept: `welcome-light.png`, `navigator-search-dark.png` (C1A); `save-notice-light/dark.png`,
`export-menu-light/dark.png` (M2); `api-peek-light.png` (C9B); `remote-open-light.png` (C9B);
`network-state-light/dark.png` — the HISTORICAL pre-C7 record the M1/M2 reports reference (the
main area before the network view existed; superseded by `network-*.png` above, kept so the
earlier reports' tables stay readable).

#### Gate status at the milestone

The last per-task run before this report is the C9 part 2 run (400 Vitest / 133 Playwright;
budgets: initial JS 370.2/400 KB gz, wasm 776.8/900 KB gz, TTI 84/2500 ms, fixture
open+validate 506/1000 ms). The GM3 milestone run — after the six new screenshots, the screenshot
script's determinism fixes and this report — is recorded under "Latest gate results" above:
**failed: 0, skipped: 0**, with the open-everything sweep re-run inside it (71/71).

#### The M3 review gate — WAIVED by the human's standing instruction (no pause)

SPEC §9.4 says: "Then stop and wait for human review before starting the next milestone,
**unless the human has said to continue**." The human HAS said to continue. The standing
instruction, conveyed to this run on 2026-12-15, reads verbatim:

> "The human has explicitly instructed (2026-12-15): continue working through the whole plan
> without confirmation pauses in the middle."

Basis: the §9.4 "unless the human has said to continue" clause. Therefore **no pause happened at
the M3 boundary and M4 (C10 — the P2 stretch items) follows** under the same instruction. The
deliverable summary a reviewer would have seen at a pause is this section: what works (above),
the §8 checklist with its three GAPS flagged for the orchestrator, the deviations with reasons,
the consolidated API findings (56 entries), the sweep re-run (71/71) and the screenshots. The
library branches (B2 `ef15a23`, A4 `3ffabf2`, B3 `72b15a7` on `integration/workbench`) remain
local, ready for the maintainer to review; nothing was pushed.

---

## GFINAL — Final definition-of-done pass and the final report (2026-12-16)

This is the §12 product definition-of-done pass and the run's final report. Everything below was
verified against the tree at the commit recorded in each gate result; nothing was pushed in either
repository.

### What was built (all four milestones, every task of SPEC §9.1)

- **M1 Viewer** (tasks 1–6): the `biodivine-lib-sbml-wasm-sys` binding crate (A1 skeleton +
  generator + core classes; A2 manifest/dispatch/value types), the workbench repository (C0:
  scaffold, worker + supervisor + typed zod protocol), the read-only viewer (C1 opening, overview,
  navigator, virtualised tables, inspector; C2 the validation panel with badges, navigation and
  exports; C3 the MathNode → presentation-MathML renderer).
- **M2 Editor** (tasks 7–10): the library's `math::infix` printer/parser (B1) and its wasm bridge
  (A3); attribute editing, create/delete/duplicate, snapshot undo/redo, new model (C4 part 1);
  saving and exporting (C4 part 2); the CodeMirror infix formula editor (C5).
- **M3 Showcase** (tasks 11–17): the library's identifier reference table + `references_to` +
  `rename_sid` (B2) and its wasm bridge + the manifest's `refTargets` (A4); the §6.3 helper
  investigation, implemented where the gap was real (B3: `RuleDescriptor.package`); "used by",
  rename-with-refactoring, safe delete and reference pickers (C6); the network view and the layout
  drawing (C7); the dedicated package views qual/fbc/groups (C8 part 1) and comp/render/spatial +
  enable-package + the generic package tables (C8 part 2); persistence, settings, accessibility
  and performance polish (C9 part 1) and the showcase features + the P1 opening extras (C9 part
  2). Task GHGAPS then closed the three §8 gaps the M3 report flagged (the infix rate-law column
  and the `x = f(...)` rule column via the A3 bridge — D54 — and the reaction-reference editor —
  D55).
- **M4 Stretch** (task 18, sub-tasks 18a–18f): all eight P2 items — F-DIFF document comparison,
  F-SHARE gzip share links, layout-position saving into the layout package, the multi dedicated
  view, annotation editing, list reordering, the self-contained HTML model report and the
  read-only `window.sbmlWorkbench` console handle. The protocol is 43 messages and TOTAL.

The §12 checklist above is closed item by item with evidence pointers (test names, doc sections,
gate results). **Nothing was descoped**: every P0, P1 and P2 feature of SPEC §8 is implemented
with its acceptance criteria covered by tests that run green in the final gate run below.

### What was not built

Nothing from the spec was descoped or dropped. The honest limitations below are the spec's own
scope statements or measured environment facts, not unfinished work:

1. **`consistency` and `modeling` rules are not checked** — SPEC §1.2's non-goal (the library does
   not implement them). The coverage box and the issues panel say so in the UI; the app never
   pretends otherwise (§10.3's honesty rails are e2e-gated).
2. **Renames across `comp` submodels (`SBaseRef` chains) are listed but not rewritten** — SPEC
   §6.2's first-version scope note; the rename dialog shows those sites as "not rewritten (v1
   scope)" (`e2e/references.spec.ts`, the comp fixture).
3. **GH-1: a bare-text `<math>` (an implicit `cn`) is invisible to the formula tree** and prints
   as empty text with the whole subtree flagged not-losslessly-editable (API-FINDINGS GH-1, low
   priority; the proposed workbench-side fix is recorded there; no bundled or library fixture uses
   the shape, so no user-visible breakage exists today).
4. **The fcose automatic network layout is seeded (42) but not pixel-stable across runs** (GM3
   measured ~18k px drift; the D35 handle's coordinates carry no contract). The "Use model
   layout" mode IS deterministic and is what the screenshots and the AC tests use
   (`tests/modelLayout.test.ts`, exact glyph-position match).
5. **Raw-XML gutter markers are lines of the library's re-serialisation**, not of the user's
   source file — SPEC §6.4 (no source line/column in `biodivine-lib-xml-dom`, another repository);
   the limitation is stated in the UI and in ARCHITECTURE §4b.
6. **Two gate skips are environmental, never code**: the library's py-sys wrapper tests need
   `libpython3.11` (not installed here) and the corpus gates need `SPEC=`/`./syntactic` (not
   checked out here); the workbench reports zero skips.

**No wasm trap was found anywhere in the run**: the open-everything sweep exercises read +
validate + write over all 71 fixtures with a trap-as-hard-failure discipline (71/71 pass), and
every e2e suite asserts zero console errors.

### Known issues

- None open at the product level. The known-issue surface is the API-findings log below (library
  friction for the maintainer) and the limitations above.
- Pre-existing, untouched, recorded: the wasm-sys crate's `README.md` line about `refTargets` was
  stale since A4 (TASK-LOG GB3 note); the 2 pre-existing `build.rs` clippy lints trip only an
  ad-hoc `--target wasm32` clippy invocation (the workspace-wide gate is clean); the wasm-sys
  crate's 296 `--document-private-items` rustdoc warnings are A1–A3 code, not gated by that flag
  set (the references module page added by A4 is clean under it).

### API-findings summary (the §12 deliverable for the maintainer)

The full log is **`docs/API-FINDINGS.md`**: **61 entries** at the end of the run (17 seeded from
A1/A2 + the spec's known gaps; 44 from C0 onward — 56 at M3 plus GHGAPS's GH-1 and C10's
C10-1/C10-2/C10-3/C10.3.1-1). The consolidated triage (M3 report section above, unchanged except
for the five new entries) puts the maintainer-actionable set in three buckets:

- **Resolved by this run's library branches** (the review payload): entry 16 (no infix text — B1 +
  A3), entry 17 + C1-4 (no reference listing/rename — B2 + A4), entry 6 + C2-2 (no rule package —
  B3), C3-1 (no `cnUnits` — A3's bridge), plus the two fixes A4's tests exposed (`RenameSite.new`
  contract; the missing `deletion comp:metaIdRef` table row).
- **Open library asks, medium priority**: C4-1 (deferred constructors), C4-2 (typed constructors
  do not produce L3V2-clean documents), C4-3 (detach/child-creation/deep-clone on the generic
  wrapper), C1B-1 (dispatch answers the most specific class; `upcast()` is on the consumer),
  C1-2 (a `declared_namespaces()` accessor), C1-1 (a public parse-failure byte offset), seeded 2
  (`SId::try_get` reads malformed as absent), seeded 3 (`XmlList` has no checked set).
- **Open library asks, low priority / informational**: C9B-1 (no downcast binding), B1-1
  (multi attribute-carrying `ci`), B1-2 residual, B1-3, C5-1 (untrimmed `cnValue`), C3-2
  residual, C6-3, C8-1 (the qual list-name divergence), GH-1, C10-2/C10-3 (the layout-package
  strictness findings), C10.3.1-1 (the CORE package has no reference-existence rules), seeded
  4/5/9/10/11/12/13/14 and the informational A1 items (7, 8). Out of scope and recorded: entry 15
  / C2-3 (source positions — another repository), C0-1 (the §4.4 path example is misleading),
  C3-3/C5-2/C5-3/C6-2/C6-4/C8B-2/C8B-3/C10-1 (workbench-side or informational).

### The library branch chain for the maintainer (SPEC §9.1; library repo `biodivine-lib-sbml`)

All seven branches exist, were each merged `--no-ff` into `integration/workbench` in the order
below, and the chain is verified with git at the final state (tips and merge hashes re-checked
against `/sandbox/TASK-LOG.md` by GFINAL; every merge is an ancestor of
`integration/workbench`; `main` is untouched at `e0900b6`; the only remote is the pre-existing
`origin`; nothing was pushed).

| # | Task | Branch (tip) | Merged into `integration/workbench` as | Gates |
| --- | --- | --- | --- | --- |
| 1 | A1 — wasm-sys crate skeleton, generator, core classes | `feat/wasm-sys-a1` (`e324a39`) | `d0bdeeb` | `make verify` green at the merge (TASK-LOG A1 block; the pre-existing py-sys rustdoc-1.100 drift was absorbed later by B1's regeneration) |
| 2 | A2 — manifest, dispatch table, value types | `feat/wasm-sys-a2` (`e9b5ba4`) | `282f557` | `make verify` green (TASK-LOG A2 block) |
| 3 | B1 — `math::infix` printer + parser | `feat/math-infix` (`1811787`) | `7b50834` | `make verify` green (TASK-LOG GB1 block; py-sys `public_surface.py --check` back to PASS at 6787 items) |
| 4 | A3 — the infix bridge (`toInfix`/`parseInfix`) | `feat/wasm-sys-a3` (`c34d022`) | `7aad549` | `make verify` green (TASK-LOG GA3 block) |
| 5 | B2 — reference table, `references_to`, `rename_sid` | `feat/sid-references` (`d5493f8`) | `ef15a23` | `make verify` green (TASK-LOG GB2 block) |
| 6 | A4 — references bridge + `refTargets` | `feat/wasm-sys-a4` (`5afc239`) | `3ffabf2` | `make verify` green (TASK-LOG GA4 block; carries the two B2-test fixes `5d6ae38`) |
| 7 | B3 — the §6.3 helpers investigation | `feat/wasm-sys-helpers` (`ee05a2f`) | `72b15a7` | `make verify` green (TASK-LOG GB3 block; `RuleDescriptor.package` implemented) |

**Final gate run at the chain tip** (`integration/workbench` @ `72b15a7`, tree clean, log
`/sandbox/verify-gfinal-lib.log`): **all gates passed, 3 skipped** — the skips are the
environmental ones (the py-sys wrapper tests need `libpython3.11`; the `SPEC=` specification
checkout and the `./syntactic` corpus are not present; two diagnostic examples skip by design).
**1630 tests passed, 0 failed** across 29 test binaries (the crate's debug + release suites,
macros, sbml-test-suite, doctests, and the wasm-sys Node suites under `wasm-pack test --node`).
The gates include `cargo fmt --check`, clippy `-D warnings` (debug + release), the py-sys and
wasm-sys generated-artifact `--check` gates, the wasm32 build, the examples, the rule-coverage
doc check, the private-items rustdoc gate and the package-set check.

#### Book follow-up (SPEC §5.7; for the PR description — the book is outside this checkout)

Collected by GFINAL from EVERY library task block of `/sandbox/TASK-LOG.md`:

- **A1** — the maintainer chapter (`biodivine-book/src/sbml/`) should gain the new workspace
  member: the `wasm-bindgen` wrapper crate, its generator (shared inventory with py-sys), its
  gates in `verify.sh`/`Makefile` (`make wasm-bindings`), and the `test-inputs`-driven Node test
  suites. (The §5.7-required `AGENTS.md` paragraph describing the crate, its generated artifacts
  and its gates LANDED in the library's `AGENTS.md` with A1 — verified present at the chain tip.)
- **A2** — the same chapter should mention the A2 additions: the dispatch table and the manifest
  as generated artifacts, the identity surface and subtype casts on every class, and the `SIdRef`
  convention A4 honoured.
- **B1** — the book's formula chapter should gain a section on the text form (the grammar page is
  the contract; the strict-subset claim with its basis belongs there in maintainer-facing terms);
  the maintainer chapter's workspace layout should name the `math::infix` module and its gates.
- **A3** — the formula chapter should mention the workbench bridge (`toInfix`/`parseInfix`) as the
  reference consumer of `math::infix`; the maintainer chapter should name the wasm-sys crate's
  infix section in its `BINDINGS.md`.
- **B2** — the book's SBML chapter should name the `references` module in the object-model tour
  (the table is the canonical statement of what each reference attribute may name); the maintainer
  chapter should name the `references` module and its gates.
- **A4** — the maintainer chapter's wasm-sys paragraph should name the references bridge
  (`src/references.rs`) and the manifest's run-time `refTargets` lookup (the table as single
  source); the references module's book page should state the two schema decisions C6/C8 consume
  (`UnitSId` rows are `SIdRef`-typed with `refKind` keeping the space; `targets: None` omits
  `refTargets` — wildcard = absence).
- **B3** — its TASK-LOG block records no book follow-up (the investigation task; its library
  change, `RuleDescriptor.package`, is a validation-chapter natural if the maintainer wants one).

### SPEC.md — no modifications during the run

`docs/SPEC.md` is **byte-identical** to the copy task C0 committed as this repository's first
commit: SHA-256 `6798d77c84b59e7f48e8b6125a14e1dfe64e3def67da9839e8e64ab9e9b75cf7`, matching the
value recorded in the TASK-LOG C0 block (the former `SPEC-STAGING.md` hash) — re-hashed and
`git diff`-verified by GFINAL at the final state. **No spec change was made at any point in the
run** (no descope, no technology-choice revisit, no task reordering beyond what `DECISIONS.md`
records), so §14's changelog correctly carries no new entries; this paragraph is the explicit
accounting §12 asks for.

### Screenshots

The inventory is the GM3 set, re-verified by GFINAL: **34 shots** in `docs/screenshots/` — every
main view (overview, table, inspector, issues, network, layout drawing, package view, formula
editor, about, walkthrough, settings, restore prompt) in light AND dark, plus the documented
extras (`welcome`, `navigator-search`, `save-notice`, `export-menu`, `api-peek`, `remote-open`,
and the two `network-state-*` historical shots the M1/M2 tables reference). Nothing was stale:
the set postdates C10's merges for the views it covers, and C10's new surfaces (diff, share
dialog, multi view, HTML report, console handle) are documented in ARCHITECTURE §4n–4r with e2e
suites rather than new shots; the reproducible capture path is `scripts/take-screenshots.mjs`
(GM3's determinism fixes apply).

### Final gate runs (both repositories, at the final state)

- **Library** — `make verify` at `integration/workbench` @ `72b15a7` (tree clean before and
  after): **all gates passed, 3 skipped** (environmental: libpython3.11, `SPEC=`, `./syntactic`;
  two diagnostic examples skip by design). **1630 tests passed, 0 failed** (29 binaries, incl.
  the wasm-sys Node suites). Full log: `/sandbox/verify-gfinal-lib.log`.
- **Workbench** — `scripts/verify.sh` at `main` @ `275516f` (the run started from a clean tree;
  the only tree changes during the run were this pass's docs edits — README.md and
  docs/PROGRESS.md — which no gate reads; the sweep artifact's SHA-256 was unchanged across the
  run): **failed: 0, skipped: 0**. Gate highlights: cargo fmt + clippy `-D warnings` green;
  `build-wasm.sh` green; lint + typecheck + format:check green; the honest-copy audit green
  (114 UI-copy files); **Vitest 58 files / 525 tests passed** (including the open-everything
  sweep, 71/71 fixtures, 0 traps); build + budgets green — **initial JS 380.1/400 KB gz** (entry
  299.1 + worker 80.9; lazy chunks 209.0 KB of 11, reported not budgeted), **wasm 787.5/900 KB
  gz**; timing budgets green — **TTI median 83 ms** of 2500, **cholesterol open+validate median
  501 ms** of 1000; **Playwright 161 tests passed** (e2e + accessibility + performance, zero
  console errors; the 5 000-species scroll median 16.70 ms, p95 16.80 ms). Full log:
  `/sandbox/verify-gfinal-wb.log`.

### Nothing was pushed

Workbench: `git remote -v` is EMPTY (no remote was ever created; §10.1). Library: the only remote
is the PRE-EXISTING `origin` (github.com:sybila/biodivine-lib-sbml); no remote was added, no
branch was pushed, `main` is untouched at `e0900b6`, and the deliverable is the local
`integration/workbench` chain above, ready for the maintainer to review and merge.
