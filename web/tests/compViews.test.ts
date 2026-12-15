// @vitest-environment node
/**
 * The comp view's data tests (task C8 part 2 acceptance criterion 2; workbench spec section 8
 * F-PKG, comp item): the counts the comp view shows EQUAL an INDEPENDENT derivation — the raw
 * fixture text's own element spellings (a regex scan, independent of the walk) and, for the one
 * list the object index also sees, the worker's own `read.list` total (the library's typed list
 * length — the packageViews.test.ts derivation).
 *
 * Covered, per the acceptance criteria:
 *
 *  - the three comp fixtures (`eg-replacement`, `eg-ports`, `comp-21001` — byte-identical copies
 *    of the library's `test-inputs/comp/` documents, provenance in the fixtures README): the
 *    definition tree, the external model definitions, the submodels, the ports and the
 *    replacement sites, every count derived;
 *  - the RESOLUTION the replacement links rely on: a submodel's `comp:modelRef` resolves to a
 *    model definition or an external model definition; a replacement's `comp:idRef` resolves to
 *    the object inside the referenced definition, `comp:portRef` to a port of it, `comp:deletion`
 *    to a deletion of the submodel (the advisor's condition: the comp view's links resolve — the
 *    e2e clicks one);
 *  - the ports' "what they expose": every port whose `comp:idRef` names an object of its
 *    definition resolves to that object's structural path (the D15 `@path` route payload).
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

async function openFixture(path: string): Promise<{ session: DocumentSession; text: string }> {
  await ensureModule();
  const text = readFileSync(path, 'utf8');
  const session = new DocumentSession();
  await session.open(text);
  return { session, text };
}

/** The independent derivation: how many times the raw text spells the element. */
function countIn(text: string, element: string): number {
  return (text.match(new RegExp(`<comp:${element}[\\s>]`, 'g')) ?? []).length;
}

/* -------------------------------------------------------------------------------------------- */
/* eg-replacement: the replacement-rich fixture                                                  */
/* -------------------------------------------------------------------------------------------- */

describe('comp view data (eg-replacement.xml)', () => {
  const PATH = resolve(fixturesDir, 'comp_eg_replacement_library.xml');

  it('counts equal the independent text derivation and the read.list total', async () => {
    const { session, text } = await openFixture(PATH);
    const comp = session.comp();

    expect(comp.present).toBe(true);
    // The definition tree, derived from the raw text.
    expect(comp.modelDefinitions.length).toBe(countIn(text, 'modelDefinition'));
    expect(comp.externalModelDefinitions.length).toBe(0);
    // The submodels: the text derivation AND the library's typed list (the object index sees
    // this one — listOfSubmodels is a model-level list).
    expect(comp.submodels.length).toBe(countIn(text, 'submodel'));
    const listTotal = await session.list('listOfSubmodels', { offset: 0, limit: 1 });
    expect(comp.submodels.length).toBe(listTotal.total);
    // The replacement sites: both spellings of the raw text.
    expect(comp.replacements.length).toBe(
      countIn(text, 'replacedElement') + countIn(text, 'replacedBy'),
    );
    // The ports of every definition.
    const portTotal = comp.modelDefinitions.reduce((sum, def) => sum + def.ports.length, 0);
    expect(portTotal).toBe(countIn(text, 'port'));
    // Non-vacuity floors (the sweep's discipline).
    expect(comp.modelDefinitions.length).toBeGreaterThanOrEqual(2);
    expect(comp.submodels.length).toBeGreaterThanOrEqual(2);
    expect(comp.replacements.length).toBeGreaterThanOrEqual(6);
  });

  it('resolves the submodels, the ports and every replacement reference', async () => {
    const { session } = await openFixture(PATH);
    const comp = session.comp();

    // The submodels: A -> enzyme (a model definition), B -> simple (a model definition).
    const byId = new Map(comp.submodels.map((sub) => [sub.id, sub]));
    expect(byId.get('A')?.resolvedKind).toBe('modelDefinition');
    expect(byId.get('A')?.modelRef).toBe('enzyme');
    expect(byId.get('B')?.resolvedKind).toBe('modelDefinition');
    expect(byId.get('B')?.modelRef).toBe('simple');
    // Every submodel's resolved path names the definition the walk listed.
    const definitionPaths = new Set(comp.modelDefinitions.map((def) => def.path));
    for (const sub of comp.submodels) {
      expect(sub.resolvedPath !== null && definitionPaths.has(sub.resolvedPath)).toBe(true);
    }

    // The ports: every port of the enzyme definition exposes a resolved object of it.
    const enzyme = comp.modelDefinitions.find((def) => def.id === 'enzyme');
    expect(enzyme).toBeDefined();
    expect(enzyme?.ports.length).toBe(7);
    for (const port of enzyme?.ports ?? []) {
      expect(port.exposedPath, `port ${port.id} exposes ${port.idRef}`).not.toBeNull();
      expect(port.exposedKind).not.toBeNull();
    }
    // The exposed objects are the definition's own: compartment, S, E, D, ES, J0, J1.
    const exposedIds = new Set(
      (enzyme?.ports ?? []).map((port) => port.idRef).filter((id): id is string => id !== null),
    );
    expect([...exposedIds].sort()).toEqual(['D', 'E', 'ES', 'J0', 'J1', 'S', 'compartment'].sort());

    // The replacements: every site's reference resolves (the advisor's condition — the e2e
    // clicks one of these links).
    for (const replacement of comp.replacements) {
      expect(replacement.submodelPath, `site ${replacement.path}`).not.toBeNull();
      if (replacement.kind === 'replacedElement' && replacement.idRef !== null) {
        // An idRef site: the target is the object inside the referenced definition.
        expect(replacement.targetKind, `idRef ${replacement.idRef}`).toBe('id');
        expect(replacement.targetPath).not.toBeNull();
        expect(replacement.targetName).not.toBeNull();
        expect(replacement.targetValue).toBe(replacement.idRef);
      } else if (replacement.portRef !== null) {
        expect(replacement.targetKind, `portRef ${replacement.portRef}`).toBe('port');
        expect(replacement.targetPath).not.toBeNull();
        expect(replacement.targetName).toBe('port');
      } else if (replacement.deletion !== null) {
        expect(replacement.targetKind, `deletion ${replacement.deletion}`).toBe('deletion');
        expect(replacement.targetPath).not.toBeNull();
      }
    }
    // The carriers are the model's own objects, each with a route.
    for (const replacement of comp.replacements) {
      expect(replacement.carrierKind).not.toBeNull();
      expect(replacement.carrierPath).toContain('sbml/model');
    }
  });
});

