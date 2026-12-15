// @vitest-environment node
/**
 * The dedicated package views' data tests (task C8 acceptance criterion 2; workbench spec
 * section 8 F-PKG): the counts each view shows EQUAL the library's list lengths for the
 * fixtures — DERIVED, never hardcoded: every expected count comes from the worker's own
 * `read.list` answer (the library's typed lists through the object index — the same derivation
 * `outlineCounts.test.ts` pins to the typed list lengths), read independently of the walk that
 * produced the view data.
 *
 * Covered:
 *
 *  - the bundled e2e fixtures (qual/fbc/groups library copies + the self-authored malformed
 *    fbc fixture): counts, the groups member resolution (sid → species, metaid → the id-less
 *    rules' `@path` form, a `listOfMembers` container → resolved-but-unclickable), the fbc
 *    bound resolution (resolved parameter values, an unresolved sid, a malformed value crossing
 *    raw), and the qual graph's convention (one edge per resolved input × output pair, the
 *    self-loop, unresolved pairs counted);
 *  - a SWEEP over the library's own `test-inputs/test-qual/`, `test-inputs/test-fbc/` and
 *    `test-inputs/groups/` directories plus the four top-level documents: the walk counts equal
 *    `read.list` totals for every group the document has (a document without the package's
 *    lists simply has no group to compare — the walk's `present` flag answers it).
 */

import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import init from '../src/wasm-pkg/biodivine_sbml_workbench_wasm.js';
import { DocumentSession } from '../src/worker/document';
import { groupMemberships } from '../src/lib/groupsWalk';
import { buildQualGraph } from '../src/lib/qualGraph';
import { formatGeneAssociation } from '../src/lib/geneAssociations';

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = resolve(here, '..');
const libraryRoot = resolve(webRoot, '..', '..', 'biodivine-lib-sbml');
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

async function openFixture(path: string): Promise<DocumentSession> {
  await ensureModule();
  const text = readFileSync(path, 'utf8');
  const session = new DocumentSession();
  await session.open(text);
  return session;
}

/** The `read.list` total of one group (the library's list length through the object index). */
async function listTotal(session: DocumentSession, kind: string): Promise<number | null> {
  const result = await session.list(kind, { offset: 0, limit: 1 });
  return result.total;
}

/* -------------------------------------------------------------------------------------------- */
/* The qual fixture                                                                              */
/* -------------------------------------------------------------------------------------------- */

describe('qual view data (test-qual/basic_example.xml)', () => {
  const PATH = resolve(fixturesDir, 'qual_basic_example_library.xml');

  it('counts equal the library list lengths and the graph follows the convention', async () => {
    const session = await openFixture(PATH);
    const qual = session.qual();

    expect(qual.present).toBe(true);
    expect(qual.species.length).toBe(await listTotal(session, 'listOfQualitativeSpecies'));
    expect(qual.transitions.length).toBe(await listTotal(session, 'listOfTransitions'));
    // Non-vacuity floors (the sweep's discipline).
    expect(qual.species.length).toBeGreaterThanOrEqual(4);
    expect(qual.transitions.length).toBeGreaterThanOrEqual(4);

    // The graph convention: one edge per resolved (input × output) pair, derived from the walk
    // itself — an independent recount, not a hardcoded number.
    const speciesIds = new Set(
      qual.species.map((s) => s.id).filter((id): id is string => id !== null),
    );
    let expectedEdges = 0;
    let expectedUnresolved = 0;
    for (const transition of qual.transitions) {
      for (const input of transition.inputs) {
        for (const output of transition.outputs) {
          if (
            input.qualitativeSpecies !== null &&
            output.qualitativeSpecies !== null &&
            speciesIds.has(input.qualitativeSpecies) &&
            speciesIds.has(output.qualitativeSpecies)
          ) {
            expectedEdges += 1;
          } else {
            expectedUnresolved += 1;
          }
        }
      }
    }
    const graph = buildQualGraph(qual);
    expect(graph.nodes.length).toBe(qual.species.length);
    expect(graph.edges.length).toBe(expectedEdges);
    expect(graph.unresolved).toBe(expectedUnresolved);
    expect(expectedEdges).toBeGreaterThan(0);
    // The fixture's tr_Cro has s_Cro as both an input and an output: one self-loop.
    const selfLoops = graph.edges.filter((edge) => edge.selfLoop);
    expect(selfLoops.length).toBe(1);
    expect(selfLoops[0]?.from).toBe(selfLoops[0]?.to);
    // Every edge carries its sign verbatim; the fixture states positive and negative.
    const signs = new Set(graph.edges.map((edge) => edge.sign));
    expect(signs.has('positive')).toBe(true);
    expect(signs.has('negative')).toBe(true);
    // The function terms: the fixture's transitions carry default + function terms; the counts
    // derive from the walk (no hardcoded total) but must be non-vacuous.
    const terms = qual.transitions.flatMap((t) => t.terms);
    expect(terms.length).toBeGreaterThanOrEqual(qual.transitions.length);
    expect(terms.some((term) => term.kind === 'functionTerm')).toBe(true);
    expect(terms.some((term) => term.kind === 'defaultTerm')).toBe(true);
  });
});

