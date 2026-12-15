# ARCHITECTURE — as built

The state of the build as of task C1 (GC1A). Updated by every task that moves the architecture (SPEC
§9.2). The specification is `docs/SPEC.md`; this file describes what exists, not what is planned.

## 1. Module map

```text
biodivine-sbml-workbench/
├── wasm/                          the app's cdylib (SPEC §3.2)
│   ├── Cargo.toml                 crate-type = cdylib; path dep on ../../biodivine-lib-sbml/
│   │                              biodivine-lib-sbml-wasm-sys (panic-hook feature) AND on
│   │                              biodivine-lib-sbml itself (path, for the C4 edit helpers —
│   │                              decision D22), PLUS version deps (crates.io):
│   │                              biodivine-lib-xml-dom 0.2.0 (the same version the library
│   │                              uses, SPEC §3.2) and serde_json
│   ├── build.rs                   the C9 part 2 build script (§4l, D51): reads the crate's
│   │                              Cargo.lock for the `biodivine-lib-sbml` [[package]] version
│   │                              and bakes it in as SBML_LIBRARY_VERSION (rerun-if-changed
│   │                              the lockfile) — the About page's "compiled version" comes
│   │                              from the build, never a hardcoded string
│   ├── src/lib.rs                 star re-export of the sys layer + the wasm_bindgen `init()`
│   │                              (installs console_error_panic_hook; SPEC §4.5) + `mod edit`
│   │                              + `libraryVersion()` (the SBML_LIBRARY_VERSION const as the
│   │                              `read.libraryInfo` message reads it, §4l)
│   └── src/edit.rs                *** the app-specific edit helpers (C4 part 1, D22; C5, D30) ***
│                                  `editApply(text, requestJson)` — the ONE transaction boundary:
│                                  setAttribute (with the SId/metaid/sboTerm syntax gate),
│                                  clearAttribute, create (recursive listOf*/child trees,
│                                  namespace resolution + ensure_namespace for a fresh MathML
│                                  subtree), remove, duplicate (deep clone, fresh _copy ids),
│                                  move, setMath (the F-MATH editing op: the library's
│                                  `math::infix` parser + the library's own `Math` type for the
│                                  `<math>` root/namespace; field-aware — `math` (any formula
│                                  site), `kineticLaw.math` (creates the container),
│                                  `trigger.math`), setNotes (the C9 notes op, §4k: the source
│                                  parsed as an XML fragment — unqualified elements land in the
│                                  XHTML namespace — swapped into the object's `<notes>`, whose
│                                  declaration the op ensures so the round trip is byte-stable)
│                                  — text→text on the typed library API +
│                                  xml-dom; plus `createBlankModelXml()` (the F-EDIT "new model":
│                                  L3V2 with a model and a compartment, validates cleanly) and
│                                  `checkMathSyntax(text)` (the C5 stateless parse diagnostic:
│                                  the parser's findings with UTF-16 spans, errors as DATA).
│                                  Listed here as SPEC §4.4 requires ("add bulk helpers ... and
│                                  list them in docs/ARCHITECTURE.md").
├── scripts/
│   ├── build-wasm.sh              wasm-pack build --target web --release → web/src/wasm-pkg
│   ├── check-budgets.mjs          the bundle-size budget gate (SPEC §10.3; INITIAL JS < 400 KB
│   │                              gz — the entry closure + the worker chunk, the lazy chunks
│   │                              reported not budgeted, decision D34 — and wasm < 900 KB gz)
│   └── verify.sh                  every SPEC §11.2 gate, skip-reporting style of the library's
├── web/
│   ├── index.html                 CSP: script-src 'self' 'wasm-unsafe-eval' (SPEC §10.3);
│   │                              style-src carries 'unsafe-inline' for CodeMirror's runtime
│   │                              style modules (decision D29 — style-only widening);
│   │                              connect-src carries 'self' http: https: for the two remote
│   │                              open paths (decision D49 — the narrowest form the feature
│   │                              allows; the privacy audit e2e holds the line, §4l)
│   ├── vite.config.ts             VITE_BASE-configurable base (SPEC §13 Q2); Vitest config
│   ├── playwright.config.ts       e2e gate against `vite preview` (Chromium pinned to 1.66.0)
│   ├── src/
│   │   ├── main.tsx               React root
│   │   ├── App.tsx                shell: top bar, error banner, gallery, main region, footer
│   │   ├── protocol/messages.ts   THE worker protocol: zod schemas + types for every SPEC §4.3
│   │   │                          message, response parsing (`parseWorkerResponse`)
│   │   ├── worker/                *** runs inside the Web Worker ***
│   │   │   ├── sbmlWorker.ts      worker entry: validates, dispatches, answers (SPEC §4.3);
│   │   │   │                      after every edit transaction it announces the new snapshot
│   │   │   │                      (`notify: 'snapshot'`) so the supervisor's last good state
│   │   │   │                      includes the edits (SPEC §4.5)
│   │   │   ├── document.ts        DocumentSession: the only live wasm document, revisions,
│   │   │   │                      handle registry + resolution (SPEC §4.4), the edit
│   │   │   │                      transactions and the history integration (C4 part 1, §4d)
│   │   │   ├── history.ts         SnapshotHistory: the bounded snapshot stack (100 entries /
│   │   │   │                      64 MB, whichever comes first — D24, SPEC §4.6)
│   │   │   └── errors.ts          thrown value → typed WorkerError (SPEC §5.1 rule 3), incl.
│   │   │                          `rethrowEditError` (the edit helper's thrown object → the
│   │   │                          protocol's error classes)
│   │   ├── state/store.ts         Zustand store: status, incidents, document, issues, busy,
│   │   │                          the issues-panel state (C2), the edit actions + dirty flag +
│   │   │                          history state (C4 part 1, §4d), the save + table-export
│   │   │                          actions (C4 part 2, §4e), the lazy HTML-report action
│   │   │                          (C10.3.2, §4r) + the read-only `window.sbmlWorkbench`
│   │   │                          console handle (built by lib/consoleProxy.ts, C10.3.2, D68)
│   │   ├── lib/                   *** runs on the main thread ***
│   │   │   ├── supervisor.ts      WorkerSupervisor: lifecycle, timeouts, restart from the last
│   │   │   │                      good snapshot, incident records (SPEC §4.5) — UI side (D6)
│   │   │   ├── structuralPath.ts  path parse/format/resolve — the handle fallback (SPEC §4.4;
│   │   │   │                      qualified segments accepted since C6, API-FINDINGS C4-4)
│   │   │   ├── referencePickers.ts the C6 picker derivation (SPEC §8 F-EDIT): the SIdRef
│   │   │   │                      attribute plan from the manifest's A4 reference schema —
│   │   │   │                      nothing about the target classes is hardcoded (§4g, D32)
│   │   │   ├── sbmlError.ts       reads the binding layer's marked Error fields (no instanceof)
│   │   │   ├── examples.ts        the bundled example gallery list + fetch (base-path aware)
│   │   │   ├── apiPeek.ts         the C9 part 2 API-peek generator (§4l, D52): manifest +
│   │   │                          structural path → the Rust and JS snippets (the bindings'
│   │   │                          real accessor names; checked item reads; subtype attributes
│   │   │                          get the Rust downcast + an honest JS note)
│   │   │   ├── libraryInfo.ts     the cached `read.libraryInfo` fetch (the compiled library
│   │   │                          version, §4l, D51)
│   │   │   ├── remoteOpen.ts      the two explicit network actions (§4l, D49/D50): URL and
│   │   │                          BioModels-identifier validation, the fetch with the clear
│   │   │                          CORS-blocked message, the 20 MB cap — no proxy, ever
│   │   │   ├── walkthrough.ts     the C9 part 2 repair-walkthrough derivation (§4l, D53):
│   │   │                          the rule-id guidance table + the step derivation from the
│   │   │                          CURRENT issue list + the issue→element routing
│   │   │   ├── packages.ts        manifest package gating (the `mathml`/`core` quirks, A2)
│   │   │   ├── issues.ts          the C2 panel's pure helpers: filters, grouping, display order,
│   │   │   │                      the element routing of an issue, CSV/JSON export (F-VALIDATE)
│   │   │   ├── issueLines.ts      the raw-XML gutter markers: issue elements → lines of the
│   │   │   │                      library's re-serialisation (F-VALIDATE; §6.4 limitation)
│   │   │   ├── identifiers.ts     the SId/metaid/sboTerm/number syntax checks of the editing UI
│   │   │   │                      (the same patterns the library's validation and the edit
│   │   │   │                      helpers enforce) + the unique-id suggestions (C4 part 1)
│   │   │   ├── download.ts        Blob + anchor downloads (the issue + table exports; no network)
│   │   │   ├── saveFile.ts        the F-SAVE file side (C4 part 2, §4e, D27): the filename rules,
│   │   │   │                      the once-per-session notice flag (sessionStorage), the File
│   │   │   │                      System Access write path + the download fallback
│   │   │   ├── localStore.ts      the F-PERSIST persistence layer (C9, §4k, D45/D46): the
│   │   │   │                      hand-written IndexedDB facade (autosave + recent-files stores),
│   │   │   │                      the backend interface the unit tests fake, the over-cap
│   │   │   │                      snapshot rule and the "clear all local data" wipe
│   │   │   ├── issueExport.ts     the shared validation-report export (the panel's buttons and
│   │   │   │                      the Export menu call this one implementation — no drift)
│   │   │   ├── tableExport.ts     the table CSV export (C4 part 2, §4e, D28): WYSIWYG cell text,
│   │   │   │                      the paged collector with the 10 000-row cap + honest truncation
│   │   │   ├── reportHtml.ts      the F-SAVE P2 HTML report's PURE builder (C10.3.2, §4r, D67):
│   │   │   │                      escapeHtml over every model-sourced string, the sanitised
│   │   │   │                      notes (sanitizeNotesForReport), the capped tables with honest
│   │   │   │                      truncation notes, the honest copy rails — no DOM, no fetches
│   │   │   ├── modelReport.ts     the report's collection side (C10.3.2, §4r, D67): one capped
│   │   │   │                      read.list page per non-empty group (the EXISTING protocol, no
│   │   │   │                      new message), the revision guard, the download hand-off —
│   │   │   │                      LAZY-LOADED from the store action (D34's pattern)
│   │   │   ├── consoleProxy.ts    the window.sbmlWorkbench handle (C10.3.2, §4r, D68): the
│   │   │   │                      read-family ALLOWLIST gate (read-only BY ENFORCEMENT), the
│   │   │   │                      read-method set + the D26 pair + the gated request passthrough
│   │   │   ├── networkGraph.ts    the C7 reaction-network builder (§4h): the pure graph + the
│   │   │   │                      filters + the search + the currency default (D36)
│   │   │   ├── modelLayout.ts     the C7 "Use model layout" position mapping (§4h, D37): glyph
│   │   │   │                      boxes → node centres, the exact-match-tested pure function
│   │   │   ├── networkSvg.ts      the C7 graph SVG export (§4h, D38): pure, deterministic,
│   │   │   │                      marked (Cytoscape's core has no SVG export)
│   │   │   ├── svgRasterize.ts    the C7 PNG path (§4h, D38): the same SVG, rasterised 2×
│   │   │   ├── graphExport.ts     the C7 exporter registry (§4h; C10.2.1 added nodePositions()):
│   │   │   │                      the mounted graph registers;
│   │   │   │                      the Export menu + the toolbar read it
│   │   │   ├── layoutWalk.ts      the C7 worker-side layout walk (§4h, D36): listOfLayouts →
│   │   │   │                      plain JSON (also in tsconfig.worker.json's include list)
│   │   │   ├── layoutDrawing.ts   the C7 layout-drawing builder (§4h, D37): faithful SVG,
│   │   │                          DOM-built, with the degraded/unplaced accounting
│   │   │   ├── qualWalk.ts        the C8 worker-side qual walk (§4i, D39): qualitative species,
│   │   │   │                      transitions, inputs/outputs, function terms — every value as
│   │   │   │                      the stored text (tsconfig.worker.json include list)
│   │   │   ├── fbcWalk.ts         the C8 worker-side fbc walk (§4i, D39): strict, flux bounds
│   │   │   │                      (parameters resolved), objectives, gene products, parsed
│   │   │   │                      associations (tsconfig.worker.json include list)
│   │   │   ├── groupsWalk.ts      the C8 worker-side groups walk (§4i, D39): groups, members
│   │   │   │                      resolved against the object index + the membership map the
│   │   │   │                      table badges read (tsconfig.worker.json include list)
│   │   │   ├── compWalk.ts        the C8 part 2 worker-side comp walk (§4j, D41): model
│   │   │   │                      definitions + ports, external definitions, submodels +
│   │   │   │                      deletions, replacement sites with the references resolved
│   │   │   │                      structurally (tsconfig.worker.json include list)
│   │   │   ├── multiWalk.ts       the C10.2.2 worker-side multi walk (§4p, D63): species types
│   │   │   │                      (both spellings) with instances/component indexes/bonds/
│   │   │   │                      feature types + possible values, species feature trees +
│   │   │   │                      outward binding sites, compartment annotations, ci
│   │   │   │                      annotations read off the raw elements (tsconfig.worker.json
│   │   │   │                      include list)
│   │   │   ├── unmodelledWalk.ts  the C8 part 2 worker-side walk of the two untyped packages
│   │   │   │                      (§4j, D43): the declaration, the root's package attributes
│   │   │   │                      and every element in the package's namespace (tsconfig.worker
│   │   │   │                      .json include list)
│   │   │   ├── geneAssociations.ts the C8 fbc association parser/printer (§4i, D39): the XML
│   │   │   │                      tree → AST → the readable boolean expression (the one
│   │   │   │                      parenthesis rule); unreadable forms answer null (raw fallback)
│   │   │   ├── docDiff.ts         the C10.1.1 pure document-comparison logic (§4n, D56/D57):
│   │   │                          two indexed sides → added/removed/changed with attribute-
│   │   │                          level differences; matching by id/metaid/path, duplicate ids
│   │   │                          positional + reported (tsconfig.worker.json include list)
│   │   │   ├── shareLink.ts       the C10.1.2 pure share-link logic (§4o, D58/D59): the
│   │   │                          `#share-` fragment scheme, hand-written base64url, the
│   │   │                          CompressionStream gzip bridge and the 204 800-byte threshold
│   │   │                          (the GZIP artifact, not the fragment)
│   │   │   └── qualGraph.ts       the C8 qual regulatory-graph builder (§4i, D39): the pure
│   │   │                          circle layout + the edge geometry (D37 precedent: plain SVG,
│   │   │                          never Cytoscape)
│   │   ├── components/            TopBar, WorkerStatusChip, ExamplesGallery, ErrorBanner,
│   │   │                          GroupTableView, Navigator, StatusBar + IssuesPanel (C2),
│   │   │                          EditableAttribute (the inspector's editable form field,
│   │   │                          C4 part 1; the reference pickers of C6, §4g),
│   │   │                          CreateObjectDialog + ConfirmDialog (C4 part 1),
│   │   │                          RenameDialog (the rename refactoring of C6, §4g),
│   │   │                          ExportMenu + SaveNoticeDialog (C4 part 2, §4e; the graph
│   │   │                          entries wired at C7, §4h),
│   │   │                          EnablePackageDialog (the C8 part 2 package declaration, §4j),
│   │   │                          SettingsDialog + RestorePromptDialog + NotesEditor (C9, §4k),
│   │   │                          AnnotationSection (the C10.3.1 annotation editing — the
│   │   │                          qualifier add/remove + the raw-XML swap, §4q, D65/D66),
│   │   │                          ApiPeekPanel + RemoteOpenDialog + WalkthroughPanel (the C9
│   │   │                          part 2 surfaces, §4l; the walkthrough's chip too),
│   │   │                          ShareLinkDialog (the C10.1.2 F-SHARE dialog, §4o, D58–D60;
│   │   │                          a lazy boundary),
│   │   │                          NetworkGraphCanvas (the C7 Cytoscape component — the only
│   │   │                          importer of `cytoscape`, §4h; lazy-loaded, D30/D34)
│   │   ├── views/                 WelcomeView, OverviewView, GroupView, InspectorPane,
│   │   │                          AboutView (the C9 part 2 "About this library" page, §4l;
│   │   │                          a lazy boundary),
│   │   │                          NetworkView + LayoutDrawingView (the C7 view routes §4h,
│   │   │                          both lazy boundaries), PackageView (Qual/Fbc/Groups/Comp/
│   │   │                          Multi — §4i/§4j/§4p) + RawPackageView (the untyped
│   │   │                          render/spatial sections, §4j; all lazy boundaries;
│   │   │                          MultiView joined the PackageView chunk at C10.2.2),
│   │   │                          DiffView (the C10.1.1 document comparison, §4n, D56;
│   │   │                          a lazy boundary — the diff logic is worker-side)
│   │   ├── types/                 cytoscape-fcose.d.ts (the fcose package ships no types)
│   │   ├── math/                  the F-MATH display layer (task C3): renderMath.ts (MathNode
│   │   │                          JSON → presentation MathML, DOM-built — injection-free),
│   │   │                          operatorTable.ts (the closed operator/constant/csymbol sets
│   │   │                          as checked-in data), MathFieldView.tsx (the inspector's
│   │   │                          formula field: typeset / raw-XML views, the not-representable
│   │   │                          fallback, the C5 infix placeholder)
│   │   ├── scripts/               operatorSource.ts (the source-layer parse of the library's
│   │   │                          MathOperator set for the exhaustiveness gate) +
│   │   │                          demo-operator-exhaustiveness.mjs (the failure-mode
│   │   │                          demonstration; run with `node`, see its header)
│   │   └── wasm-pkg/              *** build artifact, gitignored; worker-only ***
│   ├── public/examples/           bundled models + provenance README (decision D4)
│   ├── tests/                     Vitest: protocol schemas, structural paths, the C2 helpers
│   │                              (issues, issueLines, storeValidation, issueCountParity +
│   │                              recordedIssueCounts.ts — the recorded counts and provenance),
│   │                              the C3 suite (mathRender, operatorCoverage, readMath),
│   │                              workerEdits.test.ts (the C4 part 1 edit/history suite: the AC
│   │                              cycles, the bounded history, the handle path fallback), and
│   │                              the C5 suite (workerSetMath.test.ts — the field-aware setMath,
│   │                              the one-transaction Apply, the diagnostics, the scope;
│   │                              formulaSweep.test.ts — the 235/226/9 census sweep;
│   │                              infixEditor.test.ts — the span mapping + scope options)
│   └── e2e/                       Playwright: smoke (open via worker, no main-thread wasm),
│                                   accessibility (axe-core), the C2 issues panel suite, the C3
│                                   formula suite (math.spec.ts), editing.spec.ts (the C4 part 1
│                                   AC cycle, the stale-selection guard, the 20517 repair, the
│                                   dirty marker + beforeunload, the inline SId refusal),
│                                   formulaEditing.spec.ts (the C5 suite: the deferred-C4A
│                                   kinetic-law-from-infix AC, the non-lossless refusal, the
│                                   underline + autocomplete), diff.spec.ts (the C10.1.1 F-DIFF
│                                   suite: the diff table, the paste path, the malformed
│                                   comparison's parse error, the browser-side invariant)
└── docs/                          SPEC.md, ARCHITECTURE.md (this file), DECISIONS.md,
                                   API-FINDINGS.md, PROGRESS.md
```

## 2. The worker protocol (SPEC §4.3, as built at C0 and extended at C1)

Hand-written discriminated-union RPC (decision D2), zod-validated at both ends. Every request
carries `requestId`; every response carries `requestId` and either `ok` (with a typed `result`) or
`error: { kind, message, detail? }`. Document-changing requests return the new `revision`.

Error kinds: `invalidRequest | notFound | parseError | valueError | freed | notImplemented |
timeout | internal`. `timeout` is raised by the supervisor, never by the worker.

| Family   | Messages                                                                                                                                                                         | State (extended per task; the column started at C0)                                                      |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Session  | `session.open`, `session.newDocument`, `session.serialize`, `session.close`                                                                                                      | **implemented**                                                                                           |
| Read     | `read.summary`, `read.manifest`, `read.rules`                                                                                                                                    | **implemented**                                                                                           |
| Read     | `read.list`, `read.outline`†, `read.search`†                                                                                                                                     | **implemented** (C1: navigator counts, group pages, identifier search)                                    |
| Read     | `read.object`, `read.children`, `read.rawXml`                                                                                                                                    | **implemented** (C1B: the inspector's single-request source; `read.rawXml` also takes a path)             |
| Read     | `read.math`, `read.references`                                                                                                                                                   | `read.math` **implemented** (C3: the formula tree as JSON); `read.references` **implemented** (C6: the A4 bridge's sites, each with the workbench's `owner`) |
| Validate | `validate` → `{ revision, issues: Issue[] }`, each issue with an element **handle**                                                                                              | **implemented**                                                                                           |
| Edit     | `edit.setAttribute`, `edit.clearAttribute`, `edit.create`, `edit.remove`, `edit.duplicate`, `edit.move`, `edit.setMath`, `edit.setNotes`, `edit.renameSid`, `edit.enablePackage` | **implemented** except `edit.setNotes` and `edit.enablePackage` (typed `notImplemented`; C4/C5/C6 — the notes edit is C4's P1 half, the package edit C8's, §4g) |
| History  | `history.undo`, `history.redo`                                                                                                                                                   | **implemented** (C4: the snapshot history, §4d)                                                                       |
| History  | `history.state`                                                                                                                                                                  | **implemented** (C4: the revision + the history state, §4d)                                              |

‡ `read.list` grew the table options at C1B: `{offset, limit, sort, filter, columns}` — the
filter and the sort run **worker-side** (the UI never pulls a whole list into memory), and the
requested `columns` travel with the rows as typed values, so ONE request answers a whole table
page (reaction rows carry their equation data and rate-law MathML in the same payload; the e2e
counts the worker messages and pins it). `read.object` is addressed by handle, structural path or
identifier (the path form carries the id-less rules, D15). `read.children` is implemented but has
no UI consumer yet (C7's network view is its first).

† `read.outline` and `read.search` are **new message types** the C1 task added to the protocol
(beyond the spec's §4.3 list): the outline answers in one round trip everything the navigator and
the overview dashboard need (groups with counts, the model's identity, notes, annotation
statements, namespace declarations — decision D9), and the search runs the subsequence match
worker-side so the full index never crosses the boundary (decision D10).

The worker also posts one lifecycle notification (`{ notify: "ready" }`) when it starts; it is not
a response and carries no `requestId`.

### Issue shape (C0)

`{ rule, kind ("spec"|"lint"), severity ("error"|"warning"|"info"), message, notValidated,
ruleSummary (string|null), rulePackage, element: Handle }` — the spellings the binding layer
states (`SbmlIssue::kind/severity` map the Rust enums to these strings).

### Handles (SPEC §4.4, as built)

`{ revision, nodeId, path, id }`:

- `nodeId` — `XmlElement.nodeId()`; fast while the document is live. The worker keeps a
  `nodeId → element` registry per revision; it is cleared on every document change.
- `path` — `XmlElement.path()`, e.g. `sbml/model[0]/listOfSpecies[5]/species[0]`. Note the real
  shape: the root tag is included and **every non-root segment carries its sibling index** (the
  SPEC §4.4 example omits both; recorded in `docs/API-FINDINGS.md`, C0-1). `lib/structuralPath.ts`
  parses and resolves it; resolution walks `childElements()` by absolute index and checks names.
- `id` — the element's `id` or `metaid`, recorded at handle-creation time; the last-resort lookup
  is a depth-first scan of the live tree.
- Resolution order (implemented in `worker/document.ts`): registry by `nodeId` when
  `handle.revision === currentRevision` → structural path → `id`/`metaid` scan → `notFound`.

## 3. The state model (UI)

One Zustand store (`web/src/state/store.ts`), no other client state at C0:

```ts
{
  status: WorkerStatus,            // 'starting' | 'ready' | 'restarting' | 'failed'
  incident: Incident | null,       // the most recent supervisor incident (SPEC §4.5)
  actionError: { kind, message },  // typed failure of the last open/new (parse error, ...)
  validationError: string | null,  // the last automatic validation failed to run
  document: { fileName, revision, summary } | null,
  issues: Issue[] | null,          // validation results for `issuesRevision`
  issuesRevision: number | null,   // stale-result discipline (SPEC §8 F-VALIDATE)
  busy: boolean,
  // --- added at C1 (GC1A) ---
  outline: OutlineResult | null,     // the navigator outline (groups, counts, notes, annotations)
  searchResults: SearchMatch[] | null, // the identifier search (read.search)
  searchTruncated: boolean,
  route: HashRoute,                  // the URL-hash route (SPEC §7.2, decision D8;
                                     //  the @path object form of D15 for the id-less rules)
  theme: 'system' | 'light' | 'dark',
  // --- added at C1B ---
  manifest: ManifestClass[] | null,   // the §5.5 manifest, deeply parsed (once per worker)
  manifestError: string | null,       // a shape drift fails loudly, never renders garbage
  // --- added at C2 (F-VALIDATE) ---
  validating: boolean,                // a validation request is in flight (the status bar says so)
  issuesPanelOpen: boolean,           // the bottom drawer is open (SPEC §7.1, decision D17)
  issueGrouping: 'severity'|'rule'|'package',
  issueFilters: { severities: {error,warning,info}, rule: string|null, pkg: string|null },
  activeIssueIndex: number | null,    // the F8/panel selection — an index into the FULL issue list
}
```

Panels, the undo pointer and the rest of the settings (SPEC §3.2's fuller state list) land with
C1B/C4/C9.
The store is the only consumer of the supervisor; components read the store and call its actions.

## 4. The worker supervisor (SPEC §4.5, as built)

`web/src/lib/supervisor.ts` (UI side — decision D6):

- **Spawn**: one dedicated module worker per tab (`new Worker(new URL('../worker/sbmlWorker.ts',
import.meta.url), { type: "module" })`); Vite bundles it as a separate chunk, so the wasm package
  is only ever loaded inside the worker.
- **Timeout**: every request has a deadline (20 s default, SPEC §4.5). A timeout rejects the
  request with `kind: "timeout"`, terminates the worker and starts a recovery.
- **Trap/error detection**: a wasm trap kills the worker and fires its `error` event; the
  supervisor records the incident (the crate's `panic-hook` feature makes the Rust panic message
  print to the console first), rejects everything in flight, and starts a recovery.
- **Recovery**: respawn the worker and restore the **last good snapshot** — the text of the last
  successful `session.open`, the blank-document marker, or the last `session.serialize` result —
  by re-sending `session.open`/`session.newDocument`. A failure during recovery is fatal
  (`status: "failed"`); no restart loop.
- **Incidents**: `{ time, action, requestId, kind, message, detail? }` — the data the future
  "report a problem" dialog (C9) will offer for copying. At C0 the most recent incident shows in a
  dismissible banner (`components/ErrorBanner.tsx`) with its detail JSON in a `<details>` block.
- The supervisor owns `requestId`s (the caller's field is replaced); stale responses from a
  previous worker generation are dropped by generation check.

## 4a. The tables and the inspector (SPEC §8 F-TABLES / F-INSPECT, as built at C1B)

- **One request per page.** The table (`components/GroupTableView.tsx`) pages through
  `read.list`: filter, sort and the typed column values all run worker-side, and each page —
  rows, typed values, reaction equation data, rate-law MathML — arrives in ONE request (SPEC
  §4.4). The page size is 200; scrolling fetches the next page 40 rows before the end. The e2e
  hooks `Worker.prototype.postMessage` and pins the count (one request per reaction page, one
  bounded request per filter change).
- **Virtualisation.** TanStack Table v8 column/row models over a TanStack Virtual scroll window
  (decision D13); ARIA grid semantics, keyboard-reachable rows.
- **Typed reads.** The worker dispatches each row/object through `XmlElement.typed()` (+ the core
  `upcast()`, API-FINDINGS C1B-1) and reads the manifest attributes through the generated
  getters; a malformed value becomes the protocol's `malformed` state (raw + parse error) and
  breaks exactly one cell or field — the "read a broken document" showcase, pinned by
  `tests/elementData.test.ts` against the built wasm module and by the tables e2e.
- **Package visibility.** The form and the default columns show the attributes of the declared
  packages only; the declaration source is the outline's namespace-declaration scan
  (API-FINDINGS C1-2 — not `packages()`). "Show all attributes" reveals the rest plus the
  unknown raw attributes.
- **The inspector** (`views/InspectorPane.tsx`) renders one `read.object`: identity, the
  manifest-driven form, the MathML fields as stored source with a typeset placeholder (C3),
  DOMPurify-sanitised notes, the `bqbiol:`/`bqmodel:` annotations as qualifier → URI lists with
  identifiers.org links (`rel="noopener noreferrer"`), the SBO term with its bundled label, the
  issues-on-this-element list (the C2 panel builds on it), and the collapsible raw XML (fetched
  lazily through `read.rawXml`).

## 4b. The validation panel (SPEC §8 F-VALIDATE, as built at C2)

- **Automatic, debounced validation.** The store validates after open (and after each edit
  transaction, once C4's edits exist — the marked hook is the store's `afterEditTransaction()`),
  debounced by 400 ms (`VALIDATION_DEBOUNCE_MS`). The top bar's Validate button re-runs on demand
  (`validateNow()`). Results are tagged with the revision they were computed for
  (`issuesRevision`); a response that arrives after the document moved on is DROPPED — the
  stale-result discipline is proven at store level by `tests/storeValidation.test.ts` (a second
  open while a validation is in flight), which is the guarantee C4's edit-triggered validation
  builds on.
- **The issues panel** (`components/IssuesPanel.tsx`) is the bottom drawer of SPEC §7.1 — an
  in-flow labelled `<section>` (decision D17), toggled from the status bar
  (`components/StatusBar.tsx`, which also carries the severity summary: icon + label + count,
  never colour alone). Grouping (severity | rule | package) and filters (all three axes) live in
  the store; every issue row shows the rule id, the rule-table summary, the message, a visible
  kind marking ("specification rule" vs "library lint"), the `notValidated` marker WITH its inline
  explanation, and the element as a link. The `unmodelled-package` / `unmodelled-level` lints
  carry plain-words explanations (`unmodelledExplanation`), so the panel never claims more
  coverage than the library has.
- **Clicking an issue** selects the element: the hash moves to the object route (decision D8/D15)
  and the main pane resolves the OWNING group's table through `componentGroupForRoute`
  (`lib/issues.ts`), scrolls the row into view (bounded page-fetching) and marks it
  (`data-focused-row`) — decision D16. An element nested inside a reaction focuses the REACTIONS
  table (the table that contains a row for it); an element no group owns (the document root)
  leaves the overview showing.
- **F8** cycles the visible issues in display order (wrapping), opens the drawer, and selects
  each element (SPEC §7.2); **Esc** closes the drawer. The active issue is an index into the FULL
  issue list (`activeIssueIndex`), so it survives filter changes while it stays visible.
- **Export.** "Export CSV" / "Export JSON" download the CURRENT VISIBLE list — filtered and in
  display order (`visibleIssuesInDisplayOrder`) — so the export matches the panel by
  construction, and a filter change provably changes the export. CSV quoting is RFC 4180
  (`lib/issues.ts`), pinned under adversarial content (commas, quotes, embedded newlines,
  non-ASCII) by `tests/issues.test.ts`; downloads go through `lib/download.ts` (Blob + anchor,
  no network, no CSP widening).
- **Badges.** The navigator groups badge the issues on their elements OR inside them (a reaction
  badges for its nested `speciesReference` lints); root-level issues badge the Model item; the
  table's issues column (always on, decision D18) badges the same way per row.
- **Count parity.** `tests/issueCountParity.test.ts` compares THREE readings of the cholesterol
  fixture in one run — the library directly, the worker's `DocumentSession.validate()` (the UI's
  exact code path, schema-checked), and the recorded constant in `tests/recordedIssueCounts.ts`
  (total AND severity/kind/rule breakdown) — so a silent validator change fails the gate. The
  e2e pins the UI's status bar against the same constant.
- **Raw-XML gutter markers — the documented limitation.** The library's elements carry no source
  line/column (SPEC §6.4, API-FINDINGS finding 15), so a marker CANNOT point at the user's
  original file. `lib/issueLines.ts` instead maps the issue elements onto the lines of the
  LIBRARY'S RE-SERIALISATION of the selected element's subtree (the text `read.rawXml` answers),
  rebuilding the binding's structural-path convention (`sbml/model[0]/listOfSpecies[5]/species[0]`)
  from the serialised text; the inspector states the limitation next to the markers. Pinned
  against hand-written edge cases AND real serialisations of the fixtures by
  `tests/issueLines.test.ts`, and end-to-end by `e2e/issues.spec.ts`.

## 4c. The formula display (SPEC §8 F-MATH, display half — as built at C3)

The inspector's MathML fields (`read.object`'s `mathFields`: `math` of the rules/assignments/
constraints, `kineticLaw.math` of reactions, `trigger.math` of events) render typeset from a
formula tree the worker fetches with **`read.math`** — addressed by the OBJECT's handle or
structural path plus the field name, which the worker walks down to the field's `<math>` element.
The request answers a plain JSON tree (`mathResultSchema`): every node carries its `kind` (the
element name; for an operator or constant node that IS the document-spelled operator/constant
name), the leaf payload (`ci`, `cn`, `cnType`, `cnUnits`, `csymbol`, `csymbolUrl`), the workbench's
own `label` (the `name` of the model object the `ci` denotes, from the per-revision object index —
the renderer's "labels by name" mode), and `children`. Read-convert-drop: every wrapper the walk
creates is freed before the answer leaves (`DocumentSession.math`).

**Representability verdict.** The answer carries `representable`, `reason`, `xml` and `tree`. A
formula is NOT representable — and the UI shows the stored XML with the explanation instead of
rendering wrong math — when:

- the `<math>` element is outside the library's MathML subset (`MathNode.fromElement` = null);
- the subtree contains `semantics`, `annotation` or `annotation-xml` (no typeset form);
- a child element is outside the subset (`MathNode::children` skips such children SILENTLY; the
  walk checks the RAW children via `fromElement`, so nothing is dropped quietly);
- a `cn` carries a `<sep/>` child: a `rational`/`e-notation` literal is two tokens around the
  separator, and the tree API's `cnValue` concatenates them without the separator's position
  (API-FINDINGS C3-2), so printing the payload would be wrong math.

`xml` always rides along, so the fallback view needs no second request, and a `read.math` failure
(typed error, worker incident) breaks ONLY that field: `MathFieldView` shows the failure plus the
`read.object` XML it already has, and the rest of the object's form is untouched (pinned by
`e2e/math.spec.ts` on the self-authored `math_fallbacks_selfauthored.xml` fixture).

**The renderer** (`web/src/math/renderMath.ts`) builds presentation MathML exclusively with
`createElementNS` + `textContent` — library-sourced strings never pass through `innerHTML` or any
parsing surface, so a formula cannot inject markup (the strict CSP holds; the unit suite asserts
it on hostile ci names, cn values, units and labels). Constructs per SPEC §8 F-MATH: fractions for
`divide`/`quotient`, superscripts for `power`, `mroot`/`msqrt` for `root`, `piecewise` as a cases
construct (brace + two-column `mtable`, the `otherwise` default as a condition-less row), function
names upright, `ci` operators as model-defined-function calls, `csymbol` operators as symbol
applications (`rateOf(x)`), the four SBML csymbols in their distinct forms (`t`, `N_A` as a
subscript, upright `delay`/`rateOf`) tagged with the `sbml-csymbol` class for styling, `cn` with
units in the L3 style (`3 mole`), and the six constants as upright named numbers (π, e, true,
false, NaN, ∞). A presentation-only precedence ladder parenthesises operands whose binding is
looser than the context (with the subtraction guard: `a − (b − c)` keeps its parentheses).

**Exhaustiveness — the mechanism and its fragility.** The AC ("the TS operator table is exhaustive
over the library's `MathOperator` variants in a way that fails when the set changes") is carried by
THREE readings that `tests/operatorCoverage.test.ts` forces to agree:

1. the **checked-in table** (`operatorTable.ts`): `OPERATOR_NAMES` (52) / `CONSTANT_NAMES` (6) /
   `CSYMBOL_URLS` (4), with `OPERATOR_SPECS`/`CONSTANT_SPECS` typed `Record<Name, Spec>` — a
   missing render entry does not typecheck (the compile-time half);
2. the **runtime layer**: the built wasm module's `mathOperatorNames()`/`mathConstantNames()`
   (the A1 wrapper's exports of `MathOperator::ALL`/`MathConstant::ALL`);
3. the **source layer**: `scripts/operatorSource.ts`'s parse of the library's
   `src/math/operator.rs` (the sibling checkout is a documented build dependency — the same tree
   `wasm/Cargo.toml`'s path dependency builds against), so a library change fails the suite even
   before a wasm rebuild.

WHAT THE SOURCE PARSER PARSES, and how it could silently stop matching: it reads the
`math_name_set!` macro's variant lines (`Variant => "element-name",`) inside the `MathOperator { ... }`
/ `MathConstant { ... }` blocks, and `MathSymbol::definition_url`'s match arms. If the library
reshapes the macro, the parser finds ZERO names and THROWS — it never answers an empty list that
could compare "successfully". A rename that keeps the shape stays covered because the test compares
the parsed names against the table AND against the wasm list: a silent drift fails at least one of
the two. The failure mode itself is demonstrated against a SYNTHETIC copy of the library source
with an invented variant (`Foo => "foo"`) by `scripts/demo-operator-exhaustiveness.mjs` (a temp
file; the sibling checkout is never modified) — its output is recorded in the run-level TASK-LOG.
The csymbol URLs have no wasm accessor; the source layer is their only runtime reading (and the
table itself is compile-time-pinned).

**Label modes.** The store carries `labelMode: 'name' | 'id'` (decision D19, persisted in
localStorage): in `name` mode a `ci` shows the model object's `name` when the index resolves one
(the worker's `label`), falling back to the `id`; in `id` mode always the `id`. The inspector's
maths section carries the toggle; both modes are pinned by unit test and e2e.

**Placeholders kept honest.** The infix control is a disabled button whose title states the reason
(formula editing is task C5, over the A3 bridge the library's `math::infix` module does not have
yet). The tables' rate-law/`mathXml` columns stay the stored source text: typeset rendering lives
in the inspector, and a table page must not fetch one formula tree per row (an infix/rate-law
column is C5's).

## 4d. The editing transactions and the snapshot history (SPEC §4.6 / §8 F-EDIT — as built at C4 part 1)

**The transport (decision D22).** Every edit crosses the wasm boundary as TEXT: the worker calls
`editApply(currentSnapshot, requestJson)` — one helper in `wasm/src/edit.rs`, written in Rust on
the typed library API and the xml-dom layer directly (the workbench's `wasm/` crate carries a
path dependency on `biodivine-lib-sbml` — the sibling checkout — AND a crates.io version
dependency on `biodivine-lib-xml-dom` 0.2.0, the same release the library uses; the library
workspace's `[patch.crates-io]` does not apply downstream, so the version dep resolves from the
registry — G0's precedent, `wasm/Cargo.lock` pins it) — and answers
`{"xml": <new document text>, "result": ...}`. The worker parses the answer BEFORE anything
changes (a failure leaves the session untouched), then adopts the new text: re-parse, revision
bump, cache and registry clear, history push. One request is ONE transaction; a `create` that
carries a reaction with its reactants (`items`, recursive, depth-capped at 8) is one history
entry. The thin bindings stay the read showcase; the helpers exist because the binding layer
defers every constructor and the object-graph mutations (API-FINDINGS C4-1).

Why text and not live-document operations: the sys crate's `SbmlDocument` keeps its `Sbml`
private with no cross-crate handle (plumbing one is exactly the "document-handle plumbing" A1
deferred), and the snapshot history re-parses on every undo anyway — so a uniform text boundary
costs one parse per edit (measured: 32 ms on the 320 KB cholesterol example, issue count
unchanged) and keeps the helper crate decoupled from the binding crate's internals.

**The history (decision D24).** `worker/history.ts::SnapshotHistory` is a single stack of
serialised states with a cursor; `stack[cursor]` is the live document's serialisation. An edit
pushes the new state and drops any redo tail; undo/redo move the cursor and re-parse. The bounds
— 100 entries or 64 MB, whichever comes first — live in `HISTORY_DEFAULTS` (one place) and are
constructor-configurable; sizes count UTF-8 bytes; eviction drops the oldest entries and never
evicts the current state; undo past the oldest kept entry is a clean no-op (`canUndo` false).
`tests/workerEdits.test.ts` exercises the entry cap over 121 transactions and the size cap with
a lowered byte cap ("whichever comes first").

**Handles across a re-parse (SPEC §4.4).** Undo/redo re-parse, so node ids change; handles made
before the move resolve through their structural `path` (the fallback the unit test pins with a
deliberately stale `nodeId`). Edit requests are addressed by handle OR path; the worker resolves
a handle to the element's path and the helpers resolve paths themselves (`tag_name[index]`
segments, every non-root segment indexed — the C0-1 shape).

**The store side.** `applyEditResult` is the single funnel every transaction answer passes
through: revision bump, dirty flag (only when the revision actually moved — a no-op undo changes
nothing), history state, `refreshDocumentFacts` (the navigator counts and the summary belong to
the pre-edit revision), the marked `afterEditTransaction()` hook (F-VALIDATE's debounced
re-validation), and `ensureSelectionStillResolves` — a selection that names a deleted or renamed
object lands on the overview instead of stranding the UI (the advisor's stale-handle condition).

**The UI.** `EditableAttribute` renders one manifest-typed field (checkbox / number accepting
scientific notation / enum dropdown / text with SId-metaid-sboTerm feedback on input; decision
D23: commit on blur/Enter/toggle, never per keystroke) with the malformed-repair path (raw text +
the parse error; a corrected commit clears it) and the set/clear controls. An unmodelled level
(`summary.hasModel === false`) renders the whole form READ-ONLY and hides the create/delete/
duplicate controls — the F-OPEN promise ("read-only generic views") the new edit surface would
otherwise break (decision D25). `CreateObjectDialog` is manifest-driven (required attributes with
defaults — `reversible` true, the L3V2 flags false; the unique-id suggestion `s1`, `s2`, … over
the group's existing ids; the optional-attributes disclosure; the reaction's reference rows in
the one create request). Its entry points are the group tables' "+ Add" button AND the overview's
"Create an object" section — a blank document has no `listOfSpecies` yet, so the group-only
entry point could not reach it. `ConfirmDialog` is the delete confirmation's shell; since task
C6 its children carry the dangling-reference listing the reference scan answers (§4g) — the
honest "not listed yet" note of C4 part 1 is gone.

**The console handle (F-SHOWCASE subset, decision D26).** `window.sbmlWorkbench` exposes a
documented READ-ONLY async proxy — `serialize()` and `historyState()` — installed by the store
module. It is the serialisation oracle the editing e2e's AC needs ("the serialisation matches at
each step") and the beginning of spec section 8 F-SHOWCASE's developer handle; the rest (the
experimenting surface) joins C9/C10.

**Known limitations (recorded, not hidden).** Editing an object's `id` through the plain attribute
field still drops the selection (the route names the old id; the guard lands on the overview) —
the rename refactoring with its preview (§4g) is the way an identifier change is meant to happen.
Duplicate does NOT rewire the references inside the clone (they still point at the originals; the
duplicate button's note points at Rename…). Namespaced attributes (`qual:id`, …) are read-only in
the form until C8. Reordering (`edit.move`) is implemented, tested at the worker level, and has no
UI yet (P2, C10). Package-object creation refuses with an honest "enable the package first (task
C8)" error — the namespace machinery exists, the B3 helper does not.

## 4e. Saving and exporting (SPEC §8 F-SAVE — as built at C4 part 2)

The save and export surface (task C4 part 2, GC4B; decisions D27/D28). All of it lives on the UI
side — no protocol message was added: saving reuses the read-only `session.serialize`, and the
table export reuses `read.list`.

**The save flow.** The File menu's `Save` item (and Ctrl/Cmd+S) calls the store's `requestSave()`.
With no document open it is a no-op. Otherwise the store checks the once-per-session notice flag
(`lib/saveFile.ts`, a `sessionStorage` key): unseen → it opens `SaveNoticeDialog` (the spec's
"the first time per session, a notice explains that the formatting inside tags may change … while
the content is preserved"); seen → it saves directly. Confirming the notice acknowledges it (sets
the flag) and saves; cancelling saves nothing and leaves the flag unset, so the next request shows
it again. `performSave()` then issues ONLY `session.serialize` — **saving is not a transaction**:
no history entry, no revision bump, no re-validation (the advisor's C4B condition, proven at the
store level in `tests/storeSave.test.ts` and end-to-end in `e2e/save.spec.ts`). On success it
clears the dirty marker (the title's ● and the beforeunload guard clear with it).

**The two write paths** (`lib/saveFile.ts`, decision D27). `fileSystemAccessAvailable()` reads
`window.showSaveFilePicker` at CALL time (never cached), so a test can stub it away. When present,
the save goes through the File System Access picker (`showSaveFilePicker({ suggestedName })` →
`createWritable().write(xml).close()`); a dismissed picker (AbortError) is a clean `cancelled` and
a non-abort picker failure falls back to the download. When absent, `downloadTextFile` writes a
Blob. The suggested name comes from `saveFileNameFor(document.saveFileName)`: the picker and the
gallery remember a filename, drag-drop/paste/new documents do not (they save as `model.xml`); a
remembered name keeps its `.xml`/`.sbml` extension, anything else gets `.xml` appended. After a
successful picker save, the handle's own name becomes the remembered name (save-back continuity).
True handle-based save-back needs `showOpenFilePicker` at open time — recorded as a follow-up, not
a C4B change.

**The Export menu** (`components/ExportMenu.tsx`) is the single entry point the brief names:

- _Validation report… CSV/JSON_ — wires C2's export through the shared `lib/issueExport.ts`, so
  the menu and the issues panel's buttons produce byte-identical files from one implementation.
  Disabled until validation has produced a non-empty visible list.
- _Current table… CSV_ — exports the table on screen with its CURRENT filter and sort. The table
  publishes its query state (list, filter, sort, visible columns) to the store as `activeTable`;
  `exportTableCsv()` re-queries `read.list` with those exact options, paging (1 000/page) up to the
  10 000-row cap (`lib/tableExport.ts`, decision D28). The CSV is WYSIWYG: the visible columns in
  display order, RFC 4180 quoting via C2's `csvField`, full rate-law/math XML, raw text for a
  malformed value. A document that changes under the export aborts with a notice instead of
  shipping a mixed file; a truncated export downloads the capped file AND raises an honest
  `exportNotice` (the ErrorBanner block) — never a silently partial CSV.
- _Network graph… SVG/PNG_ — DISABLED with a tooltip naming C7 (F-NET); the menu must not promise
  what the app cannot do.

**The save/export banners.** `ErrorBanner` carries two new non-fatal blocks since C4 part 2:
`saveError` (the bytes did not reach the disk — the document is untouched) and `exportNotice`
(most importantly the truncation report).

## 4f. The formula editing (SPEC §8 F-MATH editing half — as built at C5)

Decisions D29 (the CSP `style-src` widening for CodeMirror) and D30 (the protocol design) are the
record; this section is the as-built map.

**The pieces.**

- `wasm/src/edit.rs` — the `setMath` op (field-aware: `math` / `kineticLaw.math` / `trigger.math`;
  the parse runs the library's `math::infix` parser in the edited document and the expression
  lands inside the library's own `Math` type — the `<math>` root with its MathML namespace
  declaration, rule 10201 — replacing the site's existing `<math>` children) and the stateless
  `checkMathSyntax(text)` (the parser's findings with UTF-16 spans; errors are DATA).
- `web/src/protocol/messages.ts` — `edit.setMath` (handle-or-path + field + infix text; the
  transaction), `edit.checkMath` (NEW; stateless diagnostics + preview tree), `read.mathScope`
  (NEW; the autocomplete source), and the `infix` verdict (the A3 `toInfix` object) on
  `read.math`.
- `web/src/worker/document.ts` — `setMath` (one `applyEditTransaction`), `checkMath` (a throwaway
  probe document; the parsed tree walks through the SAME `walkFormula` the `read.math` tree uses,
  labels resolving against the open document's object index), `mathScope` (the object index +
  the kinetic law's own `listOfLocalParameters`), and the `read.math` field walk resolving
  segments through `listOf*` containers (an event's `eventAssignment.math`).
- `web/src/lib/elementData.ts` — `mathFieldsOf` names fields after the list ITEM for `listOf*`
  containers (`eventAssignment.math`), so every formula site of every object is reachable.
- `web/src/math/FormulaEditor.tsx` — the CodeMirror 6 field: debounced (250 ms) parse-on-keystroke
  with sequence-numbered stale answers; the findings dispatched as lint diagnostics (`setDiagnostics`;
  the spans are the UTF-16 offsets CodeMirror underlines with — clamped, never thrown on); the
  `read.mathScope` autocomplete (prefix-first, kind as the icon chip); the live typeset preview
  (the check's tree through the C3 renderer; an honest note when the renderer cannot typeset it);
  Apply enabled only on a clean, UNCHANGED text (repeated Applies are not duplicate history
  entries); Escape cancels (after the completion popup), Mod-Enter applies.
- `web/src/math/MathFieldView.tsx` — the third view (`infix`) and the refusal: the A3 verdict
  decides — `losslesslyEditable` opens the editor, anything else routes to the raw-XML view with
  the honest explanation (the offenders' count; the marker semantics stay in the worker's words).
  The field re-fetches on every revision move (its own Apply included) and closes an open editor
  when the document moved under it.
- `web/src/views/InspectorPane.tsx` — a reaction WITHOUT a kinetic law gets the editor directly
  (field `kineticLaw.math`, empty seed); Apply creates the `<kineticLaw>` container in the same
  transaction, the revision moves, and the regular math field takes over.

**The two verdicts stay independent** (D30): `representable` (C3 — can the renderer typeset?) and
`losslesslyEditable` (A3 — can the text syntax carry the formula?). A `rational` number literal is
the former no and the latter yes: the editor opens, the preview says it cannot typeset faithfully,
and Apply still stores the formula.

**The sweep.** `tests/formulaSweep.test.ts` applies EVERY lossless formula of EVERY
`test-inputs/` fixture (the pinned 235/226/9 census) through `DocumentSession.setMath` and
re-reads it structurally equal (the A3/B1 criterion, whitespace- and cn-type-insensitive) — the
exhaustive half of the F-MATH AC; the UI path is `e2e/formulaEditing.spec.ts`.

## 4g. The reference features (SPEC §8 F-EDIT / F-INSPECT — as built at C6)

The four P1 reference features of the editor milestone, all on the task A4 bridge
(`SbmlDocument.referencesTo` / `renameSid`; library task B2 underneath):

**The protocol.** `read.references` (spec §4.3 `references(sid)`, sid-only by design — decision
D33) answers `{ revision, sites: ReferenceSite[] }`: the bridge's plain site objects, each
validated against `referenceSiteSchema` at the worker's boundary (spec §10.3 applies to the
bridge too) and carrying the workbench's own `owner` addition — the nearest indexed object at or
above the site, computed by the worker's owner walk (the same structural-path machinery the
handle fallback uses). The owner is what a "Used by" row links to: a `<ci>` site belongs to the
reaction, rule or function definition whose formula spells the identifier; an attribute site's
carrier (`speciesReference`, `qual:input`) is its own owner when it is an indexed list item,
otherwise the closest indexed ancestor (a `comp:replacedElement`'s owner is the model's parameter
that carries it). `edit.renameSid` is ONE transaction like every edit: the bridge runs on a
PROBE document parsed from the current snapshot (decision D31 — the live document is untouched
unless the whole transaction succeeds), the answer's sites are validated against
`renameSiteSchema`, and the result carries them as `renameSites`. A refusal propagates the
bridge's `SbmlValueError` with its `rename` marker; `toWorkerError` maps it to a typed
`valueError` whose `detail.rename` is the marker (validated: an unknown kind drops the marker
rather than casting it). The marker is `{ kind: "invalidNewId"|"alreadyTaken"|"unknown", value,
message }` — the dialog branches on the kind ALONE, never on the message (decision D33; the
unit test holds the message constant and varies the marker, and vice versa).

**"Used by" (F-INSPECT).** The inspector's section between Annotation and Issues: one
`read.references` scan per revision for the selected object's identifier (a user-action read —
the bridge's cost note: one model walk per call), every site a row (carrier class + attribute, or
"formula identifier (MathML <ci>)"), each linking to its owner (the sid route form when the owner
has an id, the D15 `@path` form otherwise — package objects included since task C6). Objects
without an identifier get the honest "the scan addresses objects by identifier" note.

**The rename refactoring (F-EDIT).** `RenameDialog`, rendered by `InspectorPane` OUTSIDE the
route branching: a successful rename moves the route (and the store's stale-selection guard may
briefly land it on the overview), which remounts the object inspector — a dialog inside it would
unmount before its outcome view renders (the lesson of this task; recorded in DECISIONS D31).
Flow: preview (the bridge's sites + the declaration row — the scan lists references, NOT the
declaration, and the preview-vs-outcome equality is pinned by `tests/workerReferences.test.ts`:
cholesterol `species_7` previews 40 sites + 1 declaration = the 41 sites `renameSid` reports) →
one `edit.renameSid` transaction (the history depth moves by exactly one; the e2e pins it) →
outcome (the changed sites; the comp chain references with `rewritten: false` render as "not
rewritten (v1 scope)" with their kept value — the library's contract, fixed in A4). On success
the dialog navigates to the renamed object; on refusal it stays open in the marker's state.

**The safe delete (F-EDIT).** The delete confirmation reads the SAME scan the "Used by" section
already ran: "N reference sites would be left dangling" + the listing, or the honest "no
references found", or (an id-less object) the scan's address note. C4 part 1's static
"not listed yet" note is gone.

**The reference pickers (F-EDIT).** An `SIdRef`-typed attribute field takes a picker derived from
the manifest ALONE (`lib/referencePickers.ts`, decision D32): the A4 `refTargets` state the target
classes, the manifest's `lists.itemClass` mapping states which `read.list` group holds their
objects (one capped request per group, 1000 rows — a truncated picker says so), the `UnitSId`
space adds the L3 spec's predefined units (the one documented spec-knowledge constant of the
module), and the wildcard (absent `refTargets`) degrades to free text with a note. Free text
stays allowed everywhere; a value matching no candidate shows the warning (computed from the
draft, so picking a valid target clears it). Targets the manifest gives no container for (the
layout `GeneralGlyph`, the comp definition targets) are recorded as unmapped and noted honestly.
The derivation test walks EVERY class and EVERY SIdRef attribute of the real manifest — nothing
about the target classes is hardcoded on either side.

**The structural-path parser (API-FINDINGS C4-4).** `lib/structuralPath.ts` accepts qualified
segments (`qual:transition[3]`) since task C6: a qualified segment matches an element's
`prefix:localName` exactly, an unqualified one keeps the pre-C6 local-name behaviour. The EMPIRICAL
correction recorded in API-FINDINGS: the binding's `path()` emits LOCAL names even for prefixed
elements (`transition[0]`, `prefix()` = `qual`), so the C4-4 premise ("paths carry qualified tag
names") does not hold on the current build — the extension is kept as robustness (a future
qualified path, or any hand-written qualified route, resolves) and the package-object route form
is tested end to end (`e2e/references.spec.ts`, the qual fixture).

**The object index and the comp definitions (API-FINDINGS B2-4).** `buildObjectIndex` now also
visits the root's `comp:listOfModelDefinitions` subtree (each `modelDefinition` like a model), so
the search, the formula scope, the ci-label index and the owner walk reach the objects the
reference scan and the rename walk talk about. The entries carry a `definitionPath` marker: the
component tables (`read.list`) stay model-scoped (their row counts keep matching the navigator's
group counts) while the search and the references reach the definition entries.

**The self-authored fixtures.** `e2e/fixtures/comp_chain_selfauthored.xml` (the chain references:
the declaration, the `variable`, the `<ci>` text, and the chain reference the v1 rename lists but
does not rewrite) and `e2e/fixtures/qual_transition_selfauthored.xml` (the package object: the
`@path` route form, the `qual:input` site and its owner walk). Both validate with 0 issues
(pinned by the worker unit test for the comp one); neither copies a third-party document, so no
licence chain applies (the comp SHAPE mirrors the library's typed-test fixture, whose provenance
the library records).

## 4h. The network view and the layout drawing (SPEC §8 F-NET / F-PKG layout — as built at C7)

The two view routes of task C7: the reaction network (`#/network`) and the stored-layout drawing
(`#/layout`), both lazy-loaded boundaries (the network view pulls Cytoscape.js + fcose — §4.2's
decided stack — in a chunk that stays out of the initial bundle, decisions D30/D34).

**The protocol.** `read.layout` answers `{ revision, present, layouts }`: every `<layout>` of the
document's `<listOfLayouts>`, as plain JSON — the glyphs (compartment/species/reaction/text/
general) with their bounding boxes, reference glyphs and curves, the coordinate values crossing
exactly as stored (decision D37). `present: false` is a fact about the document, never an error.
The read is a STRUCTURAL WALK (`lib/layoutWalk.ts`, run by `DocumentSession.layout()`, decision
D36): like the outline walk (D9) it answers for every document the library reads, it handles the
`xsi:type`-polymorphic curve segments uniformly, and it reads the layout-namespaced attributes by
local name + namespace URI (`attributes()` — the `identifierOf` pattern; `attribute(name)` cannot
see `layout:x`). The typed layout classes ARE bound in the sys crate; the walk is a design choice,
not friction (D36).

**The graph builder and its counting convention** (`lib/networkGraph.ts`, pure — the unit test
derives the expected counts from the same `read.list` data for every bundled example with
reactions, never hardcoded; the convention below is the contract C8's package views and the final
sweep must use):

- one **species node** per species in `listOfSpecies` (an undeclared species gets NO node — a
  reference to one counts as an unresolved reference, never as a node);
- one **reaction node** per reaction in `listOfReactions`;
- one **compartment compound node** per compartment in `listOfCompartments`; a species whose
  `compartment` names a declared compartment is a child of that compound, otherwise it sits at the
  graph root;
- one **edge per `speciesReference`** (and `modifierSpeciesReference`) whose species resolves:
  reactant→reaction, reaction→product, modifier→reaction (the modifier edges render dashed).
  Parallel references are parallel edges, never merged;
- a reference whose species is absent or undeclared is counted (`unresolvedReferences`) and gets
  no edge;
- node ids are namespaced (`species:<sid>`, `reaction:<sid>`, `compartment:<sid>`) — an SBML `id`
  can never contain a colon, so the namespace cannot collide.

The graph data comes from one `read.list` request per group at a 100 000-row cap (§4.4's bulk-read
allowance; a document over the cap gets the honest truncation note). The issue overlay reuses the
table's counting (`issueCountsByRowPath`, decision D18): a node carries an issue when its element
or anything inside it does.

**"Use model layout"** (`lib/modelLayout.ts`, pure — the exact-match unit test on the library's
`test-inputs/test-layout/layout_example.xml` pins it): a node's position is the CENTRE of its
glyph's bounding box, the values crossing exactly as stored — no flip (the coordinate-convention
research and the one-line reversal point are decision D37). The toggle is offered only when the
document stores usable glyph positions; nodes without a glyph keep the fcose position underneath
(the view reports the coverage honestly). The fcose runs are seeded (`seed: 42`, `animate: false`)
so the same graph lays out the same way — the screenshots and the e2e's click positions depend on
it.

