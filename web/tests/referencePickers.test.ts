/**
 * The reference pickers are MANIFEST-DRIVEN (task C6 acceptance criterion; workbench spec section
 * 8 F-EDIT: "reference pickers for `SIdRef` attributes, which list the existing objects of the
 * target classes from `refTargets`"). This test walks EVERY class and EVERY attribute of the REAL
 * manifest — the built wasm module's `sbmlManifest()`, the same artifact the worker serves — and
 * asserts that `pickerPlanFor` derives exactly what the manifest states:
 *
 *  - every `SIdRef`-typed attribute's plan carries the attribute's `refTargets` verbatim (or the
 *    wildcard free-text path when `refTargets` is absent — the A4 schema's "wildcard = absence");
 *  - the plan's identifier space equals the attribute's `refKind`;
 *  - the candidate list kinds are the manifest's own `lists.itemClass` mapping of those targets —
 *    and every target the mapping does NOT cover is recorded as unmapped (the honest degradation
 *    the UI notes), so nothing about the target classes is hardcoded on either side;
 *  - every NON-SIdRef attribute (including the `String`-typed reference rows such as `Cn.units`)
 *    derives no picker.
 *
 * The manifest is a build artifact of the binding layer (task A4's run-time `refTargets` lookup);
 * if its reference schema moves, this test moves with it — that is the point.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { describe, expect, it, beforeAll } from 'vitest';
import init, * as sbml from '../src/wasm-pkg/biodivine_sbml_workbench_wasm.js';
import { parseManifest } from '../src/lib/manifest';
import {
  buildItemClassIndex,
  candidateWarning,
  pickerPlanFor,
  PREDEFINED_UNITS,
  targetLabelOf,
} from '../src/lib/referencePickers';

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

describe('the reference pickers derive from the manifest (task C6)', () => {
  beforeAll(ensureModule);

  it('every SIdRef attribute of the real manifest derives its plan from its own schema', () => {
    const manifest = parseManifest(sbml.sbmlManifest() as unknown[]);
    const itemClasses = buildItemClassIndex(manifest);

    let sidRefCount = 0;
    let wildcardCount = 0;
    let pickerCount = 0;
    let unitSpaceCount = 0;
    const unmappedSeen = new Set<string>();

    for (const clazz of manifest) {
      for (const attribute of clazz.attributes) {
        const plan = pickerPlanFor(attribute, itemClasses);
        const isSIdRef = attribute.type === 'SIdRef';
        if (!isSIdRef) {
          // No SIdRef type: no picker, no targets — the plan stays the empty free-text one.
          expect(plan.mode, `${clazz['class']}.${attribute.name}`).toBe('freeText');
          expect(plan.targetClasses, `${clazz['class']}.${attribute.name}`).toBeNull();
          expect(plan.listKinds, `${clazz['class']}.${attribute.name}`).toEqual([]);
          continue;
        }
        sidRefCount += 1;
        const where = `${clazz['class']}.${attribute.name}`;
        // (1) The target classes ARE the manifest's `refTargets` — verbatim, never a rewritten
        // list (the wildcard's absence stays a `null`, the A4 schema's "wildcard = absence").
        expect(plan.targetClasses, where).toEqual(attribute.refTargets ?? null);
        // (2) The identifier space is the attribute's own `refKind`.
        expect(plan.refKind, where).toBe(attribute.refKind ?? null);
        expect(plan.unitSpace, where).toBe(attribute.refKind === 'UnitSId');
        if (attribute.refKind === 'UnitSId') {
          unitSpaceCount += 1;
        }
        if (attribute.refTargets === undefined) {
          // (3) The wildcard: free text, no candidates, no targets to map.
          wildcardCount += 1;
          expect(plan.mode, where).toBe('freeText');
          expect(plan.listKinds, where).toEqual([]);
          expect(plan.unmappedTargets, where).toEqual([]);
          continue;
        }
        // (4) The concrete targets: every one maps to the manifest's own `lists.itemClass`
        // containers, and the ones that map nowhere are recorded as unmapped (the UI's note).
        const mapped: string[] = [];
        for (const target of attribute.refTargets) {
          const kinds = itemClasses.get(target);
          if (kinds !== undefined && kinds.length > 0) {
            mapped.push(target);
            for (const kind of kinds) {
              expect(plan.listKinds, `${where} via ${target}`).toContain(kind);
            }
          } else {
            unmappedSeen.add(`${where} -> ${target}`);
            expect(plan.unmappedTargets, `${where} via ${target}`).toContain(target);
          }
        }
        if (mapped.length > 0) {
          pickerCount += 1;
          expect(plan.mode, where).toBe('picker');
          expect(plan.targetPackage, where).toBe(attribute.refTargetPackage ?? '');
          expect(plan.listKinds.length, where).toBeGreaterThan(0);
        } else {
          // Every target unmapped: the honest degradation — free text, targets still stated.
          expect(plan.mode, where).toBe('freeText');
          expect(plan.listKinds, where).toEqual([]);
        }
      }
    }

    // The walk found the reference space (the A4 task's figures were 74 SIdRef rows, 63 with
    // concrete targets, 11 UnitSId — the floors below pin that the walk is not vacuous; the
    // manifest test in the library repo pins the schema itself).
    expect(sidRefCount).toBeGreaterThanOrEqual(70);
    expect(pickerCount).toBeGreaterThanOrEqual(50);
    expect(wildcardCount).toBeGreaterThanOrEqual(5);
    expect(unitSpaceCount).toBeGreaterThanOrEqual(5);
    // The unmapped targets are the layout/comp families the A4 figures describe — derived, and
    // the UI's note names them; assert they were SEEN (the list itself moves with the manifest).
    expect(unmappedSeen.size).toBeGreaterThanOrEqual(1);
  });

  it('the core acceptance examples derive the shapes the A4 manifest test pins', () => {
    const manifest = parseManifest(sbml.sbmlManifest() as unknown[]);
    const itemClasses = buildItemClassIndex(manifest);
    const find = (clazz: string, attribute: string) => {
      const entry = manifest.find((candidate) => candidate['class'] === clazz);
      expect(entry, clazz).toBeDefined();
      const found = entry?.attributes.find((candidate) => candidate.name === attribute);
      expect(found, `${clazz}.${attribute}`).toBeDefined();
      return found!;
    };

    // Species.compartment -> Compartment (core): the picker lists the compartments group.
    const compartment = pickerPlanFor(find('Species', 'compartment'), itemClasses);
    expect(compartment.mode).toBe('picker');
    expect(compartment.targetClasses).toEqual(['Compartment']);
    expect(compartment.listKinds).toContain('compartments');

    // SpeciesReference.species -> Species (core): the reaction editor's species references.
    const species = pickerPlanFor(find('SpeciesReference', 'species'), itemClasses);
    expect(species.mode).toBe('picker');
    expect(species.targetClasses).toEqual(['Species']);
    expect(species.listKinds).toContain('species');

    // Species.substanceUnits: a UnitSId row IS SIdRef-typed; the space adds the predefined units.
    const substanceUnits = pickerPlanFor(find('Species', 'substanceUnits'), itemClasses);
    expect(substanceUnits.mode).toBe('picker');
    expect(substanceUnits.refKind).toBe('UnitSId');
    expect(substanceUnits.unitSpace).toBe(true);
    expect(substanceUnits.targetClasses).toEqual(['UnitDefinition']);
    expect(substanceUnits.listKinds).toContain('unitDefinitions');

    // A plain SId (Compartment.id) and a String-typed reference row (Cn.units) take no picker:
    // the plan of a non-SIdRef attribute is the empty free-text one (the `refKind` marker lives
    // on the MANIFEST attribute — the type describes the accessor, `refKind` only marks).
    expect(pickerPlanFor(find('Compartment', 'id'), itemClasses).mode).toBe('freeText');
    const cnUnits = pickerPlanFor(find('Cn', 'units'), itemClasses);
    expect(cnUnits.mode).toBe('freeText');
    expect(cnUnits.refKind).toBeNull();
    expect(find('Cn', 'units').refKind).toBe('UnitSId'); // the marker stays on the manifest row
  });

  it('the warning fires on a value that matches no candidate and clears on a match', () => {
    const candidates = new Set(['cell', 'Plasma']);
    // The pure function the picker renders: free text stays allowed, the warning is the flag.
    expect(candidateWarning('cell', candidates, 'Compartment')).toBeNull();
    expect(candidateWarning('', candidates, 'Compartment')).toBeNull(); // empty: nothing to judge
    expect(candidateWarning('nope', candidates, 'Compartment')).toContain('matches no existing');
    expect(candidateWarning('nope', null, 'Compartment')).toBeNull(); // unloaded: never warn

    // The label names the plan's targets (or the wildcard's honest note).
    const itemClasses = buildItemClassIndex([]);
    const concrete = pickerPlanFor(
      { type: 'SIdRef', refKind: 'SId', refTargets: ['Compartment'], refTargetPackage: '' },
      itemClasses,
    );
    expect(targetLabelOf(concrete)).toBe('Compartment');
    const units = pickerPlanFor(
      { type: 'SIdRef', refKind: 'UnitSId', refTargets: ['UnitDefinition'] },
      itemClasses,
    );
    expect(targetLabelOf(units)).toBe('unit definitions or predefined units');
    const wildcard = pickerPlanFor({ type: 'SIdRef' }, itemClasses);
    expect(targetLabelOf(wildcard)).toContain('any');
  });

  it('the predefined units are the spec\u2019s own list (documented spec knowledge, not manifest data)', () => {
    // The L3 spec's predefined units; the picker appends them to the document's unit definitions.
    expect([...PREDEFINED_UNITS].sort()).toEqual(
      ['area', 'item', 'l', 'litre', 'ml', 'time', 'volume'].sort(),
    );
  });
});
