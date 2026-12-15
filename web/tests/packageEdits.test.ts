// @vitest-environment node
/**
 * The namespaced-attribute edits and the package-object creation (task C8 part 2; workbench spec
 * section 8 F-EDIT, decisions D42/D44 — the `wasm/src/edit.rs` C8 promises: "editing the
 * namespaced attribute … arrives with task C8" and "Creating objects of a package arrives with
 * task C8 (enable package)").
 *
 *  1. **Namespaced attribute set/clear**: `edit.setAttribute`/`edit.clearAttribute` carry the
 *     attribute's namespace URI (`ns`); the helper resolves it in scope. Pinned on the fbc
 *     fixture: setting `fbc:charge` writes the QUALIFIED attribute (no unqualified `charge`
 *     leaks in), clearing removes exactly it, and a URI the document does not bind is an honest
 *     refusal that writes nothing.
 *  2. **Package-object creation**: blank document → enable `qual` → create a qualitative species
 *     (the declaration's URL becomes the element's and its `listOf*` container's namespace; the
 *     non-core manifest members' keys carry the declaration's prefix — `qual:id`,
 *     `qual:compartment`, ...). The created document validates with NO issues found by the checks
 *     this library implements (the library's own write path is the ground truth — API-FINDINGS
 *     C8B-3), and a create into a package the document does not declare is refused honestly.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { describe, it, expect, beforeAll } from 'vitest';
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

async function blankSession(): Promise<{
  session: DocumentSession;
  wasm: typeof import('../src/wasm-pkg/biodivine_sbml_workbench_wasm.js');
}> {
  await ensureModule();
  const wasm = await import('../src/wasm-pkg/biodivine_sbml_workbench_wasm.js');
  const session = new DocumentSession();
  await session.open(wasm.createBlankModelXml());
  return { session, wasm };
}

/* -------------------------------------------------------------------------------------------- */
/* Namespaced attribute set/clear                                                                */
/* -------------------------------------------------------------------------------------------- */

describe('namespaced attribute edits (task C8 part 2)', () => {
  beforeAll(ensureModule);

  it('sets and clears fbc:charge through the namespace URI', async () => {
    const session = new DocumentSession();
    await session.open(readFileSync(resolve(fixturesDir, 'fbc_example_library.xml'), 'utf8'));
    const fbcUrl = 'http://www.sbml.org/sbml/level3/version1/fbc/version2';

    // The first species' path, derived from the list itself (no hardcoded structural path). The
    // fixture's species already carry fbc:charge (the Keating example's own values) — the set
    // OVERWRITES one, the clear REMOVES it: both are pinned by the attribute counts.
    const listed = await session.list('listOfSpecies', { offset: 0, limit: 1 });
    const speciesPath = listed.items[0]?.path;
    expect(speciesPath).toBeDefined();

    const before = session.serialize();
    const chargeCount = (xml: string): number => (xml.match(/fbc:charge="/g) ?? []).length;
    expect(chargeCount(before)).toBe(7);

    const set = await session.setAttribute({ path: speciesPath ?? '' }, 'charge', '2', fbcUrl);
    expect(set.path).toBe(null);
    const afterSet = session.serialize();
    expect(afterSet).toContain('fbc:charge="2"');
    // No duplicate and no unqualified `charge` leaks in (the old path wrote the unqualified one).
    expect(chargeCount(afterSet)).toBe(7);
    expect((afterSet.match(/(^|\s)charge="/g) ?? []).length).toBe(0);

    // Undo restores the pre-set serialisation byte-identically...
    await session.undo();
    expect(session.serialize()).toBe(before);

    // ...and the clear removes exactly the attribute (the count drops by one, the value is gone).
    await session.setAttribute({ path: speciesPath ?? '' }, 'charge', '2', fbcUrl);
    const cleared = await session.clearAttribute({ path: speciesPath ?? '' }, 'charge', fbcUrl);
    expect(cleared.path).toBe(null);
    const afterClear = session.serialize();
    expect(chargeCount(afterClear)).toBe(6);
    expect(afterClear).not.toContain('fbc:charge="2"');

    // Both transactions undo cleanly back to the baseline.
    await session.undo();
    await session.undo();
    expect(session.serialize()).toBe(before);
  });

  it('refuses a namespace URI the document does not bind, writing nothing', async () => {
    const session = new DocumentSession();
    await session.open(readFileSync(resolve(fixturesDir, 'fbc_example_library.xml'), 'utf8'));
    const listed = await session.list('listOfSpecies', { offset: 0, limit: 1 });
    const speciesPath = listed.items[0]?.path ?? '';
    const before = session.serialize();
    await expect(
      session.setAttribute({ path: speciesPath }, 'charge', '2', 'http://example.com/not-declared'),
    ).rejects.toThrow(/not declared in this document/);
    expect(session.serialize()).toBe(before);
  });
});

/* -------------------------------------------------------------------------------------------- */
/* Package-object creation                                                                      */
/* -------------------------------------------------------------------------------------------- */

describe('package-object creation (task C8 part 2, D44)', () => {
  beforeAll(ensureModule);

  it('creates a qual species on a blank+enabled document, validating clean', async () => {
    const { session, wasm } = await blankSession();
    await session.enablePackage('qual');
    const blankXml = session.serialize();
    const qualUrl = /xmlns:qual="([^"]*)"/.exec(blankXml)?.[1];
    expect(qualUrl).toBeDefined();

    // The create the dialog issues for a package group: the element's and the container's
    // namespace come from the declaration; the non-core members' keys carry the prefix.
    const created = await session.create({
      listName: 'listOfQualitativeSpecies',
      kind: 'qualitativeSpecies',
      namespaceUri: qualUrl,
      initial: {
        'qual:id': 's_1',
        'qual:compartment': 'compartment_1',
        'qual:constant': 'false',
        'qual:initialLevel': '0',
        'qual:maxLevel': '1',
      },
      items: [],
    });
    expect(created.path).toContain('qualitativeSpecies');
    const xml = session.serialize();
    expect(xml).toContain('<qual:listOfQualitativeSpecies');
    expect(xml).toContain('<qual:qualitativeSpecies');
    expect(xml).toContain('qual:id="s_1"');

    // The created document validates with no issues found by the checks this library implements
    // (the blank document's own report was clean; the package's declaration rules are satisfied).
    const issues = session.validate();
    expect(issues.map((issue) => issue.rule)).toEqual([]);

    // The read surface sees it: the speciesTypes... (the qual group's list now has the item).
    const listed = await session.list('listOfQualitativeSpecies', { offset: 0, limit: 10 });
    expect(listed.total).toBe(1);
    expect(listed.items[0]?.id).toBe('s_1');

    // The transaction is undoable: undo removes the creation (one step).
    await session.undo();
    const afterUndo = session.serialize();
    expect(afterUndo).not.toContain('qualitativeSpecies');
    // ...and the undo of the ENABLE restores the pre-enable serialisation byte-identically.
    await session.undo();
    expect(session.serialize()).toBe(wasm.createBlankModelXml());
  });

  it('refuses a create into a package the document does not declare', async () => {
    const { session } = await blankSession();
    // No qual declaration: the prefix is not in scope.
    await expect(
      session.create({
        listName: 'listOfQualitativeSpecies',
        kind: 'qual:qualitativeSpecies',
        initial: { 'qual:id': 's_1' },
        items: [],
      }),
    ).rejects.toThrow(/not declared in this document|enable the package/);
    const state = await session.historyState();
    expect(state.canUndo).toBe(false);
  });
});
