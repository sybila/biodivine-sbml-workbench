//! The build script of the app's wasm crate (workbench spec, section 8 F-SHOWCASE, task C9 part
//! 2): it records the version of `biodivine-lib-sbml` that THIS build resolved, so the
//! "About this library" page can state the version compiled into the app without hardcoding it.
//!
//! The source of truth is the crate's own `Cargo.lock` — cargo's resolved metadata for this exact
//! build (the same file `cargo metadata` would report). The "About" page's test compares the
//! exposed constant against the lockfile, so a dependency bump moves the page automatically and a
//! stale page cannot pass the gate.

use std::path::Path;

/// The dependency whose resolved version the app reports as "the library compiled into it".
const LIBRARY_NAME: &str = "biodivine-lib-sbml";

fn main() {
    let manifest_dir =
        std::env::var("CARGO_MANIFEST_DIR").expect("CARGO_MANIFEST_DIR is set by cargo");
    let lock_path = Path::new(&manifest_dir).join("Cargo.lock");
    let lock = std::fs::read_to_string(&lock_path).unwrap_or_else(|error| {
        panic!(
            "cannot read {}: {error} — the build script records the resolved \
             version of {LIBRARY_NAME} for the About page (workbench spec, section 8 F-SHOWCASE)",
            lock_path.display()
        )
    });
    // Re-run when the resolved versions change.
    println!("cargo:rerun-if-changed=Cargo.lock");
    let version = parse_package_version(&lock, LIBRARY_NAME).unwrap_or_else(|| {
        panic!(
            "{LIBRARY_NAME} has no [[package]] entry in {} — the path dependency is missing \
             from the lockfile, which means the sibling checkout moved",
            lock_path.display()
        )
    });
    println!("cargo:rustc-env=SBML_LIBRARY_VERSION={version}");
}

/// The `version` of the `[[package]]` block whose `name` is exactly `name`. The lockfile is a
/// flat list of blocks; a minimal line-oriented scan is enough (and fails loudly above when the
/// entry is missing, rather than guessing).
fn parse_package_version(lock: &str, name: &str) -> Option<String> {
    let mut in_package = false;
    let mut matched_name = false;
    for line in lock.lines() {
        let trimmed = line.trim();
        if trimmed == "[[package]]" {
            in_package = true;
            matched_name = false;
            continue;
        }
        if trimmed.starts_with('[') {
            // Any other table header ends the current block.
            in_package = false;
            continue;
        }
        if !in_package {
            continue;
        }
        if let Some(value) = strip_string(trimmed, "name") {
            matched_name = value == name;
            continue;
        }
        if matched_name {
            if let Some(value) = strip_string(trimmed, "version") {
                return Some(value);
            }
        }
    }
    None
}

/// `key = "value"` → `Some(value)` for the exact key (an exact match, so `biodivine-lib-sbml`
/// never matches `biodivine-lib-sbml-wasm-sys` or any other longer name).
fn strip_string(line: &str, key: &str) -> Option<String> {
    let rest = line.strip_prefix(&format!("{key} = "))?;
    let rest = rest.strip_prefix('"')?;
    let end = rest.find('"')?;
    Some(rest[..end].to_string())
}

#[cfg(test)]
mod tests {
    use super::parse_package_version;

    #[test]
    fn finds_the_exact_package() {
        let lock = "\
version = 3

[[package]]
name = \"biodivine-lib-sbml-wasm-sys\"
version = \"0.1.0\"

[[package]]
name = \"biodivine-lib-sbml\"
version = \"9.8.7\"
dependencies = [\"x\"]
";
        assert_eq!(
            parse_package_version(lock, "biodivine-lib-sbml").as_deref(),
            Some("9.8.7")
        );
    }

    #[test]
    fn missing_package_is_none() {
        let lock = "[[package]]\nname = \"other\"\nversion = \"1.0.0\"\n";
        assert_eq!(parse_package_version(lock, "biodivine-lib-sbml"), None);
    }
}
