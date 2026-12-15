# SBML Workbench: specification for a browser-based SBML viewer and editor

Status: specification v2, 2026-12-14. Audience: the agent orchestrator that implements it, and the
agents it delegates to. The person who commissioned this is the library's maintainer.

> **First step for the orchestrator.** This file was written into the root of the
> `biodivine-lib-sbml` checkout only so that it could be handed over. It does not belong to that
> repository: an untracked file at the crate root is picked up by `cargo package` and can upset
> the packaging gate. When you create the workbench repository (section 3.2), move this file there as
> `docs/SPEC.md`, commit it as the first commit, and delete the copy in `biodivine-lib-sbml`. From
> then on, `docs/SPEC.md` in the workbench repository is the authoritative copy. Record any changes
> you make to it in its changelog (section 14).

---

## 0. How to read this document

- Sections 1–2 say **what** is built and why. Section 3 says **where** it lives. Section 4 covers the
  **architecture**. Sections 5–7 specify the **three bodies of work**: the WASM bindings, the
  library additions and the web application. Section 8 is the **feature list with acceptance
  criteria**. Section 9 says how to **divide and order the work**. Sections 10–12 cover **best
  practices, quality gates and the definition of done**. Section 13 records the **decisions the
  human has taken**.
- Wording: **MUST** is a requirement. **SHOULD** is the default, and you may deviate from it only
  with a written reason in the PR description. **MAY** is optional or a stretch goal.
- Where this spec makes a technology choice, it does so to stop agents from debating it. Do not
  revisit the choice unless it is blocked, and if it is, record the reason in the spec changelog.

## 1. Purpose

The product is a static web application, the **SBML Workbench**. It opens, inspects, validates,
edits and saves SBML models entirely in the browser. It is powered by `biodivine-lib-sbml` compiled
to WebAssembly.

Its main purpose is to **showcase the library**: the typed object model, the Level 3 packages, the
validator that points at the offending element, and the "read a broken document, repair it in place"
design. It does not need to be unique or to replace existing tools such as SBML4Humans, Newt,
PathwayDesigner or MINERVA. It needs to be solid, pleasant, honest about what the library checks,
and a credible demonstration that the library's API is complete enough for a real application.

A secondary purpose is to **exercise the API before it stabilises**. Any friction the app hits in
the library API (missing accessors, panics, awkward shapes) is a finding. Record it (section 10.4)
and, where it is in scope, fix it in the library rather than working around it silently in the app.

### 1.1 Goals

1. Everything runs on the client. A model never leaves the user's machine unless the user
   explicitly shares it. No backend.
2. Read every SBML document the library reads, including documents that violate the specification,
   without crashing.
3. Validate in the browser and connect every issue to the element it concerns.
4. Edit the model through typed forms, not raw XML, and save a document the library re-reads
   unchanged.
5. Show the Level 3 packages the library types, each with at least a generic view, and a dedicated
   view for the showcase packages (qual, fbc, comp, layout, groups).
6. Be honest about coverage: what the validator checks, what it skips, and which packages are not
   modelled.

### 1.2 Non-goals

- Simulation, steady-state analysis or any numeric solving.
- Conversion between SBML levels and versions.
- `consistency` and `modeling` rules (units consistency and so on). The library does not implement
  them, and the app MUST NOT pretend otherwise.
- Rendering-package styling and Spatial Processes. These are untyped in the library. Show their
  content only as raw XML.
- A full diagram editor in the style of CellDesigner, Newt or PathwayDesigner. The network view is
  read-only apart from moving nodes and persisting the positions (section 8, F-NET).
- Multi-user collaboration and accounts.

## 2. What already exists (verified 2026-12-14)

These facts were checked against the current `biodivine-lib-sbml` checkout. Re-verify any of them
before relying on it for a design decision.

- `cargo build --release --target wasm32-unknown-unknown --lib` succeeds with no changes. No runtime
  dependency needs threads, the filesystem or the clock. `std::fs` appears only in
  `Sbml::read_path` and `Sbml::write_path` and in tests. `cancel-this` is used with
  `default-features = false`, so it spawns no threads.
- A throwaway `wasm-bindgen` crate exposed `Sbml::read_str`, `validate` and `to_xml_string`, was
  built with `wasm-pack --release --target nodejs` (`opt-level = "z"`, LTO, `wasm-opt`) and ran in
  Node 26 on `test-inputs/`. Results: about 1.6 MB of `.wasm`, about 540 KB gzipped. A 320 KB model
  went through read, validate and write in about 93 ms (300 issues), a 77 KB model in about 40 ms
  and a 42 KB model with layout and render in about 29 ms. No panics.
- Round-trip writing preserves the content of notes, annotations, MathML and attribute values.
  Formatting *inside* tags is normalised: attribute order changes and attributes that were split
  across lines are joined. The app MUST tell the user this when saving (section 8, F-SAVE).
- Library API surface the app relies on:
  - `Sbml::read_str`, `Sbml::default()` (a blank L3V2 document), `to_xml_string`, `validate`,
    `validate_with`, `model()`, `level()`, `version()`, `model_definitions()`.
  - Typed objects per package with `new(document, ...)` constructors. For example:
    `Species::new(doc, &id, &compartment)`, `Reaction::new(doc, &id, reversible)`.
  - `XmlList<T>`: `get`, `get_checked`, `insert`, `remove`, `push`, `pop`, `len`, `iter`.
  - Properties: `get`, which **panics** on a malformed value, and `get_checked`, which returns a
    `Result`, together with `set` and `clear`.
  - `SbmlIssue`: `rule()`, `kind()`, `severity()`, `message()`, `is_not_validated()`, `element()`.
  - The rule table (`src/validation/rules.rs`): `RuleDescriptor { id, kind, severity, summary… }`.
    It holds a one-line summary of every rule, which the app uses to explain issues.
  - `math::MathNode`: a typed tree over content MathML, with `children()`, `parent()`, operator,
    constant and symbol kinds, and constructors. Its `Display` is **XML**, not infix.
  - The XML layer: `xml_element()` on every wrapper. The underlying `biodivine_lib_xml_dom::Element`
    has `id()`, `attributes()`, `child_elements()`, `parent_element()`, `deep_clone()`,
    `index_in_parent()` and the namespace helpers.
  - `XmlElement::ensure_namespace`, which declares a package namespace on a subtree.
- `biodivine-lib-sbml-py-sys` is the existing thin binding layer for Python. It is the **template**
  for the WASM layer:
  - `scripts/public_surface.py` builds an inventory of the public API from rustdoc JSON and
    classifies every item. It writes `BINDINGS.md`.
  - `scripts/gen_wrappers.py` generates one wrapper class per type into `src/generated/` from that
    inventory, with shared members in the hand-written `src/class_macro.rs`.
  - `src/generated/manifest.rs` lists each class's attributes, children, lists and methods.
  - Its rules are: views are flattened into getters and setters; `_checked` semantics are exposed
    under the plain name, so no panic crosses the boundary; enumerations are exposed as the strings
    the document spells; lists become an `SbmlList` class.
