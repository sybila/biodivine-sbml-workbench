# e2e fixtures

Test fixtures that are **not** bundled examples (they live under `web/public/examples/` with
their own provenance README). Each is self-authored for this repository — nothing is copied from
another source, so no third-party licence chain applies:

- `malformed_attributes.xml` — deliberately **not** well-formed XML (an unclosed `<species>`
  start tag). The library's parser rejects it with its own wording and position; the e2e test
  asserts that wording reaches the error dialog verbatim (spec section 8 F-OPEN).
- `qual_minimal_selfauthored.xml` — a minimal Level 3 Version 1 document declaring the typed
  `qual` package with one qualitative species. It drives the e2e check that the navigator shows a
  package section only when the document declares the package (spec section 7.1).
- `broken_values_selfauthored.xml` (task C1B) — a **well-formed** document whose attribute
  _values_ are malformed (`initialAmount="oops"`, `hasOnlySubstanceUnits="perhaps"`). It drives
  the "read a broken document" showcase: the typed getters throw `SbmlValueError` for exactly
  those fields, and the tables/inspector must show them raw with a red marker and the parse
  error while the rest of the object stays usable (spec section 8 F-INSPECT).
- `malicious_notes_selfauthored.xml` (task C1B) — a well-formed document whose species carries
  malicious XHTML notes (`<script>`, `onerror`, `javascript:` URL, external `<img>`) plus
  `bqbiol:`/`bqmodel:` RDF annotations and an SBO term. It drives the DOMPurify acceptance
  (the injected script must never run; the rendered DOM carries no payload — spec section 10.3)
  and the inspector's annotation/SBO rendering (spec section 8 F-INSPECT).
- `math_fallbacks_selfauthored.xml` (task C3) — a well-formed document whose rules exercise the
  formula renderer's verdicts in one file: a representable formula (control), a `<semantics>`
  wrapper, a `<gcd/>` operator outside the library's closed MathML subset, and a `rational`
  number literal whose `<sep/>` the formula tree cannot carry faithfully. It drives the
  raw-XML-with-explanation fallback and the failure-isolation check (spec section 8 F-MATH);
  its named species (`glucose` → "D-Glucose") also drives the ci label resolution.
- `inspector_notes_math_selfauthored.xml` (milestone M1 report) — a minimal valid Level 3
  Version 2 document whose reaction carries BOTH a kinetic law (a formula) and XHTML notes, the
  one shape the milestone screenshot of the inspector needs ("an object with a formula + notes").
  No bundled example and no `test-inputs/` fixture has an object with both (the only candidate,
  the qual `transition` of `apoptosis_stable.sbml`, has no recorded redistribution chain —
  decision D4 — so it is not used for committed screenshots). Validated: 0 issues, stable round
  trip. Opened by `scripts/take-screenshots.mjs` through the file picker.
- `readme_compartment_selfauthored.xml` (task C4 part 1) — the library README's own repair
  example ("Validate and repair a model" in `biodivine-lib-sbml/README.md`), reproduced verbatim:
  a model whose one compartment omits the required `constant` attribute, so validation reports
  rule 20517 (plus its not-validated note). The document is self-authored by the library (no
  third-party source, no licence chain). It drives the F-EDIT acceptance criterion "repairing
  the README example (missing `constant` on a compartment) through the form clears rule 20517".
- `table_export_selfauthored.xml` (task C4 part 2) — a minimal valid Level 3 Version 2 document
  whose species NAMES contain commas and double quotes (`Acetate, "bound"`,
  `Citrate, trans-aconitate`, plus a plain `Malate`). It drives the F-SAVE table CSV export
  acceptance end-to-end: the exported file must quote those fields per RFC 4180 (the advisor's
  condition "including at least one row with a comma/quote/newline" — newlines cannot occur in
  XML attribute values, so that case is unit-tested instead). Self-authored; no third-party
  source, no licence chain.
