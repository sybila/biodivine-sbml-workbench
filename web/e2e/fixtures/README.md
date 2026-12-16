# End-to-end test fixtures

The documents the Playwright suites open. The bundled example models live in
`web/public/examples/` with their own README. Every fixture here is either written for this
repository (`*_selfauthored.xml`, and `malformed_attributes.xml`), with no third-party source, or
a byte-identical copy of a fixture of `biodivine-lib-sbml` (`*_library.xml`), whose
`test-inputs/README.md` records where it comes from. Nothing is downloaded at test time.

## Written for this repository

- `malformed_attributes.xml`: not well-formed XML (an unclosed `<species>` start tag); the
  parser's message must reach the error dialog unchanged.
- `qual_minimal_selfauthored.xml`: declares `qual` with one qualitative species; the navigator
  shows a package section only for a declared package.
- `broken_values_selfauthored.xml`: well-formed, with malformed attribute values
  (`initialAmount="oops"`, `hasOnlySubstanceUnits="perhaps"`) that the tables and the inspector
  show raw and correctable while the rest of the object stays usable.
- `malicious_notes_selfauthored.xml`: notes with `<script>`, `onerror`, a `javascript:` link and an
  external image, plus RDF annotations and an SBO term; the injected script must never run.
- `math_fallbacks_selfauthored.xml`: formulas the renderer must handle: a representable one, a
  `<semantics>` wrapper, a `<gcd/>` outside the library's MathML subset, and a `rational` literal
  the formula tree cannot carry faithfully; `glucose` is named "D-Glucose" for the label lookup.
- `inspector_notes_math_selfauthored.xml`: a valid model whose reaction has both a kinetic law and
  notes.
- `readme_compartment_selfauthored.xml`: the repair example of the library's README, a compartment
  without the required `constant` (rule 20517), repaired through the form.
- `table_export_selfauthored.xml`: species names with commas and quotes, which the CSV export must
  quote.
- `comp_chain_selfauthored.xml`: a `comp:replacedElement` whose `comp:idRef` names a parameter of a
  model definition, used there by a rate rule's `variable` and a `<ci>`; drives the reference list,
  the rename (with its chain site listed but not rewritten) and the safe delete. Valid.
- `qual_transition_selfauthored.xml`: a qual transition whose input and output name two
  qualitative species; drives the references of package objects. Valid.
- `network_metabolites_selfauthored.xml`: five species (two of them the default currency
  metabolites H2O and ATP, one in a second compartment) and three reactions with a modifier; drives
  the network graph. Valid.
