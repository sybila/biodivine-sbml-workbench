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

**Correction (task C6, measured on the built module):** the premise does NOT hold on the current
build. `tag_name()` answers the LOCAL name for package elements too: the binding's `path()` for
`qual:transition` is `sbml/model[0]/listOfTransitions[2]/transition[0]` (and `prefix()` answers
`qual`), and the references bridge's site paths are local names as well
(`.../listOfReplacedElements[0]/replacedElement[0]` for a `comp:replacedElement`). The D15 `@path`
route form therefore already selected package objects before C6 — `e2e/references.spec.ts` pins
that end to end now (the qual fixture). The proposed parser extension LANDED anyway (task C6:
qualified segments parse, and a qualified segment matches `prefix:localName` exactly while an
unqualified one keeps the local-name behaviour) as robustness for a future qualified path or a
hand-written qualified route; all pre-C6 path tests stayed green. Priority: done (correction
recorded; no library change proposed — `tag_name()`'s local-name behaviour is consistent with the
`path()` doc comment "every segment is a local name").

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

## Findings from task B3 (the small library helpers — SPEC §6.3)

Task B3 investigated the four candidates of SPEC §6.3 and implemented only where the gap was
real. Each verdict below cites its evidence: a probe run recorded in
`/sandbox/scratch-gb3-probe/` (a scratch crate with a path dependency on the library), a test
name, or a code reference. One candidate became library code (B3-4, merged into
`integration/workbench` @ `72b15a7`, branch `feat/wasm-sys-helpers` @ `ee05a2f`); the other
three are recorded as already covered or out of scope, with the reason.

### B3-1. Enable a package on a document — VERDICT: already covered (the library helper exists)

**What was needed:** C8B's "enable package" flow (SPEC F-EDIT P1). The workbench's create op
already anticipates it: `wasm/src/edit.rs` refuses a prefixed kind whose namespace is not
declared — "enable the package first (that control lands with task C8)".

**What exists:** `Sbml::activate_package(NS_*)` — public, documented, doctested, and already
bound in Python (`document.activate_package`). It declares the package's conventional prefix on
the `<sbml>` element and sets `<prefix>:required="false"` unless the attribute already says
`"true"` (it then keeps it). The typed write path calls it automatically: writing a package
property or child through the property/child layer activates the package before the name is
built (`src/xml/impl_sbml_property.rs`, `src/xml/impl_sbml_child.rs`).

**The empirical check SPEC §6.3 asks for** (probe 1, `/sandbox/scratch-gb3-probe/probe-output.txt`):
adding a `QualitativeSpecies` to a fresh `Sbml::default()` L3V2 document through the typed API
(`QualitativeSpecies::new(doc, id, compartment, constant)` + push into `model.qual_species()`)
yields `xmlns:qual="…/qual/version1"` and `qual:required="false"` on the root, and `validate()`
reports **0 issues** — the document is valid as built. Even `new_empty` + push activates the
package (the list container's write path does it). `activate_package(NS_QUAL)` alone on a fresh
document declares the namespace and sets `required="false"`; an existing `required="true"`
survives it; all ten typed packages activate cleanly (probe 1d–1f).

**The nuance C8B must know:** five packages carry a rule that REQUIRES `required="true"` —
`arrays-10203`, `comp-20212`, `distrib-20103`, `dyn-10203`, `multi-20103`. Probe 1f activated
all ten packages with the default `false` and got exactly those five errors; `fbc`, `qual`,
`groups`, `layout` and `req` have no such rule (either value is valid for them). An
enable-package flow that always wrote `false` would produce documents failing those five rules.

> **Correction (task C8 part 2 — see C8B-1 below):** the probe tested only the DEFAULT value, so
> it missed the two packages whose rule demands `"false"`: **groups-20103** and **req-10103**.
> "Either value is valid" holds for qual, fbc and layout ONLY; groups and req are locked to
> `"false"` by their own rules. The C8 part 2 helper enforces the three-way policy (ruleTrue /
> ruleFalse / either) derived from the library's value rules, and the parameterised test over all
> ten packages pins it in BOTH directions.

**What C8B can call:** the sys crate does not expose `activate_package` (its `SbmlDocument` has
no such method, and the generic `XmlElement` wrapper cannot declare a namespace — it has
`setAttribute(name, value, namespaceUri)` but no `declareNamespace`; whether xml-dom declares a
prefix for a namespaced attribute on a document that never declared it was not established, and
the procedure below does not need to know). The working sequence today is a **workbench wasm
bulk helper** in `wasm/src/edit.rs` — that crate depends on `biodivine-lib-sbml` directly and
already runs the `editApply` text→text pattern: parse the text into `Sbml`, call
`doc.activate_package(NS_XXX)` (the `NS_*` constants are public at the crate root), serialise
back — and for the five packages above set `required="true"` (either by writing the attribute
after activation or by offering the user the choice). Proposed JS shape if the sys crate binds
it later (NOT done speculatively): `SbmlDocument.enablePackage(name)` — declares, sets the
per-package default `required` (`true` for arrays/comp/distrib/dyn/multi, `false` otherwise),
answers the declared prefix. No library change proposed; priority: none (library), low (sys
crate convenience, when C8B lands).

### B3-2. List the declared packages — VERDICT: already covered (no native enumerator; none needed)

**What was needed:** F-OVERVIEW's "declared packages (with required flag, and a badge saying
whether the package is typed, untyped/raw, or not modelled)", the navigator's package sections,
and F-INSPECT's gating of package attributes on declarations.

