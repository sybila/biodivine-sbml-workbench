// @vitest-environment node
/**
 * The multi dedicated view's data tests (task C10.2.2 acceptance criterion 2; workbench spec
 * section 8 F-PKG, multi item: "species types, their features and possible values, and the
 * binding sites").
 *
 * WHICH DERIVATIONS ARE USED (the criterion allows "a derived unit test OR a recorded count with
 * provenance — state which"): EVERY count here is DERIVED, never hardcoded —
 *
 *  - the SPECIES TYPES count is derived THREE ways where the list exists: the walk's own count,
 *    the worker's `read.list('listOfSpeciesTypes')` total (the library's typed list through the
 *    object index — the same derivation packageViews.test.ts pins; addressed by the XML name per
 *    the C8-1 discipline), and an independent regex scan of the raw fixture text;
 *  - the FEATURES / POSSIBLE VALUES / BINDING SITES counts are derived from an INDEPENDENT regex
 *    scan of the raw fixture text (the compViews.test.ts derivation): the library exposes NO
 *    model-level list for them (feature types hang off species types, features and outward binding
 *    sites off species, possible values off feature types), so the text scan is the independent
 *    source; the walk and the scan are independent code paths over the same document.
 *
 * Covered:
 *
 *  - the two bundled fixtures (multi_example2_library.xml — the richest: subLists, unresolved
 *    references of the deliberate PARTIAL model the library README records as "the negative case
 *    of the reference checks"; multi_example4_library.xml — the ci-annotation fixture): every
 *    count, the honest unresolved markers, the ci annotations with their reaction attribution,
 *    and the A3-verdict tie-in proving the view's degradation claim (the formulas carrying the
 *    ci annotations ARE flagged not losslessly editable by the library);
 *  - the self-authored empty fixture: `present: false` with every list empty, the library's OWN
 *    issues on it pinned by rule id (declaring the package makes its content rules apply — the
 *    compartment carries no multi:isType; recorded, not silenced), and the declaration scan
 *    classifying the package as typed (the view's gate);
 *  - the walk result parsed through `multiResultSchema` at the boundary (the C6 lesson: every
 *    field declared — an undeclared field would be silently stripped);
 *  - a SWEEP over the library checkout's `test-inputs/multi/` directory (all four documents,
 *    including composed-species.sbml with its `bindingSiteSpeciesType` and its NAMED possible
 *    values — the only fixture whose references ALL resolve, per the library README): the counts
 *    equal the independent text derivation for every document, with non-vacuity floors.
 */

import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import init from '../src/wasm-pkg/biodivine_sbml_workbench_wasm.js';
import { DocumentSession } from '../src/worker/document';
import { multiResultSchema, type MultiResult } from '../src/protocol/messages';
import type { MultiFeatureNodeData } from '../src/lib/multiWalk';

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = resolve(here, '..');
const libraryRoot = resolve(webRoot, '..', '..', 'biodivine-lib-sbml');
const fixturesDir = resolve(webRoot, 'e2e/fixtures');
const libraryMultiDir = resolve(libraryRoot, 'test-inputs/multi');

let loaded = false;
async function ensureModule(): Promise<void> {
  if (loaded) {
    return;
  }
  const bytes = readFileSync(
    resolve(webRoot, 'src/wasm-pkg/biodivine_sbml_workbench_wasm_bg.wasm'),
  );
  await init({ module_or_path: bytes });
  loaded = true;
}

async function openFixture(path: string): Promise<{ session: DocumentSession; text: string }> {
  await ensureModule();
  const text = readFileSync(path, 'utf8');
  const session = new DocumentSession();
  await session.open(text);
  return { session, text };
}

/** The independent derivation: how many times the raw text spells a multi element. The
 *  `[\s>]` terminator keeps `speciesType` from matching `speciesTypeInstance` and
 *  `speciesFeature` from matching `speciesFeatureType` / `speciesFeatureValue`. */
