// @vitest-environment node
/**
 * The generic package tables' data tests (task C8 part 2 acceptance criterion 2; workbench spec
 * section 8 F-PKG: "distrib, arrays, dyn, req: generic views only, P0 via the manifest" and the
 * multi package's types rendering without errors).
 *
 * The five packages get their manifest-driven surface from C1B — this suite PINS that the surface
 * is there and honest, per the advisor's C8-1 discipline: every list is addressed by its XML name
 * (`listOfSpeciesTypes`) or the outline's own `js` name (never a manifest `lists[].js` that
 * diverges — the `read.list('qualSpecies')` trap of API-FINDINGS C8-1), and every count is
 * DERIVED (the outline's count vs `read.list`'s total vs an independent text scan of the raw
 * fixture).
 *
 * What each package actually carries (verified against the fixtures — recorded here so the
 * absence of a model-level list is a fact, not an oversight):
 *
 *  - **multi**: the model-level `multi:listOfSpeciesTypes` list IS a navigator group (the one
 *    package of the five with a model-level list); its 4 species types resolve through
 *    `read.list`, and the multi_example4 reaction whose kinetic law carries `<ci multi:...>`
 *    formulas answers the A3 verdict `losslesslyEditable: false` with the offending ci elements —
 *    the C5 editor's raw-XML fallback (the goal's "the multi package's types render without
 *    errors" at the data level; the e2e sweep covers the UI).
 *  - **distrib, arrays, dyn, req**: no model-level list of their own (their content hangs off
 *    core objects: distrib inputs on function definitions, dimensions/indices on compartments and
 *    species, the event extensions on events, changed maths on function definitions) — so the
 *    package's generic surface is the manifest-gated COLUMNS and INSPECTOR ENTRIES on the core
 *    tables. The suite pins: the declaration exists, no model-level group exists (honest), the
 *    package content exists in the text, and `read.object` carries the package members (the dyn
 *    event's `applyToAll`/`cboTerm` attributes with their namespace URI, the arrays compartment's
 *    `listOfDimensions` child list, the req function definition's `listOfChangedMaths`).
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import init from '../src/wasm-pkg/biodivine_sbml_workbench_wasm.js';
import { DocumentSession } from '../src/worker/document';

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = resolve(here, '..');
const fixturesDir = resolve(webRoot, 'e2e/fixtures');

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

async function openFixture(name: string): Promise<{ session: DocumentSession; text: string }> {
  await ensureModule();
  const text = readFileSync(resolve(fixturesDir, name), 'utf8');
  const session = new DocumentSession();
  await session.open(text);
  return { session, text };
}

/* -------------------------------------------------------------------------------------------- */
/* multi: the model-level speciesTypes group and the not-lossless ci formulas                    */
/* -------------------------------------------------------------------------------------------- */

describe('multi package tables (multi_example4.xml)', () => {
  it('the speciesTypes group count equals read.list and the independent text scan', async () => {
    const { session, text } = await openFixture('multi_example4_library.xml');
    const outline = await session.outline();

    // The declaration exists and classifies as the typed multi package.
    const declaration = outline.declarations.find(
      (decl) => decl.classification.kind === 'typed' && decl.classification.packageName === 'multi',
    );
    expect(declaration).toBeDefined();

    // The model-level multi group: addressed by the OUTLINE's js name (the C8-1 discipline).
    const group = outline.groups.find(
      (candidate) =>
        candidate.packageName === 'multi' && candidate.listName === 'listOfSpeciesTypes',
    );
    expect(group).toBeDefined();
    expect(group?.js).toBe('speciesTypes');

    // The count derivation: the outline's count, read.list's total (the XML-name addressing) and
    // the raw text's own spellings all agree.
    const listed = await session.list(group?.listName ?? 'listOfSpeciesTypes', {
      offset: 0,
      limit: 1,
    });
    expect(listed.total).toBe(group?.count);
    const speciesTypeItems = (
      text.match(/<multi:listOfSpeciesTypes>([\s\S]*?)<\/multi:listOfSpeciesTypes>/)?.[1] ?? ''
    ).match(/<multi:speciesType[\s>]/g);
    expect(listed.total).toBe(speciesTypeItems?.length ?? 0);
    expect(listed.total).toBe(4);
    // The rows carry the species types' identifiers (multi:id, namespaced — the identifierOf scan).
    const rows = await session.list(group?.listName ?? 'listOfSpeciesTypes', {
      offset: 0,
      limit: 10,
    });
    expect(rows.items.length).toBe(4);
    for (const row of rows.items) {
      expect(row.id, 'a species type row without an id').not.toBeNull();
    }
  });

  it('the ci-attribute formulas answer the not-lossless verdict (the C5 fallback)', async () => {
    const { session } = await openFixture('multi_example4_library.xml');
    const math = session.math({ sid: 'rc_Cis_Association', field: 'kineticLaw.math' });
    expect(math.xml.length).toBeGreaterThan(0);
    // The renderer typesets the tree (the ci TEXT is what the tree carries)...
    expect(math.representable).toBe(true);
    // ...but the A3 verdict flags the formulas: the ci elements carry multi attributes, so the
    // infix text is not losslessly editable — the C5 editor offers raw XML for them.
    expect(math.infix).not.toBeNull();
    expect(math.infix?.losslesslyEditable).toBe(false);
    const offenders = math.infix?.offenders ?? [];
    expect(offenders.length).toBe(2);
    for (const offender of offenders) {
      expect(offender.xml).toContain('multi:speciesReference');
    }
  });
});

