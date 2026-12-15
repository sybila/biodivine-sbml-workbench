/**
 * The C5 acceptance sweep: infix → apply → re-read preserves the formula structure over the
 * FULL lossless census (task GC5, workbench spec section 8 F-MATH; the advisor's condition: the
 * bundled-examples UI path is covered by the e2e, this is the exhaustive half).
 *
 * For every `<math>` element of every fixture of the library's `test-inputs/` (67 fixtures — the
 * same enumeration `openEverythingSweep.test.ts` uses):
 *
 *  1. the A3 bridge prints it (`MathNode.toInfix`) and the totals are asserted against the
 *     PINNED census **(235 formulas, 226 losslessly editable, 9 flagged)** — a library fixture
 *     change fails this test until the numbers are revisited (the same pin the library's own
 *     property test and the wasm-sys crate's census carry);
 *  2. every LOSSLESS formula is applied through the real editor path — `DocumentSession.setMath`
 *     (the worker's `edit.setMath`, one transaction) — and the document is re-read; the re-read
 *     `MathNode` is compared with the original under the A3/B1 structural-equality criterion
 *     (kind equality; `ci` symbol + attribute set; `cn` payload + `<sep>` count + `type` for
 *     two-token numbers + `sbml:units` + child count; `csymbol` name + definitionURL; other
 *     kinds by typed children pairwise). The comparison is over parsed trees, so it is
 *     whitespace-insensitive by construction, and the `cn` type attribute is ignored exactly
 *     where the printer's normalisation ignores it (one-token numbers);
 *  3. every FLAGGED formula is asserted through the verdict only (the text form is allowed to
 *     lose; the offenders carry raw XML for the raw-XML view) — never through equality.
 *
 * The per-fixture covered counts are logged (and pinned in the totals below); the TASK-LOG block
 * of GC5 records the run.
 */

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative, resolve } from 'node:path';
import { describe, it, expect, beforeAll } from 'vitest';
import init, * as sbml from '../src/wasm-pkg/biodivine_sbml_workbench_wasm.js';
import { DocumentSession } from '../src/worker/document';

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = resolve(here, '..');
const repoRoot = resolve(webRoot, '..');
const TEST_INPUTS = resolve(repoRoot, '../biodivine-lib-sbml/test-inputs');

/** The pinned census (library `the_every_formula...` test; wasm-sys `tests/infix.rs`; the GA3
 *  block of TASK-LOG.md). */
const CENSUS = Object.freeze({ total: 235, lossless: 226, flagged: 9 });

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

/** Every `.xml`/`.sbml` file under `dir`, recursively, sorted (the sweep's enumeration). */
function enumerate(dir: string): string[] {
  const out: string[] = [];
  const walk = (current: string): void => {
    for (const entry of readdirSync(current).sort()) {
      const full = join(current, entry);
      if (statSync(full).isDirectory()) {
        walk(full);
      } else if (/\.(xml|sbml)$/i.test(entry)) {
        out.push(full);
      }
    }
  };
  walk(dir);
  return out.sort();
}

/** Every `<math>` element of `root` in document order, with its parent (the formula site). */
function mathSites(
  root: sbml.XmlElement,
): Array<{ math: sbml.XmlElement; parent: sbml.XmlElement | null }> {
  const sites: Array<{ math: sbml.XmlElement; parent: sbml.XmlElement | null }> = [];
  const stack: Array<{ element: sbml.XmlElement; parent: sbml.XmlElement | null }> = [
    { element: root, parent: null },
  ];
  while (stack.length > 0) {
    const { element, parent } = stack.pop() as {
      element: sbml.XmlElement;
      parent: sbml.XmlElement | null;
    };
    const children = element.childElements();
    // Push in reverse so the pop order is document order.
    for (let index = children.length - 1; index >= 0; index -= 1) {
      stack.push({ element: children[index] as sbml.XmlElement, parent: element });
    }
    if (element.localName() === 'math') {
      sites.push({ math: element, parent });
    }
  }
  return sites;
}

/** The attribute sets of two elements as sorted `name(namespaceUri)=value` strings (the `ci`
 *  comparison of the A3 criterion; a lossless `ci` carries no attributes, and the comparison
 *  keeps it that way). */
