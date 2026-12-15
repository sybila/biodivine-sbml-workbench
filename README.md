# SBML Workbench

A static web application that opens, inspects, validates, edits and saves SBML models entirely in
the browser, powered by [`biodivine-lib-sbml`](../biodivine-lib-sbml) compiled to WebAssembly. It
exists to showcase the library — its typed object model, its Level 3 packages, its validator that
points at the offending element — and to exercise the library's API before it stabilises.

The authoritative specification is [`docs/SPEC.md`](docs/SPEC.md). The state of the build is in
[`docs/PROGRESS.md`](docs/PROGRESS.md); the as-built architecture is in
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md); decisions taken during implementation are in
[`docs/DECISIONS.md`](docs/DECISIONS.md); library API friction is logged in
[`docs/API-FINDINGS.md`](docs/API-FINDINGS.md).

## How to run it

Prerequisites: Rust with the `wasm32-unknown-unknown` target, `wasm-pack` (this machine keeps it at
`/opt/cargo/bin/wasm-pack`; set `WASM_PACK=/path/to/wasm-pack` if it is not on your `PATH`), Node
with npm, and once per checkout the Chromium build for the pinned Playwright
(`cd web && npx playwright install chromium`).

```sh
# 1. build the wasm module into web/src/wasm-pkg (a gitignored build artifact)
scripts/build-wasm.sh

# 2. install the web dependencies (once)
cd web && npm ci && cd ..

# 3. develop
cd web && npm run dev            # the dev server (HMR needs a relaxed CSP; see web/index.html)

# 4. or build, preview and test the production output
cd web && npm run build && npm run preview

# 5. or run every gate of this repository
scripts/verify.sh                # prints each gate with its exit code; skips what it cannot run
```

The app is deployable as a static site under any base path: `VITE_BASE=/some/path npm run build`
(SPEC §13 Q2). Nothing is deployed from this repository, and the app makes no network requests
beyond its own static assets.

## The library dependency

`wasm/Cargo.toml` depends on the binding layer through a **path** dependency on the sibling
checkout:

```toml
biodivine-lib-sbml-wasm-sys = { path = "../../biodivine-lib-sbml/biodivine-lib-sbml-wasm-sys", features = ["panic-hook"] }
```

Two consequences, both deliberate (SPEC §3.2, decision D7):

1. **A path dependency reads the library's working tree.** The `biodivine-lib-sbml` checkout must
   sit on its `integration/workbench` branch (which carries the merged A1+A2 binding work) for any
   workbench build to be meaningful. The workbench never modifies the library checkout in return.
2. **The library workspace's `[patch.crates-io]` for `biodivine-lib-xml-dom` does not apply to a
   downstream workspace.** The workbench resolves `biodivine-lib-xml-dom` **0.2.0 from crates.io**,
   which is the same release the library patches to. If the sys crate ever needs xml-dom types
   directly, it must depend on the same version the library does.

### Switching to a git-pinned dependency

Once the bindings merge upstream, replace the path dependency with a git dependency pinned to the
merge tag, and drop the sibling-checkout assumption:

```toml
biodivine-lib-sbml-wasm-sys = { git = "https://github.com/sybila/biodivine-lib-sbml", tag = "vX.Y.Z", features = ["panic-hook"] }
```

The crate is `publish = false` on both sides, so it will not appear on crates.io; the git pin is
the versioning mechanism until that changes. `Cargo.lock` should be committed at the switch so the
pin is reproducible.

## Repository layout

```text
wasm/                   the app's cdylib crate (links biodivine-lib-sbml-wasm-sys)
web/                    the TypeScript application (Vite + React 19 + Zustand)
  src/worker/           runs inside the Web Worker: owns the document, talks to wasm
  src/protocol/         typed message definitions shared by worker and UI (zod-validated)
  src/state/            the UI state store (Zustand)
  src/components/       UI components
  src/views/            top-level views
  src/math/             MathNode rendering (task C3)
  src/lib/              utilities: the worker supervisor, structural paths, errors, examples
  src/wasm-pkg/         the generated wasm package (build artifact, gitignored)
  public/examples/      bundled example models with provenance (see its README.md)
  tests/                Vitest unit tests
  e2e/                  Playwright end-to-end tests
scripts/
  build-wasm.sh         wasm-pack build of ../wasm into web/src/wasm-pkg
  check-budgets.mjs     the bundle-size budget gate (SPEC §10.3)
  verify.sh             every gate of this repo (SPEC §11.2)
docs/                   SPEC.md (authoritative), ARCHITECTURE.md, DECISIONS.md,
                        API-FINDINGS.md, PROGRESS.md
```

