#!/usr/bin/env bash
#
# Builds the workbench's wasm module into `web/src/wasm-pkg` (workbench spec, sections 3.2 and 11.2).
#
#     scripts/build-wasm.sh            # release build (the only profile the app uses)
#
# The output is a build artifact: `web/src/wasm-pkg/` is gitignored, and a clean checkout must run
# this script before `npm run typecheck`, `npm run build` or the e2e tests. `scripts/verify.sh`
# runs this script as its second gate, in order, so a full verify run never depends on a stale
# package.
#
# The path dependency in `wasm/Cargo.toml` reads the library's WORKING TREE: the
# `biodivine-lib-sbml` checkout must sit on `integration/workbench` for the build to carry the
# merged A1+A2 work (see the workbench README).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

# wasm-pack is not on the default PATH in every environment; honour a WASM_PACK override the same
# way the library's verify.sh does.
WASM_PACK="${WASM_PACK:-wasm-pack}"
if ! command -v "$WASM_PACK" >/dev/null 2>&1; then
    for candidate in /opt/cargo/bin/wasm-pack "$HOME/.cargo/bin/wasm-pack"; do
        if [ -x "$candidate" ]; then WASM_PACK="$candidate"; break; fi
    done
fi
if ! command -v "$WASM_PACK" >/dev/null 2>&1; then
    echo "build-wasm.sh: wasm-pack not found; set WASM_PACK=/path/to/wasm-pack" >&2
    exit 1
fi

echo "=== build-wasm: $("$WASM_PACK" --version)"
echo "=== build-wasm: cargo $(cargo --version)"

# The wasm32 target must be installed (rustup target add wasm32-unknown-unknown).
if ! rustup target list --installed 2>/dev/null | grep -q '^wasm32-unknown-unknown$'; then
    echo "build-wasm.sh: the wasm32-unknown-unknown target is not installed" >&2
    exit 1
fi

# `--target web` produces the ESM package the worker imports (spec section 4.2). The release
# profile (opt-level="z", lto, codegen-units=1) is set in wasm/Cargo.toml.
cd "$ROOT/wasm"
exec "$WASM_PACK" build --target web --release --out-dir "$ROOT/web/src/wasm-pkg"