- Known gaps (each is addressed in section 6):
  - No infix text form of formulas, in either direction.
  - No way to list the users of an identifier or to rename an identifier everywhere.
  - No source line or column numbers on elements. This would need a change to
    `biodivine-lib-xml-dom`, a different repository, and is out of scope (section 6.4).
  - Rendering is untyped.
  - Rules of kind `consistency` and `modeling` are not checked.

## 3. Repositories and layout

### 3.1 `biodivine-lib-sbml` (existing checkout, which you have access to)

This repository gets:

1. A new workspace member crate, **`biodivine-lib-sbml-wasm-sys`** (`publish = false`). It is a
   *library* of `#[wasm_bindgen]` types, not a `cdylib`. The workbench links it into its own
   `cdylib`, which is how `biodivine-sys` links `py-sys` on the Python side. This keeps all
   `wasm-bindgen` code out of the library itself, matching the "no PyO3 in the library" rule.
2. **Library additions** (section 6): an infix formula module, an identifier-reference module and a
   few small helpers, each with documentation and tests as `AGENTS.md` requires.
3. New gates in `scripts/verify.sh` and the `Makefile` for the new crate (section 5.7).

Layout of the new crate:

```text
biodivine-lib-sbml-wasm-sys/
  Cargo.toml              # publish = false; deps: biodivine-lib-sbml (path ".."), wasm-bindgen,
                          # js-sys, serde, serde-wasm-bindgen (or hand-written JS objects)
  README.md               # what the layer is, how a consumer links it, the flattening rules
  BINDINGS.md             # generated contract, as in py-sys (rules + exceptions; per-item table on demand)
  scripts/
    gen_wasm_wrappers.py  # generator; imports ../../biodivine-lib-sbml-py-sys/scripts/public_surface.py
  src/
    lib.rs                # crate docs (the layer's rules), module index only
    class_macro.rs        # shared members of every wrapper class (hand-written)
    document.rs           # SbmlDocument: read, write, validate, model(), level, version, packages
    element.rs            # XmlElement wrapper: generic, untyped access (section 5.4)
    list.rs               # SbmlList
    math.rs               # MathNode wrapper + infix bridge
    validation.rs         # SbmlIssue, RuleInfo, rule table access
    references.rs         # bridge to the identifier-reference module (section 6.2)
    manifest.rs           # sbmlManifest(): schema of classes, attribute types, ref targets
    dispatch.rs           # wrap(element) -> the right typed class (generated table)
    generated/            # generated wrapper classes, one file per library module
  tests/                  # wasm-bindgen-test, run with `wasm-pack test --node`
```

**Do not modify `biodivine-lib-sbml-py-sys` behaviour.** You MAY refactor `public_surface.py` so
that both generators share it, provided the Python gates (`make bindings`) still pass byte for byte.

### 3.2 `biodivine-sbml-workbench` (new repository, which you create)

Create it as a **sibling directory** of the `biodivine-lib-sbml` checkout:
`../biodivine-sbml-workbench` relative to the library root. Run `git init` with `main` as the
initial branch. **Do not create a remote and do not push anything** without explicit human
approval (section 10.1). The name is decided (section 13).

```text
biodivine-sbml-workbench/
  README.md               # what it is, how to run, how it uses biodivine-lib-sbml
  AGENTS.md               # working rules for agents in this repo (derive from section 10)
  LICENSE                 # MIT, same as the library
  docs/
    SPEC.md               # this document (authoritative copy)
    ARCHITECTURE.md       # as built: worker protocol, state model, module map
    API-FINDINGS.md       # library API friction log (section 10.4)
    DECISIONS.md          # short ADR-style log of decisions made during implementation
  wasm/                   # the app's cdylib crate
    Cargo.toml            # crate-type = ["cdylib"]; depends on biodivine-lib-sbml-wasm-sys
    src/lib.rs            # re-exports the sys layer + app-specific bulk helpers (section 4.4)
  web/                    # the TypeScript application
    package.json
    vite.config.ts
    src/
      worker/             # runs inside the Web Worker: owns the document, talks to wasm
      protocol/           # typed message definitions shared by worker and UI
      state/              # UI state store (selection, panels, undo pointer, settings)
      components/         # UI components
      views/              # top-level views (overview, tables, detail, issues, network, packages)
      math/               # MathNode -> presentation MathML rendering; formula editor glue
      lib/                # small utilities (sanitising, identifiers.org links, download)
    public/examples/      # bundled example models with provenance (section 10.3)
    tests/                # Vitest unit tests
    e2e/                  # Playwright end-to-end tests
  scripts/
    build-wasm.sh         # wasm-pack build of ../wasm into web/src/wasm-pkg
    verify.sh             # every gate of this repo (section 11.2)
  .github/workflows/      # CI definition MAY be written, but nothing is pushed (section 10.1)
```

**Dependency on the library during development.** `wasm/Cargo.toml` depends on
`biodivine-lib-sbml-wasm-sys` through a **path** dependency on the sibling checkout:
`path = "../../biodivine-lib-sbml/biodivine-lib-sbml-wasm-sys"`. Document in `README.md` how to
switch to a `git` dependency pinned to a tag once the bindings are merged upstream. Note that the
library workspace's `[patch.crates-io]` for `biodivine-lib-xml-dom` does **not** apply to a
downstream workspace. The workbench resolves `biodivine-lib-xml-dom` 0.2.0 from crates.io, which is
the same release. If the sys crate needs xml-dom types directly, it MUST depend on the same version
the library does.

## 4. Architecture

### 4.1 Overview

```text
┌──────────────────────── Browser tab ────────────────────────┐
│  Main thread (UI)                         Web Worker         │
│  ┌──────────────────────────┐   messages  ┌────────────────┐ │
│  │ React UI + state store   │ ◀─────────▶ │ worker/*.ts    │ │
│  │ (no wasm here)           │  (typed     │  owns document │ │
│  │ Cytoscape, CodeMirror,   │  protocol)  │  undo stack    │ │
│  │ MathML rendering         │             │  wasm module   │ │
│  └──────────────────────────┘             └────────────────┘ │
│            IndexedDB (autosave, recent files, settings)      │
└──────────────────────────────────────────────────────────────┘
```

- **All library calls run in one dedicated Web Worker**, which owns the only live document. The UI
  thread never loads the wasm module. This keeps the UI responsive during parsing and validation,
  and lets the app recover from a wasm trap (section 4.5).
- The worker exposes a **typed request/response protocol** (section 4.3). Use Comlink or a small
  hand-written RPC with a discriminated union. Either way, the message types live in
  `web/src/protocol/` and are shared by both sides.

### 4.2 Technology choices (decided)