- `comp_chain_selfauthored.xml` (task C6) — a self-authored Level 3 Version 1 document with the
  `comp` package's chain references: a `comp:replacedElement` whose `comp:idRef` points at a
  parameter declared in a `comp:modelDefinition`, which the definition's own `rateRule`
  references by `variable` and by a MathML `<ci>`. It drives the reference features end-to-end:
  the "Used by" scan (including the sites inside a model definition — the B2-4 index gap), the
  rename refactoring with its `rewritten: false` chain site ("not rewritten (v1 scope)"), and
  the safe delete's dangling listing. Validated through the library: 0 issues. The SHAPE mirrors
  the library's typed-test fixture `test-inputs/comp/comp-21001-pass-00-01-sev1-l3v1.xml`
  (provenance recorded in the library's `test-inputs/README.md`), reduced to the chain
  references; no third-party document is copied, so no licence chain applies.
- `qual_transition_selfauthored.xml` (task C6) — a self-authored Level 3 Version 1 document
  declaring the typed `qual` package with two qualitative species and one transition whose
  input/output reference them. It drives the reference features on PACKAGE objects: the "Used by"
  sites of `qual:input` (carrier below the transition, owner walk landing on it), the D15 `@path`
  route form for a package object (API-FINDINGS C4-4 — and the empirical correction recorded
  there: the binding's `path()` emits LOCAL names even for prefixed elements). Validated through
  the library: 0 issues. Self-authored; no third-party source, no licence chain.
- `network_metabolites_selfauthored.xml` (task C7) — a self-authored Level 3 Version 2 metabolic
  model: five species (A, B, C, H2O, ATP — C in a second compartment), three reactions, seven
  species references in total. Two of its species are the spec's default currency metabolites
  (H2O, ATP), so the F-NET currency filter has something honest to hide; the modifier edge and
  the cross-compartment edge drive the graph's edge roles and compound parenting. Validated
  through the library: 0 issues (pinned by `e2e/network.spec.ts`). Self-authored; no third-party
  source, no licence chain.
- `layout_example_library.xml` (task C7) — a COPY of the library checkout's
  `test-inputs/test-layout/layout_example.xml` (byte-identical). Provenance, honestly: the
  library's `test-inputs/README.md` records NO third-party provenance for `test-layout/` — its
  files are hand-written minimal documents authored within this same project (the library is the
  workbench's upstream; both live under the same maintainer), and the copy carries no external
  licence chain. It is the layout fixture the F-NET "Use model layout" and F-PKG layout-drawing
  acceptance criteria name: 8 species glyphs, 3 reaction glyphs (each with a stored curve), 1
  compartment glyph, 8 text glyphs, 1 general glyph, and the `__s0` species that a reaction also
  references.
- `qual_basic_example_library.xml` (task C8) — a COPY of the library checkout's
  `test-inputs/test-qual/basic_example.xml` (byte-identical; SHA-256
  `2eab4d1c04936ad34fc12493fc0e56499d5697ed8395668e2e446b8552c2d1a4`). Provenance, honestly:
  the library's `test-inputs/README.md` records NO third-party provenance for `test-qual/` — its
  files are variants of the specification's own example
  (`sbml-level-3/version-1/qual/spec/Examples/phage_lambda.sbml`) with the published example's
  formula typos corrected to the declared spellings (`s_Cl`, `s_Cll`); the model id is
  `phage_lambda`. It is the clean qual fixture the F-PKG qual acceptance criteria name: 4
  qualitative species, 4 transitions, 5 function terms.
- `fbc_example_library.xml` (task C8) — a COPY of the library checkout's
  `test-inputs/test-fbc/example_fbc.xml` (byte-identical; SHA-256
  `b816ea95ae9d7fe63b51995e696558e735a67190fa74e8cbba7d15a63b73bb82`). Provenance, honestly:
  the library's `test-inputs/README.md` records NO third-party provenance for `test-fbc/` — its
  files are hand-written minimal documents authored within this same project (the Keating2019
  "tiny example" the document's own notes name). It carries the fbc content the F-PKG fbc
  acceptance criteria exercise: resolved flux bounds, an active objective, 5 gene products and
  4 gene-product associations (a single ref, an `and`, an `or` and a nested `or(and,and)`).
- `fbc_strict_library.xml` (task C8) — a COPY of the library checkout's
  `test-inputs/test-fbc/strict_model.xml` (byte-identical; SHA-256
  `5a3277f45e17f6f5151b48bbf0db37a510dd7ab850e5052fe9d1d6239b2b231c`). It is the SOURCE the
  library's `unreadable_attributes` test
  (`src/constraint/validation/tests/unreadable_attributes.rs`) synthesises its malformed
  variants from at test time; the copy itself is well-formed.
- `groups_example1_library.xml` and `groups_nested_library.xml` (task C8) — COPYs of the
  library checkout's `test-inputs/groups/groups_example1.xml` (SHA-256
  `001010f8528ee91a8be9d56c6f742a121bc37dac42166634e281aba7ba16f5cd`) and
  `test-inputs/groups/groups-nested-example.xml` (SHA-256
  `1406e3a40b0f96988d7b19d489ee8698411fa70d3f8a73446563dd1050698055`). Provenance: the
  library's `test-inputs/README.md` records both as copies of the Groups package examples that
  ship with the RelaxNG schema distribution of the specification repository
  (`RelaxNG/test-data/groups/`), with their hashes recorded there.
- `fbc_malformed_selfauthored.xml` (task C8) — SELF-AUTHORED, labelled per the D4/D11
  precedent: no third-party source, no licence chain. It materialises the MALFORMED-VARIANT
  shapes of the library's `unreadable_attributes` test (`fbc:strict` and `fbc:coefficient` set
  to `1 bad` — "neither an identifier nor a number nor a keyword") on top of the fbc view's
  other raw-value cases: a malformed `fbc:charge`, a flux-bound parameter with a malformed
  `value`, a bound naming no parameter, and two gene-product associations outside the printer's
  grammar (an unknown child element; a ref without its `geneProduct` attribute). Well-formed XML
  throughout; the library reads it (it reports issues — the fixture is deliberately not clean).
