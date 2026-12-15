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
2. **`SId::try_get` reads a malformed identifier as _absent_** (`Ok(None)`), not an error; the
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
16. **No infix formula text, in either direction** — fixed by B1 (`math::infix`, merged into the
    library's `integration/workbench` as `7b50834`) and reachable from JS through the A3 bridge
    (`MathNode.toInfix` / `MathNode.parseInfix`, merged as `7aad549`); the workbench's formula
    editor (C5) consumes it. Library-side findings that surfaced along the way: B1-1…B1-3 below.
17. **No way to list the users of an identifier or rename everywhere** — fixed by B2 (pending);
    "Used by" and rename refactoring (C6) wait for it.

## Findings from task C0 (the web scaffold)

_(appended as they arise during C0; see below)_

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
every published namespace; deciding "is this package declared in _this_ document" needs
`SbmlDocument.packages()` at runtime. That works today, but note the quirk recorded in A2: the
manifest package name `mathml` is **not** an SBML package (gate only SBML names on declarations),
and the library module `constraint` is the `fbc` package. The workbench encodes both facts in
`web/src/lib/packages.ts`. Priority: informational (a manifest note would help future consumers).

## Findings from task C1 (part 1: shell, opening, navigator, overview — GC1A)

### C1-1. Parser errors carry no line/column — only element names and character offsets

Spec section 8 F-OPEN asks for the parser error "with its location as reported". What
`biodivine-lib-xml-dom` reports is its own wording, which names the offending element
("element `<model>` is never closed", "expected `</model>`, but `</sbml>` was found") or a
**character offset** ("invalid attribute: position 25: ..."), never a line:column pair. The
workbench shows the message **verbatim** (the e2e asserts the parser's own wording reaches the
dialog; the unit test pins that no line number is invented) and says "the location as reported".
This is the same gap spec section 6.4 puts out of scope (source positions need
`biodivine-lib-xml-dom` changes in another repository); recorded here so the F-OPEN wording is not
read as a promise the parser cannot keep. Proposed (maintainer's call, out of C-scope): expose the
parse failure's byte offset and let consumers map it to line/column over the source text — the
workbench could do that mapping itself if the offset were public. Priority: medium (it is the one
place where "location as reported" undersells what the parser knows).

### C1-2. `packages()` lists only typed packages at _known_ URLs — declared packages can vanish

`SbmlDocument.packages()` answered `[]` for `Mukandavire2020.xml`, which declares the layout
package at `http://www.sbml.org/sbml/level3/version2/layout/version1` and the render package: the
library's URL table knows only `.../level3/version1/layout/version1` (the published L3V1 URL), so
the L3V2 declaration is unknown to it, and untyped packages (render, spatial) are "not in the list
at all" by design. A consumer that trusts `packages()` for the navigator's "package sections only
when declared" (spec section 7.1) would show nothing for that document. Workaround in the
workbench: the outline scans the root start tag's `xmlns:` declarations (plus the live root's
namespaced attributes) and classifies each URL against the manifest's namespace tables — known
typed URL → typed badge; known untyped (render/spatial) → untyped badge; anything else →
"not modelled" badge (honest, and it surfaces exactly this gap to the user). Proposed: a
`declared_namespaces()` accessor that reports every namespace the root declares, typed or not.
Priority: medium (the honest UI depends on it; the library's own `unmodelled-package` lint is the
typed counterpart).

### C1-3. `Model.getNotes()` is structure-sensitive; the workbench reads notes structurally

`Model.getNotes()` answered `undefined` for a document whose `<notes>` carries the XHTML namespace
directly on the `<notes>` element (`<notes xmlns="http://www.w3.org/1999/xhtml">…`), and returned
the element for a COPASI-shaped one (`<notes><body xmlns="…">…`). The workbench does not depend on
the typed getter: the navigator outline extracts the `<notes>` subtree structurally (any
`listOf`-free child named `notes` of the model), which works for every shape seen so far. Recorded
in case a future task wants the typed route. Priority: low.

### C1-4. Rules carry no `id` — an object index that keys on `id` undercounts them

SBML rules (`assignmentRule`, `rateRule`, `algebraicRule`) have no `id` attribute (they are
identified by their variable). The navigator's object index therefore indexes **every** item of
every `listOf*` container and lets `id` be null (the search simply cannot match a rule by
identifier until C6/B2 gives it references). Not a library gap — recorded because it shaped the
index design and will shape C1B's tables (a rules table cannot offer "select by id").
Priority: informational.

## Findings from task C1 (part 2: tables and inspector — GC1B)

### C1B-1. The typed dispatch answers the MOST specific class; the core attributes need `upcast()`

For `<species>` the generated dispatch answers `FbcSpecies` (the most specific match, the A2
convention), and that wrapper exposes only the `fbc` members — `getInitialAmount`/`getCompartment`
are not functions on it. The core attributes live on the base class, reachable through
`upcast()`. The workbench's inspector and table column reads therefore dispatch once, upcast, and
try the getter on both instances (most specific first, core upcast second), freeing both after
the page is built (`worker/document.ts`'s `typedContextFor`). This works, but it pushes a
bindings-internal convention into every consumer: a consumer that only calls `typed()` and reads
the documented manifest attributes gets `undefined` functions for most of them. Proposed (for the
maintainer's call; A-task scope): either have the generated subtypes inherit/expose the supertype's
property getters (the py-sys layer flattens views — the wasm layer could too), or give `typed()` a
documented "read any manifest attribute of the element" helper next to it. Priority: medium (it
is the one place where the thin-mirror principle and the dispatch convention disagree).

### C1B-2. Namespaced identifiers: the unqualified attribute reads miss `qual:id` and friends

Package attributes are namespaced, and the convenience accessor `XmlElement.attribute(name)`
(unqualified) answers `undefined` for them: the `<qual:qualitativeSpecies>` element's identifier
is only reachable through `attributes()` (which reports `namespaceUri`). The workbench reads
identifiers with a local-name scan fallback (`lib/outline.ts`'s `identifierOf`, used by the object
index, the table rows, the handle fallback and the annotation walk — the RDF `rdf:resource`/
`rdf:about` attributes are namespaced the same way). Not a defect — the data is all there — but
every consumer re-implements the same scan. Proposed: an identifier-aware convenience read
(`attribute_any_namespace(name)`) or a documented note that package identifiers are namespaced.
Priority: low.

### C1B-3. The manifest's attribute `type` is a union the consumer must understand

Spec section 5.5 allows `type` to be a primitive name or the enumeration object
(`{ type: "enum", name, values }`), and the generated manifest uses both (e.g. `Ci`'s
`representationType`). The workbench's manifest parser accepts the union
(`lib/manifest.ts`'s `manifestTypeSchema`). Recorded because a consumer that types `type` as a
plain string — the natural first guess — crashes on the first enumeration attribute. Priority:
informational (the spec is right; the surprise is only for readers who skipped §5.5).

## Findings from task C2 (the validation panel)

### C2-1. An issue's element handle carries no element kind — the UI derives it from the path

`SbmlIssue.element()` answers an `XmlElement` whose binding shape (`nodeId`, `path`, attributes)
has no local-name accessor in the handle the workbench crosses the boundary with, and the issue
itself reports no kind. The panel needs the element's kind for two things: the hash route
(`#/object/<kind>/<id>`, decisions D8/D15) and the badge/focus resolution of decision D16. The
workbench derives it by parsing the LAST segment of the structural path (`lib/issues.ts`'s
`elementKindOfPath`) — correct for the binding's path convention (API-FINDINGS C0-1), but it is
string surgery on an address that should be data. Proposed: let the issue conversion carry the
element's local name (one field on the protocol's issue, or a `localName()` the handle keeps).
Priority: low (the derivation is pinned by unit tests against the real path shapes).

### C2-2. The library's own `not-validated` lint derives the rule package `not`

The sys layer derives a rule's package from the rule-id prefix (seeded finding 6 — `RuleDescriptor`
carries no package). The lint id `not-validated` therefore reports `rulePackage: "not"`, and the
issues panel's package filter/grouping shows a package literally named "not" next to `core` and
`unmodelled`. It is honest (that IS the prefix) but reads like a bug to a user. Proposed: an
explicit package (or a display label) for the library's own diagnostics — e.g. `library` — carried
by the rule table rather than derived. Priority: low (cosmetic; the fix belongs with B3's
"issue grouping" item).

### C2-3. (cross-reference) No source positions — the gutter markers are a documented workaround

Finding 15 (spec section 6.4): elements carry no source line/column. C2's raw-XML gutter markers
therefore mark the lines of the LIBRARY'S RE-SERIALISATION of an element's subtree
(`XmlElement.toXmlString()`), not positions in the user's original file; the UI says so next to
the markers and `docs/ARCHITECTURE.md` §4b records the limitation. No new library change is
proposed here — this entry exists so a reader of the findings log understands what the markers
are and are not. Priority: informational.

## Findings from task C3 (formula display — F-MATH, display half)

### C3-1. The `MathNode` wrapper has no units accessor; the worker reads `sbml:units` off the raw element

The library's `Cn::units()` exists and reads the attribute by local name (the spec-required
spelling is `sbml:units`), but the A1 `MathNode` wrapper exposes `cnValue`/`cnType` only — no
units. The workbench's F-MATH display needs the units (the L3 style renders `3 mole`), so the
worker scans the node's raw element attributes for the local name `units`
(`DocumentSession.math`). Proposed: a `cnUnits()` on the wrapper (one line over `Cn::units`, or
the `SbmlUnits` reader), next to `cnType`. Priority: low (the workaround is pinned by unit and e2e
tests; the construct is rare — no bundled example or `test-inputs/` fixture uses it).

### C3-2. `cnValue` concatenates a `rational`/`e-notation` payload without the `<sep/>` position

`Cn::payload()` is the element's text content; for `<cn type="rational">1<sep/>2</cn>` it answers
`"12"` — the two tokens with the separator's position lost (the `sep` element is not text). A
renderer that printed the payload would show wrong math (`12` instead of ½), so the worker marks
any `cn` carrying a `sep` child `representable: false` and the UI falls back to the stored XML
(decision D21). No fixture in `test-inputs/` or the bundled examples uses the construct; the
self-authored `math_fallbacks_selfauthored.xml` pins the behaviour. Proposed: either a payload
reader that keeps the separator (e.g. answering the token pair, or the text with the separator
spelled), or a `cnTokens()` on the wrapper. Priority: low-medium (the fallback is honest, but a
formula editor — C5 — will hit the same wall and need a faithful reading).

### C3-3. (cross-reference) The operator-set exports live outside the manifest

`mathOperatorNames()`/`mathConstantNames()` are top-level wasm exports of the sys crate, not part
of the section 5.5 manifest the workbench already loads — so the renderer's exhaustiveness gate
(the C3 AC) reaches for them directly (`tests/operatorCoverage.test.ts`). That is fine for a test,
but a future consumer that wants the closed sets has to know two entry points. Proposed (only if
C5/C6 need it): carry the closed operator/constant/csymbol sets in `sbmlManifest()`. Priority:
low.

## Findings from library tasks B1 and A3 (the infix formula layer — LIBRARY-side, for the maintainer)

These three arose in the **library** repository during B1 (`src/math/infix/`) and A3 (the
`biodivine-lib-sbml-wasm-sys` bridge), on the `integration/workbench` chain (B1 merged `7b50834`,
A3 merged `7aad549`); the run's task log (GB1/GA3 blocks) relayed them here, per SPEC §10.4,
because they are library-side findings for the maintainer's API-friction review rather than
workbench workarounds. They are listed here so the maintainer reads the whole friction log in one
place; the C4/C5 sections below remain the workbench-side findings.

### B1-1. The `multi` package puts attributes on `ci` elements; the text form cannot carry them and `Ci` has no accessor

What was needed (B1's printer): a faithful text form of every formula. What exists: the `multi`
package decorates `<ci>` elements with `multi:speciesReference` / `multi:representationType`
attributes inside formulas (`test-inputs/multi/multi_example4.xml` carries two such formulas);
the infix text syntax has no spelling for element attributes, and the library's `Ci` exposes no
accessor for these multi attributes (`Ci::units` documents the same read-by-local-name pattern).
Workaround: the printer flags those formulas not-losslessly-editable (they are 2 of the census's
9 flagged formulas) and the A3 bridge reports them as verbatim-but-lossy offenders
(`opaque: false`, raw `xml` attached); the workbench's formula editor (C5) therefore opens the
raw-XML view for them — the correct behaviour, now pinned e2e. C8's multi views should read the
attributes off the raw element. Proposed: either `Ci`-level accessors for the multi attributes
(they are the multi package's domain, so this may belong in the multi module rather than the core
`Ci`), or a documented note that attribute-carrying `ci` elements are outside any text round trip.
Priority: low (the flag is honest and the fallback works; the gap only bites attribute-carrying
formulas).

### B1-2. The faithful readings (`cn` `sep` position, `sbml:units`) live behind the raw element, not the public accessors

What was needed (B1's printer and parser): the exact payload of a two-token `cn` including the
`<sep/>` position, and the `sbml:units` value of a `cn`. What exists: `Cn::payload()`
concatenates the text content (`1<sep/>2` reads as `"12"` — the separator position is lost), and
the A1 wasm wrapper had no units accessor at all (the C3 work hit both walls: API findings C3-1
and C3-2). Workaround (library-side): inside the crate, `math::infix` reads both off the element's
children/attributes directly — the printer parses children, not `text_content`. **A3 went further
and resolved the wrapper gap**: the bridge calls `infix::print`/`infix::parse` directly (the
faithful path) and adds `MathNode.cnUnits()` (the `sbml:units` value by local name), so a JS
consumer no longer needs the raw-element scan for units. Residual gap: a public payload reader
that keeps the `sep` position (or `cnTokens()`, as C3-2 proposed) is still absent — the infix
layer does not need it any more, but an independent renderer still does. Proposed: land C3-2's
reader, or document `infix` as the only faithful formula reading. Priority: low (workarounds are
pinned; the construct is rare).

### B1-3. `Cn::type_().get()` panics on a malformed `type`

What was needed (B1's printer): a non-panicking reading of a `cn`'s type attribute so the census
sweep could classify EVERY formula without a trap. What exists: the library documents (rule
10207) that a malformed `type` is a validation issue, and the typed getter `get()` panics on it —
the same shape as the `SId`/property panics the binding layer already guards everywhere.
Workaround: the infix layer uses `get_checked()` and flags the formula (the A2 generator had
already deferred the same member for the same reason). Proposed: nothing beyond what the binding
layer does — keep the `get`/`get_checked` split and let generated wrappers expose only the
checked semantics (already the py-sys and wasm-sys rule); worth knowing that `Cn::type_` is a
second instance of the pattern beyond identifiers. Priority: low (guarded in every consumer;
the trap cannot reach the app).

## Findings from task C4 part 1 (the editing surface — GC4A)

### C4-1. The binding layer defers every constructor, so an editor must bring its own Rust

The sys crate's generator defers 287 members to C4 — the typed constructors (`Species::new(doc,
&id, &compartment)`, the `XmlDefault` family), the lookups and the `SbmlObject::CONSTRUCT`
pointer — and the generic `XmlElement` wrapper has no child-creation or detach method. A consumer
that wants to CREATE objects therefore has no bound surface at all: `SbmlList.insert` needs an
instance, and no bound code can produce a fresh one. The workbench resolved this with app-specific
Rust helpers in its own `wasm/` crate (spec section 4.4 allows it; decision D22 records the
choice and the text-transport rationale). For the maintainer: if a second consumer ever needs
editing, the constructors deserve a binding of their own (the generator's `constructor`,
`xml-default`, `lookup` and `associated-fn-pointer` deferral rows are the work list); until then
this finding explains why the workbench's wasm crate carries a direct `biodivine-lib-sbml`
dependency. Priority: medium (nothing is blocked; the helpers work).

### C4-2. The typed constructors do not produce documents that validate cleanly in L3V2

`Species::new(document, id, compartment)` sets exactly `id` and `compartment`; the library's own
validator then reports `20623` for the three L3V2-required booleans (`hasOnlySubstanceUnits`,
`boundaryCondition`, `constant`), and a `speciesReference` built by hand reports `21116` for the
required `constant`. `Reaction::new` sets `id` + `reversible` (clean). The workbench's create
dialog therefore supplies the L3V2 defaults itself (`false` for the flags, `true` for
`reversible`, `constant="false"` on every reference it builds) — the AC "no validation issues
for the created objects" is met by the dialog, not by the constructors. Proposed: either the
constructors write the L3V2 defaults (they are the crate's own target level), or their docs state
plainly that a freshly constructed species is not yet valid and point at the required-attribute
rules. Priority: medium — this is the kind of friction spec section 1 wants the app to surface.

### C4-3. The generic `XmlElement` wrapper has no detach / child-creation / deep-clone

`remove`, `duplicate` and `move` need node-graph operations the A1 wrapper does not carry (the
xml-dom `Node` has `detach`/`insert_child`/`deep_clone`, and the library's `XmlElement` reaches
them, but only from Rust inside the library's own crate graph). The workbench's helpers go
through the library re-exports + `biodivine-lib-xml-dom` directly (D22). If the sys crate ever
grows an editing surface, these three are the minimal additions; they are also the operations
any future WASM consumer of the library will need. Priority: low-medium (pairs with C4-1).

### C4-4. Structural paths carry qualified tag names; the TS path parser does not accept colons

`XmlElement.path()` builds segments from `tag_name()`, which is the QUALIFIED name — a package
element's segment is `qual:transition[3]`. The workbench's `lib/structuralPath.ts`
`SEGMENT_PATTERN` does not accept `:` (it was written for the core elements the viewer walked),
so `parsePath` throws on a package element's path — the D15 `@path` selection form would fail for
those objects. The C4 edit surface sidesteps it (the worker takes the path form unparsed and lets
the Rust helper resolve it), but the selection routes and the handle fallback will meet it in C6/C7
when package objects become selectable by path. Proposed: extend `SEGMENT_PATTERN` to
`([A-Za-z_][\w.-]*:)?[A-Za-z_][\w.-]*` and teach `resolveSegments` to compare qualified names.
Priority: medium (a real gap, currently unreachable in the shipped routes).

---

## Findings from task C5 (the formula editing — F-MATH editing half, GC5)

### C5-1. `cnValue` returns the UNTRIMMED payload; the A3 normalisation says "normalised"

The A3 structural-equality criterion (and the library's documented round-trip normalisation)
ignores "whitespace around the ci/cn/units texts": a `<cn type="integer"> 4 </cn>` and a
`<cn>4</cn>` denote the same formula. The wrapper's `cnValue()` returns the raw payload
(`" 4 "` — untrimmed), while `ciName()`/`csymbolName()` return the trimmed symbol. A consumer
implementing the documented structural-equality comparison over the accessors (the C5 sweep does,
`tests/formulaSweep.test.ts`) must trim the `cn` payload itself or every padded fixture formula
fails the comparison — the first sweep run did exactly that (`comp-21001-...`: `4 * p80 + 3`).
Proposed: trim the `cn` payload in `cnValue()` (matching `ciName`), or expose a documented
`cnPayloadNormalised()`. Priority: low (the workaround is one `.trim()`; the inconsistency is the
surprise). The C3-2 finding (the `sep` position) is unaffected — the sweep compares the same
lossy reading on both sides, and the library's own property test pins the true equality.

### C5-2. The library models MORE formula sites than the spec's F-MATH list; the edit op serves all of them

Spec section 8 F-MATH names "kinetic laws, rules, assignments, constraints and event triggers".
The library's object model has five more `<math>` sites: `parameterRule`, `eventAssignment`,
`initialAssignment`, the qual `functionDefinition`/`functionTerm`, and the arrays `index` (the C5
census over `test-inputs/` exercises all of them — 51 functionDefinition and 78 functionTerm
formulas alone). The `setMath` op's field check therefore accepts the FULL site set (tag-name
whitelist in `wasm/src/edit.rs`), and the inspector exposes every field `mathFieldsOf` finds.
Recorded here so the mismatch is not read as an invention: the wider set is what makes the
exhaustive census sweep (235 formulas) possible through the one editing path. No library change
proposed; a spec-wording follow-up at most.

### C5-3. (workbench-side fix, recorded for the log's completeness) list-hosted formula fields

An `<event>`'s `eventAssignment` sits inside `listOfEventAssignments`, so its `<math>` was one
level deeper than the C3-era `mathFieldsOf`/field-walk scanned: the field was invisible in the
inspector and unaddressable by `read.math`. Fixed workbench-side (the field walk resolves segments
through `listOf*` containers; `mathFieldsOf` names fields after the list ITEM). Also confirmed
while fixing it: SBML gives an event a single DIRECT `<trigger>` child — there is no
`listOfTriggers` (the library's validator reports one as an unknown child, rule 10102); a
fixture the C5 work first authored with one was the discovery. No library change.