function countMulti(text: string, element: string): number {
  return (text.match(new RegExp(`<multi:${element}[\\s>]`, 'g')) ?? []).length;
}

/** The feature-leaf count of a feature tree (the speciesFeature elements, recursively — the
 *  subLists are groupings, not features). The same convention the view's count line uses. */
function featureLeaves(nodes: MultiFeatureNodeData[]): number {
  let count = 0;
  for (const node of nodes) {
    if (node.kind === 'speciesFeature') {
      count += 1;
    }
    count += featureLeaves(node.children);
  }
  return count;
}

function possibleValueCount(result: MultiResult): number {
  return result.speciesTypes.reduce(
    (sum, st) => sum + st.featureTypes.reduce((inner, ft) => inner + ft.possibleValues.length, 0),
    0,
  );
}

function outwardSiteCount(result: MultiResult): number {
  return result.species.reduce((sum, entry) => sum + entry.outwardSites.length, 0);
}

function bondCount(result: MultiResult): number {
  return result.speciesTypes.reduce((sum, st) => sum + st.bonds.length, 0);
}

/* -------------------------------------------------------------------------------------------- */
/* The boundary: the walk result must satisfy the protocol schema exactly                        */
/* -------------------------------------------------------------------------------------------- */

describe('the read.multi boundary (the C6 lesson: every field declared)', () => {
  it('parses the walk result through multiResultSchema without stripping or adding', async () => {
    const { session } = await openFixture(resolve(fixturesDir, 'multi_example4_library.xml'));
    const result = session.multi();
    // zod's parse STRIPS unknown keys: an undeclared field in the walk would vanish here, so the
    // round trip proves the schema declares every field the walk produces (and vice versa).
    expect(multiResultSchema.parse(result)).toEqual(result);
  });
});

/* -------------------------------------------------------------------------------------------- */
/* multi_example2: the richest fixture — and the partial model with unresolved references        */
/* -------------------------------------------------------------------------------------------- */