/* -------------------------------------------------------------------------------------------- */
/* The fbc fixtures                                                                              */
/* -------------------------------------------------------------------------------------------- */

describe('fbc view data (test-fbc/example_fbc.xml)', () => {
  const PATH = resolve(fixturesDir, 'fbc_example_library.xml');

  it('counts equal the library list lengths; bounds resolve; associations parse', async () => {
    const session = await openFixture(PATH);
    const fbc = session.fbc();

    expect(fbc.present).toBe(true);
    expect(fbc.species.length).toBe(await listTotal(session, 'species'));
    expect(fbc.reactions.length).toBe(await listTotal(session, 'reactions'));
    expect(fbc.geneProducts.length).toBe(await listTotal(session, 'geneProducts'));
    expect(fbc.objectives.length).toBe(await listTotal(session, 'objectives'));
    expect(fbc.parameters.length).toBe(await listTotal(session, 'parameters'));

    // The flux bounds RESOLVE to the parameters' stored values.
    const gk = fbc.reactions.find((reaction) => reaction.id === 'GK');
    expect(gk).toBeDefined();
    expect(gk?.lower).toEqual({ sid: 'zero', value: '0', resolved: true });
    // The fixture's `inf` bound parameter stores the fbc keyword INF (not a number) — it
    // resolves to the stored text, which the view's NumberCell accepts as the package keyword.
    expect(gk?.upper).toEqual({ sid: 'inf', value: 'INF', resolved: true });
    // The objective carries its flux objective with the coefficient as stored.
    const objective = fbc.objectives[0];
    expect(objective?.id).toBe('atp_consume_max');
    expect(objective?.active).toBe(true);
    expect(objective?.fluxObjectives.map((flux) => flux.reaction)).toContain('ATPPROD');
    // The gene products carry their labels (the printer's display source).
    const labels = new Map(fbc.geneProducts.map((gene) => [gene.id, gene.label]));
    expect(labels.get('g1')).toBe('b3670');
  });
});

describe('fbc view data (the self-authored malformed fixture)', () => {
  const PATH = resolve(fixturesDir, 'fbc_malformed_selfauthored.xml');

  it('crosses every malformed value as stored text; the view stays usable', async () => {
    const session = await openFixture(PATH);
    const fbc = session.fbc();

    expect(fbc.present).toBe(true);
    // The library's unreadable_attributes shapes, materialised: `1 bad` on strict and coefficient.
    expect(fbc.strict).toBe('1 bad');
    const objective = fbc.objectives[0];
    expect(objective?.fluxObjectives[0]?.coefficient).toBe('1 bad');
    // The malformed charge crosses raw; the well-formed ones do not.
    const speciesA = fbc.species.find((species) => species.id === 'A');
    expect(speciesA?.charge).toBe('zero');
    expect(speciesA?.formula).toBe('C6H12O6');
    const speciesB = fbc.species.find((species) => species.id === 'B');
    expect(speciesB?.charge).toBe('-1');
    // A bound whose parameter has a malformed VALUE still resolves (the sid matched); the raw
    // text crosses; an unresolved sid is honest.
    const r1 = fbc.reactions.find((reaction) => reaction.id === 'R1');
    expect(r1?.lower).toEqual({ sid: 'LB_R1', value: '12 x', resolved: true });
    const r2 = fbc.reactions.find((reaction) => reaction.id === 'R2');
    expect(r2?.lower.resolved).toBe(false);
    expect(r2?.lower.sid).toBe('no_such_parameter');
    // R3 states no lower bound at all.
    const r3 = fbc.reactions.find((reaction) => reaction.id === 'R3');
    expect(r3?.lower.sid).toBeNull();
    // The associations: the well-formed one parses and prints; the two malformed ones refuse
    // (raw fallback — never a crash, never a wrong expression).
    const display = (id: string): string => id;
    expect(r1?.association).not.toBeNull();
    expect(r1?.association).not.toBeNull();
    expect(
      r1?.association === undefined || r1.association === null
        ? null
        : formatGeneAssociation(r1.association, display),
    ).toBe('g1 or (g2 and g3)');
    expect(r2?.association).toBeNull();
    expect(r2?.associationXml).toContain('mysteryElement');
    expect(r3?.association).toBeNull();
    expect(r3?.associationXml).toContain('geneProductRef');
  });
});

/* -------------------------------------------------------------------------------------------- */
/* The groups fixtures                                                                           */
/* -------------------------------------------------------------------------------------------- */