| Concern | Choice | Notes |
| --- | --- | --- |
| Build of the Rust crate | `wasm-pack build --target web --release`; `opt-level="z"`, `lto=true`, `codegen-units=1` | ESM output loaded inside the worker |
| Front-end build | Vite + TypeScript (`strict: true`) | static output, deployable to GitHub Pages |
| UI framework | React 19 + a light state store (Zustand) | choose widely known tools so agents produce consistent code |
| Component styling | CSS modules or Tailwind, plus an accessible headless kit (Radix UI) | dark mode required |
| Tables | TanStack Table (virtualised) | models with thousands of species must scroll smoothly |
| Graphs | Cytoscape.js with the `fcose` layout (ELK optional) | network and regulatory graphs |
| Code / text editors | CodeMirror 6 | raw XML view (read-only), formula editor with diagnostics |
| Math display | Presentation MathML generated from `MathNode` in TS; browsers render it natively | no MathJax unless a browser gap forces it |
| XHTML notes | rendered after sanitising with DOMPurify | never inject unsanitised notes |
| Unit tests | Vitest | protocol, renderers, utilities |
| E2E tests | Playwright (Chromium + Firefox; WebKit should pass too) | drives the built app over the example models |
| Rust tests for bindings | `wasm-bindgen-test`, run with `wasm-pack test --node` | in the library repo |
| Lint / format | ESLint (typescript-eslint), Prettier; `cargo fmt`, `cargo clippy -D warnings` | |

### 4.3 Worker protocol (shape, not exhaustive)

Every request carries `requestId`, and every response carries `requestId` and either `ok` or
`error: { kind, message }`. Document-changing requests also return the new `revision` number.

- Session: `open(text, fileName)`, `newDocument()`, `serialize()`, `close()`.
- Read: `summary()`, `list(kind, {offset, limit, sort, filter})`, `object(handle)`,
  `children(handle)`, `rawXml(handle)`, `math(handle, field)`, `references(sid)`, `manifest()`,
  `rules()`.
- Validate: `validate()` returns `Issue[]`, each with a handle to its element.
- Edit: `setAttribute(handle, name, value)`, `clearAttribute(handle, name)`,
  `create(parentHandle, listName, kind, initial)`, `remove(handle)`, `duplicate(handle)`,
  `move(handle, newIndex)`, `setMath(handle, field, infixText)`, `setNotes(handle, xhtml)`,
  `renameSid(old, new)`, `enablePackage(pkg)`.
- History: `undo()`, `redo()`, `historyState()`.

The UI sends **intent** ("set this attribute"), never XML, except for the explicit raw-XML import
of an annotation.

### 4.4 Object handles and data transfer

- **Handle** = `{ revision, nodeId, path }`.
  - `nodeId` is `biodivine_lib_xml_dom::Element::id()` rendered as a string. It is fast to look up
    while the document is live.
  - `path` is a structural address from the root, for example
    `model/listOfSpecies/species[12]`, using the element's `index_in_parent`. It survives undo and
    redo, which re-parse the document and change node ids.
  - The worker resolves a handle by `nodeId` when `revision` matches the current one, and otherwise
    by `path`, falling back to the `id` or `metaid` recorded in the handle if the path no longer
    resolves.
- **Bulk reads.** Building a table of 5 000 species from per-attribute binding calls in TS is
  acceptable, since each call costs microseconds, but each table page MUST be fetched in one worker
  request. The worker returns plain JSON rows; it never ships wasm objects to the UI. If profiling
  shows the per-call cost matters, add bulk helpers to `wasm/src/lib.rs` in the workbench, written in
  Rust on top of the typed library API, and list them in `docs/ARCHITECTURE.md`. Prefer the thin
  bindings first: proving that they are sufficient is part of the showcase.

### 4.5 Failure model

- A panic inside wasm on `wasm32-unknown-unknown` traps, and the module instance is then unusable.
  The bindings MUST make panics practically impossible (section 5.2). The app MUST still survive one:
  1. Install `console_error_panic_hook` in the sys crate's init, behind a feature flag.
  2. A **worker supervisor** in the UI detects a trap, an error event or a timeout.
  3. The supervisor restarts the worker and reloads the **last good snapshot** (section 4.6).
  4. The supervisor tells the user that the last action failed and was rolled back, and records
     the incident (action, rule, stack) in a "report a problem" dialog that the user can copy.
- Cancellation: no `cancel-this` triggers in the browser. A request that runs past a timeout (by
  default 20 s for validation of a document under 5 MB) makes the supervisor terminate and respawn
  the worker from the last snapshot.

### 4.6 Undo / redo and persistence

- **Snapshot-based history.** After each successful edit transaction, the worker serialises the
  document (`to_xml_string`) and pushes the string onto a bounded history: by default 100 entries or
  64 MB, whichever comes first. Undo re-parses the previous snapshot. On the 320 KB example a
  round trip takes a few milliseconds, which is cheap enough. Do not build an operation log unless
  measurements show the snapshot approach is too slow for 5 MB models. If it is, record that in
  `DECISIONS.md` first.
- Edits that belong together, such as "create a reaction with two reactants", are **one
  transaction** and one history entry.
- **Autosave**: the current snapshot is saved to IndexedDB, debounced by 2 s. On start the app
  offers to restore unsaved work. A "Recent files" list keeps up to 10 entries (name, size, date,
  snapshot), and the user can clear it.

## 5. Workstream A: WASM bindings (`biodivine-lib-sbml-wasm-sys`)

### 5.1 Principles (mirroring py-sys)

1. **Thin mirror.** One JS class per public library type, delegating to the library without adding
   behaviour. Names are `camelCase` through `js_name` (`species.initialAmount`,
   `model.speciesList`). The exact mapping is generated, and `BINDINGS.md` states it.
2. **Flattened views.**
   - A property becomes a getter and setter pair.
   - An optional property's getter returns `undefined` when the property is absent, and setting it
     to `undefined` clears it.
   - A child becomes the child class or `undefined`, with `getOrCreate` and `clear` methods where
     the Rust view has them.
   - A list becomes `SbmlList`, with `length`, `get(i)`, `insert(i, v)`, `remove(i)`, `push(v)` and
     `items()`.
3. **No panics cross the boundary.** Expose `_checked` semantics under the plain name. A malformed
   value makes the getter throw a `SbmlValueError` (`JsError` subclass) that carries the attribute
   name and the raw text. **Also add `raw` access**: `element.attribute(name)` on the generic
   wrapper returns the unparsed string, so the UI can show and repair broken values.
4. **Enumerations as strings**, exactly as the document spells them. The manifest lists the allowed
   values.
5. **Value types.** `SId`, `MetaId` and `SboTerm` cross as strings and are validated on the way in;
   an invalid value throws, with a message that explains the syntax. Numbers cross as JS `number`.
   Booleans cross as `boolean`.
6. **Memory.** Rely on `wasm-bindgen`'s weak-ref finalisation (`--weak-refs`), and also give every
   class an explicit `free()`. The worker code SHOULD scope objects tightly: read, convert to JSON
   and drop.

### 5.2 Generator

- Write `scripts/gen_wasm_wrappers.py` on the same inventory as `gen_wrappers.py`
  (`public_surface.py`, which runs on rustdoc JSON after `cargo doc`). Do not hand-write per-type
  wrappers. Hand-write only the shared macro and the special classes: document, element, list,
  math, issue and manifest.
