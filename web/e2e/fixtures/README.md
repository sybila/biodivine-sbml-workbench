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
- `comp_eg_replacement_library.xml`, `comp_eg_ports_library.xml`, `comp_21001_library.xml`
  (task C8 part 2) — COPYs of the library checkout's `test-inputs/comp/eg-replacement.xml`
  (SHA-256 `760f7ec2c7e5ca608a77c800094c2f327fbc3b37dde19769bdd7ed6e2a008c82`),
  `test-inputs/comp/eg-ports.xml` (`e582d12b01019eec5117c54e7c151044e189fc3460ec5b6677776576577e51b9`)
  and `test-inputs/comp/comp-21001-pass-00-01-sev1-l3v1.xml`
  (`2e52a772a9900f8a34091d99b73a866b37911d09f19dd226f8c95dae05425324`). Provenance: the
  library's `test-inputs/README.md` records `eg-replacement.xml` and `eg-ports.xml` as copies of
  the sources of release 3 of the comp Version 1 specification
  (`sbml-level-3/version-1/comp/spec/figs/`) and `comp-21001-...` as a document of the SBML
  syntactic test suite, with their hashes recorded there. They are the comp fixtures the F-PKG
  comp acceptance criteria exercise: the replacement-rich figure (both replacement spellings,
  ports, two submodels), the external-model-definition figure, and the L3V1 syntactic document
  with the chain reference the task brief names.
- `multi_example4_library.xml`, `distrib_example1_library.xml`, `arrays_example1_library.xml`,
  `dyn_example1_library.xml`, `req_example1_library.xml` (task C8 part 2) — COPYs of the
  library checkout's `test-inputs/multi/multi_example4.xml` (SHA-256
  `572880ecd10bbff3c1f05ee970f11704a1f0d968aaba527613d510e873e9a9b6`),
  `test-inputs/distrib/distrib-example1.xml` (`7f77e090637facbfe1477f272f02b099f7ff7d272308c450f5c2c51cdabf4022`),
  `test-inputs/arrays/arrays-example1.xml` (`4d02d50e11d61a9f834fbf7918ec81f9ebc444548f859c0bd92be468e2d82bb8`),
  `test-inputs/dyn/dyn-example1.xml` (`51300f8db0d515a4540778b78b56e8b2d9f576051a61a59d5df5fe7c79ba44af`)
  and `test-inputs/req/req_example1.xml`
  (`a120e381e82516b394d96f65f9cec83be91a3d91477b7ce48766049b5f8a6889`). Provenance: the
  library's `test-inputs/README.md` records all five as copies of the RelaxNG schema-distribution
  test data of their packages (`RelaxNG/test-data/<pkg>/`), with their hashes recorded there.
  They drive the generic package tables sweep (the F-PKG distrib/arrays/dyn/req/multi items):
  multi carries the model-level `multi:listOfSpeciesTypes` list and the `<ci multi:...>`
  formulas the not-lossless verdict flags; the other four carry their package content on core
  objects (distrib inputs and drawFromDistribution on function definitions, dimensions/indices on
  compartments and species, the two event extensions on events, changed maths on a function
  definition). `multi_example4_library.xml` is REUSED byte-identically by the task C10.2.2 multi
  view suite (`e2e/multiView.spec.ts`): its ci-annotation formulas and its 4 species types are the
  honest-degradation and counts pins there — no second copy was made.