## The developer console handle

`window.sbmlWorkbench` is a documented, **read-only** async proxy for experimenting from the
browser devtools (SPEC §8 F-SHOWCASE P2; decision D68). It never holds a wasm object: every
answer is the worker's zod-validated JSON for the currently open document.

**The read-only guarantee is enforced, not merely omitted.** Every request the handle makes goes
through an allowlist of read-family protocol types (`CONSOLE_READ_ONLY_ALLOWLIST` in
`web/src/lib/consoleProxy.ts`): the whole `read.*` family plus `session.serialize`, `validate`
and `history.state`. Anything else — including an `edit.*` type you construct yourself and push
through `request(type, args)` — is refused with a `window.sbmlWorkbench is read-only` error
before anything reaches the worker. The allowlist is introspectable:
`window.sbmlWorkbench.readOnlyRequestTypes`.

### Methods

| Method | Protocol request | Answers |
| --- | --- | --- |
| `serialize()` | `session.serialize` | the document's serialisation as a string (the D26 oracle) |
| `historyState()` | `history.state` | `{ revision, canUndo, canRedo, depth }` |
| `summary()` | `read.summary` | `{ revision, summary }` — level, version, model identity, packages |
| `outline()` | `read.outline` | the navigator outline: groups with counts, declarations, notes, RDF, annotation texts |
| `list(kind, options?)` | `read.list` | one page of one component group (`kind` = `listOfSpecies`, …) |
| `object(address)` | `read.object` | the typed form data of one object (`{ handle }`, `{ path }` or `{ sid }`) |
| `children(handle)` | `read.children` | the child elements of the object behind `handle` |
| `rawXml(address)` | `read.rawXml` | the stored XML of one object's subtree |
| `math(address, field)` | `read.math` | one formula field as the `MathNode` tree JSON |
| `references(sid)` | `read.references` | every site that refers to `sid` |
| `search(query, limit?)` | `read.search` | the identifier search matches |
| `issues()` | `validate` | `{ revision, issues }` — the validation run |
| `rules()` | `read.rules` | the complete rule table |
| `manifest()` | `read.manifest` | every typed class with its attributes, children and lists |
| `layout()` | `read.layout` | the stored layout of the document |
| `libraryInfo()` | `read.libraryInfo` | the compiled-in library version |
| `request(type, args?)` | any allowlisted type | the low-level gated passthrough (the package walks `read.qual` … `read.multi` are reachable this way) |

### Examples (devtools)

```js
// The document at a glance:
const { summary } = await window.sbmlWorkbench.summary();
console.log(summary.level, summary.version, summary.modelName);

// The first page of species:
await window.sbmlWorkbench.list('listOfSpecies', { offset: 0, limit: 20 });

// What the validator found:
const { issues } = await window.sbmlWorkbench.issues();
console.table(issues.map((i) => ({ rule: i.rule, severity: i.severity, path: i.element.path })));

// Who refers to `glucose`, and the object's typed form:
await window.sbmlWorkbench.references('glucose');
await window.sbmlWorkbench.object({ sid: 'glucose' });

// The guarantee, live — this REFUSES and changes nothing:
await window.sbmlWorkbench.request('edit.setAttribute', { /* … */ });
// Error: window.sbmlWorkbench is read-only: the request type "edit.setAttribute" is not on the
// read-only allowlist. …
```

Edits go through the app's UI — that is the point of the handle. The network view's own
`window.sbmlNetworkGraph` (node screen positions, `panToNode`, selection — decision D35) is a
separate, view-scoped handle; note that the fcose layout is seeded but not pixel-stable across
runs, so its coordinates carry no contract.

## License

MIT, like the library (`LICENSE`).