**What exists (Rust):** per-package `Sbml::declared_package_prefix(NS_*)` — note its contract:
it answers `Ok(prefix)` only when the document BOTH declares the namespace AND carries a
`<prefix>:required` attribute for the matched URL (probe 2: `test-qual/basic_example.xml`
answers `Ok("qual")`); plus `package_of_namespace_url`, `package_urls_of`, `written_url_of`,
and the raw `Element::namespace_declarations()`. There is NO "enumerate every declared package"
accessor — the library's own version table (`PACKAGE_VERSIONS`) is `pub(crate)`.

**What exists (JS/workbench):** A1's `SbmlDocument.packages()` (the ten typed packages at
published URLs, with prefix/url/version/required) AND C1A's `read.outline` declarations — the
xmlns scan of the root start tag plus the live root's namespaced attributes, classified against
the manifest, carrying the `required` flag (`web/src/worker/document.ts`,
`web/src/lib/outline.ts`). C1-2's finding stands: `packages()` is not a declaration source; the
outline scan is.

**Evidence:** probe 2 (`probe-output.txt`): `model.sbml` binds the UNPUBLISHED qual URL
`…/level3/version2/qual/version1` — `declared_package_prefix(NS_QUAL)` is `Err` and
`package_of_namespace_url` of that URL is `None`, so the library correctly reports no qual
declaration (A1 finding 9 re-confirmed); the workbench's raw scan is the only view that shows
the URL at all (as an "unknown" classification). A native enumerator would still miss that URL
(it is not in `PACKAGE_VERSIONS`), so it would not have answered C1-2's case either.

**Proposed change:** none. A Rust-side raw-declaration accessor would duplicate what the
workbench's scan already answers, and the Rust primitives compose for any consumer that needs
them. Priority: none.

### B3-3. Structural path to and from an element — VERDICT: out of scope for the library (stays in the sys crate)

**What was needed:** SPEC §4.4's handle `{revision, nodeId, path}` — the `path` surviving
undo/redo, which re-parses the document and changes node ids.

**What exists:** the sys crate computes it, in two places: `XmlElement::path()`
(`biodivine-lib-sbml-wasm-sys/src/element.rs`) and the references bridge's own
`structural_path` (`…/src/references.rs`). The shape is pinned: every non-root segment is
`tag[index]`, the index among ALL element siblings, root included
(`sbml/model[0]/listOfSpecies[5]/species[0]` — C0's recording; the SPEC §4.4 example's
unindexed `listOfSpecies` is misleading and `web/src/lib/structuralPath.ts` + its tests hold
the real shape). The library's XML layer exposes the primitives (`parent_element()`, the child
list) but no path helper, and no library consumer needs one: the object model addresses objects
by `id`/`metaid` and by references, not by structural address.