- `fbc_malformed_selfauthored.xml`: fbc content with malformed values (`fbc:strict` and
  `fbc:coefficient` set to `1 bad`, a malformed `fbc:charge`, a bound parameter with a malformed
  value, a bound naming no parameter, two gene-product associations outside the printer's grammar).
- `multi_empty_selfauthored.xml`: declares `multi` (with `multi:required="true"`) and has no multi
  content; the multi view must report the empty state. The library reports its `isType` rules on
  the compartment, as it should.
- `spatial_raw_selfauthored.xml`: declares the untyped `spatial` package with one element, shown in
  the raw-XML section; the library reports only its `unmodelled-package` lint.
- `diff_baseline_selfauthored.xml`, `diff_comparison_selfauthored.xml`: a pair with known
  differences (a species removed, one added, the model renamed, a parameter value changed, one value
  made malformed) for the document comparison.
- `annotation_reorder_selfauthored.xml`: species `alpha` has two annotation statements (one mapped
  to identifiers.org, one plain URN), and three species in a known order for reordering; `beta`
  omits `constant` (rule 20623) so that a moved row carries an issue badge.
- `report_hostile_selfauthored.xml`: every string the HTML report renders carries an HTML payload
  (names, a `<script>` species id, an `rdf:resource`, a `dc:creator`, malicious notes); the report
  must escape all of them and load nothing.

The share-link tests generate their near-limit and oversized documents in-process with
`web/scripts/generate-share-model.mjs` (a seeded generator, calibrated around the 200 KB gzip
limit) instead of committing them.

## Copies of library fixtures

| Fixture                           | Library path                                           | SHA-256                                                            |
| --------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------ |
| `layout_example_library.xml`      | `test-inputs/test-layout/layout_example.xml`           | `bf872aa2dfa89da6ef084f2fcb8913bc3d01840c793e2232ccbd27e5ceaef9b0` |
| `qual_basic_example_library.xml`  | `test-inputs/test-qual/basic_example.xml`              | `2eab4d1c04936ad34fc12493fc0e56499d5697ed8395668e2e446b8552c2d1a4` |
| `fbc_example_library.xml`         | `test-inputs/test-fbc/example_fbc.xml`                 | `b816ea95ae9d7fe63b51995e696558e735a67190fa74e8cbba7d15a63b73bb82` |
| `fbc_strict_library.xml`          | `test-inputs/test-fbc/strict_model.xml`                | `5a3277f45e17f6f5151b48bbf0db37a510dd7ab850e5052fe9d1d6239b2b231c` |
| `groups_example1_library.xml`     | `test-inputs/groups/groups_example1.xml`               | `001010f8528ee91a8be9d56c6f742a121bc37dac42166634e281aba7ba16f5cd` |
| `groups_nested_library.xml`       | `test-inputs/groups/groups-nested-example.xml`         | `1406e3a40b0f96988d7b19d489ee8698411fa70d3f8a73446563dd1050698055` |
| `comp_eg_replacement_library.xml` | `test-inputs/comp/eg-replacement.xml`                  | `760f7ec2c7e5ca608a77c800094c2f327fbc3b37dde19769bdd7ed6e2a008c82` |
| `comp_eg_ports_library.xml`       | `test-inputs/comp/eg-ports.xml`                        | `e582d12b01019eec5117c54e7c151044e189fc3460ec5b6677776576577e51b9` |
| `comp_21001_library.xml`          | `test-inputs/comp/comp-21001-pass-00-01-sev1-l3v1.xml` | `2e52a772a9900f8a34091d99b73a866b37911d09f19dd226f8c95dae05425324` |
| `multi_example2_library.xml`      | `test-inputs/multi/multi_example2.xml`                 | `cd5e57de485ee6d5e4d776f7b72a781835a64e69818e1686bfdb35288c2c7213` |
| `multi_example4_library.xml`      | `test-inputs/multi/multi_example4.xml`                 | `572880ecd10bbff3c1f05ee970f11704a1f0d968aaba527613d510e873e9a9b6` |
| `distrib_example1_library.xml`    | `test-inputs/distrib/distrib-example1.xml`             | `7f77e090637facbfe1477f272f02b099f7ff7d272308c450f5c2c51cdabf4022` |
| `arrays_example1_library.xml`     | `test-inputs/arrays/arrays-example1.xml`               | `4d02d50e11d61a9f834fbf7918ec81f9ebc444548f859c0bd92be468e2d82bb8` |
| `dyn_example1_library.xml`        | `test-inputs/dyn/dyn-example1.xml`                     | `51300f8db0d515a4540778b78b56e8b2d9f576051a61a59d5df5fe7c79ba44af` |
| `req_example1_library.xml`        | `test-inputs/req/req_example1.xml`                     | `a120e381e82516b394d96f65f9cec83be91a3d91477b7ce48766049b5f8a6889` |

The layout, qual and fbc fixtures are minimal documents written within the library project (the
qual one is a corrected variant of the qual specification's phage lambda example); the groups,
multi, distrib, arrays, dyn and req fixtures come from the RelaxNG test data of the SBML
specification repository, the comp figures from the comp specification's sources, and
`comp_21001` from the SBML syntactic test suite.
