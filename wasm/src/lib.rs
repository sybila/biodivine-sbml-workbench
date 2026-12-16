//! The SBML Workbench's wasm module.
//!
//! This crate is the app's `cdylib`: it links [`biodivine_lib_sbml_wasm_sys`], the thin
//! `wasm-bindgen` binding layer that lives in the library repository, into the single wasm module
//! the app's Web Worker loads. All `#[wasm_bindgen]` code stays in the binding layer; this crate
//! adds only the crate-root re-export that makes the layer's exports reachable from the `cdylib`,
//! the [`init`] entry point that installs the panic hook, and the app-specific edit helpers of
//! `src/edit.rs`.
//!
//! The worker loads the generated ESM package in `web/src/wasm-pkg` (produced by
//! `scripts/build-wasm.sh`); the main thread never imports it.

// Re-export the whole binding layer so that every `#[wasm_bindgen]` export of the dependency is
// reachable from this `cdylib` and survives into the built wasm module.
pub use biodivine_lib_sbml_wasm_sys::*;

// The app-specific edit helpers: the create/remove/duplicate/move operations the thin bindings
// deliberately defer, as text-to-text functions on the typed library API.
mod edit;

use wasm_bindgen::prelude::*;

/// The version of `biodivine-lib-sbml` compiled into this module, which the "About this library"
/// page states from the build rather than hardcoded.
///
/// `build.rs` reads the version out of this crate's `Cargo.lock` — cargo's own resolved metadata
/// for this exact build — and bakes it in here; the About page's test compares what the app
/// reports against the same lockfile, so a dependency bump moves the page automatically.
pub const LIBRARY_VERSION: &str = env!("SBML_LIBRARY_VERSION");

/// The version of the `biodivine-lib-sbml` dependency compiled into this wasm module, as the
/// About page reads it (protocol message `read.libraryInfo`).
#[wasm_bindgen(js_name = libraryVersion)]
pub fn library_version() -> String {
    LIBRARY_VERSION.to_string()
}

/// Installs the panic hook of the workbench's failure model.
///
/// The binding layer is built with the `panic-hook` feature here, so this installs
/// `console_error_panic_hook`: a panic that escapes the layer's no-panic boundary prints its Rust
/// message and backtrace to the console before the wasm trap kills the worker, which is what the
/// worker supervisor's incident record needs. Idempotent; the worker calls it once, right after
/// loading the module.
#[wasm_bindgen]
pub fn init() {
    biodivine_lib_sbml_wasm_sys::init()
}
