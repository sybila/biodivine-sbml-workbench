/**
 * The attribute list the forms, tables and the create dialog read for one element kind
 * (`unifiedAttributes`), on the library's real manifest.
 *
 * The manifest names attributes uniquely within a class, so a package attribute that shares its
 * local name with a core attribute is spelled with its prefix (the qual `Transition` lists `id`,
 * `name`, `qual:id` and `qual:name`). Both spellings read the one attribute the element carries,
 * so the workbench shows it once, under its local name, with the core entry's facts.
 */

import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import init from '../src/wasm-pkg/biodivine_sbml_workbench_wasm.js';
import { DocumentSession } from '../src/worker/document';
import {
  buildClassIndex,
  classesForElement,
  localAttributeName,
  parseManifest,
  unifiedAttributes,
  type ManifestClass,
} from '../src/lib/manifest';

const webRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
let manifest: ManifestClass[];

beforeAll(async () => {
  await init({
    module_or_path: readFileSync(
      resolve(webRoot, 'src/wasm-pkg/biodivine_sbml_workbench_wasm_bg.wasm'),
    ),
  });
  const session = new DocumentSession();
  manifest = parseManifest(await session.manifest());
  session.close();
});

describe('the unified attributes of an element kind', () => {
  it('spell each attribute once, by its local name', () => {
    const index = buildClassIndex(manifest);
    for (const clazz of manifest) {
      const names = unifiedAttributes(classesForElement(index, clazz.element.name)).map(
        (attribute) => attribute.name,
      );
      expect(new Set(names).size, clazz.element.name).toBe(names.length);
      expect(
        names.filter((name) => name.includes(':')),
        clazz.element.name,
      ).toEqual([]);
    }
  });

  it('merge the qual transition’s prefixed id and name into the core entries', () => {
    const transition = manifest.find((clazz) => clazz['class'] === 'Transition');
    expect(transition?.attributes.map((attribute) => attribute.name)).toEqual(
      expect.arrayContaining(['id', 'name', 'qual:id', 'qual:name']),
    );
    const unified = unifiedAttributes(classesForElement(buildClassIndex(manifest), 'transition'));
    const id = unified.filter((attribute) => attribute.name === 'id');
    expect(id).toHaveLength(1);
    expect(id[0]?.packageName).toBe('core');
    expect(unified.filter((attribute) => attribute.name === 'name')).toHaveLength(1);
  });

  it('take the local part of a prefixed name', () => {
    expect(localAttributeName('qual:id')).toBe('id');
    expect(localAttributeName('id')).toBe('id');
  });
});
