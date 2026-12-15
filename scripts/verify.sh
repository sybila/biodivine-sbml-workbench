#!/usr/bin/env bash
#
# Runs every verification gate of the SBML Workbench repository and prints each command with its
# exit code (workbench spec, section 11.2), in the skip-reporting style of the library's
# `scripts/verify.sh`:
#
#     scripts/verify.sh          # from the repository root, or anywhere
#
# The gates, in order:
#   1. `cargo fmt --check` and `cargo clippy --target wasm32-unknown-unknown -D warnings` in
#      `wasm/`;
#   2. `scripts/build-wasm.sh` (the release wasm-pack build into `web/src/wasm-pkg`);
#   3. `npm run lint`, `npm run typecheck`, `npm run format:check`;
#   4. `npm test` (Vitest);
#   5. `npm run build`, then the bundle-size budget check (`scripts/check-budgets.mjs`);
#   5b. the timing budget check (`scripts/check-perf-budgets.mjs`, task C9): TTI under 2.5 s
#       cold from a local server and the 320 KB example's open+validate under 1 s, both
#       UI-observed in the pinned Playwright Chromium;
#   6. `npx playwright test` against `vite preview`: the e2e suites, the accessibility check and
#      the performance-adjacent e2e measurements.
#
# Scope notes:
#   * A gate that cannot run in the current environment (no cargo, no wasm32 target, no wasm-pack,
#     no `node_modules`, no Chromium build for the pinned `@playwright/test`) is reported as
#     skipped, not as a failure, so the result stays honest about what actually ran.
#   * The time-to-interactive and fixture-timing performance budgets of spec section 10.3 are
#     wired (gate 5b, task C9); their methodology lives in the script header and in
#     `docs/ARCHITECTURE.md`. The bundle-size budgets are wired (gate 5).
#   * The path dependency in `wasm/Cargo.toml` reads the library's working tree: the
#     `biodivine-lib-sbml` checkout must sit on `integration/workbench` for gates 1 and 2 to mean
#     anything (see the workbench README).
#   * `web/src/wasm-pkg/` is a build artifact (gitignored); gate 2 produces it before the gates
#     that need it (typecheck, build, e2e) run.
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

WASM_PACK="${WASM_PACK:-wasm-pack}"

failures=0
skipped=0

run() {
    printf '\n$ %s\n' "$*"
    "$@"
    local status=$?
    printf -- '-> exit %s\n' "$status"
    if [ "$status" -ne 0 ]; then
        failures=$((failures + 1))
        printf '!!! FAILED: %s\n' "$*"
    fi
    return 0
}

skip() {
    printf '\n--- SKIPPED: %s\n' "$*"
    skipped=$((skipped + 1))
}

have() {
    command -v "$1" >/dev/null 2>&1
}

printf '=== environment\n'
have rustc && rustc --version || echo 'rustc: not found'
have cargo && cargo --version || echo 'cargo: not found'
have node && node --version || echo 'node: not found'
have npm && npm --version || echo 'npm: not found'
if have "$WASM_PACK" || [ -x /opt/cargo/bin/wasm-pack ]; then
    WASM_PACK_CANDIDATE="${WASM_PACK}"
    have "$WASM_PACK" || WASM_PACK_CANDIDATE=/opt/cargo/bin/wasm-pack
    "$WASM_PACK_CANDIDATE" --version 2>/dev/null || true
else
    echo 'wasm-pack: not found'
fi

# --- Gate 1: Rust format and lint (wasm/) -------------------------------------------------------
rust_ready=1
if ! have cargo; then
    rust_ready=0
elif ! rustup target list --installed 2>/dev/null | grep -q '^wasm32-unknown-unknown$'; then
    rust_ready=0
fi
if [ "$rust_ready" -eq 1 ]; then
    printf '\n=== gate 1: cargo fmt and clippy (wasm/)\n'
    # `run` must execute in THIS shell: the failure counter does not survive a subshell.
    cd "$ROOT/wasm"
    run cargo fmt -- --check
    run cargo clippy --target wasm32-unknown-unknown -- -D warnings
    cd "$ROOT"
