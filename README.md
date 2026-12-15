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

## License

MIT, like the library (`LICENSE`).