function attributeSetOf(element: sbml.XmlElement): string {
  return element
    .attributes()
    .map((attribute) => `${attribute.name}(${attribute.namespaceUri})=${attribute.value.trim()}`)
    .sort()
    .join('|');
}

function sepCountOf(element: sbml.XmlElement): number {
  return element.childElements().filter((child) => child.localName() === 'sep').length;
}

/** The A3/B1 structural-equality criterion over the `MathNode` wrappers (the JS-side reading
 *  documented in the wasm-sys crate's `BINDINGS.md`): kind equality; `ci` symbol + attribute
 *  set; `cn` payload (the wrapper's reading, which both sides share) + `<sep>` count + `type`
 *  for two-token numbers + `sbml:units` + child count; `csymbol` name + definitionURL; other
 *  kinds by typed children pairwise. Whitespace-insensitive by construction (parsed trees);
 *  the `cn` type attribute is ignored exactly where the printer's normalisation ignores it. */
function structurallyEqual(a: sbml.MathNode, b: sbml.MathNode): boolean {
  const kind = a.kind();
  if (kind !== b.kind()) {
    return false;
  }
  const elementA = a.element();
  const elementB = b.element();
  // The A3 normalisation trims the whitespace around the ci/cn/units texts (the documented
  // round-trip normalisation of the library's printer), so every text payload compares trimmed.
  if (kind === 'ci') {
    if ((a.ciName() ?? '').trim() !== (b.ciName() ?? '').trim()) {
      return false;
    }
    if (attributeSetOf(elementA) !== attributeSetOf(elementB)) {
      return false;
    }
  }
  if (kind === 'cn') {
    if ((a.cnValue() ?? '').trim() !== (b.cnValue() ?? '').trim()) {
      return false;
    }
    const sepA = sepCountOf(elementA);
    const sepB = sepCountOf(elementB);
    if (sepA !== sepB) {
      return false;
    }
    // The `type` attribute is significant only for a two-token number (the printer ignores it
    // for one-token numbers — the documented normalisation).
    if (sepA > 0 && a.cnType() !== b.cnType()) {
      return false;
    }
    if ((a.cnUnits() ?? null)?.trim() !== (b.cnUnits() ?? null)?.trim()) {
      return false;
    }
  }
  if (kind === 'csymbol') {
    if ((a.csymbolName() ?? '').trim() !== (b.csymbolName() ?? '').trim()) {
      return false;
    }
    if ((a.csymbolUrl() ?? '').trim() !== (b.csymbolUrl() ?? '').trim()) {
      return false;
    }
  }
  const childrenA = elementA.childElements();
  const childrenB = elementB.childElements();
  if (childrenA.length !== childrenB.length) {
    return false;
  }
  for (let index = 0; index < childrenA.length; index += 1) {
    const rawA = childrenA[index] as sbml.XmlElement;
    const rawB = childrenB[index] as sbml.XmlElement;
    const nodeA = sbml.MathNode.fromElement(rawA);
    const nodeB = sbml.MathNode.fromElement(rawB);
    if (nodeA === null || nodeA === undefined || nodeB === null || nodeB === undefined) {
      // Outside the typed subset on at least one side: the raw names must still agree (the
      // lossless category has no untyped children — the printer flags those — but the check is
      // cheap and honest).
      if (rawA.localName() !== rawB.localName()) {
        nodeA?.free();
        nodeB?.free();
        return false;
      }
      continue;
    }
    if (!structurallyEqual(nodeA, nodeB)) {
      nodeA.free();
      nodeB.free();
      return false;
    }
    nodeA.free();
    nodeB.free();
  }
  return true;
}

interface FixtureTally {
  path: string;
  total: number;
  lossless: number;
  flagged: number;
}

