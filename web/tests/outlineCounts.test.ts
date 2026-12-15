/**
 * The outline counts vs. the library's typed list lengths (task C1A acceptance criterion:
 * "overview counts equal the library's list lengths for the fixtures, asserted by a unit test
 * against a fixture with known counts — values obtained from the library, not hardcoded from the
 * UI").
 *
 * How this test stays honest about *where the numbers come from*: it does not compare the UI to
 * constants. It loads the built wasm module (the same one the worker loads), reads each fixture
 * with `SbmlDocument.read`, and compares **two independent readings of the library**:
 *
 *  1. the structural walk the navigator actually uses (`lib/outline.ts`, the pure module the
 *     worker runs on the element tree), and
 *  2. the library's typed lists (`Model.getSpeciesList().length()` and friends — the very access
 *     the spec's F-OVERVIEW acceptance criterion names: "the library's list lengths").
 *
 * If the walk ever drifts from the typed lists, this test fails. The wasm module is the build
 * artifact `scripts/build-wasm.sh` produces (`web/src/wasm-pkg`, gitignored); the gates build it
 * (verify.sh gate 2) before Vitest runs (gate 4), so a clean checkout typechecks and tests only
 * after a build — the same ordering as the rest of the web gates.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { describe, it, expect, beforeAll } from 'vitest';
import init, * as sbml from '../src/wasm-pkg/biodivine_sbml_workbench_wasm.js';
import { buildObjectIndex, extractNotesXml, findModelElement } from '../src/lib/outline';

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = resolve(here, '..');
const repoRoot = resolve(webRoot, '..');

type WasmDocument = sbml.SbmlDocument;
type WasmModel = NonNullable<ReturnType<WasmDocument['model']>>;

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

/** The core component lists and the typed accessor that reads them off the model. */
const CORE_LISTS: Array<{ listName: string; accessor: (model: WasmModel) => number | undefined }> =
  [
    { listName: 'listOfCompartments', accessor: (m) => m.getCompartmentsList()?.length() },
    { listName: 'listOfSpecies', accessor: (m) => m.getSpeciesList()?.length() },
    { listName: 'listOfParameters', accessor: (m) => m.getParametersList()?.length() },
    { listName: 'listOfReactions', accessor: (m) => m.getReactionsList()?.length() },
    { listName: 'listOfRules', accessor: (m) => m.getRulesList()?.length() },
    { listName: 'listOfEvents', accessor: (m) => m.getEventsList()?.length() },
    {
      listName: 'listOfFunctionDefinitions',
      accessor: (m) => m.getFunctionDefinitionsList()?.length(),
    },
    {
      listName: 'listOfUnitDefinitions',
      accessor: (m) => m.getUnitDefinitionsList()?.length(),
    },
    {
      listName: 'listOfInitialAssignments',
      accessor: (m) => m.getInitialAssignmentsList()?.length(),
    },
    { listName: 'listOfConstraints', accessor: (m) => m.getConstraintsList()?.length() },
  ];

function readFixture(relative: string): string {
  return readFileSync(resolve(repoRoot, relative), 'utf8');
}

describe('the navigator outline counts equal the library\u2019s typed list lengths', () => {
  beforeAll(async () => {
    await ensureModule();
  });

  it.each([
    ['cholesterol', 'web/public/examples/cholesterol_metabolism_and_atherosclerosis.xml'],
    ['Mukandavire2020', 'web/public/examples/Mukandavire2020.xml'],
    ['the self-authored Level 1 fixture', 'web/public/examples/level1_minimal_selfauthored.xml'],
  ])(
    '%s: every structural count equals the typed list length (or the list is absent on both sides)',
    (_title, relative) => {
      const doc = sbml.SbmlDocument.read(readFixture(relative));
      try {
        const model = doc.model();
        const root = doc.root();
        const walkModel = findModelElement(root);

        // The typed layer resolves a model exactly for the modelled levels; the structural walk
        // finds the `<model>` element of any document (a Level 1 document resolves no typed model
        // yet structurally contains one — the `unmodelled-level` lint is what says so, and the
        // other test in this file pins it).
        if (model !== undefined) {
          expect(walkModel).not.toBeNull();
        }
        const index = buildObjectIndex(root);

        for (const { listName, accessor } of CORE_LISTS) {
          const typedLength = model === undefined ? undefined : accessor(model);
          const structuralCount = index.filter((entry) => entry.listName === listName).length;
          if (typedLength === undefined) {
            // The typed list is absent: the document has no such list. The walk counts the
            // structural container only when the document actually has one — and then it must be
            // empty, because a non-empty list the typed layer cannot see would be a drift.
            const group = walkModel
              ? walkModel.childElements().filter((child) => child.localName() === listName)
              : [];
            expect(group.length).toBeLessThanOrEqual(1);
            expect(structuralCount).toBe(group.length === 1 ? group[0].childElements().length : 0);
          } else {
            expect(structuralCount).toBe(typedLength);
          }
        }

        // The index carries the identity the navigator shows.
        const withId = index.filter((entry) => entry.id !== null);
        expect(withId.length).toBeGreaterThan(0);
        for (const entry of withId) {
          expect(entry.element.attribute('id')).toBe(entry.id);
        }
      } finally {
        doc.free();
      }
    },
  );

  it('the self-authored Level 1 fixture really parses as level 1 and reports the unmodelled-level lint', () => {
    // The advisor's condition: the fixture is proven to be level 1 *through the library*, not
    // assumed from its contents.
    const doc = sbml.SbmlDocument.read(
      readFixture('web/public/examples/level1_minimal_selfauthored.xml'),
    );
    try {
      expect(doc.level()).toBe(1);
      expect(doc.version()).toBe(2);
      // The typed layer resolves no model for it...
      expect(doc.model()).toBeUndefined();
      // ...and the library names the gap in its own words (the notice the overview shows).
      const issues = doc.validate();
      const lint = issues.find((issue) => issue.rule() === 'unmodelled-level');
      expect(lint).toBeDefined();
      expect(lint?.severity()).toBe('info');
      expect(lint?.kind()).toBe('lint');
      expect(lint?.message()).toContain('Level 1 Version 2');
      expect(issues.length).toBe(1); // nothing else is checked, and the UI must say so
      for (const issue of issues) {
        issue.element().free();
        issue.free();
      }
    } finally {
      doc.free();
    }
  });

  it('the notes of a document reach the overview through the walk (Mukandavire2020)', () => {
    const doc = sbml.SbmlDocument.read(readFixture('web/public/examples/Mukandavire2020.xml'));
    try {
      const notes = extractNotesXml(findModelElement(doc.root()));
      expect(notes).toContain('emergence and fast global spread');
    } finally {
      doc.free();
    }
  });

  it('a malformed document fails the read with the parser\u2019s own message (no location invented)', () => {
    // Spec section 8 F-OPEN: the parser error shows "with its location as reported". The dialog
    // shows the message verbatim; this pins that the message carries the parser's own wording —
    // and that the workbench does not add a line/column the parser never reported (the parser
    // reports element names or character positions; see docs/API-FINDINGS.md, C1-1).
    let message = '';
    try {
      const doc = sbml.SbmlDocument.read(readFixture('web/e2e/fixtures/malformed_attributes.xml'));
      doc.free();
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toContain('attribute value not closed');
    expect(message).not.toMatch(/line \d+/); // no invented line numbers
  });
});