- `--check` fails when the generated output is stale, and `--report` lists the members the generator
  cannot express. A public item that matches no rule fails the run, as in py-sys.
- The generator also emits:
  - `dispatch.rs`: given a generic element, return the typed class for its tag and namespace, using
    each class's `ELEMENT_NAME` and `ELEMENT_NAMESPACE` (and `xsi:type` where relevant). For an
    unknown element, return the generic `XmlElement` wrapper.
  - `manifest.rs`: `sbmlManifest()` returns JSON describing every class (section 5.5).

### 5.3 Special classes

- `SbmlDocument`:
  - Static `read(text)` and `createBlank()` (L3V2).
  - `toXmlString()`, `validate()` returning `SbmlIssue[]`, `model`, `level`, `version`.
  - `packages()` returns the declared packages with namespace, version and `required` flag.
  - `root` is an `XmlElement`.
- `SbmlIssue`: `rule`, `kind` (`"spec" | "lint"`), `severity`, `message`, `notValidated`, `element`
  (an `XmlElement`) and `ruleSummary` (from the rule table).
- `RuleInfo` / `rules()`: the complete rule table (`id`, `kind`, `severity`, `summary`, `package`),
  so the app can explain any rule and show coverage.
- `MathNode`: the tree API (kind, operator name, children, ci name, cn value and type, csymbol URL),
  `toXmlString()`, and the infix bridge `toInfix()` and `MathNode.parseInfix(doc, text)`
  (section 6.1).

### 5.4 Generic `XmlElement` wrapper

The workbench needs generic, untyped access for unknown packages, broken documents and the raw view.
`biodivine-lib-xml-dom` has no WASM layer, so this crate provides a minimal one:

- `nodeId`, `localName`, `prefix`, `namespaceUri`.
- `attributes()` returns `{ name, namespaceUri, value }` entries, plus `attribute(name, ns?)`,
  `setAttribute(...)` and `removeAttribute(...)`.
- `parent`, `childElements()`, `indexInParent`, `path` (structural path, section 4.4).
- `toXmlString()` serialises the subtree. `textContent` returns the element's text.
- `typed()` dispatches to the typed class (section 5.2).

### 5.5 Manifest

`sbmlManifest()` returns, for every class:

```jsonc
{
  "class": "Species",
  "package": "core",            // or "qual", "fbc", ... — the package that contributes the class
  "element": { "name": "species", "namespaces": ["…core namespace of each level/version the library reads…"] },
  "attributes": [
    { "name": "compartment", "js": "compartment", "type": "SIdRef", "required": true,
      "package": "core", "refTargets": ["Compartment"] },
    { "name": "initialAmount", "js": "initialAmount", "type": "double", "required": false, "package": "core" },
    { "name": "speciesType", "js": "speciesType", "type": "SIdRef", "required": false, "package": "multi",
      "refTargets": ["SpeciesType"] }
    // enum: { "type": "enum", "values": ["..."] }
  ],
  "children": [ { "name": "kineticLaw", "class": "KineticLaw", "package": "core" } ],
  "lists":    [ { "name": "listOfReactants", "js": "reactants", "itemClass": "SpeciesReference", "package": "core" } ]
}
```

- `type` is derived from the Rust property type (`bool`, `f64`, `u32`/`i32`, `String`, `SId`,
  `MetaId`, `SboTerm`, enumeration).
- An attribute whose value is an `SId` but which is a **reference** (an `SIdRef`) is told apart by
  the reference table of section 6.2. That table also supplies `refTargets`.
- `package` on each member lets the UI show package attributes **only when the document declares
  that package**. The current py-sys manifest merges every package's attributes into one class; the
  WASM manifest keeps the origin.

### 5.6 Tests (in the library repo)

- `wasm-bindgen-test` suites run under Node (`wasm-pack test --node`). They cover:
  - read, validate and write of every fixture in `test-inputs/` with no panic;
  - typed getters on malformed attributes throw and do not trap (use the fixtures the library's own
    `unreadable_attributes` tests use);
  - list insert and remove;
  - dispatch for every class in the manifest;
  - infix round trip (section 6.1);
  - rename (section 6.2).
- Native `cargo test` of the crate MAY reuse the same logic where `wasm-bindgen` is not needed.

### 5.7 Gates to add in `biodivine-lib-sbml`

- `scripts/verify.sh` and the `Makefile` get:
  - `gen_wasm_wrappers.py --check`;
  - `cargo build -p biodivine-lib-sbml-wasm-sys --target wasm32-unknown-unknown`;
  - `wasm-pack test --node biodivine-lib-sbml-wasm-sys`. This gate reports itself as **skipped**
    when `wasm-pack` or the target is missing, in the same way `verify.sh` already skips gates it
    cannot run.
- `scripts/check_package_set.py` MUST still pass. The new crate is a workspace member, so add it to
  `[package] exclude` in the root `Cargo.toml` next to `biodivine-lib-sbml-py-sys`, with the same
  kind of comment.
- `AGENTS.md` gets one paragraph describing the new crate, its generated artifacts and its gates.
  The maintainer chapter of the book is outside this checkout, so list the change for it in the PR
  description under "Book follow-up".

## 6. Workstream B: library additions (`biodivine-lib-sbml`)

Every addition MUST follow `AGENTS.md`:
- documentation on every public item;
- a module tree that follows the domain;
- in-tree or integration tests in the documented shapes;
- `docs/design/specification.md`, and `decisions.md` where a design choice is made, updated in the
  same change;
- generated artifacts regenerated, not hand-edited, including the py-sys `BINDINGS.md`, which will
  see the new public items;
- `make verify` green, with skipped gates reported.

Each addition is a **separate branch and change set**.

### 6.1 B1: infix formula text (`math::infix`), high priority

- **Printer.** `MathNode` (the `<math>` root or any subtree) to text in the **libSBML Level 3
  formula syntax**, restricted to the MathML subset this crate models:
  - operators with correct precedence and associativity, and minimal parentheses;
  - functions (`exp`, `ln`, `log(base, x)`, `root`, trigonometric functions);
  - relational and logical operators, `piecewise(...)`;
  - the constants `pi`, `exponentiale`, `true`, `false`, `INF`, `NaN`;
  - csymbols `time`, `avogadro`, `delay`, `rateOf`;
  - user function calls (`f(x, y)`);
  - `cn` types, including e-notation and rationals;
  - `units` on `cn`, written as `3 mole` per the L3 syntax;
  - `lambda` for function definitions.
- **Parser.** Text to a `MathNode` tree in a given document, returning **errors with character
  spans** (start, end, message) so the editor can underline them. Unknown identifiers are *not* a
  parse error; validation reports them.
- **Unsupported constructs** (`semantics`, `annotation-xml`, distrib or arrays specific content
  where it has no textual form) print as an opaque marker, and the printer reports that the formula
  is not losslessly editable as text. The UI then offers the raw XML view instead.