**Decision:** the path stays a sys-crate (workbench) concern — it is a UI/protocol addressing
artifact, not a fact of the object model, and SPEC §6.3 itself allows it ("This MAY live in the
sys crate if it does not belong in the library's domain"). Two notes recorded rather than acted
on: (a) paths carry QUALIFIED tag names (`qual:transition[3]`), and the workbench's TypeScript
segment parser rejects colons (API-FINDINGS C4-4) — that is a workbench-side fix owned by C6,
not a library one; (b) the two sys-crate path computations are a small duplication a later
A-task could unify — out of B3's scope, recorded here so it is not lost.

**Proposed change:** none. Priority: none.

### B3-4. Issue grouping by package — VERDICT: implemented (`RuleDescriptor.package`, native)

**What was needed:** F-VALIDATE's "group by … package" and the coverage box's per-package rule
counts. A1 had derived the package from the rule-id prefix in the sys crate (SPEC §6.3 allowed
this "until `RuleDescriptor` carries the package itself"), which resolves seeded A1 finding 6.

**The audit that decided it** (probe 4, recorded in `probe-output.txt`; the derivation ran over
ALL 733 rules of `RuleSet::CORE`): 728 map cleanly — the 138 core rules (bare numeric ids) and
the 590 package rules, every one of them `prefix-digits` across the ten packages (the FBC
suspicion in the task brief is disproved: all 56 `fbc-*` rules map to `fbc`). The five library
lints do NOT map: `not-validated` → `"not"`, `unmodelled-level`/`unmodelled-package` →
`"unmodelled"`, `unused-namespace` → `"unused"` (strings that are no package at all), and
`SANITY_CHECK` (no dash) → `"core"` (a package a lint does not belong to — and the derivation's
own doc comment claimed lints report `"core"`, contradicting its code for the four dashed ones).
The unsoundness was user-visible: the workbench's coverage box rendered "not: 1", "unmodelled:
2", "unused: 1" as packages (`/sandbox/scratch-gb3-probe/coverage-box-before.txt`, recorded
against the built module), and the issues panel grouped the cholesterol model's 150
`not-validated` issues under "not" — an e2e pinned it. The lints are not exotic: `not-validated`
fires 152 times across three `test-inputs/` fixtures (150 of them cholesterol),
`unmodelled-package` once (Mukandavire2020), `unused-namespace` four times
(distrib-example1) — `lint-emission.txt`.

