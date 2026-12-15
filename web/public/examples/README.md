# Bundled example models

The models the gallery offers (workbench spec, section 8 F-OPEN). Spec section 10.3 allows only
models that may be redistributed, and points at `biodivine-lib-sbml`'s `test-inputs/README.md` for
provenance. This README records, per model, the source, the licence position and the modifications
— consistent with, and quoting where needed, that file.

The licence decision for this directory (why these two and not others, and what the residual risk
is) is recorded in `docs/DECISIONS.md`, entry D4.

## `cholesterol_metabolism_and_atherosclerosis.xml`

- **What it is:** a 322 kB Level 3 Version 2 core model — the library's largest fixture:
  whole-body cholesterol metabolism merged with an atherosclerosis model.
- **Source:** copied verbatim from `biodivine-lib-sbml/test-inputs/` at its
  `integration/workbench` tip `282f557`. The library's `test-inputs/README.md` records that the
  document's own notes say it is the _"Merged model of whole body cholesterol metabolism
  (BIOMD0000000434) and atherosclerosis (MODEL1002160000)."_ — two BioModels entries — that the
  file is a COPASI export carrying that tool's annotations and the citation `pubmed/23046614`,
  and that it entered the library with commit `084d2bf` ("Add test file"), its level and version
  attributes brought to Level 3 Version 2 in `29cdfa6`.
- **Licence:** the BioModels entries the document names (`BIOMD0000000434`, `MODEL1002160000`)
  are curated BioModels models, which are **CC0** — the redistribution class spec section 10.3
  names. The library checkout itself carries **no licence grant** for its copy (`test-inputs/
README.md`: _"no licence grant accompanies any of them"_); the CC0 position for this bundle
  rests on the BioModels entries, not on the library's file. That chain is recorded here so a
  future reader can re-check it, and so the swap to a freshly downloaded BioModels copy (or to a
  synthetic fixture) is a one-file change if the maintainer prefers it.
- **Modifications:** none. Verbatim copy; SHA-256 of the copy:
  `083821fc64f680405e5dba06d9e3e2244f73acb0cb8c75ac5a59a45e1ab307bb`.
- **Known behaviour:** the library reports **300 issues** on it (150 error, 150 info — the count
  reproduced on this machine in the run-level task log). The smoke e2e test pins that count.

## `Mukandavire2020.xml`

- **What it is:** a 42 kB Level 3 Version 2 core model declaring the typed `layout` package and
  the untyped `render` package — one document that exercises both honest-coverage cases.
- **Source:** copied verbatim from `biodivine-lib-sbml/test-inputs/` at its `integration/workbench`
  tip `282f557`. The library's `test-inputs/README.md` records that the document's annotation
  names `biomodels.db/BIOMD0000000978` and `MODEL2012010001`, that its model name is
  _"Mukandavire2020 - SEIR model of early SARS-CoV-2 transmission in South Africa"_, that the file
  is a COPASI export, and that it entered the library with commit `1bb851b`, its level and version
  attributes brought to Level 3 Version 2 in `29cdfa6`.
- **Licence:** as above — the BioModels entry it names (`BIOMD0000000978`) is a curated BioModels
  model, **CC0**; the library checkout carries no grant of its own for the copy.
- **Modifications:** none. Verbatim copy; SHA-256 of the copy:
  `8ba12dabb8c2171078c4e98efa2d283786885f2dce8ca7571a3a2f4f591dde8e`.

## `level1_minimal_selfauthored.xml`

- **What it is:** a minimal SBML **Level 1 Version 2** document (one compartment, two species,
  one parameter) — a level this library does not model. It exists so the workbench can demonstrate
  its unmodelled-level handling end to end (spec section 8 F-OPEN): the document opens, the
  library's `unmodelled-level` lint is shown prominently, and the views are read-only.
- **Source:** **self-authored** for this repository (task C1A of the build plan). Nothing was
  copied from another source, so no third-party licence chain applies; the file's own header
  comment says the same.
- **Licence:** MIT, like the repository itself (the workbench's `LICENSE`).
- **Modifications:** n/a (authored, not copied).
- **Verified behaviour:** the library reads it as level 1 version 2, resolves **no** object model
  (`model()` = undefined), and reports exactly one issue: the `unmodelled-level` lint (info,
  package `unmodelled`). The e2e suite pins all three facts.

## `fix_broken_model_selfauthored.xml`

- **What it is:** a tiny Level 3 Version 2 model (one compartment, two species, one parameter,
  one assignment rule, one reaction) carrying exactly **three deliberate issues** — the repair
  walkthrough's example (workbench spec section 8 F-SHOWCASE, task C9 part 2). The planted rules:
  `20517` (the compartment is missing the required `constant` attribute), `20618`
  (`initialAmount="oops"` on species `A` — not a valid number) and `10215` (the assignment rule
  `ar1` references `ghost` in its formula — an identifier the model does not declare). Each error
  also drags a `not-validated` lint on its element; both lints resolve with their cause.
- **Source:** **self-authored** for this repository (task GC9B). Nothing was copied from another
  source, so no third-party licence chain applies; the file's own header comment says the same.
  The base shape follows the library's own documented L3V2 requirements (the three required
  species booleans, `constant` on parameters, `constant="false"` on species references) so the
  planted issues are the ONLY issues: verified — the unrepaired document reports exactly the
  three planted rules plus their two `not-validated` lints, and repairing all three leaves
  **no issues found by the checks this library implements** (the walkthrough's completion
  criterion — the planted rule ids resolved — and a clean report coincide on this fixture).
- **Licence:** MIT, like the repository itself (the workbench's `LICENSE`).
- **Modifications:** n/a (authored, not copied).
- **Verified behaviour:** 5 issues when opened (20517, 20618, 10215, and the two
  `not-validated` lints); the side panel tracks the three planted rule ids and the document is
  clean once they are resolved. The e2e suite (`e2e/walkthrough.spec.ts`) repairs all three
  through the real editors (the inspector form, the raw malformed-value repair, the formula
  editor) and pins the clean end state.

## Models deliberately NOT bundled

`apoptosis_stable.sbml` and `model.sbml` (the other two top-level `test-inputs/` documents) are
**not** bundled: the library's provenance table names no BioModels entry for them (for
`apoptosis_stable.sbml` it records only that the file "was needed for a test"), so no clean
redistribution chain is on record. They can join the gallery only with a documented licence grant.