else
    skip "gate 1 (cargo fmt / clippy): cargo or the wasm32-unknown-unknown target is missing"
fi

# --- Gate 2: the wasm build (build-wasm.sh) -----------------------------------------------------
wasm_pack_found=0
if have "$WASM_PACK" || [ -x /opt/cargo/bin/wasm-pack ]; then
    wasm_pack_found=1
fi
if [ "$rust_ready" -eq 1 ] && [ "$wasm_pack_found" -eq 1 ]; then
    printf '\n=== gate 2: scripts/build-wasm.sh (release wasm-pack build)\n'
    run "$ROOT/scripts/build-wasm.sh"
else
    skip "gate 2 (build-wasm.sh): cargo/wasm32 target or wasm-pack is missing"
fi

# --- Web gates ----------------------------------------------------------------------------------
web_ready=1
if ! have npm; then
    web_ready=0
elif [ ! -d "$ROOT/web/node_modules" ]; then
    web_ready=0
fi

if [ "$web_ready" -eq 1 ]; then
    # As in gate 1: `run` executes in THIS shell, so the failure counter survives.
    cd "$ROOT/web"

    printf '\n=== gate 3: lint, typecheck, format:check\n'
    run npm run lint
    run npm run typecheck
    run npm run format:check

    printf '\n=== gate 3b: honest UI copy audit (spec section 10.3)\n'
    cd "$ROOT"
    run node "$ROOT/scripts/check-honest-copy.mjs"
    cd "$ROOT/web"

    printf '\n=== gate 4: npm test (Vitest)\n'
    run npm test

    printf '\n=== gate 5: npm run build, then the bundle-size budgets\n'
    run npm run build
    # The bundle-size budgets (spec section 10.3): initial JS < 400 KB gz, wasm < 900 KB gz.
    run node "$ROOT/scripts/check-budgets.mjs"

    # --- Gate 5b: the TIMING budgets (task C9; spec sections 10.3 and 11.2) ------------------
    # TTI < 2.5 s cold from a local server, and the 320 KB cholesterol example's
    # open+validate < 1 s, UI-observed. The script (`scripts/check-perf-budgets.mjs`) serves
    # `web/dist` on its own strict port and drives the pinned Playwright Chromium; its
    # methodology (metric, start point, warmups, samples, medians) is documented in the script
    # header and in docs/ARCHITECTURE.md. The honesty rule applies: a breach fails the gate and
    # is reported, thresholds are never loosened silently.
    playwright_ready=0
    # The browser build for the pinned @playwright/test must exist; check it without installing.
    if node -e '
        const { chromium } = require("playwright-core");
        const fs = require("fs");
        process.exit(fs.existsSync(chromium.executablePath()) ? 0 : 1);
    ' >/dev/null 2>&1; then
        playwright_ready=1
    fi
    if [ "$playwright_ready" -eq 1 ]; then
        printf '\n=== gate 5b: timing budgets (TTI cold, cholesterol open+validate)\n'
        run node "$ROOT/scripts/check-perf-budgets.mjs"
    else
        skip "gate 5b (timing budgets): the Chromium build for the pinned @playwright/test is missing; run 'npx playwright install chromium' in web/"
    fi

    # --- Gate 6: Playwright e2e against vite preview --------------------------------------------
    if [ "$playwright_ready" -eq 1 ]; then
        printf '\n=== gate 6: npx playwright test (e2e + accessibility, against vite preview)\n'
        run npx playwright test
    else
        skip "gate 6 (Playwright): the Chromium build for the pinned @playwright/test is missing; run 'npx playwright install chromium' in web/"
    fi

    cd "$ROOT"
else
    skip "gates 3-5 (lint/typecheck/format/test/build/budgets): npm or web/node_modules is missing (run npm ci in web/)"
fi

# --- Summary --------------------------------------------------------------------------------------
printf '\n=== summary\n'
printf 'failed: %s, skipped: %s\n' "$failures" "$skipped"
if [ "$failures" -ne 0 ]; then
    exit 1
fi
exit 0