- **Tests.**
  - A property test: for every `<math>` in `test-inputs/` and in the syntactic corpus when present,
    `parse(print(m))` is structurally equal to `m`, ignoring whitespace and redundant `cn` type
    attributes.
  - A table of hand-written precedence cases.
  - Error-span tests.
- **Documentation**: a module page with the grammar, and a row in `specification.md`'s mapping
  table.

### 6.2 B2: identifier references (`references` module or similar), high priority

- **A static reference table.** For each typed class and attribute whose value is an `SIdRef` (or a
  `metaid` ref such as `metaIdRef`), list the target classes allowed by the specification, for
  example `Species.compartment → Compartment` and `SpeciesReference.species → Species`. Start with
  core, qual, fbc, layout, groups and comp; then cover the rest. The validator already checks many
  of these references (for example `layout-20508`, the compartment of a compartment glyph, and the
  core rules on species, compartment and reaction references). Derive the table from, or reconcile it
  with, those checks rather than inventing a second source of truth, and add a test that the two
  agree where both exist.
- **API.**
  - `references_to(model, sid)` returns every element and attribute that refers to `sid`, including
    `<ci>` occurrences in MathML and `comp` replacement or port references within the same model.
  - `rename_sid(model, old, new)` changes the declaration and every reference in one call, refuses
    an `new` that is invalid or already taken, and returns the list of changed sites.
  - The same pair for `metaid`.
- **Scope note.** References across `comp` submodels (`SBaseRef` chains) are listed but not
  rewritten in the first version. Say so in the documentation.
- **Tests**: rename round trips on the fixtures, followed by validation that shows no new reference
  issues.

### 6.3 B3: small helpers, medium priority (verify the need first)

Investigate each and implement it only if the gap is real. Record the finding either way in the
workbench's `API-FINDINGS.md`.

- **Enable a package on a document.** Declare the namespace and set `<prefix>:required` on the
  root with the right value per the package specification. First check whether adding, say, a
  `QualitativeSpecies` to a fresh L3V2 document already produces a valid document. `ensure_namespace`
  exists, but the `required` attribute may not be set.
- **List the declared packages** with namespace URI, version and `required` flag, if no public
  accessor exists.
- **Structural path to and from an element** (section 4.4). This MAY live in the sys crate instead
  if it does not belong in the library's domain.
- **Issue grouping.** If `SbmlIssue` does not expose which package a rule belongs to, add that to
  `RuleDescriptor`, or derive it from the rule id prefix in the sys crate.

### 6.4 Explicitly out of scope for the library

- **Source line and column positions**: these need `biodivine-lib-xml-dom` changes in another
  repository. The workbench locates issues in the object tree and the raw XML of the element
  instead. Record this as a follow-up in `API-FINDINGS.md`.
- Typing the Rendering package, unit consistency checking, conversion between levels.

## 7. Workstream C: the web application

### 7.1 Layout

A three-pane desktop layout, with a single column and tab switching below 900 px:

1. **Left: navigator.** Document outline (Model, then component groups with counts, then package
   sections that appear only when declared), a search box (by id, name or metaid, fuzzy) and issue
   badges per group.
2. **Centre: main view.** Overview dashboard, a component table, the network graph or a package
   view, chosen by the navigator and by tabs.
3. **Right: inspector.** Details of the selected object: a typed form, its formula(s), notes,
   annotations, references ("used by"), the issues on this element, and the raw XML (collapsible).

The **issues panel** is a bottom drawer that can be toggled, with a severity summary in the status
bar. The top bar holds the file menu (New, Open, Open URL, Examples, Save/Download, Recent),
Undo/Redo, Validate, the settings, and "About this library".

### 7.2 Visual and interaction design rules

- Clean, scientific, information-dense but calm. Use one accent colour and severity colours (error,
  warning, info) that work in light and dark mode and meet WCAG AA contrast.
- Never block the UI. Show progress for operations over 300 ms.
- Everything selectable is linkable: selection is reflected in the URL hash (`#/species/glucose`),
  so the back and forward buttons work within a session.
- Keyboard: `Ctrl/Cmd+O`, `S`, `Z`, `Shift+Z`, `K` (search), `F8` (next issue), and `Esc` to close
  panels. A shortcut sheet opens with `?`.
- Identifiers are shown in monospace. Names are preferred in labels when present, with the id as
  secondary text, and the user can switch this.

## 8. Feature specification with acceptance criteria

Priority: **P0** is needed for the first usable release, **P1** for the showcase release, and **P2**
is a stretch goal. Every feature lists acceptance criteria (AC) that MUST be covered by a test
(unit or e2e) unless the AC says "manual".

### F-OPEN: opening documents (P0)

- Open through the file picker, drag and drop onto the window, pasting XML text, and the bundled
  example gallery. **Open from URL** is P1: fetch with CORS, and show a clear message when CORS
  blocks it.
- **Open from BioModels** by identifier is P1. Verify that the BioModels REST API allows CORS
  downloads; if it does not, drop the feature and record why in `DECISIONS.md`. Do not add a proxy.
- Files up to 20 MB MUST open. Show the parse progress state.
- A document that is not well-formed XML shows the parser error message with its location as
  reported, not a crash. A well-formed document that is invalid SBML opens normally.
- Level 1 documents open with the library's `unmodelled-level` notice prominently shown and
  read-only generic views.
- AC:
  - every file in `public/examples/` opens without error;
  - a malformed XML file shows the error dialog;
  - a 10 MB generated model opens in under 5 s on CI hardware and the UI stays responsive (frame
    budget measured by Playwright).

### F-OVERVIEW: model overview (P0)

- Level and version, model id and name, the declared packages (with required flag, and a badge
  saying whether the package is typed, untyped/raw, or not modelled), and counts per component type.
- Validation summary, model notes (rendered), creators and dates from the model annotation when
  present.
- A "What the validator checked" box. It shows the core and per-package rule coverage taken from
  the rule table, and a short honest note that unit consistency and modelling-practice checks are not
  performed.
- AC: the counts match the library's list lengths for all examples (unit test against a fixture
  model with known counts).

### F-TABLES: component tables (P0)

- One virtualised table per component type: compartments, species, parameters, reactions, rules,
  events, function definitions, unit definitions, initial assignments, constraints, and the package
  types when the package is declared.
- Columns come from the manifest, with a sensible default set per class and the rest available
  through a column picker. Columns sort and filter, with free-text filtering over the id and name.
- Reactions show an **equation column** such as `2 A + B ⇌ C` (`→` when irreversible), with
  modifiers shown as `[E]` after the arrow, and a **rate law column** in infix.
- Rules and assignments show `x = f(...)` or `d(x)/dt = f(...)`.
- AC:
  - a model with 5 000 species scrolls at 60 fps (Playwright trace);
  - the equation formatter covers stoichiometry 1, non-integer values, a missing stoichiometry, and
    reversible and irreversible reactions (unit tests).

### F-INSPECT: inspector (P0)

- A typed form generated from the manifest, showing only the attributes of declared packages.
  "Show all attributes" reveals the rest and any unknown raw attributes.
