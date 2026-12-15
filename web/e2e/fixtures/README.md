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