/* -------------------------------------------------------------------------------------------- */
/* distrib, arrays, dyn, req: the manifest-gated surface on the core tables                      */
/* -------------------------------------------------------------------------------------------- */

describe('distrib package tables (distrib-example1.xml)', () => {
  it('declares, carries no model-level group, and its content is on the function definitions', async () => {
    const { session, text } = await openFixture('distrib_example1_library.xml');
    const outline = await session.outline();

    const declaration = outline.declarations.find(
      (decl) =>
        decl.classification.kind === 'typed' && decl.classification.packageName === 'distrib',
    );
    expect(declaration).toBeDefined();
    // The honest fact: distrib adds no model-level list, so no navigator group carries it.
    expect(outline.groups.filter((group) => group.packageName === 'distrib')).toHaveLength(0);
    // The content exists: the distrib inputs on the function definition.
    expect(text).toContain('<distrib:listOfDistribInputs');
    expect(text).toContain('<distrib:distribInput');
    expect(text).toContain('distrib:drawFromDistribution');
    // The inspector surface: the distrib list nests under the definition's
    // `distrib:drawFromDistribution` child (not a direct `listOf*` child, so the Structure
    // section does not list it — the raw-XML view of the definition carries it, as it stands).
    const functionDefinitions = await session.list('listOfFunctionDefinitions', {
      offset: 0,
      limit: 10,
    });
    expect(functionDefinitions.total).toBe(1);
    const first = functionDefinitions.items[0];
    expect(first).toBeDefined();
    const raw = session.rawXml({ path: first?.path ?? '' });
    expect(raw.xml).toContain('<distrib:drawFromDistribution');
    expect(raw.xml).toContain('<distrib:listOfDistribInputs');
  });
});

describe('arrays package tables (arrays-example1.xml)', () => {
  it('declares, carries no model-level group, and its dimensions hang off the core objects', async () => {
    const { session, text } = await openFixture('arrays_example1_library.xml');
    const outline = await session.outline();

    const declaration = outline.declarations.find(
      (decl) =>
        decl.classification.kind === 'typed' && decl.classification.packageName === 'arrays',
    );
    expect(declaration).toBeDefined();
    expect(outline.groups.filter((group) => group.packageName === 'arrays')).toHaveLength(0);
    expect(text).toContain('<arrays:listOfDimensions');
    expect(text).toContain('<arrays:listOfIndices');
    // The inspector surface: the arrays compartment carries its listOfDimensions child list.
    const compartments = await session.list('listOfCompartments', { offset: 0, limit: 10 });
    expect(compartments.total).toBe(1);
    const object = await session.object({ path: compartments.items[0]?.path ?? '' });
    const dimensions = object.childLists.find((list) => list.listName === 'listOfDimensions');
    expect(dimensions).toBeDefined();
    expect(dimensions?.count).toBe(1);
  });
});

describe('dyn package tables (dyn-example1.xml)', () => {
  it('declares, carries no model-level group, and its event extensions reach the inspector', async () => {
    const { session, text } = await openFixture('dyn_example1_library.xml');
    const outline = await session.outline();

    const declaration = outline.declarations.find(
      (decl) => decl.classification.kind === 'typed' && decl.classification.packageName === 'dyn',
    );
    expect(declaration).toBeDefined();
    expect(outline.groups.filter((group) => group.packageName === 'dyn')).toHaveLength(0);
    // The content: the two event extensions.
    expect(text).toContain('dyn:applyToAll');
    expect(text).toContain('dyn:cboTerm');
    // The inspector surface: the event's attributes carry the dyn namespace URI (the fixture
    // has two events, each carrying the two extensions).
    const events = await session.list('listOfEvents', { offset: 0, limit: 10 });
    expect(events.total).toBe(2);
    const object = await session.object({ path: events.items[0]?.path ?? '' });
    const applyToAll = object.attributes.find((attr) => attr.name === 'applyToAll');
    expect(applyToAll).toBeDefined();
    expect(applyToAll?.namespaceUri).toContain('/dyn');
    const cboTerm = object.attributes.find((attr) => attr.name === 'cboTerm');
    expect(cboTerm).toBeDefined();
    expect(cboTerm?.namespaceUri).toContain('/dyn');
  });
});

describe('req package tables (req_example1.xml)', () => {
  it('declares, carries no model-level group, and its changed maths hang off the function definition', async () => {
    const { session, text } = await openFixture('req_example1_library.xml');
    const outline = await session.outline();

    const declaration = outline.declarations.find(
      (decl) => decl.classification.kind === 'typed' && decl.classification.packageName === 'req',
    );
    expect(declaration).toBeDefined();
    expect(outline.groups.filter((group) => group.packageName === 'req')).toHaveLength(0);
    expect(text).toContain('<req:listOfChangedMaths');
    expect(text).toContain('<req:changedMath');
    expect(text).toContain('req:changedBy');
    // The inspector surface: the function definition's child lists carry the req list.
    const functionDefinitions = await session.list('listOfFunctionDefinitions', {
      offset: 0,
      limit: 10,
    });
    expect(functionDefinitions.total).toBe(1);
    const object = await session.object({ path: functionDefinitions.items[0]?.path ?? '' });
    const changedMaths = object.childLists.find((list) => list.listName === 'listOfChangedMaths');
    expect(changedMaths).toBeDefined();
    expect(changedMaths?.count).toBe(1);
  });
});
