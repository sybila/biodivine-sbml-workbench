# Architecture

The workbench is a static web application: the browser downloads HTML, JavaScript and one
WebAssembly module, and everything else happens on the user's machine. This page explains how the
parts fit together and why they are shaped the way they are. [`README.md`](../README.md) covers
what the application does and how to build, test and release it.

## The three layers

```text
 main thread                              Web Worker
┌──────────────────────────────┐        ┌──────────────────────────────────────┐
│ React UI (views, components) │        │ sbmlWorker.ts   request dispatch     │
│ Zustand store (state/)       │ ─────▶ │ DocumentSession the open document,   │
│ WorkerSupervisor (lib/)      │  JSON  │                 handles, history     │
│ pure helpers (lib/, math/)   │ ◀───── │ wasm module     biodivine-lib-sbml   │
└──────────────────────────────┘        └──────────────────────────────────────┘
```

* **The wasm module** (`wasm/`) is a small `cdylib` crate. It re-exports the
  `biodivine-lib-sbml-wasm-sys` binding layer of the library (one JavaScript class per typed SBML
  class, plus the manifest, the rule table and the reference scans) and adds the workbench's own
  edit helpers (`wasm/src/edit.rs`, see [Editing](#editing)). `build.rs` records the library version
  from `Cargo.lock`, which the About page shows.
* **The worker** (`web/src/worker/`) owns the only live document. `DocumentSession` in
  `document.ts` opens, reads, edits and validates it through the wasm module; `sbmlWorker.ts`
  receives requests, validates them and answers.
* **The main thread** (`web/src/` outside `worker/`) never loads the wasm module. It renders what
  the worker answers and sends requests for everything else. A long validation therefore never
  freezes the page, and a crash in the library costs the worker, not the tab.

## The worker protocol

Every message between the two threads is described by a [zod](https://zod.dev) schema in
`web/src/protocol/messages.ts`, and both sides parse what they receive against it, so no worker
answer is used before it is checked. Requests are grouped by family:

* `session.*` opens, creates, serializes and closes the document.
* `read.*` reads: the summary, the navigator outline, a page of one component table, one object's
  typed attributes, a formula as a `MathNode` tree, references to an identifier, the identifier
  search, the package-specific views (`read.qual`, `read.fbc`, ...), the manifest and the rule
  table.
* `validate` runs the validator and returns the issues of the current revision.
* `edit.*` changes the document; `history.*` undoes, redoes and reports the history state.
* `diff.compare` compares the open document with another one, without changing it.

Objects are addressed by a **handle** (an id the worker hands out for an element it has shown), by
a **structural path** (`/sbml/model/listOfSpecies/species[3]`, `lib/structuralPath.ts`) or by an
**identifier**. Handles are fast, and paths survive a re-parse, which is what history and a reload
need, so a stale handle falls back to the path.

Every answer carries the document's **revision**, so the UI can drop a late answer to a request
that a newer edit has made obsolete.

## Editing

An edit is one **transaction**: the worker hands the current document text and one JSON request to
`editApply` in `wasm/src/edit.rs`, which applies it on the typed library API and returns the new
text. The worker parses that text as the next revision and pushes it onto the snapshot history
(`worker/history.ts`, bounded at 100 entries or 64 MB). If any step fails, nothing changes.

The text-to-text shape is deliberate:

* the history stores snapshots, so undo and redo are a re-parse, and an edit cannot leave the live
  document half changed;
* one request can create a whole subtree (a reaction with its reactants, products and kinetic law),
  which plain binding calls cannot express in one step;
* the helpers stay in Rust, on the same typed API the library documents, rather than in
  hand-written DOM manipulation in TypeScript.

The cost is a serialization and a parse per edit, which stays well inside the timing budgets for
the models the workbench targets. A helper that proves generally useful is a candidate for the
binding layer itself.

Renames go through the library's own scan (`referencesTo`, `renameSid`). Each `comp` model
definition is its own identifier namespace, so the reference read and the rename take the path of
the object concerned, and the worker scans the model definition that contains it
(`referencesToIn`, `renameSidIn`) or else the main model.

## Validation

Validation runs in the worker and is debounced after edits. The issues panel groups and filters
them by severity, rule and package (the rule table carries each rule's package), and routes each
issue to the element it points at. The library reports elements, not source positions, so the
raw-XML gutter markers locate issues in the library's own serialization of the document
(`lib/issueLines.ts`).

The UI never calls a model "valid": the validator checks a documented subset of the SBML rules,
and the copy says "no issues found by the checks this library implements".
`scripts/check-honest-copy.mjs` enforces this wording in CI.

## Failure handling

`lib/supervisor.ts` runs the worker. A request that exceeds its timeout (20 s by default) or a
worker that traps is restarted from the last good snapshot, and the incident is shown to the user.
The binding layer turns library errors into structured JavaScript errors (`lib/sbmlError.ts` reads
them), and `worker/errors.ts` maps them onto the protocol's error kinds.

## Untrusted content

A model, a URL and a share link come from somebody else, so the workbench limits what they can do:

* **Markup.** Notes are sanitized with DOMPurify before they are inserted (`lib/sanitize.ts`); every
  other model string reaches the page as text. The formula renderer, the layout drawing and the
  network graph build DOM nodes, never HTML strings.
* **Links.** Annotation resources are linked only when they are `http` or `https` URLs, and every
  link opens in a new tab without opener or referrer.
* **Size.** Files, downloads and decompressed share links stop at 20 MB as they are read
  (`lib/cappedRead.ts`).
* **Policy.** `web/index.html` sets a content security policy: scripts only from the site itself
  (plus `wasm-unsafe-eval` for the module), inline styles for CodeMirror, and network requests to
  `http`/`https` only for the explicit "Open URL" and "Open from BioModels" actions. The exported
  HTML report carries a policy that allows no script and no external resource at all.
* **Privacy.** The application makes no requests other than its own assets and those two actions:
  no analytics, no CDN, no proxy.

## The user interface

* `state/store.ts` is the single Zustand store: the open document's facts, the issues, the
  history state, the settings and every action the components call.
* `views/` holds the top-level views: the overview, the component tables (`GroupView`), the
  inspector, the network graph and the layout drawing, the package views (qual, fbc, comp, groups,
  multi, and a raw view for the packages the library does not type), the document comparison and
  the About page.
* `components/` holds the dialogs, the navigator, the issues panel and the editable form fields.
* `lib/` holds pure helpers that the tests exercise without a browser: the manifest-driven table
  columns and reference pickers, the package walks, the exports, persistence (`localStore.ts`,
  autosave and recent files in `localStorage`) and share links.
* `math/` renders `MathNode` trees and hosts the CodeMirror formula editor, which parses infix text
  with the library's parser through the worker.

Most of the UI is driven by the library's **manifest**: the list of typed classes with their
attributes, children, lists and reference targets. Table columns, form fields, the create dialog
and the reference pickers are derived from it, so a library release that types more of SBML shows
up in the workbench without new UI code.

`window.sbmlWorkbench` is a read-only console handle for experimenting in the browser's developer
tools; `README.md` documents it. Its requests pass an allow-list of read requests
(`lib/consoleProxy.ts`), so it cannot edit the document.

## Tests and budgets

* `web/tests/` holds the Vitest unit tests. Many of them run the real wasm module in Node, and some
  compare the workbench with the library itself: they open every fixture of the library's
  `test-inputs/` and read its source, both located through `cargo metadata`
  (`web/scripts/libraryCheckout.ts`), so they always test against the pinned release.
* `web/e2e/` holds the Playwright suites, which run against the production build and include an
  axe-core accessibility check and an audit that the app makes no unexpected network requests.
* `scripts/check-budgets.mjs` checks that the initial JavaScript stays under 400 KB and the wasm
  module under 900 KB (gzipped). `scripts/check-perf-budgets.mjs` checks that the app becomes
  interactive within 2.5 s and opens and validates a 320 KB model within 1 s.

`scripts/verify.sh` runs all of these locally; `.github/workflows/build.yml` runs them in CI.
