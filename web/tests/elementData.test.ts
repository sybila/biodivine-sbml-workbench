/**
 * The element-data reads against the built wasm module (task C1B acceptance):
 *
 *  - **malformed-value resilience** — the core "read a broken document" showcase: one malformed
 *    attribute breaks only its own field (red marker + raw + parse error), leaving the rest of
 *    the object usable;
 *  - the reaction equation data (the F-TABLES equation column's source) and the kinetic law's
 *    MathML (the read-only rate-law column);
 *  - the namespaced-identifier fallback (`qual:id`) that makes package objects selectable;
 *  - the MathML fields, notes and child lists the inspector reads.
 *
 * Like `outlineCounts.test.ts`, this test loads the built wasm module in Node (the build artifact
 * `scripts/build-wasm.sh` produces; verify.sh builds it before Vitest runs) and runs the SAME
 * pure modules the worker runs — `lib/elementData.ts` + `lib/manifest.ts` — on the real element
 * tree, so the typed reads cannot drift from what the library answers.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { describe, it, expect, beforeAll } from 'vitest';
import init, * as sbml from '../src/wasm-pkg/biodivine_sbml_workbench_wasm.js';
import {
  buildClassIndex,
  classesForElement,
  getterNameFor,
  parseManifest,
  unifiedAttributes,
} from '../src/lib/manifest';
import {
  childListsOf,
  firstMathXml,
  identifierOf,
  kineticLawMathXml,
  mathFieldsOf,
  notesXmlOf,
  reactionEquationOf,
  typedAttributeRead,
  type TypedContext,
} from '../src/lib/elementData';
import { listJsName, type OutlineElement } from '../src/lib/outline';

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = resolve(here, '..');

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

type WasmElement = sbml.XmlElement;

function readFixture(relative: string): sbml.SbmlDocument {
  return sbml.SbmlDocument.read(readFileSync(resolve(webRoot, relative), 'utf8'));
}

function findAll(element: WasmElement, name: string): WasmElement[] {
  const found: WasmElement[] = [];
  const walk = (el: WasmElement): void => {
    if (el.localName() === name) {
      found.push(el);
    }
    for (const child of el.childElements()) {
      walk(child);
    }
  };
  walk(element);
  return found;
}

/** The worker's typed dispatch, replicated here so the pure modules can be tested in Node
 *  (`DocumentSession` itself imports the `?url` wasm binding and only runs in the worker). */
function typedContextFor(element: OutlineElement): TypedContext | null {
  const instance = element.typed?.();
  if (instance === undefined || instance === null) {
    return null;
  }
  const instances: unknown[] = [instance];
  const upcastable = instance as { upcast?: () => unknown };
  if (typeof upcastable.upcast === 'function') {
    const base = upcastable.upcast();
    if (base !== undefined && base !== null && base !== instance) {
      instances.push(base);
    }
  }
  return { instances };
}

// Fixtures live under `web/` (e2e fixtures and the bundled gallery), not at the repo root.
const BROKEN_FIXTURE = 'e2e/fixtures/broken_values_selfauthored.xml';
const QUAL_FIXTURE = 'e2e/fixtures/qual_minimal_selfauthored.xml';
const CHOLESTEROL = 'public/examples/cholesterol_metabolism_and_atherosclerosis.xml';

