# ARCHITECTURE — as built

The state of the build as of task C1 (GC1A). Updated by every task that moves the architecture (SPEC
§9.2). The specification is `docs/SPEC.md`; this file describes what exists, not what is planned.

## 1. Module map

```text
biodivine-sbml-workbench/
├── wasm/                          the app's cdylib (SPEC §3.2)
│   ├── Cargo.toml                 crate-type = cdylib; path dep on ../../biodivine-lib-sbml/
│   │                              biodivine-lib-sbml-wasm-sys with the panic-hook feature
│   └── src/lib.rs                 star re-export of the sys layer + the wasm_bindgen `init()`
│                                   (installs console_error_panic_hook; SPEC §4.5)
├── scripts/
│   ├── build-wasm.sh              wasm-pack build --target web --release → web/src/wasm-pkg
│   ├── check-budgets.mjs          the bundle-size budget gate (SPEC §10.3; JS < 400 KB gz,
│   │                              wasm < 900 KB gz)
│   └── verify.sh                  every SPEC §11.2 gate, skip-reporting style of the library's
├── web/
│   ├── index.html                 CSP: script-src 'self' 'wasm-unsafe-eval' (SPEC §10.3)
│   ├── vite.config.ts             VITE_BASE-configurable base (SPEC §13 Q2); Vitest config
│   ├── playwright.config.ts       e2e gate against `vite preview` (Chromium pinned to 1.66.0)
│   ├── src/
│   │   ├── main.tsx               React root
│   │   ├── App.tsx                shell: top bar, error banner, gallery, main region, footer
│   │   ├── protocol/messages.ts   THE worker protocol: zod schemas + types for every SPEC §4.3
│   │   │                          message, response parsing (`parseWorkerResponse`)
│   │   ├── worker/                *** runs inside the Web Worker ***
│   │   │   ├── sbmlWorker.ts      worker entry: validates, dispatches, answers (SPEC §4.3)
│   │   │   ├── document.ts        DocumentSession: the only live wasm document, revisions,
│   │   │   │                      handle registry + resolution (SPEC §4.4)
│   │   │   └── errors.ts          thrown value → typed WorkerError (SPEC §5.1 rule 3)
│   │   ├── state/store.ts         Zustand store: status, incidents, document, issues, busy
│   │   ├── lib/                   *** runs on the main thread ***
│   │   │   ├── supervisor.ts      WorkerSupervisor: lifecycle, timeouts, restart from the last
│   │   │   │                      good snapshot, incident records (SPEC §4.5) — UI side (D6)
│   │   │   ├── structuralPath.ts  path parse/format/resolve — the handle fallback (SPEC §4.4)
│   │   │   ├── sbmlError.ts       reads the binding layer's marked Error fields (no instanceof)
│   │   │   ├── examples.ts        the bundled example gallery list + fetch (base-path aware)
│   │   │   └── packages.ts        manifest package gating (the `mathml`/`core` quirks, A2)
│   │   ├── components/            TopBar, WorkerStatusChip, ExamplesGallery, ErrorBanner
│   │   ├── views/                 WelcomeView, OverviewView (the C0 subset of F-OVERVIEW)
│   │   ├── math/                  placeholder (task C3)
│   │   └── wasm-pkg/              *** build artifact, gitignored; worker-only ***
│   ├── public/examples/           bundled models + provenance README (decision D4)
│   ├── tests/                     Vitest: protocol schemas, structural paths
│   └── e2e/                       Playwright: smoke (open via worker, no main-thread wasm),
│                                   accessibility (axe-core)
└── docs/                          SPEC.md, ARCHITECTURE.md (this file), DECISIONS.md,
                                   API-FINDINGS.md, PROGRESS.md
```

## 2. The worker protocol (SPEC §4.3, as built at C0 and extended at C1)

Hand-written discriminated-union RPC (decision D2), zod-validated at both ends. Every request
carries `requestId`; every response carries `requestId` and either `ok` (with a typed `result`) or
`error: { kind, message, detail? }`. Document-changing requests return the new `revision`.

Error kinds: `invalidRequest | notFound | parseError | valueError | freed | notImplemented |
timeout | internal`. `timeout` is raised by the supervisor, never by the worker.

| Family | Messages | State at C0 |
| --- | --- | --- |
| Session | `session.open`, `session.newDocument`, `session.serialize`, `session.close` | **implemented** |
| Read | `read.summary`, `read.manifest`, `read.rules` | **implemented** |
| Read | `read.list`, `read.outline`†, `read.search`† | **implemented** (C1: navigator counts, group pages, identifier search) |
| Read | `read.object`, `read.children`, `read.rawXml`, `read.math`, `read.references` | typed `notImplemented` (C1B/C3/C6) |
| Validate | `validate` → `{ revision, issues: Issue[] }`, each issue with an element **handle** | **implemented** |
| Edit | `edit.setAttribute`, `edit.clearAttribute`, `edit.create`, `edit.remove`, `edit.duplicate`, `edit.move`, `edit.setMath`, `edit.setNotes`, `edit.renameSid`, `edit.enablePackage` | typed `notImplemented` (C4/C5/C6/C8) |
| History | `history.undo`, `history.redo` | typed `notImplemented` (C4) |
| History | `history.state` | implemented, honest zeros (snapshot history lands with C4) |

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
  route: HashRoute,                  // the URL-hash route (SPEC §7.2, decision D8)
  theme: 'system' | 'light' | 'dark',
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

## 5. Build and gates

- `scripts/build-wasm.sh` → `web/src/wasm-pkg` (gitignored build artifact; `--target web`, release
  profile `opt-level="z"`, `lto=true`, `codegen-units=1` from `wasm/Cargo.toml`, SPEC §4.2).
- `scripts/verify.sh` runs the SPEC §11.2 gates in order and prints each with its exit code;
  gates it cannot run (missing cargo/wasm32/wasm-pack/npm/node_modules/Chromium) are reported as
  skipped with the reason. The TTI/fixture-timing budgets are marked as C9's, not wired.
- The smoke e2e (C0 acceptance): the app loads from `vite preview`, the cholesterol example opens
  through the gallery, `level/version/model id` and the 300-issue count arrive over the protocol,
  and a main-world hook on `WebAssembly.instantiate/compile/instantiateStreaming` records **zero**
  instantiations on the main thread.