- `multi_example2_library.xml` (task C10.2.2) — COPY of the library checkout's
  `test-inputs/multi/multi_example2.xml` (SHA-256
  `cd5e57de485ee6d5e4d776f7b72a781835a64e69818e1686bfdb35288c2c7213`, matching the hash the
  library's `test-inputs/README.md` records for it). Provenance: the library README records it as
  a verbatim copy of `RelaxNG/test-data/multi/multi_example2.xml` — the one multi example that
  groups states with a `subListOfSpeciesFeatures`, and a deliberately PARTIAL model (it names
  species types it does not declare: `st_EGFR`, `st_A`), which the library README records as "the
  negative case of the reference checks". It is the richest bundled multi fixture for the F-PKG
  multi view (`e2e/multiView.spec.ts`): species types with instances and component indexes,
  feature types with possible values (`U`, `P`), species features inside subLists, outward binding
  sites, compartment `multi:isType` annotations, AND the unresolved `multi:speciesType`
  references the view must mark honestly instead of linking.
- `multi_empty_selfauthored.xml` (task C10.2.2) — SELF-AUTHORED, labelled per the D4/D11
  precedent: no third-party source, no licence chain, nothing downloaded at test time. A minimal
  Level 3 Version 1 document that DECLARES the multi package (`xmlns:multi` on the root +
  `multi:required="true"`, the value the package's own rule multi-20103 demands) and carries NO
  multi content at all: no `multi:listOfSpeciesTypes`, no species features, no outward binding
  sites, no compartment type annotations, no ci annotations. It pins the honest EMPTY state of the
  dedicated multi view (`present: false` — a fact, never an error): the view says the package is
  declared and the content is absent, instead of inventing claims. Known and intended: declaring
  the package makes its content rules apply to the existing objects — the fixture's compartment
  carries no `multi:isType`, so the library reports its isType rules on this document;
  `tests/multiViews.test.ts` pins exactly what the library reports (recorded, not silenced). The
  dedicated view reports CONTENT; the issues panel reports the rules.
- `spatial_raw_selfauthored.xml` (task C8 part 2) — SELF-AUTHORED, labelled per the D4/D11
  precedent: no third-party source, no licence chain. A minimal Level 3 Version 2 document
  declaring the `spatial` package (`xmlns:spatial` + `spatial:required="false"`) with one element
  in the package's namespace (`spatial:region` — a SELF-AUTHORED spelling: the Spatial package is
  untyped in the library, so no specification content model is exercised or claimed). It drives
  the spatial raw-XML section's e2e: `test-inputs/` carries NO spatial fixture (the gap is
  recorded in `docs/API-FINDINGS.md`, C8B-2), and the library reports exactly one issue on the
  document — its `unmodelled-package` lint, which the raw section shows.
- `diff_baseline_selfauthored.xml` and `diff_comparison_selfauthored.xml` (task C10.1.1) —
  SELF-AUTHORED, no third-party source, no licence chain: a small Level 3 Version 2 pair whose
  differences are known and small (the comparison removes `s_gone`, adds `s_new`, renames the
  model, moves `p1`'s value 3 → 4, and makes `s1`'s `initialAmount` malformed — `"oops"`). They
  drive the F-DIFF e2e: the diff table through the File menu's "Compare with…" entry, the
  paste path, the malformed-comparison parse error, and the single-document invariant through
  the `window.sbmlWorkbench` oracle (spec section 8 F-DIFF; decision D56).
- **Share-link documents (task C10.1.2)** — the F-SHARE e2e does NOT commit fixtures: its
  near-threshold and oversized documents are generated in-process by the deterministic generator
  `web/scripts/generate-share-model.mjs` (a seeded mulberry32 PRNG over the 62-character
  alphanumeric alphabet — high-entropy species names, so a ~450 KB document reaches the
  204 800-byte gzip band while staying parseable). The generator's header records the calibration
  (1410 species → 203 858 gzip bytes, just under the limit; 1420 → 205 298, just over); decision
  D60. The documents ride the file input as buffers; a generated file, if written at all, lands
  under the gitignored `web/test-results/`. Nothing is downloaded at test time; no third-party
  source, so no licence chain applies.
- `annotation_reorder_selfauthored.xml` (task C10.3.1) — SELF-AUTHORED, no third-party source,
  no licence chain: a minimal Level 3 Version 2 document driving both halves of the task in one
  file — species `alpha` carries a canonical bqbiol annotation with TWO statements (one
  identifiers.org-mapped resource, one plain URN; species `beta`/`gamma` carry none), and the
  three species sit in a known order for the inspector's up/down reordering controls.
  Deliberate imperfection: `beta` omits the required `constant` attribute, so the library reports
  rule 20623 on it (plus its not-validated companion) — the issue the badges key off while the
  reorder tests move it (spec section 8 F-EDIT "Edit annotations (P2)" + "Reorder within a
  list").
- `report_hostile_selfauthored.xml` (task C10.3.2) — SELF-AUTHORED, no third-party source, no
  licence chain: the self-contained HTML model report's hostile-string fixture (spec section 8
  F-SAVE P2; decision D67). Every model-sourced string the report renders carries an HTML-hostile
  payload, escaped the way XML requires: the model/compartment/species/parameter NAMES, one
  species ID that is a full `<script>` payload (an invalid SId on purpose — the library reads
  documents that violate the specification and reports them), a hostile `rdf:resource` and a
  hostile `dc:creator` text, and model NOTES carrying the malicious-XHTML set (script, external
  `img` with `onerror`, an `onclick` paragraph, a `javascript:` link; the `style="url(...)"`
  surface is deliberately absent — the app's own notes rendering would log a CSP-blocked console
  error on the page that opens the fixture, and the report's extra `style`-forbidding is pinned
  by the unit test instead).
  The e2e proves the exported report escapes every one of them and loads nothing external; the
  notes are rendered SANITISED (the report's DOMPurify configuration, decision D67).