**What was implemented** (library branch `feat/wasm-sys-helpers`, merged into
`integration/workbench` @ `72b15a7`): `RuleDescriptor` gains
`package: Option<&'static str>` — `Some("core")` for the core rules, the conventional prefix
for the package rules, `None` for a library lint (a lint belongs to no package; `kind` says
so). The table states the fact per row (all 733 rows); the agreement test
`the_packages_of_the_table_agree_with_the_rule_id_convention` holds the field against the
id convention for every rule, so the two cannot drift. `RuleDescriptor::new` keeps its four
parts and states `None`: an extension's rule belongs to no published package, and a
constructor that guessed from the id would be the spelling heuristic the field replaces
(decision D22 in `docs/design/decisions.md`; `docs/design/specification.md`'s rule row updated).
The sys crate's `rulePackage()` reads the field and reports a lint as `"lint"` — the same word
its `kind` uses; the prefix derivation remains only as the fallback for an id the table does
not describe (a rule injected through `validate_with`). Wasm tests:
`biodivine-lib-sbml-wasm-sys/tests/validation.rs` (whole-table audit, sampled ids, a real
fixture report). The py-sys inventory classifies the field NOT BOUND — the new `rule-package`
rule records why (the WASM side consumes it; no Python consumer exists; the four sibling fields
keep the `field` rule's row) — and `BINDINGS.md` is regenerated (6993 items); the Python
wrappers are unchanged. `make verify` green on the branch and on the integration branch (skips:
libpython3.11, `SPEC=`, `./syntactic`).

**Workbench impact (applied with this task's test-alignment commit):** the lint bucket is now
`"lint"`, so the coverage box shows `core: 138` + the ten packages + `lint: 5`
(`/sandbox/scratch-gb3-probe/coverage-box-after.txt`), and the issues panel groups lints under
"lint". `e2e/issues.spec.ts` (package grouping + filter) and `tests/issues.test.ts` (fixtures)
were updated to the new buckets. A later C task may want to relabel the bucket in the coverage
box's prose ("grouped by the package they belong to" — a lint is not a package; cosmetic, the
information is honest as it stands). Priority: done.

---

## Findings from task C6 (the reference features — F-EDIT/F-INSPECT P1 half, GC6)

### C6-1. (workbench-side fix, recorded for the log's completeness) the object index missed the comp model definitions

**What the app needed:** the inspector's "Used by" links and the rename preview must reach every
object the library's reference scan talks about — and the scan (B2) walks the model AND the root's
`comp:listOfModelDefinitions` subtree. The workbench's object index (`lib/outline.ts`, C1) walked
only the model subtree (plus nested `model` elements), so the objects INSIDE a model definition
(the comp fixture's `p80` parameter and its `rateRule`) were invisible to the search, the formula
scope and the owner walk — TASK-LOG B2-4's "check the workbench for the same gap", confirmed.

**What exists:** `buildObjectIndex` (a pure walk over the element tree). **The fix (landed with
this task):** the walk also visits the root's `listOfModelDefinitions` subtree (each
`modelDefinition` like a model), and the entries carry a `definitionPath` marker so `read.list`
stays model-scoped (the component tables' counts keep matching the navigator's group counts) while
the search and the reference features reach the definition entries. The self-authored comp fixture
pins it (`tests/workerReferences.test.ts`: the definition's parameter is searchable, the tables
exclude it, every reference site — including the ones inside the definition — resolves an owner).
**Proposed change:** none (workbench-side). Priority: done.

### C6-2. The bridge's reference sites carry no declaration row and no owner — both are workbench additions, by design

**What the app needed:** the rename preview must show the DECLARATION site too (the scan lists
references only — `referencesTo("species_7")` answers 40 sites, the rename changes 41), and the
"Used by" rows must link to something clickable (a `<ci>` site's carrier is the `<ci>` element —
not an object).

**What exists:** the A4 bridge's contract: reference sites (carrying element + value) and rename
sites (what the rename acted on, `rewritten` flag). **The workbench's handling:** the preview adds
the declaration row (and the unit test pins preview == outcome: the 40 previewed sites + 1
declaration == the 41 sites `renameSid` reports); the worker computes an `owner` per site (the
nearest indexed object at or above the carrying element — decision D33). **Proposed change:** none
— the owner is a workbench concept (what a row LINKS to in the object tree), and the declaration
row is one line of composition; putting either in the library would move UI semantics into the
domain layer. Recorded so the maintainer knows the gap was seen and is deliberate. Priority: none.

### C6-3. `RenameSite.attribute` has no namespace, so a namespaced reference attribute is shown by local name only

**What the app needed:** nothing blocking — the comp chain site's attribute is `idRef`
(`comp:idRef`); the dialog and the delete listing show `replacedElement.idRef`.

**What exists:** the library's `RenameSite` reports the attribute's LOCAL name but not its
namespace (the bridge documents this: it does not re-derive `attributeNamespace`), while the
REFERENCE sites do carry `attributeNamespace`. **The workbench's handling:** the rename/outcome
rows show `class.attribute` without the namespace prefix — unambiguous in practice (the carrying
class is namespaced and shown). **Proposed change (low):** if a future surface needs to distinguish
two same-local-name attributes in different namespaces on a rename site, `RenameSite` could carry
the attribute's namespace like `ReferenceSite` does. Priority: low (no collision exists in today's
surface — the same argument as A4-3).

### C6-4. The manifest's list `js` names keep the item name's capitalisation (`unitDefinitions`, not `units`)

**What the app needed:** the picker's candidate fetch addresses a group by its `js` name; the
guess "units" for `listOfUnitDefinitions` is wrong.

**What exists:** the manifest's `lists[].js` values (`unitDefinitions`, `compartments`,
`species`, ...) and `lib/outline.ts`'s `listJsName` (strip `listOf`, lower-case the first letter)
— both agree, and the picker derives its fetches from the manifest mapping, never from a guess.
**Proposed change:** none — recorded because the C6 tests initially guessed `units` and the
manifest corrected it; the derivation is the contract. Priority: none.

## Findings from task C8 part 1 (the dedicated package views — F-PKG qual/fbc/groups, GC8A)

### C8-1. The manifest's list `js` names and `listJsName` DIVERGE for the qual lists (`qualSpecies` vs `qualitativeSpecies`)

**What the app needed:** a group's item count and page through `read.list`, addressed by the
name the navigator shows. The C6-4 lesson said "derive from the manifest's `lists[].js`, never
guess" — but for the qual lists the two naming sources disagree.

