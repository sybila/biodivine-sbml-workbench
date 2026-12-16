# Bundled example models

The models the example gallery offers. Only models that may be redistributed are bundled; this file
records, for each one, where it comes from, why it may be redistributed and whether it was changed.
The two BioModels-derived documents are copies of fixtures of `biodivine-lib-sbml`, whose
`test-inputs/README.md` records their provenance in more detail.

## `cholesterol_metabolism_and_atherosclerosis.xml`

- **What it is:** a 322 kB Level 3 Version 2 core model, the largest fixture of the library: a
  merge of a whole-body cholesterol metabolism model (`BIOMD0000000434`) with an atherosclerosis
  model (`MODEL1002160000`), exported by COPASI and citing `pubmed/23046614`.
- **Source:** copied verbatim from `biodivine-lib-sbml/test-inputs/`, where it entered with commit
  `084d2bf` and was brought to Level 3 Version 2 in `29cdfa6`.
- **License:** the curated BioModels entries it is built from are CC0. The library's copy carries
  no license grant of its own, so this position rests on the BioModels entries; replacing the file
  with a fresh BioModels download is a one-file change if that is ever preferred.
- **Modifications:** none. SHA-256:
  `083821fc64f680405e5dba06d9e3e2244f73acb0cb8c75ac5a59a45e1ab307bb`.
- **Behavior:** the library reports 300 issues on it (150 errors, 150 infos), which the smoke
  end-to-end test checks.

## `Mukandavire2020.xml`

- **What it is:** a 42 kB Level 3 Version 2 core model ("Mukandavire2020 - SEIR model of early
  SARS-CoV-2 transmission in South Africa", `BIOMD0000000978`), exported by COPASI. It declares the
  typed `layout` package (under the Level 3 Version 2 alias URL that libSBML-based tools write) and
  the untyped `render` package, so one document shows both kinds of package support.
- **Source:** copied verbatim from `biodivine-lib-sbml/test-inputs/`, where it entered with commit
  `1bb851b` and was brought to Level 3 Version 2 in `29cdfa6`.
- **License:** CC0, as a curated BioModels entry; as above, the library's copy carries no grant of
  its own.
- **Modifications:** none. SHA-256:
  `8ba12dabb8c2171078c4e98efa2d283786885f2dce8ca7571a3a2f4f591dde8e`.

## `level1_minimal_selfauthored.xml`

- **What it is:** a minimal SBML Level 1 Version 2 document (one compartment, two species, one
  parameter). The library does not model Level 1, so the document shows how the workbench handles
  that: it opens read-only, with the library's `unmodelled-level` notice.
- **Source:** written for this repository. **License:** MIT, like the repository.
- **Behavior:** the library reads it as Level 1 Version 2, resolves no object model and reports one
  issue, the `unmodelled-level` lint (info). The end-to-end suite checks all three.

## `fix_broken_model_selfauthored.xml`

- **What it is:** a small Level 3 Version 2 model with three deliberate errors, the example of the
  guided repair: rule `20517` (the compartment lacks the required `constant`), rule `20618`
  (`initialAmount="oops"` on species `A`) and rule `10215` (the assignment rule `ar1` uses `ghost`,
  which the model does not declare). Two of the errors also cause a `not-validated` lint on their
  element, which goes away with its cause.
- **Source:** written for this repository. **License:** MIT, like the repository.
- **Behavior:** five issues when opened; repairing the three errors leaves no issues found by the
  checks the library implements. `e2e/walkthrough.spec.ts` repairs them through the real editors
  and checks the clean result.

## Models not bundled

`apoptosis_stable.sbml` and `model.sbml`, the other two top-level documents of the library's
`test-inputs/`, are not bundled: their provenance names no BioModels entry, so there is no
redistribution right on record for them.