/* -------------------------------------------------------------------------------------------- */
/* eg-ports: the external model definitions                                                      */
/* -------------------------------------------------------------------------------------------- */

describe('comp view data (eg-ports.xml)', () => {
  const PATH = resolve(fixturesDir, 'comp_eg_ports_library.xml');

  it('lists the external model definition with its source and modelRef', async () => {
    const { session, text } = await openFixture(PATH);
    const comp = session.comp();

    expect(comp.externalModelDefinitions.length).toBe(countIn(text, 'externalModelDefinition'));
    expect(comp.externalModelDefinitions.length).toBe(1);
    const external = comp.externalModelDefinitions[0];
    expect(external.id).toBe('ExtMod1');
    expect(external.source).toBe('enzyme_model.xml');
    expect(external.modelRef).toBe('enzyme');
    // The submodel A instantiates the external definition; B the model definition.
    const byId = new Map(comp.submodels.map((sub) => [sub.id, sub]));
    expect(byId.get('A')?.resolvedKind).toBe('externalModelDefinition');
    expect(byId.get('B')?.resolvedKind).toBe('modelDefinition');
    // The portRef replacement of the compartment resolves against the "simple" definition's ports.
    const portSite = comp.replacements.find(
      (replacement) => replacement.portRef === 'compartment_port',
    );
    expect(portSite?.targetKind).toBe('port');
    expect(portSite?.targetPath).not.toBeNull();
  });
});

/* -------------------------------------------------------------------------------------------- */
/* comp-21001: the L3V1 fixture the task brief names                                             */
/* -------------------------------------------------------------------------------------------- */

describe('comp view data (comp-21001-pass-00-01-sev1-l3v1.xml)', () => {
  const PATH = resolve(fixturesDir, 'comp_21001_library.xml');

  it('resolves the chain reference into the model definition', async () => {
    const { session, text } = await openFixture(PATH);
    const comp = session.comp();

    expect(comp.present).toBe(true);
    expect(comp.modelDefinitions.length).toBe(countIn(text, 'modelDefinition'));
    expect(comp.modelDefinitions.length).toBe(1);
    expect(comp.modelDefinitions[0]?.id).toBe('moddef1');
    // The submodel with its deletion (comp:id + comp:metaIdRef on the deletion element).
    expect(comp.submodels.length).toBe(1);
    const sub = comp.submodels[0];
    expect(sub.id).toBe('sub1');
    expect(sub.modelRef).toBe('moddef1');
    expect(sub.resolvedKind).toBe('modelDefinition');
    expect(sub.deletions.length).toBe(1);
    expect(sub.deletions[0]?.id).toBe('d');
    expect(sub.deletions[0]?.metaIdRef).toBe('p80_raterule');
    // The replacement on the parameter p8: its idRef names p80 INSIDE the definition — the chain
    // reference the task brief points at (the reference table does not type it; the walk reads
    // it off the raw element).
    const chain = comp.replacements.find((replacement) => replacement.idRef === 'p80');
    expect(chain).toBeDefined();
    expect(chain?.targetKind).toBe('id');
    expect(chain?.targetName).toBe('parameter');
    expect(chain?.targetPath).not.toBeNull();
    // The chain reference resolves (above). This fixture's `comp:deletion` lives on the
    // SUBMODEL's deletion element (asserted above); the `comp:deletion` ATTRIBUTE of a
    // replacement site is eg-replacement's shape (covered in its own suite).
    expect(comp.replacements.filter((replacement) => replacement.deletion !== null).length).toBe(0);
  });
});