describe('multi view data (multi_example2.xml)', () => {
  const PATH = resolve(fixturesDir, 'multi_example2_library.xml');

  it('every count equals the library list total and the independent text derivation', async () => {
    const { session, text } = await openFixture(PATH);
    const result = session.multi();
    expect(result.present).toBe(true);

    // The species types: three ways (walk, read.list, text scan).
    const listed = await session.list('listOfSpeciesTypes', { offset: 0, limit: 1 });
    expect(result.speciesTypes.length).toBe(listed.total);
    expect(result.speciesTypes.length).toBe(
      countMulti(text, 'speciesType') + countMulti(text, 'bindingSiteSpeciesType'),
    );
    // Non-vacuity floors (the sweep's discipline).
    expect(result.speciesTypes.length).toBeGreaterThanOrEqual(4);

    // The features: the speciesFeature leaves (recursive) and the subList groupings.
    const leaves = result.species.reduce((sum, entry) => sum + featureLeaves(entry.features), 0);
    expect(leaves).toBe(countMulti(text, 'speciesFeature'));
    expect(leaves).toBeGreaterThanOrEqual(6);
    const subLists = result.species.reduce(
      (sum, entry) =>
        sum + entry.features.filter((node) => node.kind === 'subListOfSpeciesFeatures').length,
      0,
    );
    expect(subLists).toBe(countMulti(text, 'subListOfSpeciesFeatures'));
    expect(subLists).toBeGreaterThanOrEqual(2);
    // The subList relation crosses verbatim (the fixture groups with `and`).
    const relations = result.species
      .flatMap((entry) => entry.features)
      .filter((node) => node.kind === 'subListOfSpeciesFeatures')
      .map((node) => node.relation);
    expect(relations).toEqual(['and', 'and']);

    // The possible values (the feature type sft_Y1068 permits U and P).
    expect(possibleValueCount(result)).toBe(countMulti(text, 'possibleSpeciesFeatureValue'));
    expect(possibleValueCount(result)).toBeGreaterThanOrEqual(2);
    const possibleValues = result.speciesTypes
      .flatMap((st) => st.featureTypes)
      .flatMap((ft) => ft.possibleValues)
      .map((value) => value.id);
    expect(possibleValues).toEqual(['U', 'P']);

    // The binding sites: outward sites (on species) and in-type bonds.
    expect(outwardSiteCount(result)).toBe(countMulti(text, 'outwardBindingSite'));
    expect(outwardSiteCount(result)).toBeGreaterThanOrEqual(4);
    expect(bondCount(result)).toBe(countMulti(text, 'inSpeciesTypeBond'));
    expect(bondCount(result)).toBeGreaterThanOrEqual(1);

    // The instances and component indexes (the type structure).
    const instances = result.speciesTypes.flatMap((st) => st.instances);
    expect(instances.length).toBe(countMulti(text, 'speciesTypeInstance'));
    expect(instances.length).toBeGreaterThanOrEqual(2);
    const componentIndexes = result.speciesTypes.flatMap((st) => st.componentIndexes);
    expect(componentIndexes.length).toBe(countMulti(text, 'speciesTypeComponentIndex'));
    expect(componentIndexes.length).toBeGreaterThanOrEqual(4);

    // The compartment annotations (Vo and V carry multi:isType="false"; the attribute spans
    // lines in the fixture, so the scan is attribute-level).
    expect(result.compartmentAnnotations.length).toBe(
      (text.match(/multi:isType="[^"]*"/g) ?? []).length,
    );
    expect(
      result.compartmentAnnotations.map((annotation) => annotation.compartmentId).sort(),
    ).toEqual(['V', 'Vo']);
    expect(result.compartmentAnnotations.every((annotation) => annotation.isType === 'false')).toBe(
      true,
    );

    // No ci annotations: the fixture carries no MathML at all.
    expect(result.ciAnnotations).toHaveLength(0);
    expect(text).not.toContain('<ci');
  });

  it('resolves the partial model\u2019s references honestly — unresolved, never a wrong link', async () => {
    const { session } = await openFixture(PATH);
    const result = session.multi();

    // The library README records multi_example2 as a PARTIAL model: "it names species types it
    // does not declare, which makes it the negative case of the reference checks". The walk
    // resolves each multi:speciesType reference against the declared ids and says so.
    const byId = new Map(result.species.map((entry) => [entry.speciesId, entry]));
    expect(byId.get('sp_EGF_free')?.speciesType).toBe('st_EGF');
    expect(byId.get('sp_EGF_free')?.speciesTypeResolved).toBe(true);
    expect(byId.get('sp_EGFR_free_U')?.speciesType).toBe('st_EGFR');
    expect(byId.get('sp_EGFR_free_U')?.speciesTypeResolved).toBe(false);
    expect(byId.get('sp_A2')?.speciesType).toBe('st_A');
    expect(byId.get('sp_A2')?.speciesTypeResolved).toBe(false);

    // The same honesty inside the species types: instance R names the declared st_EGF_bs_R,
    // instance EGFR names the undeclared st_EGFR.
    const instances = result.speciesTypes.flatMap((st) => st.instances);
    const byInstanceId = new Map(instances.map((instance) => [instance.id, instance]));
    expect(byInstanceId.get('R')?.speciesTypeResolved).toBe(true);
    expect(byInstanceId.get('EGFR')?.speciesTypeResolved).toBe(false);
    // Exactly two resolved and two unresolved references in the whole document — the view shows
    // two links and three unresolved markers (the species cards add st_EGFR and st_A).
    expect(instances.filter((instance) => instance.speciesTypeResolved === true)).toHaveLength(1);
    expect(instances.filter((instance) => instance.speciesTypeResolved === false)).toHaveLength(1);

    // The species' own declarations carry no multi:compartment in this fixture — the walk
    // answers `null` (attribute absent), never a false claim.
    expect(result.speciesTypes.every((st) => st.compartment === null)).toBe(true);
    expect(result.speciesTypes.every((st) => st.compartmentResolved === null)).toBe(true);
  });
});

/* -------------------------------------------------------------------------------------------- */
/* multi_example4: the ci-annotation fixture — the honest degradation, pinned to the verdict     */
/* -------------------------------------------------------------------------------------------- */

describe('multi view data (multi_example4.xml)', () => {
  const PATH = resolve(fixturesDir, 'multi_example4_library.xml');

  it('every count equals the library list total and the independent text derivation', async () => {
    const { session, text } = await openFixture(PATH);
    const result = session.multi();
    expect(result.present).toBe(true);

    const listed = await session.list('listOfSpeciesTypes', { offset: 0, limit: 1 });
    expect(result.speciesTypes.length).toBe(listed.total);
    expect(result.speciesTypes.length).toBe(countMulti(text, 'speciesType'));
    expect(result.speciesTypes.length).toBe(4);

    expect(result.speciesTypes.flatMap((st) => st.instances).length).toBe(
      countMulti(text, 'speciesTypeInstance'),
    );
    expect(result.speciesTypes.flatMap((st) => st.componentIndexes).length).toBe(
      countMulti(text, 'speciesTypeComponentIndex'),
    );
    expect(bondCount(result)).toBe(countMulti(text, 'inSpeciesTypeBond'));
    expect(bondCount(result)).toBe(4);
    expect(outwardSiteCount(result)).toBe(countMulti(text, 'outwardBindingSite'));
    expect(outwardSiteCount(result)).toBe(15);

    // The species types' compartments resolve (membrane / inter_membrane are declared).
    expect(result.speciesTypes.every((st) => st.compartmentResolved === true)).toBe(true);

    // The compartment annotations: membrane (isType true, no references) and inter_membrane
    // (isType true, references m1 and m2 — both naming the membrane).
    expect(result.compartmentAnnotations.map((a) => a.compartmentId)).toEqual([
      'membrane',
      'inter_membrane',
    ]);
    const inter = result.compartmentAnnotations.find(
      (annotation) => annotation.compartmentId === 'inter_membrane',
    );
    expect(inter?.references.map((reference) => reference.id)).toEqual(['m1', 'm2']);
    expect(inter?.references.every((reference) => reference.compartment === 'membrane')).toBe(true);

    // This fixture carries no features and no feature types: the view shows the honest
    // per-section empty states (pinned in the e2e).
    expect(result.species.every((entry) => entry.features.length === 0)).toBe(true);
    expect(possibleValueCount(result)).toBe(0);
    expect(countMulti(text, 'speciesFeature')).toBe(0);
    expect(countMulti(text, 'speciesFeatureType')).toBe(0);
  });

  it('the ci annotations carry the package\u2019s MathML extension — and the library\u2019s verdict agrees the formulas degrade', async () => {
    const { session, text } = await openFixture(PATH);
    const result = session.multi();

    // The independent derivation: the ci elements carrying a multi attribute.
    const annotated = (text.match(/<ci[^>]*\smulti:/g) ?? []).length;
    expect(result.ciAnnotations).toHaveLength(annotated);
    expect(result.ciAnnotations).toHaveLength(4);
    expect((text.match(/<ci[^>]*\smulti:speciesReference/g) ?? []).length).toBe(3);
    expect((text.match(/<ci[^>]*\smulti:representationType/g) ?? []).length).toBe(1);

    // The reaction attribution: two ci per reaction, the nearest enclosing reaction during the
    // descent — never a wrong attribution.
    const byReaction = new Map<string, number>();
    for (const annotation of result.ciAnnotations) {
      expect(annotation.reactionId).not.toBeNull();
      byReaction.set(
        annotation.reactionId as string,
        (byReaction.get(annotation.reactionId as string) ?? 0) + 1,
      );
    }
    expect(byReaction.get('rc_Cis_Association')).toBe(2);
    expect(byReaction.get('rc_Trans_Association')).toBe(2);

    // The attributes cross verbatim: the symbols, the species references, the representation
    // type — read off the RAW elements.
    expect(result.ciAnnotations.map((annotation) => annotation.symbol)).toEqual([
      'sp_Ecad_6',
      'sp_Ecad_6',
      'sp_Ecad_trans_unbnd',
      'sp_Ecad_trans_unbnd',
    ]);
    expect(result.ciAnnotations.map((annotation) => annotation.speciesReference)).toEqual([
      'Cis_Association_r1',
      'Cis_Association_r2',
      null,
      'Trans_Association_r2',
    ]);
    expect(result.ciAnnotations.map((annotation) => annotation.representationType)).toEqual([
      null,
      null,
      'sum',
      null,
    ]);

    // THE DEGRADATION TIE-IN: the view's note claims the library flags formulas carrying these
    // attributes as not losslessly editable — the library's own A3 verdict on both enclosing
    // kinetic laws answers exactly that (the printer drops ci attributes from the text form, so
    // the verdict drops with them). The claim is pinned, not asserted.
    for (const reactionId of ['rc_Cis_Association', 'rc_Trans_Association']) {
      const math = session.math({ sid: reactionId, field: 'kineticLaw.math' });
      expect(math.representable).toBe(true);
      expect(math.infix).not.toBeNull();
      expect(math.infix?.losslesslyEditable).toBe(false);
      expect(math.infix?.offenders.length).toBeGreaterThanOrEqual(2);
      for (const offender of math.infix?.offenders ?? []) {
        expect(offender.xml).toContain('multi:');
      }
    }
  });
});

/* -------------------------------------------------------------------------------------------- */
/* The self-authored empty fixture: the honest absent state                                      */
/* -------------------------------------------------------------------------------------------- */

describe('multi view data (multi_empty_selfauthored.xml — the honest empty state)', () => {
  const PATH = resolve(fixturesDir, 'multi_empty_selfauthored.xml');

  it('declares the package, carries no content: present false, every list empty', async () => {
    const { session } = await openFixture(PATH);
    const result = session.multi();
    expect(result.present).toBe(false);
    expect(result.speciesTypes).toHaveLength(0);
    expect(result.species).toHaveLength(0);
    expect(result.compartmentAnnotations).toHaveLength(0);
    expect(result.ciAnnotations).toHaveLength(0);

    // The declaration scan classifies the package as TYPED multi — the view's gate passes, the
    // navigator offers the entry, and the view answers the honest absent state (the e2e pins
    // it). Declaring the package is what makes the content rules apply; the content is absent.
    const outline = await session.outline();
    const declaration = outline.declarations.find(
      (decl) => decl.classification.kind === 'typed' && decl.classification.packageName === 'multi',
    );
    expect(declaration).toBeDefined();
  });

  it('the library\u2019s own issues on the fixture are pinned by rule id (recorded, not silenced)', async () => {
    const { session } = await openFixture(PATH);
    // Declaring the multi package makes its content rules apply to the existing objects: the
    // fixture's compartment carries no multi:isType, so the library reports its isType rule —
    // exactly two findings, pinned here so the empty state is never mistaken for a clean
    // document. The dedicated view reports CONTENT; the issues panel reports the rules.
    const issues = session.validate();
    expect(issues).toHaveLength(2);
    const byRule = new Map(issues.map((issue) => [issue.rule, issue]));
    const isTypeIssue = byRule.get('multi-20303');
    expect(isTypeIssue).toBeDefined();
    expect(isTypeIssue?.kind).toBe('spec');
    expect(isTypeIssue?.severity).toBe('error');
    expect(isTypeIssue?.message).toContain('multi:isType');
    const note = byRule.get('not-validated');
    expect(note).toBeDefined();
    expect(note?.kind).toBe('lint');
    expect(note?.notValidated).toBe(true);
  });
});

/* -------------------------------------------------------------------------------------------- */
/* The sweep: every document of the library's test-inputs/multi/                                 */
/* -------------------------------------------------------------------------------------------- */

describe('sweep over the library checkout\u2019s test-inputs/multi/', () => {
  it('every document walks with counts equal to the independent text derivation', async () => {
    const files = readdirSync(libraryMultiDir)
      .filter((name) => name.endsWith('.xml') || name.endsWith('.sbml'))
      .sort();
    // Non-vacuity: the sweep sees the four documents the library ships (three RelaxNG copies +
    // the crate's own worked example).
    expect(files).toEqual([
      'composed-species.sbml',
      'multi_example1.xml',
      'multi_example2.xml',
      'multi_example4.xml',
    ]);

    let totalSpeciesTypes = 0;
    let totalFeatures = 0;
    let totalPossibleValues = 0;
    let totalSites = 0;
    let totalBonds = 0;
    let totalCi = 0;

    for (const name of files) {
      const { session, text } = await openFixture(resolve(libraryMultiDir, name));
      const result = session.multi();
      expect(result.present, `${name}: the fixture declares multi and carries content`).toBe(true);

      // The species types: walk vs read.list vs text scan.
      const listed = await session.list('listOfSpeciesTypes', { offset: 0, limit: 1 });
      const textTypes =
        countMulti(text, 'speciesType') + countMulti(text, 'bindingSiteSpeciesType');
      expect(result.speciesTypes.length, `${name}: species types`).toBe(listed.total);
      expect(result.speciesTypes.length, `${name}: species types (text)`).toBe(textTypes);

      // The rest: walk vs the independent text derivation.
      const leaves = result.species.reduce((sum, entry) => sum + featureLeaves(entry.features), 0);
      expect(leaves, `${name}: feature leaves`).toBe(countMulti(text, 'speciesFeature'));
      expect(possibleValueCount(result), `${name}: possible values`).toBe(
        countMulti(text, 'possibleSpeciesFeatureValue'),
      );
      expect(outwardSiteCount(result), `${name}: outward sites`).toBe(
        countMulti(text, 'outwardBindingSite'),
      );
      expect(bondCount(result), `${name}: bonds`).toBe(countMulti(text, 'inSpeciesTypeBond'));
      expect(result.ciAnnotations.length, `${name}: ci annotations`).toBe(
        (text.match(/<ci[^>]*\smulti:/g) ?? []).length,
      );
      const instances = result.speciesTypes.flatMap((st) => st.instances);
      expect(instances.length, `${name}: instances`).toBe(countMulti(text, 'speciesTypeInstance'));
      expect(
        result.speciesTypes.flatMap((st) => st.componentIndexes).length,
        `${name}: component indexes`,
      ).toBe(countMulti(text, 'speciesTypeComponentIndex'));
      expect(
        result.compartmentAnnotations.reduce((sum, a) => sum + a.references.length, 0),
        `${name}: compartment references`,
      ).toBe(countMulti(text, 'compartmentReference'));

      totalSpeciesTypes += result.speciesTypes.length;
      totalFeatures += leaves;
      totalPossibleValues += possibleValueCount(result);
      totalSites += outwardSiteCount(result);
      totalBonds += bondCount(result);
      totalCi += result.ciAnnotations.length;
    }

    // The non-vacuity floors across the sweep: every content kind the view shows is exercised by
    // at least one document.
    expect(totalSpeciesTypes).toBeGreaterThanOrEqual(10);
    expect(totalFeatures).toBeGreaterThanOrEqual(9);
    expect(totalPossibleValues).toBeGreaterThanOrEqual(4);
    expect(totalSites).toBeGreaterThanOrEqual(20);
    expect(totalBonds).toBeGreaterThanOrEqual(7);
    expect(totalCi).toBeGreaterThanOrEqual(4);
  });

  it('composed-species.sbml: the binding-site kind, the NAMED possible values, and references that ALL resolve', async () => {
    const { session } = await openFixture(resolve(libraryMultiDir, 'composed-species.sbml'));
    const result = session.multi();

    // The two spellings of the species type: the binding site (multi:bindingSiteSpeciesType) and
    // the composed type (multi:speciesType) — the kind crosses verbatim.
    const kinds = result.speciesTypes.map((st) => `${st.kind}:${st.id}`);
    expect(kinds).toEqual(['bindingSiteSpeciesType:site_type', 'speciesType:receptor']);

    // The named possible values (the library README: this is the fixture whose references all
    // resolve — the U/P states carry their human-readable names here).
    const phospho = result.speciesTypes
      .flatMap((st) => st.featureTypes)
      .find((ft) => ft.id === 'phospho');
    expect(phospho?.possibleValues.map((value) => [value.id, value.name])).toEqual([
      ['U', 'unphosphorylated'],
      ['P', 'phosphorylated'],
    ]);

    // The receptor's components resolve to the binding site; the species' type assignment and
    // its components' references all resolve (the negative case lives in multi_example2, not
    // here).
    const receptor = result.speciesTypes.find((st) => st.id === 'receptor');
    expect(receptor?.instances.every((instance) => instance.speciesTypeResolved === true)).toBe(
      true,
    );
    expect(receptor?.instances.map((instance) => instance.id)).toEqual(['site1', 'site2']);
    const species = result.species.find((entry) => entry.speciesId === 'receptor_U_P');
    expect(species?.speciesTypeResolved).toBe(true);
    // The two features: site1 unphosphorylated (U), site2 phosphorylated (P) — the components
    // cross verbatim (the walk resolves no component references; D63).
    const leaves = featureLeaves(species?.features ?? []);
    expect(leaves).toBe(2);
    expect(
      species?.features.flatMap((node) => [node.component, ...node.values.map((v) => v.value)]),
    ).toEqual(['site1', 'U', 'site2', 'P']);
    // The one outward site, unbound.
    expect(outwardSiteCount(result)).toBe(1);
    expect(species?.outwardSites[0].bindingStatus).toBe('unbound');
    // The compartment annotation: cell carries multi:isType="false".
    expect(result.compartmentAnnotations.map((a) => a.compartmentId)).toEqual(['cell']);
    expect(result.compartmentAnnotations[0].isType).toBe('false');
  });

  it('multi_example1.xml: the dangling compartment references of the partial fixture mark honestly', async () => {
    const { session } = await openFixture(resolve(libraryMultiDir, 'multi_example1.xml'));
    const result = session.multi();

    // The species types name compartments this document does not declare (ct / cct): the walk
    // resolves the multi:compartment attribute against the model's compartment ids and says
    // `false` — the view shows the honest unresolved marker, never a wrong link.
    expect(
      result.speciesTypes.map((st) => [st.id, st.compartment, st.compartmentResolved]),
    ).toEqual([
      ['stX', 'ct', false],
      ['stXXcis', 'ct', false],
      ['stXXtrans', 'cct', false],
    ]);
    // The compartment annotations: membrane and inter_membrane (isType true), the latter with
    // the m1/m2 references the spec's compartment-reference example declares.
    expect(result.compartmentAnnotations.map((a) => a.compartmentId)).toEqual([
      'membrane',
      'inter_membrane',
    ]);
    const inter = result.compartmentAnnotations.find(
      (annotation) => annotation.compartmentId === 'inter_membrane',
    );
    expect(inter?.references.map((reference) => reference.id)).toEqual(['m1', 'm2']);
    // No species at all in this fixture: the species-level sections stay empty (honest).
    expect(result.species).toHaveLength(0);
  });
});