**Dragging and saving the positions** (task C10.2.1; spec section 8 F-NET P2, decisions D61/D62):
the Cytoscape nodes are free-draggable (the default; nothing locks them) — a drag is a UI-only
concern until the user asks for the save. "Save positions…" (the network view's placement group)
opens a confirmation that states the document state it meets (existing layout / declared without
content / no package) and the one-undo guarantee, then sends `edit.saveLayoutPositions` — ONE
transaction through the `wasm/src/edit.rs` helper's `saveLayoutPositions` op: it enables the
layout package when the document does not declare it (the C8B sequence, `required="false"`) and
creates/updates the glyphs in the SAME `editApply` call, so case (c)'s enable-and-create is ONE
undo. The positions stored are EXACTLY the on-screen ones (`GraphExporter.nodePositions()` reads
the canvas at save time — never a re-run layout: fcose's seed-42 determinism is not pixel
stability, GM3). The mapping is D37's convention read backwards: a node's centre maps to the glyph
box `centre − extent/2` (existing extents kept; created glyphs 40×20 species, 60×20 reaction,
120×80 compartment), re-read through the C7 walk the node lands exactly where it was shown. The
layout's `<dimensions>` is recomputed to cover the glyph boxes. Dragging a compartment compound
moves its children (Cytoscape moves the descendants and stores a child's position ABSOLUTE — D62's
source trail), so the payload carries the compartment and its children together and every glyph
updates; text glyphs and curves are not moved (the dialog says so). A save of the stored positions
is byte-identical output — the worker's no-change rule answers a clean no-transaction.

**Selection sync** (decision D36): a graph-node click navigates to the object route (the inspector
follows; the central pane shows the object's group table — D16) and the store's `graphSelection`
remembers the node, so returning to `#/network` re-highlights it. The view's component list
(the keyboard-accessible surface — D35) highlights WITHOUT navigating; its "open" link navigates.
The filters: hide-species and hide-currency-metabolites toggles (view-local) over the persisted
editable currency list (store + localStorage, D36); search highlights matches additively.

**The exports** (decision D38): the network view's SVG is the app's OWN serializer
(`lib/networkSvg.ts` — pure, deterministic, marked `data-node-id`/`data-node-kind`/
`data-edge-role`; Cytoscape's core has no SVG export), and the PNG rasterises that same SVG
(`lib/svgRasterize.ts`, 2× canvas). The mounted graph registers its exporter in the
`lib/graphExport.ts` registry; the Export menu's graph entries (C4 part 2's — wired now) and the
toolbar buttons call the store's actions, which download through `lib/download.ts` (the new
`downloadBlobFile`). With no graph mounted the menu entries are disabled with an honest tooltip.

**The layout drawing** (decision D37): plain SVG built with `createElementNS`
(`lib/layoutDrawing.ts`), NOT Cytoscape — a faithful rendering of the STORED geometry (glyph boxes
at their stored coordinates, curves segment by segment with the degraded-segment accounting, text
glyphs at the glyphs they reference). The view reports the honest counts (glyphs per kind, curves,
unplaced, degraded) and the empty state for a document without layout content.

**The e2e debug handle** (decision D35; the `window.sbmlWorkbench` precedent, D26):
`window.sbmlNetworkGraph` — `nodeScreenPosition(nodeId)`, `panToNode(nodeId)`,
`nodePosition(nodeId)` (the model position — the space the saved glyphs live in; C10.2.1),
`selectedNodeId()`, `nodeCount()`. Read-only geometry/state queries so the e2e can click a node
like a user, drag one like a user (the layout-save e2e drives the REAL pointer drag through these
coordinates) and assert the highlight; never a write path.

**The C1B equation-data fix (a C7 discovery).** `lib/elementData.ts`'s `speciesRefsOf` read only
`<speciesReference>` elements, silently dropping every `<modifierSpeciesReference>`: the F-TABLES
`[E]` suffix had never fired on a real document. Fixed (both element names accepted); the reaction
table's equation column and the network view's modifier edges read the corrected data.

**The module map additions.** `web/src/lib/`: `networkGraph.ts` (the builder + the filters + the
search + the currency default), `modelLayout.ts` (the position mapping), `networkSvg.ts` (the SVG
export), `svgRasterize.ts` (the PNG path), `graphExport.ts` (the registry), `layoutWalk.ts` (the
worker-side layout walk — also in `tsconfig.worker.json`'s include list), `layoutDrawing.ts` (the
drawing builder). `web/src/components/NetworkGraphCanvas.tsx` (the Cytoscape component — the only
importer of `cytoscape`). `web/src/views/NetworkView.tsx`, `web/src/views/LayoutDrawingView.tsx`
(both lazy). `web/src/types/cytoscape-fcose.d.ts` (the fcose package ships no types). Deps:
`cytoscape`, `cytoscape-fcose` (project-local, no CDN — §10.3). `vite.config.ts` carries
`build.manifest: true` (the budget gate reads it, D34).

## 4i. The dedicated package views (SPEC §8 F-PKG qual/fbc/groups — as built at C8 part 1)

Decisions D39/D40 record the design; this section records the shape as built.

**The protocol additions.** Three new read messages — `read.qual`, `read.fbc`, `read.groups` —
each answered by `DocumentSession.qual()/fbc()/groups()` running a PURE structural walk
(`lib/qualWalk.ts`, `lib/fbcWalk.ts`, `lib/groupsWalk.ts`; the D36 rationale extended: a walk
answers for every document the library reads, including the malformed ones). Every value crosses
as the STORED TEXT (`null` when absent): the views parse what they can display and show what they
cannot raw with a ⚠ marker (the C1B malformed-value pattern, made structural). `present: false`
is a fact (the view's honest absent state), never an error. The groups walk's member resolution
runs worker-side against the per-revision object index (an `idRef` matches any indexed object
`id`, a `metaIdRef` any indexed `metaid`; the D15 `@path` form covers the id-less rules; a
`groups:id`-carrying `listOfMembers` container resolves unclickably).

**The qual view (`#/package/qual`).** The regulatory graph is PLAIN SVG from the pure
`lib/qualGraph.ts` builder (D39; the D37 precedent — no Cytoscape, ever, outside the D34 lazy
boundary): species on a deterministic circle, one edge per RESOLVED (input × output) pair (§4h's
counting convention extended), `sign` as arrowhead (positive) / bar (negative) / dashed-`?`
(dual/unknown/absent) with a `<title>` on every edge (colour never the only carrier). The species
table shows the initial/maximum levels (the package's defaults stated); the transition tables
render each `functionTerm`'s formula through the C3 pipeline (`read.math` at the term's path,
field `math`).

**The fbc view (`#/package/fbc`).** The flux-bounds table RESOLVES each bound's parameter sid to
its stored value worker-side (an unresolved sid is shown as stored with a marker; a malformed
value still resolves — raw text + marker). The objectives table shows the `fbc:activeObjective`
match and the flux objectives with their coefficients. The gene-product associations print as
readable boolean expressions through the pure `lib/geneAssociations.ts` parser/printer (the one
parenthesis rule: a child is parenthesised when its kind differs from its parent's — the spec's
`b3916 or (b1723 and b0001)` shape; a root-level `and` prints flat); an association the grammar
does not allow falls back to the stored XML, never a crash. The species charge/formula columns
also live in the COMPONENT SPECIES TABLE (below).

**The groups view (`#/package/groups`).** One card per group: `groups:kind` verbatim, the member
table with each `idRef`/`metaIdRef` resolved to a clickable route (or an honest unresolved/list
marker).

**The table extensions (declaration-gated, D40).** `lib/tableColumns.ts` gains
`PACKAGE_DEFAULT_COLUMNS` (the species `charge`/`chemicalFormula` defaults join only for a
document declaring fbc) and `declaredPackagesOf` (`lib/packages.ts` — the shared declaration-set
helper). `GroupTableView` gains the `groups` membership-badge column (offered + defaulted only
when the document declares groups; the badges read the same `read.groups` walk via
`groupMemberships`). The per-kind column memory is keyed by kind PLUS the declaration set. The
CSV export excludes `groups` from the typed-column request and renders it from the same walk
(WYSIWYG, the C4 part 2 rule).

**Visibility (D40).** The navigator offers a dedicated view's entry ONLY for a declared package
(the outline's declaration scan — API-FINDINGS C1-2); the route `#/package/<name>` always parses,
and an undeclared package answered with the honest not-declared state. The three views are ONE
lazy chunk (`PackageView`), out of the initial-JS budget (D34).

**The module map additions.** `web/src/lib/`: `qualWalk.ts`, `fbcWalk.ts`, `groupsWalk.ts` (all
three in `tsconfig.worker.json`'s include list), `geneAssociations.ts`, `qualGraph.ts`.
`web/src/views/`: `PackageView.tsx`, `QualView.tsx`, `FbcView.tsx`, `GroupsView.tsx` (one lazy
boundary), `packageViews.module.css`.

## 4j. The comp view, the untyped raw sections, enable-package and the generic package tables (SPEC §8 F-PKG comp/render/spatial + F-EDIT — as built at C8 part 2)

Decisions D41–D44 record the design; this section records the shape as built.

**The protocol additions.** Two new reads — `read.comp` (`lib/compWalk.ts`: the definition tree,
the ports with what they expose, the external definitions, the submodels with their deletions and
every replacement site with its references resolved STRUCTURALLY inside the walk — the comp chain
attributes are among the reference-table rows the manifest does not type, API-FINDINGS A4, so they
are read off the raw elements) and `read.unmodelledPackage(pkg)` (`lib/unmodelledWalk.ts`: the
declaration, the root's package attributes and every element in the package's namespace). The
comp view routes at `#/package/comp` (PACKAGE_VIEW_NAMES extended — the D40 gate comes free); the
untyped sections at `#/untyped/<render|spatial>` (D43 — a route family of its own, because the
typed-visibility gate does not apply to untyped classifications). One new transaction:
`edit.enablePackage` (D42); `edit.setAttribute`/`edit.clearAttribute` gained the optional `ns`
(the attribute's namespace URI — namespaced-attribute editing, the `wasm/src/edit.rs` C8 promise).

**The comp view (`#/package/comp`).** The definition cards (id, name, the object count and the
port count), each port showing what it exposes (linked through the D15 `@path` form when it
resolves inside the definition), the external definitions (id, `comp:source`, `modelRef` — the
file is NOT fetched: spec §10.3), the submodel cards (the `modelRef` linked to the definition or
external definition it names, the `timeConversionFactor`, the deletions) and the replacement table
(carrier linked through the sid form, the site kind, the reference linked through the `@path` form
when it resolves, the `submodelRef`). The "not flattened" note is the view's first content line
(D41). Counting convention (§4h extended): one entry per `comp:modelDefinition`,
`comp:externalModelDefinition`, `comp:submodel`, `comp:port`, `comp:replacedElement` and
`comp:replacedBy` in document order; the submodels' count equals the `read.list` total of
`listOfSubmodels` (the only one of the six the object index also sees).

**The untyped raw sections (`#/untyped/render`, `#/untyped/spatial`).** The library's
`unmodelled-package` explanation (the workbench's plain-words text — `lib/issues.ts` — plus the
library's OWN lint message and the rule table's summary when the issue stream carries one), the
declared namespace URL, the root's package attributes and every element in the package's namespace
as raw XML (a `<details>` per element). A document that declares the package but carries no
elements in it answers the honest empty state (Mukandavire2020: declares render, carries none).
The navigator's entry rides in the "Other declarations" section; the view gates on the SAME
declaration scan (D40's source, untyped classification).

**Enable-package (F-EDIT P1).** The overview's "Enable package…" button (next to the
declared-packages badges) opens the dialog: the ten typed packages with their declared state, the
three-way `required` policy shown per row (the rule-locked rows display the value AND the rule
that demands it — D42), the `required` checkbox for qual/fbc/layout only, and the honest note
that declaring a package makes its rules apply to the existing objects (fbc:strict, multi:isType).
One transaction each; the declaration scan re-runs (the store's `applyEditResult` →
`refreshDocumentFacts`), so the navigator's package section and the gated table columns appear —
and disappear again on undo. The untyped packages are NOT offered (no typed content to enable).

**Package-object creation (D44).** The tables' "+ Add" control joined the package groups: the
dialog resolves the group's package declaration (the outline scan) — the declaration's URL becomes
the element's and its `listOf*` container's `namespaceUri`; a non-core manifest member's initial
attribute is written under a `prefix:name` key (the library's own write path is the ground truth —
API-FINDINGS C8B-3); the helper resolves the prefix in scope. Namespaced attribute SET/CLEAR
(`ns` on the two edit messages) closed the inspector's read-only package fields.

**The generic package tables (distrib, arrays, dyn, req, multi).** Verified, not built (the C1B
manifest-driven surface was the design): multi's model-level `multi:listOfSpeciesTypes` is a
navigator group whose table renders the library's species types; distrib/arrays/dyn/req add no
model-level list (their content hangs off core objects), so their generic surface is the
manifest-gated COLUMNS and INSPECTOR ENTRIES on the core tables — pinned by
`tests/packageTablesC8b.test.ts` (the declaration exists, no model-level group exists — honest,
the package content exists in the text, `read.object` carries the package members) and by the
e2e sweep. The C8-1 list-name divergence (API-FINDINGS) is qual-specific: the five packages'
lists agree between the manifest's `lists[].js` and the outline's `js` — the sweep addresses them
by the XML name or the outline's js regardless (the discipline stands).

**The module map additions.** `web/src/lib/`: `compWalk.ts`, `unmodelledWalk.ts` (both in
`tsconfig.worker.json`'s include list), `hashRoute.ts` extended (comp + the untyped route family),
`packages.ts` unchanged, `outline.ts` exports `untypedPackageOfUrl`. `web/src/views/`:
`CompView.tsx` (joins the `PackageView` lazy chunk), `RawPackageView.tsx` (its own lazy chunk,
1.3 KB gz). `web/src/components/`: `EnablePackageDialog.tsx`. `wasm/src/edit.rs`: the
`enablePackage` op + `attribute_qname` (the namespaced attribute path) + the qualified create keys.

## 4k. Persistence, settings and the notes editor (SPEC §4.6 / §8 F-PERSIST / F-SETTINGS / F-EDIT — as built at C9)

**The persistence layer** (`web/src/lib/localStore.ts`, decisions D45/D46). Everything the
workbench keeps between page loads stays on the user's machine (SPEC §1.1, §10.3 — no network):

- **The autosave record** (SPEC §4.6): the current document's last good serialisation — the very
  string `session.serialize` answers (the same one the snapshot history and the save path use, so
  restoring restores EXACTLY this state) — written to IndexedDB debounced by 2 s after every
  successful edit transaction (`applyEditResult` → `scheduleAutosave`). A successful SAVE clears
  the record (the work is saved); the restore offer's record stays until a save or an explicit
  discard (the work is still unsaved — the prompt never pretends otherwise). On start the app
  reads the record and offers it (`RestorePromptDialog`: Restore / Discard / dismiss-with-Esc).
- **The recent-files list** (SPEC §8 F-PERSIST): up to 10 entries (name, size, date, snapshot),
  newest first, reopening a name replacing its entry; the File menu lists them (click reopens
  from the stored snapshot) and clears them. A snapshot over `RECENT_SNAPSHOT_MAX_CHARS` (2 M
  UTF-16 code units) is recorded WITHOUT its text and with the honest reason (decision D45) — the
  entry stays informative, the disk does not fill with multi-megabyte copies.
- **"Clearing local data"** (SPEC §8 F-SETTINGS): wipes BOTH IndexedDB stores and every
  `sbml-workbench:` localStorage key, and resets the in-memory settings to their defaults (no
  reload needed). The backend is an interface, so the unit tests drive an in-memory fake and the
  e2e drives the real IndexedDB; a browser that refuses IndexedDB degrades to "nothing stored".

**The settings** (SPEC §8 F-SETTINGS; `SettingsDialog`, reached from the top bar's ⚙): theme
(system/light/dark — persisted, `data-theme` pins the document element, `system` follows
`prefers-color-scheme`), label mode (name/id — the F-MATH renderer reads it), automatic
validation on/off (OFF schedules no automatic run; the top bar's Validate button always works —
the setting never hides a way to check), the validation debounce (clamped to [100, 2000] ms —
`clampValidationDebounce`; a pathological configuration is refused, never silently accepted),
the currency-metabolite list (the C7 store actions, D36) and clearing local data. Every change
takes effect live (the store is reactive) and persists across reload (localStorage under the
`sbml-workbench:` prefix).

**The notes editor** (SPEC §8 F-EDIT "Edit notes (P1)"; `NotesEditor` + the `op_set_notes` helper
in `wasm/src/edit.rs`; decision D45). The spec allows a minimal rich-text editor or a plain
textarea for XHTML source with live preview; this takes the LIGHTER allowed shape. The textarea
holds the `<notes>` CONTENT; the preview is DOMPurify-sanitised with the read-only path's rules
(an unsanitised note is never inserted, not even as a preview — SPEC §10.3). Apply is ONE
transaction (one history entry; undo restores the previous notes in one step). The helper parses
the source as an XML fragment (a synthetic root declares the XHTML default namespace, so
unqualified elements land in the namespace the content model requires; the source's own
declarations are honoured as written) and swaps the children of the object's `<notes>` — created
as its first child when absent (the library validates no child ORDER for notes/annotation). The
XHTML declaration is ensured on `<notes>` itself: the xml-dom writer stores declarations per node
and writes exactly what is stored, so serialise → re-open → serialise leaves the notes content
byte-stable (pinned by `tests/workerSetNotes.test.ts`). A malformed source is refused with the
parser's message and writes nothing; an empty source clears; empty-on-no-notes is a clean no-op
(`applyEditTransaction` answers a no-change result as a no-transaction, like enablePackage).

**The timing budgets** (SPEC §10.3; `scripts/check-perf-budgets.mjs`, gate 5b; decision D47).
The methodology (full text in the script header):

- *TTI, cold*: metric = `performance.now()` at the moment the worker status chip first reads
  "worker ready" (the chip renders with the app shell, so it means BOTH shell-on-screen and
  worker-serving — the first moment the user can act); start point = the navigation start
  (`timeOrigin`); 2 warmup loads discarded, 5 samples each in a fresh browser context (cold cache
  per context); the gate checks the MEDIAN, every sample plus min/max is printed; no retries.
  Budget: median < 2500 ms.
- *Cholesterol open+validate, UI-observed*: from the file input's `change` event (a capture-phase
  listener that fires before the app's React-delegated handler) to the status bar's issue count
  first rendering — the automatic validation's 400 ms debounce is INSIDE the window on purpose
  (it is part of what the user waits for). 1 warmup cycle discarded, 3 samples in fresh contexts;
  median checked. Budget: median < 1000 ms.
- *Environment*: `vite preview --port 4187 --strictPort` serves `web/dist` (the strict port FAILS
  if taken — a measurement against a different server is not a measurement); the pinned
  Playwright Chromium; both budgets are hardware-sensitive — a breach fails the gate and is
  reported, thresholds are never loosened silently (this machine's figures live in
  `docs/PROGRESS.md`).

`web/src/`: `localStore.ts` (new); `SettingsDialog.tsx`, `RestorePromptDialog.tsx`,
`NotesEditor.tsx` (new components); `store.ts` (the autosave/restore/recent-files actions, the
settings state + clamping, `setNotes`, the theme persistence); `protocol/messages.ts`
(`edit.setNotes` addressed by handle OR path; the protocol is now TOTAL — no `notImplemented`
stub remains); `worker/sbmlWorker.ts` + `worker/document.ts` (the `setNotes` transaction; the
no-change no-transaction rule); `views/InspectorPane.tsx` (the Notes section's Edit…/Add notes…).
`wasm/src/edit.rs`: the `setNotes` op.

## 4l. The library showcase, the remote opens and the repair walkthrough (SPEC §8 F-SHOWCASE / F-OPEN P1 — as built at C9 part 2)

**The About page** (`views/AboutView.tsx`, route `#/about`, a lazy boundary; decision D51). It
states what the library is, links docs.rs (`rel="noopener noreferrer"`), and shows TWO runtime
facts: the version compiled into the app — `read.libraryInfo` → the `libraryVersion()` export →
the const `wasm/build.rs` derived from `Cargo.lock` (the tests compare against the lockfile and
against `cargo metadata`, never a hardcoded string) — and the package coverage numbers
(`read.rules` at runtime, grouped by `lib/rules.ts::groupRulesByPackage`, the same derivation and
the same GB3 buckets as the overview's coverage box). The "how this app uses the library"
snippets are PROSE (the spec's no-hand-written-snippets rule governs the API peek, not this page)
and mirror real calls: the worker's session, the binding layer's contract, `wasm/src/edit.rs`'s
helpers. The page needs NO document (the route survives a document-less session).

**The API peek** (`lib/apiPeek.ts` + `components/ApiPeekPanel.tsx`; the inspector's `</>` toggle
in the Attributes section; decisions D52). The generator takes the section 5.5 manifest and the
object's structural path — nothing else — and walks the path over the manifest: lists via
`lists[].js`/`itemClass` (the JS getter `get<Js>List`, the Rust accessor the snake_case `js`
name), children via `children[].class`, the attribute read via the declaring class (core first;
`getterNameFor` for JS, the snake_case XML name for Rust). Item reads use the checked forms
(`get_checked`, `Option`-answering) — the snippets never teach a panic; the notes carry the
optional/required property caveats. A package-subtype attribute (declared by `FbcSpecies`, read
off a core `Species` chain) gets the library's checked `try_downcast` in Rust and an honest note
in JS (the bindings expose `upcast()` but no downcast — API-FINDINGS C9B-1). The golden-string
tests cross-check every JS method against the built `.d.ts` and every Rust accessor against the
library's own sources, and prove the snippets change with object, path index and attribute.

**The remote opens** (`lib/remoteOpen.ts` + `components/RemoteOpenDialog.tsx`; the File menu's
"Open URL…" and "Open from BioModels…"; decisions D49/D50). The two explicit network actions of
SPEC §10.3 — and the ONLY ones the app makes. The URL path validates the scheme (http/https
only), fetches with the default (non-credentialed) credentials and a 60 s timeout, and maps a
blocked response to the clear CORS message (naming the missing header and the no-proxy rule).
The BioModels path validates the identifier (alphanumeric + `._-`, bounded), then downloads from
`https://www.biomodels.org/model/download/<id>?filename=<id>_url.xml` — the host whose
`Access-Control-Allow-Origin: *` was verified against the live API BEFORE the feature was built
(D50 records the curl evidence and the manual browser run; the `www.ebi.ac.uk` spellings are
NOT used because their first redirect hop carries no CORS header). A remote open does not
establish a save-back target (D27's rule). The CSP's `connect-src` widening is recorded in D49;
the privacy audit (`e2e/privacy.spec.ts`) fails the gate on ANY cross-origin request of a normal
session.

**The repair walkthrough** (`lib/walkthrough.ts` + `components/WalkthroughPanel.tsx`; the
gallery example `fix_broken_model_selfauthored.xml`; decision D53). The panel derives its steps
from the rule-id guidance table crossed with the CURRENT issue list — a step closes when its
planted rule id (`20517`, `20618`, `10215`) stops appearing, whatever the user did; the
completion criterion is the planted rules resolved, NOT a blanket zero-issues claim (on this
self-authored fixture the two coincide — the base carries no issues beyond the planted ones and
their `not-validated` lints — and the e2e pins both). The panel is the fourth column of the
panes grid while open (a fourth tab below 900 px; an overlay covering the File menu was the
rejected first design); the chip re-opens it; Escape closes it through the shell's topmost-layer
chain. The formula issue routes to its RULE element (the `<ci>` has no editable form of its own;
the truncation pattern lives in `lib/walkthrough.ts`). The repairs run through the C4/C5 editors:
the absent-attribute "set" control, the malformed-value repair path, the infix formula editor.

**The protocol gained one message**: `read.libraryInfo` → `{ libraryVersion }` (the worker reads
the module's build-time constant; no document involved).

## 4m. The table math columns and the reaction reference editor (SPEC §8 F-TABLES / F-EDIT — as built at GHGAPS)

The two gaps the M3 report flagged (GAP-1, GAP-2 — the spec's F-TABLES bullets the tables had not
shipped) and the third (GAP-3 — the F-EDIT "Reaction editor" for an EXISTING reaction), closed in
one task. Decisions: D21 (closed), D54, D55.

**The rate-law column is infix (GAP-1).** The worker's reaction row builder computes the A3
bridge's verdict for every kinetic law INSIDE the one-request-per-page batch
(`DocumentSession.infixVerdictOf`: `MathNode.fromElement` → `toInfix` → validate at the boundary →
`free`, read-convert-drop like `math()`), and the row carries BOTH `rateLawXml` (the stored
source) and `rateLawInfix` (the verdict: `text`, `losslesslyEditable`, `marker`, `offenders`).
The cell shows the infix text; a flagged (non-lossless) formula keeps the honest marker — the
text carries the printer's `«unsupported»` where a construct has no text form, and the cell's
tooltip says the loss is real and where the stored source lives. A `<math>` outside the subset
the library models has no text form (`rateLawInfix: null`): the cell falls back to the stored
source, labelled as such. The raw MathML stays reachable through the `math (stored)` column the
reaction table now offers (the column picker). The CSV export mirrors the column: the infix text
in full, the stored XML as the fallback.

**Row-build timing (the advisor's condition).** The bridge walk costs ~9 µs per kinetic law: the
cholesterol reactions page (52 rows, all with laws) rebuilds in a median 3.44 ms (5-run, under
verify); a scratch 2 000-reaction model (every reaction with a kinetic law,
`/sandbox/scratch-ghgaps/measure.mjs`) measures a median 18.5 ms for all 2 000 laws — a full
200-row page of reactions adds ~2 ms. No per-(revision, reaction) cache was needed; the
measurement is the escape-valve trigger if a future fixture makes it bind.

**The `x = f(...)` / `d(x)/dt = f(...)` column (GAP-2).** `lib/ruleFormula.ts` is the PURE
formatter: the left-hand side per kind (`assignmentRule`/`rateRule` read `variable`,
`initialAssignment` reads `symbol`; the rate form is `d(x)/dt`), the right-hand side is the same
bridge's infix text of the first `<math>` descendant; the worker computes the cell
(`mathFormulaRead`) and the row's `values` record carries it like any requested column. The kinds
with NO left-hand side — `algebraicRule`, `constraint`, `delay`, `localParameter` — answer the
honest empty state (an em dash whose tooltip says why; the stored source stays in the `math`
column): never an invented `x = …`, never a silent gap. The column's default set: the rules and
initial assignments default to `formula`; the no-lhs kinds keep the raw `math` as their default.
`tests/ruleFormula.test.ts` walks the REAL manifest (every class carrying a `<math>` child) and
pins the coverage — the table kinds are formatted, the nine exceptions (kineticLaw, eventAssignment,
trigger, functionDefinition, functionTerm, index, priority, uncertParameter, uncertSpan) are each
documented as rendering where they belong.

**The reaction reference editor (GAP-3).** `read.object` gained a reaction-only field,
`reactionSides`: the three sides with each reference's STORED text (`species`, `stoichiometry`,
`constant`) and the structural `path` the edit surface addresses it by (a `speciesReference`
carries no id and appears in no component table — the path is the only honest address). The
inspector's `ReactionReferencesSection` (between Structure and the math fields) renders the sides
and performs every change through the GENERIC edit surface — `edit.create` (parent = the reaction,
`listName` = the side's container; the new reference carries `constant="false"`, L3V2 rule 21116,
because the library's typed constructors do not set it — API-FINDINGS C4-2), `edit.remove` by
path, and the stoichiometry through the inspector's own `EditableAttribute` (the manifest's
`double` widget). ONE transaction each (history +1, undo restores byte-identical serialisation —
`tests/workerReactionSides.test.ts` pins the cycle at the worker level;
`e2e/reactionEditing.spec.ts` drives it on cholesterol's `reaction_1`). The species picker is the
C6 manifest-driven one (`lib/referencePickers.ts`: the A4 `refTargets` for
`speciesReference.species`, candidates from one bounded `read.list`, free text with the C6
warning). The section renders inside `ObjectDetails` — no dialog moves the route, so D31 does not
bite. After every transaction the revision moves and the sides, the equation column and the issue
badges refresh through the store's revision-tagged discipline (the e2e asserts the equation text
changes).

## 4n. The document comparison (SPEC §8 F-DIFF, P2 — as built at C10.1.1)

The comparison is a **stateless worker request** (`diff.compare`, decision D56) and a **pure
diff function** (`lib/docDiff.ts`, decision D57) behind a **lazy view** (`views/DiffView.tsx`,
route `#/diff`, the D34 accounting — the lazy chunk is 2.6 KB gz; the diff logic rides the
worker chunk, +1.2 KB).

- **The request.** `diff.compare(text)` parses the comparison text into a TEMPORARY
  `SbmlDocument` (`SbmlDocument.read`), extracts one structured index per side —
  `DocumentSession.diffSideOf`: the document facts (model id/name, level/version) plus every
  object of `buildObjectIndex` with its attributes, each carrying its typed read (the
  ok/malformed/untyped states — a malformed value crosses as its raw text and the parse error),
  runs the pure `diffDocuments` and frees the temporary document (read-convert-drop, SPEC §5.1
  rule 6). It is NOT a transaction: it is absent from the worker's `TRANSACTIONAL_EDITS`, so no
  snapshot notification fires, the revision/registry/outline-cache never move, and no history
  entry is made. The live document is only read (its object index walk and typed getters). The
  invariant is pinned at the worker level (`tests/workerDiff.test.ts`: serialisation
  byte-identical, revision unchanged, history depth and cursor unchanged — through the success
  AND the error path) and in the browser (`e2e/diff.spec.ts`, through the
  `window.sbmlWorkbench` oracle). The comparison document structurally cannot reach the
  IndexedDB autosave or the recent-files list (it never goes through the store's open path) nor
  the console handle (the handle exposes no comparison surface).
- **The malformed comparison text.** `SbmlDocument.read` throws the binding layer's parse
  error; `toWorkerError` maps it to the protocol's `parseError` kind for `diff.compare` exactly
  as for `session.open` — the message as reported, shown in the view's error panel with the
  kind badge; the app stays usable (the e2e asserts the navigator still works afterwards and
  the strict zero-console-error assertion holds).
- **The matching rules** (decision D57): within a component group (`comp` definition path +
  `listOf*` name + kind), by `id`, else `metaid`, else the structural path (the D15 `@path`
  form — with its documented mispairing cost for id-less insertions, pinned in
  `tests/docDiff.test.ts`); duplicate ids pair positionally and are reported (`duplicateIds`).
  Attribute differences are keyed by (namespace URI, local name) and compared on the STORED
  text AND the typed state — a malformed → ok transition is a change even when the texts match.
- **The UI.** The File menu's "Compare with…" entry navigates to `#/diff`; the view loads the
  second document by its own file input or by paste, shows the two sides' facts, the duplicate
  warnings and the added/removed/changed tables (changed rows carry one line per attribute
  difference, the malformed marker the C1B pattern). The view copy states the invariant instead
  of implying otherwise ("the open document is not changed, gets no history entry and is not
  autosaved").

## 4o. Share links (SPEC §8 F-SHARE, P2 — as built at C10.1.2)

The share link carries the whole document in the URL **fragment** — no server ever sees it
(decisions D58/D59/D60; spec section 10.3's privacy rule holds: the privacy audit stays green
because a fragment is stripped from the request line, and the share e2e records the share-open
page making no cross-origin request).

- **The pure logic** (`lib/shareLink.ts`, main-thread entry chunk — it is ~1 KB gz and the
  bootstrap needs it at load): the `#share-<base64url(gzip(serialisation))>` fragment scheme;
  hand-written base64url (unpadded RFC 4648 §5; a non-zero leftover tail is refused, never
  guessed); the `CompressionStream('gzip')`/`DecompressionStream` bridge (no bundled library —
  D58); the threshold `decideShareSize` — the **gzip byte count** of the serialisation, strictly
  under 204 800 bytes (the base64url fragment is ~4/3 larger and is NOT what the threshold
  measures).
- **The write path.** The File menu's "Copy share link…" entry opens the lazy `ShareLinkDialog`
  (the D34 accounting: the dialog is a chunk of its own; the pure logic stays in the entry). The
  dialog asks the store's `computeShareLink()`, which serialises through the existing
  `session.serialize` request (no new worker message — the protocol stays at 39) and compresses
  on the main thread. Accepted: the dialog shows the compressed size, the spec's warning ("anyone
  with this link can read the model") and the link in a selectable field; the Copy button writes
  the clipboard with an honest select-and-copy fallback (D60). Refused (over the threshold): the
  refusal shows the compressed size in bytes and KB; no link is created.
- **The read path is an INITIAL-LOAD bootstrap, not a navigation** (the GM2 reopen-race lesson):
  on mount the app checks `location.hash` once; a `#share-` payload goes through
  `bootstrapShareLink()` — decode, then the ORDINARY open path (validation, outline,
  recent-files record `shared-model.xml` all come with it). The router (`lib/hashRoute.ts`) never
  parses the fragment (an unrecognised hash is the welcome route) and `navigate()` never writes
  it. On success the open path REPLACES the fragment with `#/overview` (`replaceState` — no
  history entry); on any failure (bad base64url, non-gzip, or a payload that decodes but is not
  well-formed SBML — the open path's parse error reports that with the parser's wording) the
  fragment is cleared too and an honest error dialog shows; the app stays usable. A failed
  bootstrap never leaves the payload in the URL; a refresh after a share open shows the welcome
  screen (an unedited document has no autosave record — the same behaviour as opening any file
  without editing it).
- **The e2e** (`e2e/share.spec.ts`): the near-threshold round trip (the generated
  high-entropy document at 99.5% of the limit — the generator `web/scripts/generate-share-model.mjs`
  is deterministic and in-process, D60), the oversized refusal with the size shown, the three
  corrupt-payload cases, the clipboard (the real permission granted, D60), ordinary navigation
  after a share open, the refresh consistency and the no-cross-origin-request check.

## 4p. The multi dedicated view (SPEC §8 F-PKG multi, P2 — as built at C10.2.2)

The multi package gives a species a structure: the species types declare the components they are
made of and the states those components can be in, and each species states the type it is and the
states it is in. The dedicated view at `#/package/multi` shows the four things the spec names —
**species types, their features and possible values, and the binding sites** — plus the package's
two core-object extensions (compartment type annotations) and its MathML extension (the ci
annotations), all as one structural walk (decisions D63/D64; the D39 discipline).

- **The protocol.** `read.multi` — message 41, the GC8A registration pattern extended exactly:
  `PACKAGE_VIEW_NAMES` (`lib/hashRoute.ts`) + the navigator's `PACKAGE_VIEW_LABELS` together, the
  result schema in `protocol/messages.ts` with EVERY field declared (the C6 lesson: zod strips
  unknown keys — the recursive feature-tree schema follows the `geneAssociationSchema` `z.lazy`
  pattern), `ResultTypeMap` + `resultSchemaByType` + the worker dispatch + the store's
  `fetchMulti()`. The visibility gate came free via `declaredPackagesOf` (D40): the navigator
  offers the entry only for a document that DECLARES multi, and the typed URL on an undeclared
  document answers the honest not-declared state.
- **The walk** (`lib/multiWalk.ts`, worker-side, in `tsconfig.worker.json`'s include list): pure
  over the element-tree interface; every value crosses as the STORED text (`null` when absent);
  package-qualified attributes are read by LOCAL name with a namespace-tolerance scan (the
  `identifierOf`/qual-walk pattern). It collects: the items of `multi:listOfSpeciesTypes` (BOTH
  spellings — `speciesType` and `bindingSiteSpeciesType`, crossed verbatim as `kind`) with their
  instances, component indexes, in-type bonds and feature types (with possible values); the
  species feature trees (recursive: `speciesFeature` leaves inside `subListOfSpeciesFeatures`
  groupings, whose `multi:relation` crosses verbatim) and outward binding sites (component +
  bindingStatus verbatim) per species carrying multi content; the compartment annotations
  (`multi:isType` / `multi:compartmentType` + `listOfCompartmentReferences` content); and the ci
  annotations — every `ci` element carrying `multi:speciesReference` or `multi:representationType`
  (rules multi-10201..10203), read off the RAW elements and attributed to the nearest enclosing
  reaction during the descent. Resolution is structural and answers exactly where it is
  unambiguous (D63): `multi:speciesType` references against the collected type ids,
  `multi:compartment` against the model's compartment ids; component / feature-type / bond-site /
  feature-value references stay stored text (validation territory — rules multi-214xx/215xx).
  `present: false` when the model carries NO multi content at all (a fact, never an error); an
  existing-but-empty container counts as content.
- **The honest degradation of the ci formulas.** The library's text form DROPS ci attributes
  (`src/math/infix/printer.rs` flags any ci with attributes), so the A3 verdict answers
  `losslesslyEditable: false` for exactly these formulas. The view NEVER claims an infix rendering
  for them: its note says the raw-XML view is the sanctioned fallback (the C5 pipeline, spec
  section 8 F-MATH) and links to the reaction; the unit suite ties every ci annotation to that
  verdict on its enclosing kinetic law (`tests/multiViews.test.ts`).
- **The view** (`views/MultiView.tsx`, joins the `PackageView` lazy chunk — D34: the chunk grew
  7.6 → 10.8 KB gz, reported not budgeted; the initial-JS growth is the protocol schema + store
  action + route/label, +1.6 KB gz). Four `<section>` blocks with their own honest empty states
  ("No possible values are declared…") + the conditional compartment/ci sections; the speciesType
  links carry the target's REAL local name as the route kind (the view maps id → kind from the
  walk), so a `bindingSiteSpeciesType` target opens under the right manifest class; unresolved
  references show the stored text with the ⚠ marker, never a wrong link (the partial-model
  fixtures are the negative case — D64).
- **The tests.** `tests/multiViews.test.ts` (10): every count DERIVED — the species types three
  ways (walk / `read.list('listOfSpeciesTypes')` / independent text scan), the rest against the
  independent text derivation (the library exposes no model-level list for them); the schema
  boundary (`multiResultSchema.parse(result)` round-trips exactly); the unresolved markers; the
  ci annotations + the verdict tie-in; the empty fixture (`present: false` + the library's own
  findings pinned by rule id — multi-20303 + the not-validated lint); a sweep over ALL FOUR
  `test-inputs/multi/` documents of the library checkout (including `composed-species.sbml` —
  the `bindingSiteSpeciesType` kind, the NAMED possible values, all references resolving — and
  `multi_example1.xml` — the dangling `multi:compartment` references).
  `e2e/multiView.spec.ts` (4, strict zero-console-error): the four sections populated on
  example2 + the link clicks; the ci section + the empty states on example4 (REUSED byte-
  identically — verified with cmp + SHA, no duplicate copy, D64); the honest absent state on the
  self-authored fixture; the visibility gate on cholesterol. Plus the axe state in
  `accessibility.spec.ts` (the populated view + the absent state).

## 4q. The annotation editing and the list reordering (SPEC §8 F-EDIT P2 — as built at C10.3.1)

The two P2 editing items the spec leaves to the end: "Edit annotations (P2): add or remove
qualifier URIs; edit raw annotation XML as an advanced option" and "Reorder within a list (P2)".
Decisions D65 (the scope of the reorderable lists; one op = one transaction) and D66 (the three
fixes the task met) record the choices.

- **The protocol: messages 42 and 43.** `edit.setAnnotation` (the raw swap — the source is the
  FULL `<annotation>` element; an empty source removes it) and `edit.annotationQualifier`
  (add/remove ONE `bqbiol:`/`bqmodel:` statement: `action`, `namespaceUri`, `qualifier`,
  optional `resource`). Both answer `editResultSchema` and ride the full registration discipline
  (union + `resultSchemaByType` + `ResultTypeMap` + the worker dispatch + the
  `tests/protocol.test.ts` minimal-message map — the protocol is now 43 messages). `read.object`
  gained two declared fields for the reordering controls — `indexInParent` and `siblingCount`
  (the C6 lesson: zod strips unknown keys, so they are declared) — and `edit.move` now answers
  the moved element's NEW structural path through the `path` field the create/duplicate results
  already carried.
- **The wasm ops** (`wasm/src/edit.rs`, the text→text `editApply` pattern): `setAnnotation`
  parses the source BEFORE anything is touched (a malformed source is a clean `valueError` with
  the parser's message — no history entry, no revision move, no half-applied swap; the
  transaction's parse-first discipline makes this structural), clones it into the document at
  the old element's position, and re-binds every namespace URI the subtree uses that is not in
  scope (D66's `ensure_subtree_namespaces` — the C9 per-node-declarations lesson).
  `annotationQualifier` writes/erases one statement in the RDF structure (creating
  `rdf:RDF`/`rdf:Description`/the property/`rdf:Bag`/`rdf:li` as needed, reusing the document's
  existing prefix bindings — the C8B lesson — and pruning the containers a removal emptied, but
  never past content that still lives: a `Description` keeping its `dc:creator` stays). The
  no-op cases (a duplicate add, a missing removal, an empty source on an annotation-less object)
  change nothing → the worker's clean no-transaction. `op_move` gained the same no-op guard
  (a move to the element's current position does not even churn the whitespace — D65).
- **The UI.** The annotation section moved from `InspectorPane` into
  `components/AnnotationSection.tsx` with its READ side unchanged (the C1B rendering: the
  qualifier → URI list, the identifiers.org links with `rel="noopener noreferrer"`, the raw
  `<details>` — regression-pinned by the C1B e2e and the task's own) and its EDIT side on top:
  a Remove button per statement row, the "Add qualifier…" form (the two qualifier families —
  the URI the document already spells when it has one, `observedQualifierUri`; a qualifier name
  with suggestions, never a gate; the resource URI), and the advanced raw-XML editor (the
  textarea holds the FULL `<annotation>` element; a malformed source is refused inline with the
  parser's message and nothing moves). The reordering controls are the inspector's object-actions
  up/down buttons (native buttons — keyboard reachable; the e2e drives one move by focus +
  Enter): shown when `siblingCount > 1`, disabled at the list ends, one transaction per move,
  and a successful move re-routes the selection to the NEW path (the hash follows; the issue
  badges follow through the revalidation). The scope of the reorderable lists: EVERY
  sibling-bearing list — D65's rationale (SBML assigns no semantics to sibling order in these
  lists, so a move is presentation-level everywhere).
- **The tests.** `tests/annotationEdits.test.ts` (15, real wasm through `DocumentSession`): the
  add/remove cycles with byte-identical undo/redo, the structure creation, the C8B prefix reuse,
  the cascade's content-stop, the idempotent no-add / missing-remove no-transactions, the raw
  swap (position + declarations kept; the ADVISOR CONDITION proved for both halves — a malformed
  source leaves the serialisation, the revision AND the history depth untouched; the
  differently-prefixed swap keeps the document reading), the refusals.
  `tests/listReorder.test.ts` (6): the move result's new path + the old path resolving to
  whatever slid into the slot (the D15 index-sensitivity, pinned so nobody "fixes" it), the
  no-op guard, the handle path-fallback mid-move and after the undo re-parse, the issue-badge
  mapping (rule 20623's element path carries the NEW index; the badge does not stay behind on
  the old slot), the C4 AC cycle. `e2e/annotationReorder.spec.ts` (3, strict
  zero-console-error): the qualifier add/remove with the undo/redo walk + the identifiers.org
  regression pin; the raw swap applying + the malformed refusal with nothing moved; the
  move → undo → redo byte-identity through the `window.sbmlWorkbench` oracle with the selection
  and the issue badge surviving. Fixture: `annotation_reorder_selfauthored.xml` (self-authored,
  provenance in the fixtures README — `beta` deliberately omits `constant` so rule 20623 gives
  the reorder tests a badge to watch).

## 4r. The HTML model report and the developer console handle (SPEC §8 F-SAVE/F-SHOWCASE P2 — as built at C10.3.2)

Decisions D67 (the report) and D68 (the console handle). Both items ship with named unit and e2e
tests; neither adds a protocol message (the protocol stays at 43).

### The self-contained HTML report (`lib/reportHtml.ts` + `lib/modelReport.ts`, D67)

The Export menu's "Model report… HTML" entry (enabled with a document open; the C4 menu pattern)
calls the store's `exportHtmlReport`, which LAZY-LOADS `lib/modelReport.ts` (a ~3.9 KB gz chunk —
the initial-JS budget never sees the report) and hands it the data the app already holds: the
document summary, the navigator outline (counts, declarations, notes, RDF statements, annotation
texts) and the revision-tagged issue list. The collector fetches ONE capped `read.list` page per
non-empty component group (`min(200, total)` rows, `REPORT_TABLE_ROW_CAP`) through the store's
revision-guarded wrapper — a document that moved under the export downloads NOTHING and says so
via `exportNotice` (D28's rule). The pure builder then composes the single file:

- **self-contained**: inline CSS only (no `url()`/`@import`), NO JavaScript at all, no
  loadable element anywhere; plain `<a href>` anchors may survive from sanitised notes (an anchor
  navigates only when clicked — it loads nothing);
- **escaped everywhere**: every model-sourced string passes `escapeHtml` (`& < > " '`); the model
  notes are the one untrusted-markup surface and go through `sanitizeNotesForReport` — the
  inspector's DOMPurify config plus `style` forbidden (a `style` attribute can carry
  `url(http://…)`, which DOMPurify's HTML profile lets through);
- **honest copy**: "No issues found by the checks this library implements." for a clean run
  (never "valid"), the coverage note (what the checks are; `consistency`/`modeling` kinds are NOT
  checked), "Showing the first N of M <kind> rows" truncation notes (tables capped at 200 rows,
  the issue list at 1 000 — `REPORT_ISSUE_ROW_CAP`), and an explicit "validation has not produced
  results" state when the issue list is `null`.

Tests: `tests/reportHtml.test.ts` (jsdom — the escaping of every hostile surface, the notes
representation, the truncation rule, the honest copy, the builder-level self-containedness),
`tests/modelReport.test.ts` (the collection rules over a faked fetcher + mocked download),
`e2e/report.spec.ts` (the hostile fixture `report_hostile_selfauthored.xml` — self-containedness
asserted tag by tag on the downloaded file AND the file loaded from `file://` proving the payload
is inert text; the blank model's clean bill).

### The developer console handle (`lib/consoleProxy.ts`, D68)

`window.sbmlWorkbench` (C4 part 1's D26 subset — `serialize`, `historyState`, the editing e2e's
serialisation oracle, shapes unchanged) is now built by `createWorkbenchConsoleHandle` over the
supervisor. Read-only BY ENFORCEMENT: every request passes the `CONSOLE_READ_ONLY_ALLOWLIST`
gate — the `read.*` family plus `session.serialize`, `validate` and `history.state`; anything
else (including a caller-constructed `edit.*` pushed through the documented `request(type, args)`
passthrough) is refused with a `window.sbmlWorkbench is read-only` error BEFORE the sender is
called. The named methods mirror the read protocol one-to-one (`summary`, `outline`, `list`,
`object`, `children`, `rawXml`, `math`, `references`, `search`, `issues`, `rules`, `manifest`,
`layout`, `libraryInfo`); `readOnlyRequestTypes` exposes the allowlist. The user-facing
documentation lives in `README.md` ("The developer console handle"). `window.sbmlNetworkGraph`
(D35) stays separate; the handle exposes no graph positions (the fcose seed-42 non-stability, GM3).

Tests: `tests/consoleProxy.test.ts` (the refusal for EVERY edit-family type + the session
state-changers + the history movers + unknown types, the sender-never-called assertion, the
allowlist-vs-protocol agreement, the D26 shapes), `e2e/consoleHandle.spec.ts` (the refusal in the
browser with the document byte-identical and the history unmoved afterwards, representative read
calls, the D26 pair, the allowlist introspection). The existing D26 oracles
(`save.spec.ts`, `share.spec.ts`, `annotationReorder.spec.ts`, `layoutSave.spec.ts`,
`keyboardNav.spec.ts`, `packageViewsC8b.spec.ts`) keep passing untouched.

## 5. Build and gates

- `scripts/build-wasm.sh` → `web/src/wasm-pkg` (gitignored build artifact; `--target web`, release
  profile `opt-level="z"`, `lto=true`, `codegen-units=1` from `wasm/Cargo.toml`, SPEC §4.2).
- `scripts/verify.sh` runs the SPEC §11.2 gates in order and prints each with its exit code;
  gates it cannot run (missing cargo/wasm32/wasm-pack/npm/node_modules/Chromium) are reported as
  skipped with the reason. The bundle-size budgets are gate 5 (`scripts/check-budgets.mjs`); the
  TTI/fixture-timing budgets are gate 5b (`scripts/check-perf-budgets.mjs`, task C9 — the
  methodology is documented in the script header and in §4k).
- The smoke e2e (C0 acceptance): the app loads from `vite preview`, the cholesterol example opens
  through the gallery, `level/version/model id` and the 300-issue count arrive over the protocol,
  and a main-world hook on `WebAssembly.instantiate/compile/instantiateStreaming` records **zero**
  instantiations on the main thread.