- Malformed values are shown raw with a red marker and the parse error. The user can correct them.
- MathML fields are rendered as typeset math, with a toggle to infix text and to raw XML.
- **Notes**: sanitised XHTML rendering.
- **Annotations**: parse the RDF (`bqbiol:*` and `bqmodel:*` qualifiers) into a qualifier → URI
  list with readable names for common namespaces. Links go to identifiers.org. Unknown annotation
  XML is shown raw.
- SBO term: show the id and, if bundled, a label. A small static SBO label table is acceptable; no
  network calls.
- **Used by** (P1): reference sites from B2, each clickable.
- Issues on this element, each with its rule summary.
- AC: selecting each object type in the examples shows a form with no runtime errors (e2e sweep
  over all objects of two fixture models).

### F-VALIDATE: validation (P0)

- Validation runs automatically after open and after each edit transaction, debounced by 400 ms.
  Results are tagged with the revision they belong to, and stale results are discarded.
- Issues panel:
  - group by severity, by rule or by package, and filter by any of them;
  - show the rule id, the summary from the rule table, the message and the element (as a link);
  - mark the `kind`, specification rule or library lint, visibly;
  - explain the "not validated" marker inline: further checks on this element were skipped because
    of an earlier problem;
  - explain unmodelled packages and levels.
- Issue badges in the navigator and the tables, and a gutter marker in the raw XML view.
- "Next issue" navigation.
- **Export** the issue list as CSV and as JSON.
- AC:
  - `cholesterol_metabolism_and_atherosclerosis.xml` shows the same number of issues the library
    reports natively (compared in a test against a recorded count);
  - clicking an issue selects the element in the inspector and scrolls the table.

### F-EDIT: editing (P0 for attributes, create and delete; P1 for the rest)

- Edit attributes in the inspector form, with type-appropriate widgets:
  - checkboxes for booleans;
  - numeric inputs that accept scientific notation for doubles;
  - dropdowns for enumerations;
  - **reference pickers** for `SIdRef` attributes, which list the existing objects of the target
    classes from `refTargets` and allow free text with a warning.
- Create objects: "Add species/reaction/…" with a small dialog asking for the required attributes,
  and sensible default suggestions (unique ids `s1`, `s2`, …). Delete, with a confirmation listing
  dangling references (P1, needs B2). Duplicate (deep clone with fresh ids). Reorder within a list
  (P2).
- **Reaction editor** (P1): add and remove reactants, products and modifiers with species pickers
  and stoichiometry. Editing the kinetic law as infix uses F-MATH.
- **Rename identifier with refactoring** (P1, needs B2): preview the changed sites, then apply as
  one transaction.
- Edit notes (P1) with a minimal rich-text editor that produces valid XHTML in the XHTML namespace,
  or a plain textarea for XHTML source with live preview. Edit annotations (P2): add or remove
  qualifier URIs; edit raw annotation XML as an advanced option.
- **New model** (P0): a blank L3V2 document with a model and a compartment.
- **Enable package** (P1, needs B3).
- Undo and redo for every edit (section 4.6). The window title and tab show a dirty marker, and
  closing with unsaved changes asks for confirmation.
- AC:
  - an edit → validate → undo → redo cycle restores identical serialisations (unit test in the
    worker);
  - creating a species, a reaction using it and a kinetic law from infix text yields a document with
    no validation issues;
  - repairing `README`'s example (missing `constant` on a compartment) through the form clears
    rule 20517 (e2e).

### F-MATH: formula display and editing (P0 display, P1 editing; editing needs B1)

- **Display**: a TypeScript renderer from the `MathNode` tree (fetched as JSON from the worker) to
  presentation MathML:
  - fractions for `divide`, superscripts for `power`, roots;
  - `piecewise` as a cases construct;
  - function names upright; identifiers shown by name or id per the user setting;
  - csymbols styled distinctly (`t`, `N_A`).
- **Editing**: a CodeMirror field with the infix syntax:
  - parse on each keystroke in the worker, with errors underlined at their spans;
  - autocomplete of identifiers in scope (species, parameters, compartments, reactions, function
    definitions, and local parameters of the kinetic law);
  - a live preview of the typeset result;
  - "Apply" commits one transaction.
- Formulas the printer cannot render losslessly as text open in raw XML mode with an explanation.
- AC:
  - the renderer handles every operator in `math::MathOperator` (unit test table);
  - an infix → apply → re-read cycle preserves structure on the examples' formulas.

### F-NET: network view (P1)

- **Reaction network**: a bipartite graph of species nodes and reaction nodes.
  - Edges go from reactant to reaction, from reaction to product, and from modifier to reaction
    (dashed).
  - Compartments are drawn as compound nodes.
  - Node size and colour show the type, with an issue overlay.
- If the model has a **layout** (layout package), offer "Use model layout", which places nodes from
  the glyph bounding boxes. Otherwise use the `fcose` automatic layout.
- Selection syncs both ways with the inspector and the tables. There are filters for hiding species
  and for hiding currency metabolites by an editable list (default: H2O, ATP, ADP, NAD(P)(H), H+,
  Pi), plus search and highlight.
- **Saving positions back into the layout package** is P2: create or update `Layout` glyphs. The
  layout package is typed, so this is a showcase of package editing.
- Export the view as SVG and PNG.
- AC:
  - graph node and edge counts match the model for the examples (unit test);
  - "Use model layout" positions match the glyph coordinates for `test-inputs/test-layout/layout_example.xml`.

### F-PKG: package views (P1 unless marked)

Every typed package gets at least the generic manifest-driven tables and inspector (P0, which comes
for free from F-TABLES and F-INSPECT). Dedicated showcase views:

- **qual**:
  - a regulatory graph, with qualitative species as nodes and transition inputs to outputs as edges,
    the `sign` shown as arrow or bar heads;
  - a transition table with function terms rendered as math (result level, condition);
  - initial and maximum levels.
- **fbc**:
  - a flux bounds table (lower and upper bound parameters resolved to values);
  - objectives with coefficients;
  - gene products, with gene-product associations rendered as a readable boolean expression
    (`b3916 or (b1723 and b0001)`);
  - species charge and chemical formula columns.
- **comp**:
  - a tree of model definitions, external model definitions and submodels;
  - ports with what they expose;
  - replacements (`replacedElement` and `replacedBy`) shown as links between objects;
  - an explanation that the composed model is not flattened.
- **groups**: groups with kind and members (resolved links), and membership badges in the tables.
- **layout**: a read-only drawing of the layout (compartment, species, reaction and text glyphs,
  curves) in SVG, independent of F-NET. This is a faithful rendering of the stored layout.
- **multi** (P2 dedicated view): species types, their features and possible values, and the binding
  sites.
- **distrib, arrays, dyn, req**: generic views only, P0 via the manifest.
- **render, spatial**: a raw XML section with the library's `unmodelled-package` explanation.
- AC: each dedicated view renders its fixture from `test-inputs/<package>/` with no runtime error,
  and its counts match the library (e2e sweep).

### F-SAVE: saving and exporting (P0)

