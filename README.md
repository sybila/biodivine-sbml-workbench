# SBML Workbench

A web application that opens, inspects, validates, edits and saves SBML models entirely in the
browser. It runs [`biodivine-lib-sbml`](https://github.com/sybila/biodivine-lib-sbml) compiled to
WebAssembly, and it exists to show what the library can do: its typed object model of SBML and
its Level 3 packages, and a validator that points at the offending element. Nothing is uploaded;
the model never leaves your machine.

Each release is deployed to `https://biodivine.fi.muni.cz/workbench/<version>/`, and
<https://biodivine.fi.muni.cz/workbench/latest/> serves the newest one.

## What it does

- **Open** a model from a file, by drag and drop, as pasted XML, from the bundled examples, from a
  URL, or from BioModels by identifier (up to 20 MB). Malformed XML gets an error dialog with the
  parser's message, and Level 1 documents open read-only.
- **Browse** an overview with the declared packages and what the validator covers; component tables
  with reaction equations and formulas in infix form; and an inspector with typed attributes,
  typeset MathML, sanitized notes, RDF annotations with identifiers.org links, SBO labels, the
  places that refer to the object, its validation issues and its raw XML.
- **Validate** as you edit. The issues panel groups and filters by severity, rule and package,
  jumps to the element (F8 for the next issue), marks lines in the raw XML and exports CSV or JSON.
  The workbench never calls a model "valid": it says that the checks this library implements found
  no issues.
- **Edit** attributes, create, delete, duplicate and reorder objects, edit reaction sides and
  stoichiometry, write formulas in infix with live diagnostics and autocomplete, edit notes and
  annotations, rename an identifier together with every reference to it, and enable a package.
  Every change is one undoable step.
- **Save** with the original file name, and export the validation report, the tables, the network
  graph (SVG or PNG) and a self-contained HTML report of the model.
- **Explore packages**: a reaction network graph (from the model's layout or computed, with the
  positions saveable back into the layout package), a drawing of the stored layout, and dedicated
  views for qual, fbc, comp, groups, layout and multi. Packages the library does not type yet (render,
  spatial, ...) are shown as raw XML.
- **More**: an "About this library" page, generated Rust and JavaScript snippets for the selected
  object, a guided repair of a broken example model, autosave with a restore prompt, recent files,
  settings (theme, labels, validation, currency metabolites), comparison of two documents, and share
  links that carry a small model in the URL fragment.

[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) explains how the application is built.

## Building and running

You need Rust with the `wasm32-unknown-unknown` target, [`wasm-pack`](https://github.com/rustwasm/wasm-pack)
and Node.js 24 with npm.

```sh
scripts/build-wasm.sh              # builds the wasm module into web/src/wasm-pkg
cd web
npm ci                             # installs the web dependencies
npm run dev                        # the development server
npm run build && npm run preview   # or the production build, served locally
```

The development server's hot reload needs a more permissive content security policy than the
production build; `web/index.html` explains what to change while developing.

The site works under any base path: `VITE_BASE=/some/path/ npm run build`.

## Checks

```sh
cd web && npx playwright install chromium   # once, for the browser tests
scripts/verify.sh                           # every check, in order
```

`scripts/verify.sh` runs the Rust lints of the wasm crate, the wasm build, ESLint, the TypeScript
type check and Prettier, a check of the UI wording, the unit tests, the production build with its
size budgets, the timing budgets and the Playwright end-to-end and accessibility tests. It reports a
check it cannot run (for example without Chromium) as skipped. The unit tests read the library's
test fixtures from the checkout cargo makes of the pinned release, so they need cargo on the path.

The same checks run on GitHub Actions for every push and pull request
([`build.yml`](.github/workflows/build.yml)). There the timing budgets are informational, because a
shared runner's speed varies.

## The library dependency

`wasm/Cargo.toml` takes both `biodivine-lib-sbml` and its binding layer
`biodivine-lib-sbml-wasm-sys` from a release tag of the library repository. The binding layer is
never published on crates.io, and the library has to come from the same source to be one crate.
`wasm/Cargo.lock` pins the exact commit.

To work on the library and the workbench together, point both dependencies at a local checkout
for the duration of the change:

```toml
biodivine-lib-sbml-wasm-sys = { path = "../../biodivine-lib-sbml/biodivine-lib-sbml-wasm-sys", features = ["panic-hook"] }
biodivine-lib-sbml = { path = "../../biodivine-lib-sbml" }
```

Once the library change is released, switch back to the new tag and run `cargo update` in `wasm/`.

## Releasing

Set the version in `web/package.json` and push a matching tag, `vX.Y.Z`. The
[release workflow](.github/workflows/release.yml) runs every check, builds the site for
`/workbench/vX.Y.Z/`, copies it to the documentation server next to the Biodivine book, and points
`/workbench/latest/` at the newest version. It also drafts a GitHub release for the tag, with notes
generated from the code diff of the version ([`.releasenotes.yml`](.releasenotes.yml)); review the
draft and publish it by hand.

## Repository layout

```text
wasm/                 the wasm crate: the library's binding layer and the edit helpers
web/
  src/worker/         the Web Worker that owns the open document
  src/protocol/       the messages between the UI and the worker
  src/state/          the UI state
  src/views/          top-level views
  src/components/     dialogs, panels and form fields
  src/lib/            helpers without a UI: tables, exports, persistence, share links, ...
  src/math/           formula rendering and the formula editor
  public/examples/    the bundled example models and their provenance
  tests/              unit tests (Vitest)
  e2e/                end-to-end and accessibility tests (Playwright)
scripts/              the wasm build, the budget checks and verify.sh
docs/                 ARCHITECTURE.md
```

## The developer console handle

`window.sbmlWorkbench` is a read-only handle for experimenting from the browser's developer tools.
Every method returns a promise of the worker's answer for the open document; it never exposes a
wasm object, and requests that would change the document are refused.

| Method | Answers |
| --- | --- |
| `serialize()` | the document as text |
| `historyState()` | `{ revision, canUndo, canRedo, depth }` |
| `summary()` | the level, version, model identity and packages |
| `outline()` | the navigator outline |
| `list(kind, options?)` | one page of a component table (`kind` is `listOfSpecies`, ...) |
| `object(address)` | one object's typed attributes (`{ handle }`, `{ path }` or `{ sid }`) |
| `children(handle)` | the child elements of an object |
| `rawXml(address)` | the XML of one object |
| `math(address, field)` | one formula as a `MathNode` tree |
| `references(sid, scope?)` | every place that refers to `sid` (`scope`: the path of an object in a comp model definition) |
| `search(query, limit?)` | the identifier search |
| `issues()` | the validation issues |
| `rules()` | the rule table |
| `manifest()` | every typed class with its attributes, children and lists |
| `layout()` | the stored layout |
| `libraryInfo()` | the library version compiled into the app |
| `request(type, args?)` | any allowed read request, such as `read.qual` |

```js
const { summary } = await window.sbmlWorkbench.summary();
console.log(summary.level, summary.version, summary.modelName);

const { issues } = await window.sbmlWorkbench.issues();
console.table(issues.map((i) => ({ rule: i.rule, severity: i.severity, path: i.element.path })));

await window.sbmlWorkbench.references('glucose');
```

`window.sbmlWorkbench.readOnlyRequestTypes` lists the allowed requests.

## License

MIT (`LICENSE`).