**What exists:** the manifest's `lists[].js` for `listOfQualitativeSpecies` is `qualSpecies`
(the A2 generator's mapping), while `lib/outline.ts`'s `listJsName` derives
`qualitativeSpecies` (strip `listOf`, lower-case the first letter) — and `read.list` matches
only the XML name or `listJsName`, NOT the manifest's `js`. So `read.list('qualSpecies')` throws
`no component group named "qualSpecies"` on a document that HAS the list, while the navigator's
own route (`#/group/qualitativeSpecies`, from `outline.groups[].js`) works because `GroupView`
fetches by the XML `listName`.

**The workbench's handling:** the C8 tests and the views address groups by the XML name
(`listOfQualitativeSpecies`) or by the outline's `js` — never by the manifest's `js` for these
lists. **Proposed change (low):** either `read.list` also matches the manifest's `lists[].js`
(worker-side, one more lookup in the group finder), or the A2 generator's `js` mapping for the
qual lists is reconciled with `listJsName`. Priority: low (no UI surface hits it today — but the
C6-4 "derive from the manifest" contract is actively misleading for these two lists until the
divergence is reconciled; a future task that trusts C6-4 literally will hit the throw).

## Findings from task C8 part 2 (comp view, untyped raw sections, enable-package — GC8B)

### C8B-1. CORRECTION to B3-1: `groups` and `req` require `required="false"` — the B3 probe tested only the default value

**What the app needed:** the enable-package flow's per-package `required` values (F-EDIT P1).
B3-1's verdict said "fbc, qual, groups, layout and req allow either value" — based on a probe
that activated all ten packages with the DEFAULT (`false`) and counted the errors.

**What the library's value rules actually say** (`src/constants/package_value_rules.rs`, the
library's own ground truth, extracted rule by rule during C8 part 2):

- REQUIRES `"true"`: arrays-10203, comp-20212, distrib-20103, dyn-10203, multi-20103 (the five
  B3-1 found);
- REQUIRES `"false"`: **groups-20103** ("The value of attribute groups:required on the SBML object
  must be set to false"), **req-10103** ("The value of attribute req:required on the SBML object
  must be set to false") — B3-1's probe never asked for `"true"`, so it never saw these two;
- NO value rule (only the boolean-type rules): qual, fbc, layout.

**The workbench's handling:** the helper's policy table (`wasm/src/edit.rs::package_policy`) is
three-way (ruleTrue / ruleFalse / either) and ENFORCES the locked values whatever the request
says; the parameterised unit test over ALL TEN packages (`tests/enablePackage.test.ts`) asks for
the OPPOSITE of the rule's value for every locked package and pins the serialised root. The
dialog shows the locked value and the rule that demands it. **Proposed change:** none for the
library (the rules are correct; B3-1's prose was incomplete — this entry corrects it). Priority:
none. A future task that reads B3-1's "either value" sentence literally will produce documents
failing groups-20103/req-10103 — this entry is the correction.

### C8B-2. No `test-inputs/` document declares the SPATIAL package — the raw-section path is covered by a self-authored fixture

**What the app needed:** an e2e for the spatial raw-XML section (F-PKG render/spatial).

**What exists:** `test-inputs/` carries NO spatial fixture — "spatial" appears only as the core
`spatialDimensions` attribute and as the dyn package's `dyn:spatialComponent` (the dyn package's
own spatial structures, not the SBML Spatial package). The render side is covered by a genuine
fixture: `Mukandavire2020.xml` DECLARES render (`xmlns:render` + `render:required="false"` on the
root — verified) but carries no render elements (the honest empty state the e2e pins).

**The workbench's handling:** the spatial path is covered by `spatial_raw_selfauthored.xml`
(SELF-AUTHORED, D4/D11-labelled): a minimal L3V2 document declaring the spatial namespace with one
element in it (`spatial:region` — a SELF-AUTHORED spelling; the Spatial package is untyped in the
library, so no specification content model is exercised or claimed here — the fixture exercises
the WORKBENCH's raw-section scan and the library's `unmodelled-package` lint, which it reports
exactly once). **Proposed change:** none. Priority: none — a genuine spatial fixture would need a
document the library's own tests do not carry, and the lint path is identical for both untyped
packages.

### C8B-3. The manifest does not state per-attribute namespacing — the package-create flow derives it from the member's package (the library's own write path)

**What the app needed:** creating a package object (the tables' "+ Add" on a package group — the
C4 part 1 deferral "Package kinds arrive with C8") and writing its attributes: `qual:id` is
namespaced, but a core attribute on the same element (`sboTerm`) is not — the create form must
know which KEY to write each attribute under.

**What exists:** the manifest's attribute members carry `package` (the A2 generator derives it
from the library's own `NS_*` usage in the accessor bodies — the same ground truth the library
writes by), but there is no explicit "namespaced" flag. The fixtures confirm the rule the library
follows: a member whose package is not core is written namespaced (`qual:id`, `qual:compartment`,
`qual:constant`, `multi:id`, `multi:compartment`, `fbc:charge`, `dyn:cboTerm`, ...), and core
members stay unqualified even on package elements.

**The workbench's handling:** the create dialog writes a non-core member's initial attribute under
a `prefix:name` key (the document's binding prefix for the member's package, from the declaration
scan — D44), and the helper resolves the prefix in scope. The rule is the library's write path,
verified against the fixtures (the qual-create e2e-level check: a created `qual:qualitativeSpecies`
validates with 0 issues — pinned in `tests/`). **Proposed change (low):** the sys crate's manifest
could carry a per-member `namespaced` flag derived from the same `NS_*` source the generator
already reads — then no consumer has to infer it. Priority: low (the inference is verified; the
flag would only remove the inference).

### C8-1 status (from the C8 part 1 section above): the five generic-table packages are NOT blocked by the divergence

The C8 part 2 sweep checked the divergence's reach: the manifest's `lists[].js` and the outline's
`js` AGREE for every list of the five generic-table packages (distrib `listOfUncertainties` →
`uncertainties`, arrays `listOfDimensions`/`listOfIndices` → `dimensions`/`indices`, req
`listOfChangedMaths` → `changedMaths`, multi `listOfSpeciesTypes` → `speciesTypes`, comp
`listOfSubmodels` → `submodels`/`listOfPorts` → `ports`). The divergence is qual-specific
(`qualSpecies` vs `qualitativeSpecies`). The sweep addresses the lists by the XML name or the
outline's js regardless — the C8-1 discipline stands until the reconciliation lands.

## Task C9 part 2 (GC9B) findings

### C9B-1. The thin bindings expose `upcast()` but no downcast — a package-subtype attribute has no JS form from a typed instance

**What the app needed:** the API peek (spec section 8 F-SHOWCASE: "show how to obtain the
selected value with the library") for an attribute declared by a PACKAGE SUBTYPE class — e.g.
`fbc:charge` on a `<species>`: the model's species list hands out the core `Species` (the
manifest's `lists[].itemClass`), and `FbcSpecies` (which declares `charge`) is a SUBTYPE of the
same element (A2's dispatch answers it for `<species>` precisely because it is more specific).

**What exists:** the library's Rust API has the checked cast — `XmlSupertype::try_downcast::<
FbcSpecies>()` (src/xml/xml_inheritance.rs), which the peek's Rust snippet uses — and the
generated JS wrappers expose `upcast()` (subtype → supertype, e.g. `FbcSpecies.upcast()`). The
reverse direction has NO binding: from a `Species` instance there is no `tryDowncast()`/
`asFbcSpecies()` in the `.d.ts`, and exported wasm-bindgen classes do not implement `JsCast`
(GA3's note), so the generic-element route (`XmlElement.typed()`) only starts from an element,
not from a typed instance.

**The workbench's handling:** the peek generates the Rust downcast snippet (the library's own
checked cast — never an invented one) and, for the JS side, an honest note: the bindings have no
downcast; read the raw attribute text through the generic element wrapper instead (the
inspector's raw-value path already does). The golden test pins both halves
(`tests/apiPeek.test.ts`, the FbcSpecies.charge case).

**Proposed change (low):** the sys crate's class macro could emit a `tryDowncast<Sub>()`-style
method per subtype pair (the generator already knows the `XmlSubtype` relationships — A2 reads
them for dispatch), or a generic `asPackageClass(name)` escape. Priority: low — the Rust path
covers library consumers, the raw-text path covers the UI, and the subtype attributes are few.

## Findings from task GHGAPS (the table math columns and the reaction editor — F-TABLES/F-EDIT)

### GH-1. A `<math>` with bare-text content (an implicit `cn`) is invisible to the formula tree AND prints as empty text — the whole subtree is flagged

**Found by:** task GHGAPS (the `mathFormula` column's test fixture: `<math>3</math>` — valid
MathML, the text promoted to an implicit `<cn>` — answered an EMPTY infix text).

**What the app needed:** the F-TABLES formula column renders the right-hand side of every rule
kind through the A3 bridge; a document whose rule math is `<math>3</math>` (bare text, no
`<cn>` element) should show `x = 3` like any other constant.

**What exists:** `MathNode.fromElement` ACCEPTS the element (it is in the MathML subset), but
the typed tree models no text payload: the worker's `read.math` walk iterates `childElements()`
and sees NOTHING (the text `3` is not an element), so the JSON tree is an empty `math` node —
and `toInfix` flags the WHOLE `<math>` subtree as an offender (`opaque: false`, verbatim-but-
lossy) with `text: ""`. Both readings are honest about the loss, but the loss is total: the
construct has no typed form at all.

**The workbench's handling:** the table's consumers degrade honestly — the formula cell answers
the absent state (the formatter refuses an empty right-hand side rather than printing `x = `),
and a flagged rate-law cell shows the marker with the tooltip pointing at the stored source. The
inspector does NOT degrade: `read.math` answers `representable: true` with an EMPTY tree (the
verified shape above — the walk sees no element children), so the inspector typesets empty math
for this document shape. That is a pre-existing C3 gap for the bare-text shape (the tree model
has no text payload to lose), NOT something GHGAPS introduced; the raw-XML view still shows the
document as it is. No bundled example and no `test-inputs/` fixture uses the shape (the census's
235 formulas all carry expression children), so this is an edge case of broken-or-loose
documents — which is exactly where the workbench's honesty rails matter.

**Proposed change (low, two halves):** (1) the library's `MathNode` could model the implicit
`cn` (a text-only `math`/operator subtree as a `cn` node with the text payload — the MathML
promotion rule), which would give the tree walk AND the infix printer a faithful form; priority
low — the construct is rare, and the fix touches the library's MathML subset model (B1's grammar
page documents the subset). (2) Workbench-side, the C3 walk could treat a `<math>` (or operator)
node WITH a non-empty text payload and no element children as not-representable (the fallback
then shows the stored XML instead of empty math) — a small `MathFieldView`/worker-walk change for
a later task; recorded here so it is not lost.

## Findings from task C10.2.1 (the layout position saving — F-NET P2, GC10.2.1)

### C10-1. No typed accessor was missing — the layout WRITE path is a workbench helper by choice, not by gap

**What the app needed:** create or update `<layout>` glyphs (species/reaction/compartment
bounding boxes) from the network view, including enabling the layout package first, in ONE
undoable transaction.

**What exists:** the sys crate binds the typed layout classes (D36 checked — `Layout`, the glyph
classes, `XmlList<T>` all present), and the C7 read path (`lib/layoutWalk.ts`) answers the stored
layout for every document. Nothing was missing for reading; no raw-element fallback was needed.

**The workbench's handling:** the write is the workbench bulk helper `wasm/src/edit.rs`'s
`saveLayoutPositions` op (the GC8B `enablePackage` text→text pattern). The typed binding path
would have needed a JS-side sequence (enable → create → create …), which `applyEditResult` would
turn into SEVERAL history entries — the spec's "one undoable transaction" (and the advisor's
case-(c) condition: one undo removes both the declaration and the glyphs) is only clean with one
op. The helper also keeps the library's strict content-model knowledge (C10-2) in one place.
Recorded in DECISIONS.md D61. **Proposed change:** none — this is the sanctioned escape valve,
used as designed.

### C10-2. The library REQUIRES `listOfSpeciesReferenceGlyphs` on a `reactionGlyph` — stricter than the published layout specification

**What the app needed:** store a position for a reaction whose glyph does not exist yet.

**What exists:** the library's `REQUIRED_CHILDREN` table (`src/constants/element.rs`) lists
`"reactionGlyph" => &["listOfSpeciesReferenceGlyphs"]` — a `reactionGlyph` WITHOUT the list is an
error in this library's validation, although the published SBML Level 3 Layout specification
treats the list as optional (the library's own `test-inputs/test-layout/layout_example.xml`
carries the list on every reaction glyph, so the corpus never contradicts the table). A
`speciesReferenceGlyph` in turn requires `layout:id` and `layout:speciesGlyph` naming an existing
species glyph (rule layout-21010 family), and `layout-20304` forbids an EMPTY list.

**The workbench's handling:** a created reaction glyph carries a list with one species-reference
glyph pointing at the first species glyph available (created by the same save or already stored);
a document with no species glyph at all gets an honest refusal (the transaction writes nothing).
The saved documents validate with no new issues (pinned by `tests/layoutSave.test.ts` — and the
validator is provably watching: a test's deliberately wrong compartment reference reported
layout-20508). **Proposed change (low):** the library could relax the table row to the published
specification's optionality — or document the strictness as deliberate. Either way, the table is
the library's own statement, and the workbench honours it; recorded so the next agent does not
"fix" the helper by dropping the list.

### C10-3. Layout content validates only under the CANONICAL layout URL; `activate_package` rebinds a non-canonical prefix and leaves a duplicate `required` attribute

**What the app needed:** store layout positions on a document that already DECLARES the layout
package under an unpublished URL (the bundled Mukandavire2020 example binds
`http://www.sbml.org/sbml/level3/version2/layout/version1`; the library's `NS_LAYOUT` is the
published `…/version1/layout/version1`).

**What exists (probed, 2026-12-15):** the library validates layout content ONLY under the
canonical URL — an invalid glyph (missing `layout:id`, unknown species reference) under the
version2 URL reports NO issues, the same glyph under the canonical URL reports layout-20305 /
layout-20604. `activate_package(NS_LAYOUT)` on such a document REBINDS the `layout` prefix to the
canonical URL (its documented behaviour: "replaces the existing attribute … the declared prefix is
exactly the one used by every name the library writes") — after which the OLD `layout:required`
attribute (keyed by the old expanded name) serialises as a DUPLICATE of the canonical one, and the
document no longer re-parses ("duplicate attribute" XML error).

**The workbench's handling:** the helper always writes under the canonical URL (so the library's
own rules guard the content) and, right after the activation, removes a stale non-canonical
`required` attribute — it is not expressible under the document's bindings any more, and keeping
it would write invalid XML. The saved Mukandavire document validates with no new issues (its four
pre-existing issues stay four). The read walk (`lib/layoutWalk.ts`) stays URL-lenient, so the C7
views keep rendering documents like this one. **Proposed change (low):** the library could
document (or lint) the non-canonical-URL case — a document binding a package URL outside the
published table gets no package rules at all, which is a silent coverage hole for any consumer,
not just this one.

## Findings from task C10.3.1 (the annotation editing and the list reordering — F-EDIT P2, GC10.3.1)

### C10.3.1-1. The CORE package has no reference-existence rules — a dangling `compartment` or a reaction side pointing at a non-existent species validates with ZERO issues

**What the app needed:** an issue-carrying object to watch through a list reorder (the badge
mapping test), and — more generally — an honest statement of what validation covers for core
references.

**What exists (probed, 2026-12-15):** the library's rule table carries NO core rule for reference
EXISTENCE: a `<species compartment="nowhere">` and a `<speciesReference species="ghost">` in a
reaction validate with zero issues (probed against the built wasm module; the rule table has the
same checks only for the packages — qual-20308, layout-20508/20608/20708/21008,
fbc-21207, multi-20404, …). The core rules cover the reference ATTRIBUTES' syntax and presence
(20614: `compartment` is mandatory; 20623: the required attribute set), not their targets. The
spec's own coverage note (§1.1 goal 3, §8 F-VALIDATE) says the app must be honest about what the
validator checks — this is one of those facts, and the B2 reference table (the static
`references_to` table) is structural, not a validator: it lists the sites but does not report
dangling ones as issues either.

**The workbench's handling:** none needed for the task — the reorder test uses rule 20623 (a
missing required attribute, which the library DOES check) as its badge. The inspector's reference
pickers warn on free text, and the "Used by" scan is structural; neither pretends to be
validation. **Proposed change (low):** the library could add the core reference-existence rules
(species→compartment, speciesReference→species, parameter→… where the specification defines the
target); until then the app's coverage box stays as it is — honest, because it takes its text
from the rule table itself.
