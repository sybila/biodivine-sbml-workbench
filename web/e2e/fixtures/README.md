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
