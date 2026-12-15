/**
 * The table's math columns at the worker level (task GHGAPS, gaps GAP-1 and GAP-2; workbench
 * spec section 8 F-TABLES: "a rate law column in infix" and "Rules and assignments show
 * `x = f(...)` or `d(x)/dt = f(...)`").
 *
 * These run the REAL worker code — `DocumentSession` — against the built wasm module in Node (the
 * pattern `workerEdits.test.ts` established), so what is pinned here is the code path the UI's
 * worker runs, inside the one-request-per-page batch (spec section 4.4):
 *
 *  1. **the rate-law infix** — every reaction row of the cholesterol fixture carries the A3
 *     bridge's verdict; `reaction_1`'s kinetic law (`k1 * species_1`, the fixture the C5 suite
 *     pins) renders exactly that; the whole fixture is lossless (the census: cholesterol
 *     107/107), and the row-build timing is measured and bounded (the advisor's condition);
 *  2. **the flagged fallback, against an ACTUAL flagged formula** — the census's
 *     `multi/multi_example4.xml` carries `ci` elements with a `multi:speciesReference` attribute
 *     inside a kinetic law: the verdict drops (`losslesslyEditable: false`), the offenders name
 *     the lossy subtrees, and the stored XML rides along — the honest raw fallback the table
 *     column renders (no mocked verdict);
 *  3. **the `x = f(...)` / `d(x)/dt = f(...)` formula column** — a self-authored fixture with one
 *     rule of every table kind: assignmentRule, rateRule, initialAssignment render the equation;
 *     the constraint (no left-hand side) answers the honest empty state, and the stored `mathXml`
 *     stays reachable for every kind (never a silent gap).
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { describe, it, expect, beforeAll } from 'vitest';
import init from '../src/wasm-pkg/biodivine_sbml_workbench_wasm.js';
import { DocumentSession } from '../src/worker/document';

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = resolve(here, '..');
const libRoot = resolve(webRoot, '..', '..', 'biodivine-lib-sbml');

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

const CHOLESTEROL = resolve(
  webRoot,
  'public/examples/cholesterol_metabolism_and_atherosclerosis.xml',
);
/** The census fixture whose kinetic laws carry `ci` elements with a `multi:speciesReference`
 *  attribute — 2 of the census's 9 flagged formulas live there (the GB1 block of TASK-LOG). */
const MULTI_FLAGGED = resolve(libRoot, 'test-inputs/multi/multi_example4.xml');

/** One rule of every table kind that carries MathML and sits in a model-level `listOf*` group
 *  (the algebraic rule is a DIRECT child of the model — not a table group — and the constraint
 *  is the no-left-hand-side kind the formula column answers honestly). Assignment and rate rules
 *  share SBML's `<listOfRules>` container (there is no `listOfAssignmentRules` in the spec).
 *  Self-authored: no third-party licence chain applies. */
const RULES_FIXTURE = `<sbml xmlns="http://www.sbml.org/sbml/level3/version2/core"
                   level="3" version="2">
  <model id="rulesModel">
    <listOfCompartments>
      <compartment id="c" size="1" constant="true"/>
    </listOfCompartments>
    <listOfSpecies>
      <species id="A" compartment="c" initialConcentration="1"
               constant="false" boundaryCondition="false" hasOnlySubstanceUnits="false"/>
    </listOfSpecies>
    <listOfParameters>
      <parameter id="k" value="2" constant="true"/>
      <parameter id="x" value="0" constant="false"/>
    </listOfParameters>
    <listOfRules>
      <assignmentRule variable="x">
        <math xmlns="http://www.w3.org/1998/Math/MathML">
          <apply><times/><ci>k</ci><ci>A</ci></apply>
        </math>
      </assignmentRule>
      <rateRule variable="A">
        <math xmlns="http://www.w3.org/1998/Math/MathML">
          <apply><times/><ci>k</ci><ci>A</ci></apply>
        </math>
      </rateRule>
    </listOfRules>
    <listOfInitialAssignments>
      <initialAssignment symbol="y">
        <math xmlns="http://www.w3.org/1998/Math/MathML"><cn>3</cn></math>
      </initialAssignment>
    </listOfInitialAssignments>
    <listOfConstraints>
      <constraint name="positiveA">
        <math xmlns="http://www.w3.org/1998/Math/MathML">
          <apply><gt/><ci>A</ci><cn>0</cn></apply>
        </math>
      </constraint>
    </listOfConstraints>
  </model>
</sbml>`;

async function openText(text: string): Promise<DocumentSession> {
  const session = new DocumentSession();
  await session.open(text);
  return session;
}