describe('typed attribute reads (spec section 5.1 rule 3: no panic crosses the boundary)', () => {
  let manifest: ReturnType<typeof parseManifest>;
  let speciesClasses: ReturnType<typeof classesForElement>;

  beforeAll(async () => {
    await ensureModule();
    manifest = parseManifest(sbml.sbmlManifest() as unknown[]);
    speciesClasses = classesForElement(buildClassIndex(manifest), 'species');
  });

  it('finds the species classes core-first', () => {
    expect(speciesClasses.map((c) => c['class'])).toContain('Species');
    expect(speciesClasses[0]?.package).toBe('core');
  });

  it('the typed getter name follows the manifest js name', () => {
    expect(getterNameFor('initialAmount')).toBe('getInitialAmount');
    expect(getterNameFor('metaId')).toBe('getMetaId');
  });

  /**
   * The advisor's condition for C1B, verbatim in spirit: "one malformed attribute breaks only its
   * own cell/field (red marker + raw + error), leaving the rest of the row and the other fields
   * of the same object usable".
   */
  it('a malformed attribute breaks only its own field; the rest of the object stays usable', () => {
    const doc = readFixture(BROKEN_FIXTURE);
    const broken = findAll(doc.root(), 'species')[0] as OutlineElement;
    const context = typedContextFor(broken);
    expect(context).not.toBeNull();

    const attributes = new Map(
      speciesClasses[0]!.attributes.map((attribute) => [attribute.name, attribute]),
    );
    const read = (name: string) => typedAttributeRead(attributes.get(name)!, context);

    // The two malformed values of the fixture: each reports its own parse error and raw text...
    const amount = read('initialAmount');
    expect(amount.state).toBe('malformed');
    expect(amount.state === 'malformed' && amount.raw).toBe('oops');
    expect(amount.state === 'malformed' && amount.error).toContain('initialAmount');
    const bool = read('hasOnlySubstanceUnits');
    expect(bool.state).toBe('malformed');
    expect(bool.state === 'malformed' && bool.raw).toBe('perhaps');

    // ...while every other field of the SAME object reads fine.
    expect(read('id')).toEqual({ state: 'ok', value: 's1' });
    expect(read('name')).toEqual({ state: 'ok', value: 'species one' });
    expect(read('compartment')).toEqual({ state: 'ok', value: 'c1' });
    expect(read('boundaryCondition')).toEqual({ state: 'ok', value: false });
    expect(read('constant')).toEqual({ state: 'ok', value: false });

    // And the other object of the document is entirely unaffected.
    const healthy = findAll(doc.root(), 'species')[1] as OutlineElement;
    const healthyContext = typedContextFor(healthy);
    expect(typedAttributeRead(attributes.get('initialAmount')!, healthyContext)).toEqual({
      state: 'ok',
      value: 1.5,
    });
    doc.free();
  });

  it('an untyped element answers untyped with its raw text', () => {
    const doc = readFixture(BROKEN_FIXTURE);
    // The <model> element: the manifest declares no class for it under this name in the broken
    // fixture's dispatch (the model IS typed, but an arbitrary element is not): use the root.
    const root = doc.root() as OutlineElement;
    const context = typedContextFor(root);
    expect(context).toBeNull(); // <sbml> matches no typed class
    expect(
      typedAttributeRead(
        { name: 'level', js: 'level', type: 'u32', required: true, package: 'core' },
        null,
      ),
    ).toEqual({
      state: 'untyped',
      raw: null,
    });
    doc.free();
  });
});

