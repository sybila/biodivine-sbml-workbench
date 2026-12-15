# API-FINDINGS — library API friction log

SPEC §10.4: whenever the app needs something the library or the bindings do not provide well,
record what the app needed, what exists, the workaround used, and the proposed library change with
its priority. This log is one of the main deliverables for the library maintainer.

Findings inherited from the bindings tasks (A1, A2) are seeded below — they were recorded during
the implementation of `biodivine-lib-sbml-wasm-sys` and are reproduced here because the workbench
is their primary consumer. New entries from C0 onward are appended at the bottom.

---

## Seeded from task A1 (bindings skeleton, hand-written classes)

1. **No custom JS error subclass from Rust** (CSP forbids `eval`, so the usual
   `Error.captureStackTrace`-style subclass construction is out). The layer throws plain `Error`
   instances carrying `name: "SbmlValueError" | "SbmlFreedError"` plus `attribute`/`raw`/`class`
   marker fields; consumers match on `err.name`, **not** `instanceof`. Workaround in the workbench:
   a `parseSbmlError()` helper in `web/src/lib/sbmlError.ts`. Proposed: ship a JS-defined error
   class alongside the bindings (candidate for a later A-task). Priority: low.
2. **`SId::try_get` reads a malformed identifier as *absent*** (`Ok(None)`), not an error; the
   binding distinguishes absent from broken with `get_raw()`. Proposed: a first-class "malformed"
   signal in the library's property API. Priority: medium (every consumer guesses today).
3. **`XmlList::get/remove/push/pop` panic on bad input**; the binding layer guards every call.
   Proposed: a `*_checked` set on `XmlList` mirroring `get_checked`. Priority: medium.
4. **`XmlDefault` is implemented for only 13 types**, while every wrapper has a derive-generated
   `new_empty`. The binding's child `create*` uses `new_empty` + `set_raw`. Proposed: `XmlDefault`
   for every `#[sbml_object]` type. Priority: low.
5. **`SbmlIssue::element()` returns `&biodivine_lib_xml_dom::Element`**, not the crate's
   `XmlElement` — the one place the raw XML type leaks through the object model. (The wasm layer
   wraps it back into `XmlElement`; the Rust-side asymmetry remains.) Priority: low.
6. **`RuleDescriptor` has no `package` field.** Workaround: `SbmlIssue.rulePackage()` in the sys
   layer derives it from the rule id prefix (spec §6.3 allows this until the library carries it).
   This is B3's "issue grouping" item. Priority: medium.
7. **`Sbml::validate` creates its own `CancellationCheck`**; no cancellation hook is reachable from
   a consumer. The workbench's timeout-supervisor model (spec §4.5) is the only cancellation
   available. Priority: informational.
8. **`js-sys` 0.3 has no `console` module** on this registry (0.3.107); the layer reaches
   `console.log` via `Reflect`. Minor, no workbench impact.

## Seeded from task A2 (manifest, dispatch, value types)

9. **`SbmlObject::matches_element` is a type test, not a dispatcher**; the most-specific order had
   to be derived by the generator from `XmlSubtype` declarations. Proposed: a public "the most
   specific type of this element" entry point. Priority: nice-to-have.
10. **Declared identity exists only as Rust constants** (rustdoc renders a constant without its
    value); the generator parses `#[sbml_object(..)]` declarations from source. Proposed: a public
    data table. Priority: medium.
11. **The per-member package origin lives inside accessor bodies**; the element/attribute tables
    are `pub(crate)`. Proposed: a public per-element attribute table. Priority: medium.
12. **Enumeration spellings have no public list** (only `CnType::ALL`); the manifest reads
    `Display`/`strum` spellings from source. Priority: low.
13. **`XmlProperty` does not expose its attribute's namespace.** Priority: low.
14. **Identifier syntax messages are not in the library** (`SId::try_from` does not name the
    pattern); the sys layer carries them. Priority: low.

## Seeded from the spec itself (known gaps, §2/§6.4)

15. **No source line/column numbers on elements** — needs `biodivine-lib-xml-dom` changes in
    another repository; out of scope (§6.4). The workbench locates issues in the object tree and
    the element's raw XML instead. Follow-up for the xml-dom maintainers.
16. **No infix formula text, in either direction** — fixed by B1 (task pending); until then the
    app shows formulas as XML or as a rendered MathML tree (C3).
17. **No way to list the users of an identifier or rename everywhere** — fixed by B2 (pending);
    "Used by" and rename refactoring (C6) wait for it.

## Findings from task C0 (the web scaffold)

*(appended as they arise during C0; see below)*

### C0-1. `XmlElement.path()` starts at the root tag, the spec example does not

SPEC §4.4 shows the path example `model/listOfSpecies/species[12]`; the binding's `path()` returns
`sbml/model/listOfSpecies/species[12]` (the root tag is included, and **every** segment except the
root carries its sibling index). Not a defect — the handle code must simply resolve whatever
`path()` answers — but the spec example should be corrected in the next SPEC revision, or the
binding's doc comment should quote the real shape. Priority: cosmetic.

### C0-2. No `summary`-shaped accessor: level/version throw when the attributes are missing

`SbmlDocument.level()`/`version()` return `Err` (a thrown `SbmlValueError`) when the root does not
carry `level`/`version` — correct for a broken document, but it means a "summary" request must
catch those errors per field rather than assume they exist (the workbench's `summary()` does, and
reports `level: null` / `version: null` instead of failing the whole request). A
`level_or_none()`-style accessor would remove the try/catch-per-field shape. Priority: low.

### C0-3. Manifest `packages()`-style gating needs the document, not the manifest

The manifest lists every class with its member `package` of origin, and `element.namespaces` lists
every published namespace; deciding "is this package declared in *this* document" needs
`SbmlDocument.packages()` at runtime. That works today, but note the quirk recorded in A2: the
manifest package name `mathml` is **not** an SBML package (gate only SBML names on declarations),
and the library module `constraint` is the `fbc` package. The workbench encodes both facts in
`web/src/lib/packages.ts`. Priority: informational (a manifest note would help future consumers).