describe('the rate-law infix column (task GHGAPS gap GAP-1)', () => {
  beforeAll(ensureModule);

  it('cholesterol: every reaction row carries the A3 verdict; reaction_1 is `k1 * species_1`', async () => {
    const session = await openText(readFileSync(CHOLESTEROL, 'utf8'));
    const page = await session.list('listOfReactions', { offset: 0, limit: 200 });
    expect(page.total).toBe(52);
    expect(page.items.length).toBe(52);
    // Every reaction of the fixture has a kinetic law (the census: 107 formulas, all lossless);
    // every row therefore carries a verdict, and every verdict is lossless.
    let withLaw = 0;
    for (const row of page.items) {
      expect(row.rateLawXml).not.toBeNull();
      expect(row.rateLawInfix ?? null).not.toBeNull();
      const infix = row.rateLawInfix;
      if (row.rateLawXml !== null && infix != null) {
        withLaw += 1;
        expect(infix.losslesslyEditable).toBe(true);
        expect(infix.offenders).toHaveLength(0);
      }
    }
    expect(withLaw).toBe(52);
    const reaction1 = page.items.find((row) => row.id === 'reaction_1');
    expect(reaction1).toBeDefined();
    expect(reaction1?.rateLawInfix?.text).toBe('k1 * species_1');
    // The stored MathML source rides along (the `math (stored)` column and the fallback).
    expect(reaction1?.rateLawXml).toContain('<math');
  });

  it("the row-build timing is measured and bounded (the advisor's condition)", async () => {
    const session = await openText(readFileSync(CHOLESTEROL, 'utf8'));
    // Warm-up: the manifest/typed-context caches the page build also warms.
    await session.list('listOfReactions', { offset: 0, limit: 200 });
    const runs: number[] = [];
    for (let i = 0; i < 5; i += 1) {
      const started = performance.now();
      await session.list('listOfReactions', { offset: 0, limit: 200 });
      runs.push(performance.now() - started);
    }
    const median = runs.sort((a, b) => a - b)[2];
    // The recorded figure (TASK-LOG GHGAPS block) is the measurement; the bound is loose on
    // purpose — it catches an order-of-magnitude regression, not noise. A per-(revision,
    // reaction) cache is the escape valve if this ever binds (the advisor's condition).
    console.info(
      `[GHGAPS] cholesterol reactions page (52 rows, 52 kinetic laws through the A3 bridge): ` +
        `runs ${runs.map((ms) => ms.toFixed(2)).join(', ')} ms, median ${median.toFixed(2)} ms`,
    );
    expect(median).toBeLessThan(2000);
  });

  it("an ACTUAL flagged formula (the census's multi ci-attribute case) drops the verdict honestly", async () => {
    const session = await openText(readFileSync(MULTI_FLAGGED, 'utf8'));
    const page = await session.list('listOfReactions', { offset: 0, limit: 200 });
    expect(page.total).toBeGreaterThan(0);
    const flagged = page.items.flatMap((row) => {
      const verdict = row.rateLawInfix;
      return verdict != null && !verdict.losslesslyEditable ? [{ row, verdict }] : [];
    });
    // The census pins 2 flagged formulas in this fixture, both inside kinetic laws; at least one
    // reaction row must show the dropped verdict with its offenders named.
    expect(flagged.length).toBeGreaterThan(0);
    for (const { row, verdict } of flagged) {
      // The offenders name the lossy subtrees (the `ci` elements carrying the multi attribute):
      // verbatim-but-lossy here (`opaque: false`), and the stored XML is reachable.
      expect(verdict.offenders.length).toBeGreaterThan(0);
      expect(
        verdict.offenders.some((offender) => offender.xml.includes('multi:speciesReference')),
      ).toBe(true);
      expect(row.rateLawXml).toContain('multi:speciesReference');
      // The marker is on the verdict, so the UI can flag without a second source.
      expect(verdict.marker.length).toBeGreaterThan(0);
    }
  });
});

describe('the x = f(...) formula column (task GHGAPS gap GAP-2)', () => {
  beforeAll(ensureModule);

  it('every rule kind renders its honest form; the constraint (no lhs) answers absent; mathXml stays reachable', async () => {
    const session = await openText(RULES_FIXTURE);
    /** The `mathFormula`/`mathXml` cell reads of one row of one group. */
    const cellOf = async (
      group: string,
      kind: string,
    ): Promise<{ formula?: Record<string, unknown>; math?: Record<string, unknown> }> => {
      const page = await session.list(group, {
        offset: 0,
        limit: 10,
        columns: ['mathFormula', 'mathXml'],
      });
      // The rules share SBML's `<listOfRules>` container: pick the row by the item's kind.
      const row = page.items.find((candidate) => candidate.kind === kind);
      expect(row, `${group}/${kind}`).toBeDefined();
      return {
        formula: row?.values?.mathFormula as Record<string, unknown> | undefined,
        math: row?.values?.mathXml as Record<string, unknown> | undefined,
      };
    };

    // assignmentRule: `x = f(...)`.
    const assignment = await cellOf('listOfRules', 'assignmentRule');
    expect(assignment.formula?.state).toBe('ok');
    expect(assignment.formula?.value).toBe('x = k * A');

    // rateRule: `d(x)/dt = f(...)`.
    const rate = await cellOf('listOfRules', 'rateRule');
    expect(rate.formula?.state).toBe('ok');
    expect(rate.formula?.value).toBe('d(A)/dt = k * A');

    // initialAssignment: the symbol's initial value.
    const initial = await cellOf('listOfInitialAssignments', 'initialAssignment');
    expect(initial.formula?.state).toBe('ok');
    expect(initial.formula?.value).toBe('y = 3');

    // constraint: NO left-hand side — the honest empty state (the advisor's condition: stated
    // in a test, never a silent gap).
    const constraint = await cellOf('listOfConstraints', 'constraint');
    expect(constraint.formula?.state).toBe('absent');

    // The raw source rides along for every kind (the column picker keeps it reachable).
    for (const [group, kind] of [
      ['listOfRules', 'assignmentRule'],
      ['listOfRules', 'rateRule'],
      ['listOfInitialAssignments', 'initialAssignment'],
      ['listOfConstraints', 'constraint'],
    ] as const) {
      const cells = await cellOf(group, kind);
      expect(cells.math?.state, `${group}/${kind}`).toBe('ok');
    }
  });
});