describe('the C5 formula sweep (task GC5)', () => {
  beforeAll(ensureModule);

  it(
    'applies every lossless formula of every test-inputs fixture through the editor path and ' +
      're-reads it structurally equal, over the pinned 235/226/9 census',
    async () => {
      const fixtures = enumerate(TEST_INPUTS);
      expect(
        fixtures.length,
        'the fixture enumeration found the library test-inputs',
      ).toBeGreaterThan(0);
      const tallies: FixtureTally[] = [];
      const totals = { total: 0, lossless: 0, flagged: 0 };

      for (const file of fixtures) {
        const text = readFileSync(file, 'utf8');
        const path = relative(TEST_INPUTS, file);
        // The original document: it stays alive for the whole fixture sweep (the original
        // nodes belong to it), and the session re-parses its own copy per transaction.
        const original = sbml.SbmlDocument.read(text);
        const session = new DocumentSession();
        await session.open(text);
        const tally: FixtureTally = { path, total: 0, lossless: 0, flagged: 0 };
        try {
          const sites = mathSites(original.root() as sbml.XmlElement);
          for (let index = 0; index < sites.length; index += 1) {
            const site = sites[index] as {
              math: sbml.XmlElement;
              parent: sbml.XmlElement | null;
            };
            const node: sbml.MathNode | null | undefined = sbml.MathNode.fromElement(site.math);
            expect(
              node,
              `${path}: every <math> of a document the library reads has a formula node`,
            ).not.toBeNull();
            if (node === null || node === undefined) {
              // The expect above already failed the run; this just keeps the walk going.
              continue;
            }
            const verdict = node.toInfix();
            tally.total += 1;
            totals.total += 1;
            if (!verdict.losslesslyEditable) {
              tally.flagged += 1;
              totals.flagged += 1;
              // The flagged verdict is asserted through its data (the A3 contract): the offenders
              // carry the raw XML the raw-XML view offers, and the text is the printer's output
              // (with markers where the loss is opaque).
              expect(
                verdict.offenders.length,
                `${path}: formula ${index} is flagged but names no offender`,
              ).toBeGreaterThan(0);
              node.free();
              continue;
            }
            tally.lossless += 1;
            totals.lossless += 1;
            // The editor path: ONE transaction per formula (the session pushes the snapshot and
            // moves the revision, exactly as the UI's Apply does).
            const parent = site.parent;
            expect(
              parent,
              `${path}: formula ${index} has a parent element to address`,
            ).not.toBeNull();
            if (parent === null) {
              node.free();
              continue;
            }
            const result = await session.setMath({ path: parent.path() }, 'math', verdict.text);
            expect(result.path, `${path}: formula ${index} applied`).toBeNull();
            // Re-read the stored document and compare the i-th <math> (the order is preserved:
            // the op replaces the site's <math> in place).
            const reRead = sbml.SbmlDocument.read(session.serialize());
            try {
              const reReadSites = mathSites(reRead.root() as sbml.XmlElement);
              expect(
                reReadSites.length,
                `${path}: the re-read document kept every formula site`,
              ).toBe(sites.length);
              const reReadNode: sbml.MathNode | null | undefined = sbml.MathNode.fromElement(
                (reReadSites[index] as { math: sbml.XmlElement }).math,
              );
              expect(
                reReadNode,
                `${path}: formula ${index} re-read as a formula node`,
              ).not.toBeNull();
              if (reReadNode !== null && reReadNode !== undefined) {
                const equal = structurallyEqual(node, reReadNode);
                reReadNode.free();
                expect(
                  equal,
                  `${path}: formula ${index} (${verdict.text.slice(0, 60)}) did not survive the ` +
                    'infix → apply → re-read cycle structurally',
                ).toBe(true);
              }
            } finally {
              reRead.free();
            }
            node.free();
          }
        } finally {
          session.close();
          original.free();
        }
        tallies.push(tally);
      }

      // The per-fixture covered counts (the advisor's condition: recorded, not just totals).
      const table = tallies
        .filter((tally) => tally.total > 0)
        .map((tally) => `${tally.path}: ${tally.lossless}/${tally.total} lossless`)
        .join('\n');
      console.info(`formula sweep per fixture:\n${table}`);
      expect(totals, 'the sweep covered every fixture with formulas').toEqual({
        total: CENSUS.total,
        lossless: CENSUS.lossless,
        flagged: CENSUS.flagged,
      });
      expect(
        tallies.filter((tally) => tally.lossless > 0).length,
        'formulas were applied in more than one fixture',
      ).toBeGreaterThan(10);
    },
    // The sweep re-parses and re-serialises whole documents per formula (226 of them, the
    // 320 KB cholesterol fixture carrying 107): generous, but far below the suite's ceiling.
    600_000,
  );
});