- Download as `.xml` with the original filename (or `model.xml`). The first time per session, a
  notice explains that the formatting inside tags may change (attribute order, line breaks inside
  tags) while the content is preserved.
- Use the File System Access API where available (Chromium) for "Save" back to the same file, and
  fall back to download elsewhere.
- Export:
  - the validation report (CSV, JSON);
  - tables (CSV);
  - the graph (SVG, PNG);
  - P2: a self-contained HTML report of the model, in the spirit of a printable model summary.
- AC: the downloaded file re-opens with the same serialisation (byte-equal after a second round
  trip).

### F-SHOWCASE: library showcase features (P1)

These exist because the app is a showcase.

- **"About this library" page**: what `biodivine-lib-sbml` is, a link to docs.rs, the version
  compiled into the app, the package coverage numbers taken from the rule table, and a short
  "how this app uses the library" section with real code snippets (Rust and JS).
- **API peek**: in the inspector, a small "</>" toggle shows how to obtain the selected value with
  the library: a Rust snippet (`model.species().get()...get(12).initial_amount().get()`) and the JS
  binding call. Generate the snippet from the manifest and the path; do not hand-write snippets.
- **Developer console handle**: `window.sbmlWorkbench` exposes a documented, read-only async proxy
  for experimenting from devtools (P2).
- **Repair walkthrough**: an example in the gallery ("Fix a broken model") opens a model with a few
  deliberate issues and a side panel that guides the user through repairing it with the editor.
  This demonstrates the read, repair and validate loop.

### F-PERSIST: autosave and recent files (P1)

As in section 4.6. The user can clear all local data from the settings.

### F-SETTINGS (P1)

Theme (system, light or dark); labels by name or id; validation on or off; the debounce interval;
the currency-metabolite list; clearing local data.

### F-SHARE (P2)

"Copy share link" for documents under 200 KB compressed: the document is gzip-compressed and
base64url-encoded into the URL **fragment**, which is never sent to a server. Show the size and a
warning that anyone with the link can read the model.

### F-DIFF (P2)

Compare two documents: matched by id, with added, removed and changed objects and attribute-level
differences in a table.

## 9. Dividing the work

### 9.1 Tasks, in execution order

The harness runs **one agent at a time**, so the work is a single sequence. Finish each task
completely (implemented, tested, reviewed and merged into its integration branch) before starting
the next one. The order below already satisfies every dependency. Do not reorder it, except to move
a task earlier when it is blocked on nothing and doing so unblocks the current task; if you do,
record the change in `DECISIONS.md`.

The task ids name the workstreams: A is the bindings, B the library additions, C the web
application.

| # | Task | Repository | Depends on |
| --- | --- | --- | --- |
| **M1: Viewer** | | | |
| 1 | **A1**: sys crate skeleton, generator, document, issue, rule, list, element and `MathNode` tree classes, gates (section 5.7) | lib | n/a |
| 2 | **A2**: manifest (without `refTargets`), dispatch table, attribute types | lib | A1 |
| 3 | **C0**: workbench repository scaffold, `verify.sh`, wasm build, worker supervisor and protocol, wired to A1 and A2 | workbench | A2 |
| 4 | **C1**: opening, overview, navigator, tables, inspector (read-only) | workbench | C0 |
| 5 | **C2**: validation panel, badges, issue navigation | workbench | C1 |
| 6 | **C3**: math display from the `MathNode` tree | workbench | C1 |
| **M2: Editor** | | | |
| 7 | **B1**: `math::infix` printer and parser | lib | n/a |
| 8 | **A3**: infix bridge in the sys crate | lib | B1, A1 |
| 9 | **C4**: attribute editing, create, delete, duplicate, undo and redo, new model, save | workbench | C1 |
| 10 | **C5**: formula editing | workbench | A3, C3, C4 |
| **M3: Showcase** | | | |
| 11 | **B2**: identifier reference table, `references_to`, `rename_sid` | lib | n/a |
| 12 | **A4**: references bridge, plus `refTargets` added to the A2 manifest | lib | B2, A2 |
| 13 | **B3**: helpers (investigate, then implement or record) | lib | n/a |
| 14 | **C6**: "used by" list, rename refactoring, safe delete, reference pickers using `refTargets` | workbench | A4, C4 |
| 15 | **C7**: network view, layout drawing | workbench | C1 |
| 16 | **C8**: package views | workbench | C1, A2 (B3 for "enable package") |
| 17 | **C9**: showcase features, persistence, settings, polish | workbench | C1–C8 |
| **M4: Stretch** | | | |
| 18 | **C10**: P2 items | workbench | everything above |

**Branches in the library repository.**
- Library tasks build on each other. Each one branches from the integration branch that holds the
  previous library work (`integration/workbench`, which starts from `main`), not from `main`.
- The resulting branch chain is what the maintainer reviews. List it, in order, in `PROGRESS.md`.
- When the workbench needs a library change that is not merged into the integration branch yet,
  point the workbench's path dependency at a checkout of that integration branch. Never point it at
  an unreviewed task branch.

### 9.2 Task sizing and agent roles

- Each task is sized to **one reviewable change set**: roughly up to about 1 500 changed lines
  excluding generated files and fixtures, one branch, one purpose. Split anything larger.
- Roles. Agents run one after another; for each task the cycle is implement, review, integrate:
  - **Implementer**: one agent per task. It writes the code, the tests and the documentation, and
    runs the relevant gates.
  - **Reviewer**: a fresh agent started after the implementer finishes, with no implementation
    context. It reviews the change against this spec, `AGENTS.md`, and the acceptance criteria, and
    runs the gates itself. Do not hand the reviewer the implementer's own summary as a conclusion;
    give it the diff and the spec section.
    - If the review finds problems, start a new implementer agent with the review findings to fix
      them, then review again.
    - After two failed review rounds, record the disagreement in `PROGRESS.md` and continue with
      the next task only if nothing later depends on this one. Otherwise stop and ask the human.
  - **Integrator**: the orchestrator itself. It merges the approved branch into the integration
    branch, re-runs the full gates, and updates `docs/SPEC.md`'s changelog and `PROGRESS.md` before
    starting the next task.
- Each agent's brief names the task id, the spec sections it implements, the branch to work on,
  the acceptance criteria, and the gates it must run. The spec file is the shared context; do not
  restate it.

### 9.3 Progress tracking

Keep `docs/PROGRESS.md` in the workbench repository: a table of tasks (id, title, branch, status,
reviewer verdict, notes) and the latest gate results. It is the single place a human reads to see
the state of the work.

### 9.4 Milestones

The milestones are the groups of the table in section 9.1:

- **M1 Viewer** (tasks 1–6): the app opens, browses and validates every example, read-only.
- **M2 Editor** (tasks 7–10): editing, formulas, undo, save.
- **M3 Showcase** (tasks 11–17): references, network, package views, showcase pages.
- **M4 Stretch** (task 18).

At the end of each milestone, write a short milestone report in `docs/PROGRESS.md`: what works, what
deviates from the spec and why, the open API findings, and screenshots (from Playwright) in
`docs/screenshots/`. Then stop and wait for human review before starting the next milestone, unless
the human has said to continue.