describe('groups view data (the groups fixtures)', () => {
  it('resolves sid members, metaid members (the @path route form) and list members', async () => {
    // groups_example1: sid members resolve to species.
    {
      const session = await openFixture(resolve(fixturesDir, 'groups_example1_library.xml'));
      const groups = session.groups();
      expect(groups.present).toBe(true);
      expect(groups.groups.length).toBe(await listTotal(session, 'listOfGroups'));
      const atp = groups.groups[0];
      expect(atp?.id).toBe('ATP');
      expect(atp?.kind).toBe('classification');
      expect(atp?.members.map((member) => member.resolved?.id)).toEqual(['ATPc', 'ATPm']);
      for (const member of atp?.members ?? []) {
        expect(member.resolved?.kind).toBe('species');
        expect(member.resolved?.clickable).toBe(true);
      }
      // The membership map (the tables' badges) keys both species under the group.
      const memberships = groupMemberships(groups);
      expect(memberships.get('ATPc')).toEqual(['ATP']);
      expect(memberships.get('ATPm')).toEqual(['ATP']);
    }
    // groups-nested-example: a member referencing a listOfMembers container resolves, unclickable.
    {
      const session = await openFixture(resolve(fixturesDir, 'groups_nested_library.xml'));
      const groups = session.groups();
      const all = groups.groups.find((group) => group.id === 'ATP_all');
      const listMember = all?.members.find((member) => member.idRef === 'ATP_organelle_list');
      expect(listMember?.resolved).not.toBeNull();
      expect(listMember?.resolved?.clickable).toBe(false);
      expect(listMember?.resolved?.kind).toBeNull();
    }
    // groups_rule_example: metaIdRef members resolve to the id-less rules (the @path route form).
    {
      const session = await openFixture(
        resolve(libraryRoot, 'test-inputs/groups/groups_rule_example.xml'),
      );
      const groups = session.groups();
      const effectB = groups.groups.find((group) => group.id === 'effectB');
      expect(effectB?.kind).toBe('collection');
      for (const member of effectB?.members ?? []) {
        expect(member.resolved).not.toBeNull();
        expect(member.resolved?.kind).toBe('assignmentRule');
        expect(member.resolved?.id).toBeNull(); // the rules carry no id — the @path form
        expect(member.resolved?.clickable).toBe(true);
        expect(member.resolved?.path).toBeTruthy();
      }
    }
  });
});

/* -------------------------------------------------------------------------------------------- */
/* The sweep over the library's own package fixtures                                             */
/* -------------------------------------------------------------------------------------------- */

function fixtureFiles(dir: string): string[] {
  return readdirSync(dir)
    .filter((name) => name.endsWith('.xml') || name.endsWith('.sbml'))
    .sort()
    .map((name) => resolve(dir, name));
}

describe('the sweep: walk counts equal read.list totals on the library package fixtures', () => {
  const FILES = [
    ...fixtureFiles(resolve(libraryRoot, 'test-inputs/test-qual')),
    ...fixtureFiles(resolve(libraryRoot, 'test-inputs/test-fbc')),
    ...fixtureFiles(resolve(libraryRoot, 'test-inputs/groups')),
    ...fixtureFiles(resolve(libraryRoot, 'test-inputs')),
  ];

  it('every package list count matches the library, on every fixture', async () => {
    await ensureModule();
    let compared = 0;
    for (const file of FILES) {
      const session = new DocumentSession();
      await session.open(readFileSync(file, 'utf8'));
      const outline = await session.outline();
      const groupJs = new Map(outline.groups.map((group) => [group.listName, group]));

      const qual = session.qual();
      for (const listName of ['listOfQualitativeSpecies', 'listOfTransitions'] as const) {
        const group = groupJs.get(listName);
        const walked = listName === 'listOfQualitativeSpecies' ? qual.species : qual.transitions;
        if (group === undefined) {
          // No such group: the walk must not have invented items either.
          expect(walked.length, `${file}: ${listName}`).toBe(0);
          continue;
        }
        const total = await listTotal(session, listName);
        expect(walked.length, `${file}: ${listName}`).toBe(total);
        compared += 1;
      }

      const fbc = session.fbc();
      for (const [listName, walked] of [
        ['listOfSpecies', fbc.species],
        ['listOfReactions', fbc.reactions],
        ['listOfObjectives', fbc.objectives],
        ['listOfGeneProducts', fbc.geneProducts],
        ['listOfParameters', fbc.parameters],
      ] as const) {
        const group = groupJs.get(listName);
        if (group === undefined) {
          expect(walked.length, `${file}: ${listName}`).toBe(0);
          continue;
        }
        const total = await listTotal(session, listName);
        expect(walked.length, `${file}: ${listName}`).toBe(total);
        compared += 1;
      }

      const groups = session.groups();
      const groupsGroup = groupJs.get('listOfGroups');
      if (groupsGroup === undefined) {
        expect(groups.groups.length, `${file}: listOfGroups`).toBe(0);
      } else {
        const total = await listTotal(session, 'listOfGroups');
        expect(groups.groups.length, `${file}: listOfGroups`).toBe(total);
        compared += 1;
      }
    }
    // Non-vacuity: the sweep compared a meaningful number of counts.
    expect(compared).toBeGreaterThanOrEqual(50);
  });
});
