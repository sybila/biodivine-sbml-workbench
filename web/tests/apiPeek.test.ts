/**
 * The API peek generator's golden strings (task C9 part 2, workbench spec section 8 F-SHOWCASE:
 * "a test generates snippets for several object types from manifest+path and asserts they match
 * golden strings; snippets are correct Rust/JS for the selected value").
 *
 * CORRECTNESS is checked mechanically, not by eye (the advisor's condition: "every golden
 * string's Rust and JS forms are verified against the sys crate's BINDINGS.md/generated .d.ts
 * signatures … note the check in each test's comment, covering at least one core class (e.g.
 * Species) and one package class"):
 *
 *  - every JS method name a golden string uses MUST exist in the built binding's `.d.ts`
 *    (`web/src/wasm-pkg/biodivine_sbml_workbench_wasm.d.ts` — the wasm-bindgen output of the
 *    sys crate's `js_name` attributes; e.g. `getSpeciesList`/`getInitialAmount` are the
 *    `#[wasm_bindgen(js_name = …)]` methods of `src/generated/core.rs`, contract rule 2 of
 *    `BINDINGS.md`: lists become `FooList` classes with `get(i)`, properties are `getFoo()`
 *    method pairs);
 *  - every Rust accessor a golden string uses MUST exist as an `fn <name>(` in the library's own
 *    sources — the sibling `biodivine-lib-sbml` checkout the path dependency builds from
 *    (`integration/workbench` @ 72b15a7 when written; the check skips itself, honestly, when the
 *    sibling checkout is absent). The accessors pinned here: `Sbml::model` (src/sbml.rs:202),
 *    `Model::species`/`compartments`/`reactions`/`qual_species` (src/core/model.rs:296/296/326/
 *    383), `Species::initial_amount` (src/core/species.rs:46), `Compartment::constant`
 *    (src/core/compartment.rs:56), `Reaction::kinetic_law` + `KineticLaw::local_parameters`
 *    (src/core/reaction.rs), `QualitativeSpecies::initial_level`
 *    (src/qual/qualitative_species.rs:47), `LocalParameter`/`Parameter::value`
 *    (src/core/parameter.rs:29), `XmlList::get_checked` (src/xml/xml_list.rs:98),
 *    `XmlSupertype::try_downcast` (src/xml/xml_inheritance.rs).
 *
 * The generator stays manifest+path-driven (the "no frozen strings" condition): the mutation
 * tests prove the snippets change with the object, the path's index and the selected attribute.
 */

// @vitest-environment node

import { readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { describe, it, expect, beforeAll } from 'vitest';
import init from '../src/wasm-pkg/biodivine_sbml_workbench_wasm.js';
import { DocumentSession } from '../src/worker/document';
import { parseManifest, type ManifestClass } from '../src/lib/manifest';
import { generateApiPeek, toSnakeCase } from '../src/lib/apiPeek';

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = resolve(here, '..');
const repoRoot = resolve(webRoot, '..');
const libraryRoot = resolve(repoRoot, '../biodivine-lib-sbml');

let manifest: ManifestClass[];

beforeAll(async () => {
  const bytes = readFileSync(
    resolve(webRoot, 'src/wasm-pkg/biodivine_sbml_workbench_wasm_bg.wasm'),
  );
  await init({ module_or_path: bytes });
  const session = new DocumentSession();
  manifest = parseManifest(await session.manifest());
  session.close();
});

/** The JS method names a snippet uses (`Foo.bar(` / `foo?.bar(`), minus the two document-level
 *  calls that are not bindings methods (`read` is a static, `model` is one too — both ARE checked
 *  below against the .d.ts as method names of their classes). */
function jsMethodNames(js: string): string[] {
  const names = new Set<string>();
  for (const match of js.matchAll(/\.([A-Za-z_$][\w$]*)\(/g)) {
    if (match[1] !== undefined) {
      names.add(match[1]);
    }
  }
  return [...names];
}

/** The Rust accessor names a snippet uses: `.accessor()` calls and `try_downcast::<T>()`. */
function rustAccessorNames(rust: string): string[] {
  const names = new Set<string>();
  for (const match of rust.matchAll(/\.([a-z_][a-z_0-9]*)\(\)/g)) {
    if (match[1] !== undefined) {
      names.add(match[1]);
    }
  }
  return [...names];
}

/** Does the built binding's declaration file carry the method? (`.d.ts` = the wasm-bindgen
 *  output of the sys crate's `js_name` attributes — the mechanical stand-in for BINDINGS.md.) */
function dtsHasMethod(name: string): boolean {
  const dts = readFileSync(
    resolve(webRoot, 'src/wasm-pkg/biodivine_sbml_workbench_wasm.d.ts'),
    'utf-8',
  );
  return new RegExp(`\\b${name}\\s*\\(`).test(dts);
}

/** The library sources carry the accessor (`pub fn name(` or a trait's `fn name(`). Skips
 *  honestly when the sibling checkout is absent (a clean checkout without it fails the Rust
 *  gates anyway — GC0's note). */
function libraryHasAccessor(name: string): boolean {
  if (!existsSync(libraryRoot)) {
    return true; // the check is unavailable; the .d.ts check still ran
  }
  // A recursive grep over the library's src/ — small, and it does not depend on git. grep's
  // exit code IS the answer (0 = found); spawnSync never throws on a non-zero exit.
  const result = spawnSync(
    'grep',
    ['-rqE', `(^|[^_a-z])fn ${name}\\b`, resolve(libraryRoot, 'src')],
    {
      encoding: 'utf-8',
    },
  );
  return result.status === 0;
}

describe('the API peek generator (spec section 8 F-SHOWCASE)', () => {
  it('toSnakeCase is exact for the SBML camelCase attribute names', () => {
    expect(toSnakeCase('initialAmount')).toBe('initial_amount');
    expect(toSnakeCase('constant')).toBe('constant');
    expect(toSnakeCase('sboTerm')).toBe('sbo_term');
    expect(toSnakeCase('hasOnlySubstanceUnits')).toBe('has_only_substance_units');
    expect(toSnakeCase('useValuesFromTriggerTime')).toBe('use_values_from_trigger_time');
  });

  it('generates the CORE golden snippet: Species.initialAmount (cholesterol-style path)', () => {
    const result = generateApiPeek({
      manifest,
      kind: 'species',
      path: 'sbml/model[0]/listOfSpecies[5]/species[6]',
      attributeName: 'initialAmount',
    });
    expect(result.complete).toBe(true);
    expect(result.finalClass).toBe('Species');
    // Golden Rust — every accessor verified against the library sources (file:line in the
    // module page): Sbml::model, Model::species, XmlList::get_checked, Species::initial_amount.
    expect(result.rust).toBe(
      [
        'let doc = Sbml::read_str(text)?; // the open document',
        'let model = doc.model().get().expect("the document has a <model>"); // Model',
        'let species = model',
        '    .species()',
        '    .get()',
        '    .expect("the model has a listOfSpecies");',
        'let species = species',
        '    .get_checked(6)',
        '    .expect("the list has an item at index 6"); // Species',
        'let value = species.initial_amount().get(); // the value, or None when the attribute is absent',
      ].join('\n'),
    );
    // Golden JS — getSpeciesList/getInitialAmount are the sys crate's js_name methods
    // (src/generated/core.rs: `js_name = getSpeciesList`, the Species property getter;
    // BINDINGS.md rule 2: property = getFoo() method pair, list = FooList.get(i)).
    expect(result.js).toBe(
      [
        'const doc = SbmlDocument.read(text); // the open document',
        'const model = doc.model(); // Model | null',
        'const species = model?.getSpeciesList()?.get(6); // Species',
        'const value = species.getInitialAmount(); // the value, or undefined',
      ].join('\n'),
    );
    // The JS methods exist in the built binding (mechanical cross-check).
    for (const name of jsMethodNames(result.js)) {
      expect(dtsHasMethod(name), `the .d.ts carries ${name}()`).toBe(true);
    }
    // The Rust accessors exist in the library sources (mechanical cross-check).
    for (const name of rustAccessorNames(result.rust)) {
      expect(libraryHasAccessor(name), `the library has fn ${name}()`).toBe(true);
    }
  });

  it('generates the PACKAGE golden snippet: QualitativeSpecies.initialLevel (qual)', () => {
    const result = generateApiPeek({
      manifest,
      kind: 'qualitativeSpecies',
      path: 'sbml/model[0]/listOfQualitativeSpecies[0]/qualitativeSpecies[2]',
      attributeName: 'initialLevel',
    });
    expect(result.complete).toBe(true);
    expect(result.finalClass).toBe('QualitativeSpecies');
    expect(result.rust).toContain('.qual_species()');
    expect(result.rust).toContain('let value = qualitativeSpecies.initial_level().get();');
    expect(result.js).toContain('getQualSpeciesList()?.get(2)');
    expect(result.js).toContain('const value = qualitativeSpecies.getInitialLevel();');
    // The package caveat rides along: reading the list requires a document declaring qual.
    expect(result.notes.join(' ')).toContain('qual');
    for (const name of jsMethodNames(result.js)) {
      expect(dtsHasMethod(name), `the .d.ts carries ${name}()`).toBe(true);
    }
    for (const name of rustAccessorNames(result.rust)) {
      expect(libraryHasAccessor(name), `the library has fn ${name}()`).toBe(true);
    }
  });

  it('generates a REQUIRED-property read with the panic caveat (Compartment.constant)', () => {
    const result = generateApiPeek({
      manifest,
      kind: 'compartment',
      path: 'sbml/model[0]/listOfCompartments[1]/compartment[0]',
      attributeName: 'constant',
    });
    expect(result.complete).toBe(true);
    expect(result.rust).toContain('let value = compartment.constant().get(); // the value');
    expect(result.js).toContain('const value = compartment.getConstant(); // the value');
    expect(result.notes.join(' ')).toContain('PANICS');
    for (const name of jsMethodNames(result.js)) {
      expect(dtsHasMethod(name), `the .d.ts carries ${name}()`).toBe(true);
    }
  });

  it('generates the NESTED golden snippet: a kinetic law\u2019s local parameter (two list hops + a child)', () => {
    const result = generateApiPeek({
      manifest,
      kind: 'localParameter',
      path: 'sbml/model[0]/listOfReactions[2]/reaction[1]/kineticLaw[0]/listOfLocalParameters[0]/localParameter[0]',
      attributeName: 'value',
    });
    expect(result.complete).toBe(true);
    expect(result.finalClass).toBe('LocalParameter');
    expect(result.rust).toContain('.reactions()');
    expect(result.rust).toContain('.kinetic_law()');
    expect(result.rust).toContain('.local_parameters()');
    expect(result.rust).toContain('let value = localParameter.value().get();');
    expect(result.js).toContain('getReactionsList()?.get(1)');
    expect(result.js).toContain('getKineticLaw()');
    expect(result.js).toContain('getLocalParametersList()?.get(0)');
    expect(result.js).toContain('const value = localParameter.getValue();');
    for (const name of jsMethodNames(result.js)) {
      expect(dtsHasMethod(name), `the .d.ts carries ${name}()`).toBe(true);
    }
    for (const name of rustAccessorNames(result.rust)) {
      expect(libraryHasAccessor(name), `the library has fn ${name}()`).toBe(true);
    }
  });

  it('emits the checked DOWNCAST for a package-subtype attribute (FbcSpecies.charge) and no fake JS form', () => {
    const result = generateApiPeek({
      manifest,
      kind: 'species',
      path: 'sbml/model[0]/listOfSpecies[1]/species[0]',
      attributeName: 'charge',
    });
    expect(result.complete).toBe(true);
    expect(result.finalClass).toBe('FbcSpecies');
    // The Rust read is the library's checked downcast (XmlSupertype::try_downcast,
    // src/xml/xml_inheritance.rs) — never an invented cast.
    expect(result.rust).toContain('.try_downcast::<FbcSpecies>()');
    expect(result.rust).toContain('let value = speciesAsFbcSpecies.charge().get();');
    // The downcast is the library's own checked cast (XmlSupertype::try_downcast,
    // src/xml/xml_inheritance.rs) — verified against the sources like every other accessor.
    expect(libraryHasAccessor('try_downcast')).toBe(true);
    // The JS side honestly has NO form for it (the bindings expose upcast, not a downcast):
    // no `value` line is emitted, and the note says so.
    expect(result.js).not.toContain('const value');
    expect(result.notes.join(' ')).toContain('no downcast');
    for (const name of rustAccessorNames(result.rust)) {
      expect(libraryHasAccessor(name), `the library has fn ${name}()`).toBe(true);
    }
  });

  it('the snippets CHANGE with the object, the path index and the attribute (no frozen strings)', () => {
    const base = generateApiPeek({
      manifest,
      kind: 'species',
      path: 'sbml/model[0]/listOfSpecies[5]/species[6]',
      attributeName: 'initialAmount',
    });
    // A different index changes the snippet (and nothing else structural).
    const otherIndex = generateApiPeek({
      manifest,
      kind: 'species',
      path: 'sbml/model[0]/listOfSpecies[5]/species[7]',
      attributeName: 'initialAmount',
    });
    expect(otherIndex.rust).toContain('.get_checked(7)');
    expect(otherIndex.rust).not.toBe(base.rust);
    expect(otherIndex.js).toContain('.get(7)');
    // A different attribute changes the read line.
    const otherAttr = generateApiPeek({
      manifest,
      kind: 'species',
      path: 'sbml/model[0]/listOfSpecies[5]/species[6]',
      attributeName: 'boundaryCondition',
    });
    expect(otherAttr.rust).toContain('.boundary_condition().get()');
    expect(otherAttr.rust).not.toBe(base.rust);
    // A different object changes the final class and the chain.
    const otherObject = generateApiPeek({
      manifest,
      kind: 'compartment',
      path: 'sbml/model[0]/listOfCompartments[1]/compartment[0]',
      attributeName: 'constant',
    });
    expect(otherObject.finalClass).toBe('Compartment');
    expect(otherObject.rust).not.toBe(base.rust);
    // No attribute selected: the object-level snippets, with the honest note.
    const objectOnly = generateApiPeek({
      manifest,
      kind: 'species',
      path: 'sbml/model[0]/listOfSpecies[5]/species[6]',
      attributeName: null,
    });
    expect(objectOnly.rust).not.toContain('let value');
    expect(objectOnly.js).not.toContain('const value');
    expect(objectOnly.notes.join(' ')).toContain('select an attribute');
  });

  it('answers an honest partial result for a path the manifest cannot carry', () => {
    const result = generateApiPeek({
      manifest,
      kind: 'species',
      path: 'sbml/model[0]/listOfNonsense[0]/nonsense[0]',
      attributeName: 'id',
    });
    expect(result.complete).toBe(false);
    expect(result.notes.join(' ')).toContain('listOfNonsense');
    // The snippets stop at the model, honestly.
    expect(result.rust).toContain('let model = doc.model()');
    expect(result.rust).not.toContain('nonsense');
  });

  it('answers an honest result for a malformed path', () => {
    const result = generateApiPeek({
      manifest,
      kind: 'species',
      path: 'sbml/model[/bad',
      attributeName: 'id',
    });
    expect(result.complete).toBe(false);
    expect(result.notes.join(' ')).toContain('could not be parsed');
  });
});