## 10. Best practices and rules

### 10.1 Git and safety

- **Never commit on `main` in `biodivine-lib-sbml`.** Each task works on its own branch:
  - `feat/wasm-sys-*` for A-tasks;
  - `feat/math-infix` for B1;
  - `feat/sid-references` for B2;
  - and so on.
  The orchestrator creates one integration branch, `integration/workbench`, from `main`, and
  merges reviewed task branches into it (section 9.1). It MUST NOT merge
  into `main`, push, open pull requests or create remotes without the human's explicit approval.
  The deliverable is a set of local branches that are ready to review.
- In the new workbench repository, `main` MAY receive the initial scaffold commit. After that, use
  feature branches and local merges into `main` once a review passes. Do not push.
- Commit messages describe *why*. Each commit leaves its repository building and its gates passing.
- Do not modify the user's global tool configuration. Do not install global packages without
  asking. Prefer `npx` and project-local dev dependencies. `wasm-pack` and the `wasm32-unknown-unknown`
  target are already installed on this machine.
- Do not download models from the internet at test time. Fixtures are copied in with their
  provenance recorded (section 10.3).

### 10.2 Working in `biodivine-lib-sbml`

- Read its `AGENTS.md` first and follow it exactly. In particular:
  - generated artifacts are regenerated and committed with their source;
  - documentation on every public item;
  - the design documents change in the same change set as the feature;
  - while iterating, use `cargo test --all-features --release`, and run `make verify` (about
    12–16 min, needs `SPEC=` and `./syntactic`) before declaring a task done, reporting skipped
    gates.
- Adding public items to the library changes the py-sys inventory. Regenerate `BINDINGS.md` and the
  py-sys wrappers and make sure their gates pass. If a new item should not be bound in Python,
  classify it with a reason, as the existing rules require.
- New test fixtures go into `test-inputs/` with their provenance in `test-inputs/README.md`.

### 10.3 Working in the workbench

- TypeScript `strict`, no `any` without a comment saying why, and no unchecked casts of worker
  responses: validate them at the boundary with a type guard or zod.
- **Security**:
  - sanitise all notes XHTML with DOMPurify, allowing no scripts, event handlers or external
    resources by default;
  - never use `eval` or `new Function`;
  - set a strict Content Security Policy in `index.html` (`script-src 'self' 'wasm-unsafe-eval'`);
  - open links from annotations with `rel="noopener noreferrer"`;
  - load nothing from third-party CDNs; bundle everything.
- **Privacy**:
  - no analytics or telemetry;
  - no network requests other than the explicit "Open URL" and "Open from BioModels" actions and
    the app's own static assets.
- **Performance budgets**, checked in CI scripts:
  - initial JS under 400 KB gzipped (excluding wasm);
  - wasm under 900 KB gzipped;
  - time to interactive under 2.5 s on a cold load from a local server (Playwright measurement);
  - opening and validating the 320 KB example under 1 s.
- **Accessibility**:
  - keyboard reachable everywhere;
  - ARIA roles on tables, trees and dialogs;
  - colour is never the only carrier of meaning (severity has an icon and a label);
  - `axe-core` check in e2e with no serious violations.
- **Example models**: use only models that may be redistributed (for example BioModels curated
  models, which are CC0, and the library's `test-inputs/`, after checking `test-inputs/README.md`
  provenance). Record each model's source, licence and modifications in
  `web/public/examples/README.md`.
- Keep the UI copy honest: never say a model "is valid". Say "no issues found by the checks this
  library implements", and link to the coverage box.

### 10.4 API findings log

Whenever the app needs something the library or the bindings do not provide well, add an entry to
`docs/API-FINDINGS.md` in the workbench: what the app needed, what exists, the workaround used,
and the proposed library change with its priority. If the fix is small and in scope (section 6),
make it in the library on its own branch. Otherwise leave it for the maintainer. This log is one of
the main deliverables for the library maintainer.

## 11. Quality gates

### 11.1 Library repository

`make verify` (all existing gates) plus the new gates of section 5.7. Every task branch MUST pass
them before review, with skipped gates listed in the task summary.

### 11.2 Workbench repository: `scripts/verify.sh`

1. `cargo fmt --check` and `cargo clippy --target wasm32-unknown-unknown -D warnings` in `wasm/`.
2. `scripts/build-wasm.sh` (release).
3. `npm run lint`, `npm run typecheck`, `npm run format:check`.
4. `npm test` (Vitest).
5. `npm run build`, then the bundle-size budget check.
6. `npx playwright test` against `vite preview`: e2e, accessibility and performance budgets.

The script prints each gate with its exit code and reports gates it cannot run as skipped, in the
same style as the library's `verify.sh`.

## 12. Definition of done

**For a task:** acceptance criteria met and covered by tests, gates green (skips explained),
documentation updated, a reviewer agent's approval recorded in `PROGRESS.md`, and no unresolved
TODOs without an `API-FINDINGS.md` or `PROGRESS.md` entry.

**For the product (end of M3):**

- Every P0 and P1 feature in section 8 is implemented with its acceptance criteria, or marked as
  descoped in `SPEC.md`'s changelog with a reason.
- The app opens, validates, edits and saves every model in `public/examples/` and every
  `test-inputs/` fixture without a wasm trap. An e2e "open everything" sweep proves it.
- The library branches (A1–A4, B1–B3) pass `make verify` and are ready for the maintainer to review
  and merge.
- `README.md`, `ARCHITECTURE.md`, `DECISIONS.md`, `API-FINDINGS.md` and `PROGRESS.md` are current.
- A final report in `PROGRESS.md` covers what was built, what was not, the known issues, a summary of
  API findings, and screenshots of each main view in light and dark mode.

## 13. Decisions taken by the human

The maintainer confirmed these on 2026-12-14. They are settled; do not reopen them. If one of them
blocks the work, stop and ask.

| # | Question | Decision |
| --- | --- | --- |
| Q1 | Product and repository name | "SBML Workbench", `biodivine-sbml-workbench` |
| Q2 | Hosting target | build a static site with a configurable base path; deploy nothing |
| Q3 | Publish the sys crate to npm as a standalone package? | no; keep it a workspace library linked by the app, but keep the JS API clean enough to publish later |
| Q4 | Infix syntax of B1: exact libSBML L3 parser, or a subset? | a documented subset that is a strict subset of libSBML's L3 syntax (every string we print, libSBML parses identically) |
| Q5 | Antimony import and export | out of scope |
| Q6 | "Compare with libSBML" validation view | out of scope |

## 14. Changelog of this specification

- v1 (2026-12-14): initial version.
- v2 (2026-12-14):
  - The harness runs one agent at a time. Section 9 is now a single ordered task list with an
    implement, review, integrate cycle per task, and the parallelism and file-ownership rules are
    gone.
  - The `MathNode` tree wrapper moves into A1, so C3 needs no infix work.
  - The library tasks build on one integration branch, `integration/workbench`.
  - The open questions are decided (section 13).