describe('the reaction equation data (F-TABLES equation column)', () => {
  beforeAll(async () => {
    await ensureModule();
  });

  it('reads cholesterol reaction_1: reversible=false, one reactant, one product, a kinetic law', () => {
    const doc = readFixture(CHOLESTEROL);
    const reaction = findAll(doc.root(), 'reaction')[0] as OutlineElement;
    const equation = reactionEquationOf(reaction);
    expect(equation.reversible).toBe(false);
    expect(equation.reactants.length + equation.products.length).toBeGreaterThanOrEqual(2);
    for (const ref of [...equation.reactants, ...equation.products]) {
      expect(ref.species).not.toBeNull();
    }
    const xml = kineticLawMathXml(reaction);
    expect(xml).not.toBeNull();
    expect(xml).toContain('<math');
    doc.free();
  });

  it('a reaction with no kinetic law has no rate law (honest null, not an empty string)', () => {
    const doc = readFixture(BROKEN_FIXTURE); // no reactions at all in this fixture
    expect(findAll(doc.root(), 'reaction')).toHaveLength(0);
    doc.free();
    // The generated large model's reactions DO have references but no kinetic laws; build one
    // here with a tiny document instead of generating 10 MB at test time.
    const tiny = sbml.SbmlDocument.read(
      '<sbml xmlns="http://www.sbml.org/sbml/level3/version2/core" level="3" version="2">' +
        '<model id="m"><listOfReactions><reaction id="r1" reversible="false">' +
        '<listOfReactants><speciesReference species="a" stoichiometry="1"/></listOfReactants>' +
        '<listOfProducts><speciesReference species="b"/></listOfProducts>' +
        '</reaction></listOfReactions></model></sbml>',
    );
    const reaction = findAll(tiny.root(), 'reaction')[0] as OutlineElement;
    expect(kineticLawMathXml(reaction)).toBeNull();
    const equation = reactionEquationOf(reaction);
    expect(equation.reversible).toBe(false);
    expect(equation.reactants).toEqual([{ species: 'a', stoichiometry: 1 }]);
    // A missing stoichiometry is null (the formatter shows the bare species: SBML default 1).
    expect(equation.products).toEqual([{ species: 'b', stoichiometry: null }]);
    tiny.free();
  });

  it('the reversible default is true when the attribute is absent', () => {
    const doc = sbml.SbmlDocument.read(
      '<sbml xmlns="http://www.sbml.org/sbml/level3/version2/core" level="3" version="2">' +
        '<model id="m"><listOfReactions><reaction id="r1">' +
        '<listOfProducts><speciesReference species="b"/></listOfProducts>' +
        '</reaction></listOfReactions></model></sbml>',
    );
    const reaction = findAll(doc.root(), 'reaction')[0] as OutlineElement;
    expect(reactionEquationOf(reaction).reversible).toBe(true);
    doc.free();
  });
});

describe('the namespaced-identifier fallback (package objects are selectable)', () => {
  beforeAll(async () => {
    await ensureModule();
  });

  it('reads qual:id from a namespaced attribute', () => {
    const doc = readFixture(QUAL_FIXTURE);
    const qualSpecies = findAll(doc.root(), 'qualitativeSpecies')[0] as OutlineElement;
    expect(qualSpecies.attribute('id')).toBeUndefined(); // the unqualified read misses it
    expect(identifierOf(qualSpecies, 'id')).toBe('qs1');
    expect(identifierOf(qualSpecies, 'name')).toBeNull();
    doc.free();
  });

  it('the manifest declares the qual class for the element name', () => {
    const classes = classesForElement(
      buildClassIndex(parseManifest(sbml.sbmlManifest() as unknown[])),
      'qualitativeSpecies',
    );
    expect(classes.map((c) => c['class'])).toContain('QualitativeSpecies');
    const attributes = unifiedAttributes(classes).map((a) => a.name);
    expect(attributes).toContain('initialLevel');
    expect(attributes).toContain('maxLevel');
  });
});

describe('the inspector element reads', () => {
  beforeAll(async () => {
    await ensureModule();
  });

  it('collects the MathML fields, notes and child lists of a reaction', () => {
    const doc = readFixture(CHOLESTEROL);
    const reaction = findAll(doc.root(), 'reaction')[0] as OutlineElement;
    const fields = mathFieldsOf(reaction);
    expect(fields.some((field) => field.field === 'kineticLaw.math')).toBe(true);
    expect(firstMathXml(reaction)).toContain('<math');
    const lists = childListsOf(reaction, listJsName);
    expect(lists.map((l) => l.js)).toContain('reactants');
    expect(notesXmlOf(reaction)).toBeNull(); // the fixture's reactions carry no notes of their own
    doc.free();
  });

  it('finds the math field of a rule (assignmentRule.math)', () => {
    const doc = readFixture(CHOLESTEROL);
    const rule = findAll(doc.root(), 'assignmentRule')[0] as OutlineElement;
    const fields = mathFieldsOf(rule);
    // A rule carries its `<math>` as a direct child: the field is `math` (a reaction's kinetic
    // law carries it one level down: `kineticLaw.math`).
    expect(fields.map((f) => f.field)).toContain('math');
    doc.free();
  });
});
