/**
 * The references bridge at the worker level (task C6 acceptance criteria; workbench spec sections
 * 6.2 and 8 F-EDIT/F-INSPECT). These run the REAL worker code — `DocumentSession` — against the
 * built wasm module in Node (the same pattern as `workerEdits.test.ts`), so what is pinned here
 * is the code path the UI's worker runs:
 *
 *  1. **preview equals outcome** (the advisor's condition): the rename dialog's preview is
 *     composed from `read.references`; this test asserts the preview's site set EQUALS the set
 *     `renameSid` reports as changed — declaration included (cholesterol `species_7`: 40
 *     reference sites + the declaration = 41). A preview that silently under-lists is the failure
 *     mode this pins;
 *  2. **post-rename validation is a scoped comparison** (the advisor's condition): cholesterol
 *     carries 300 pre-existing issues, so "validates clean" means the issue multiset
 *     (rule id + structural path — the A4 test's documented comparison method) does NOT grow;
 *     this asserts EQUALITY, which is stronger (no issue appeared, none disappeared, none moved);
 *  3. the MathML `<ci>` sites rename too, and every site carries an `owner` (the "Used by" link
 *     target) — including the sites inside a comp model definition (the B2-4 index gap, task C6);
 *  4. the three refusal states come from the bridge's MARKER (never the message), and a refusal
 *     leaves the document byte-identical (the A4 atomicity contract);
 *  5. the comp chain reference (`rewritten: false`) is listed with `new === old` and the
 *     serialisation keeps its value — exercised on the self-authored comp fixture;
 *  6. undo/redo: the rename is ONE history entry.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { describe, it, expect, beforeAll } from 'vitest';
import init from '../src/wasm-pkg/biodivine_sbml_workbench_wasm.js';
import { DocumentSession } from '../src/worker/document';
import { editResultSchema, referencesResultSchema } from '../src/protocol/messages';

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

function readFixture(relative: string): string {
  return readFileSync(resolve(webRoot, relative), 'utf8');
}

const CHOLESTEROL = 'public/examples/cholesterol_metabolism_and_atherosclerosis.xml';
const COMP_CHAIN = 'e2e/fixtures/comp_chain_selfauthored.xml';

/** The issue multiset comparison the A4 wasm test documents (rule id + structural path — element
 *  ids change during a rename, structural paths do not). */
function issueMultiset(session: DocumentSession): string[] {
  return session
    .validate()
    .map((issue) => `${issue.rule}|${issue.element.path}`)
    .sort();
}

/** The site key the preview-vs-outcome equality uses: the carrying path + the site kind (+ the
 *  attribute for the attribute sites — paths are unique per element, so path+kind is already
 *  unique, but the attribute makes the pairing explicit). */
function siteKey(site: { path: string; kind: string; attribute?: string | null }): string {
  return `${site.kind}|${site.path}|${site.attribute ?? ''}`;
}

/** The bridge's refusal shape (task A4): an Error whose `name` is `SbmlValueError` and whose
 *  `rename` field is `{ kind, value, message }`. */
interface BridgeRefusal {
  name: string;
  rename: { kind: string; value: string; message: string | null };
}

function refusalOf(error: unknown): BridgeRefusal {
  expect(typeof error).toBe('object');
  const record = error as BridgeRefusal;
  expect(record.name).toBe('SbmlValueError');
  expect(record.rename).toBeDefined();
  return record;
}

/** A refusal is a REJECTED promise (the bridge throws inside the async transaction): the helper
 *  awaits the refusal and asserts the marker. */
async function refusalFrom(
  session: DocumentSession,
  old: string,
  next: string,
): Promise<BridgeRefusal> {
  try {
    await session.renameSid(old, next);
  } catch (error) {
    return refusalOf(error);
  }
  throw new Error(`the rename ${old} -> ${next} did not refuse`);
}

async function openCholesterol(): Promise<DocumentSession> {
  const session = new DocumentSession();
  await session.open(readFixture(CHOLESTEROL));
  return session;
}

describe('the references bridge at the worker level (task GC6)', () => {
  beforeAll(ensureModule);

  it('referencesTo on cholesterol species_7: 24 sites in the library\u2019s own families, every one with an owner', async () => {
    const session = await openCholesterol();
    try {
      const result = session.references('species_7');
      // The protocol shape validates (the UI's boundary check reads the same schema).
      expect(referencesResultSchema.safeParse(result).success).toBe(true);
      const { sites } = result;
      expect(sites.length).toBe(24);
      const byClass = new Map<string, number>();
      for (const site of sites) {
        const key = site.kind === 'mathIdentifier' ? 'ci' : site.class;
        byClass.set(key, (byClass.get(key) ?? 0) + 1);
      }
      // 12 speciesReference + 6 modifierSpeciesReference + 6 ci texts in kinetic laws. The model's
      // function definitions spell `species_7` 16 more times, always as a lambda's own bound
      // variable (a `bvar` and its uses), which names the parameter, not the species.
      expect(byClass.get('speciesReference')).toBe(12);
      expect(byClass.get('modifierSpeciesReference')).toBe(6);
      expect(byClass.get('ci')).toBe(6);
      // The owner walk (the "Used by" link target): every site resolves to an indexed object —
      // the carrier itself for the attribute sites, the formula's owner for the ci sites.
      for (const site of sites) {
        expect(site.owner, site.path).not.toBeNull();
        expect(site.owner?.path.length ?? 0, site.path).toBeGreaterThan(0);
      }
      const ciOwners = new Set(
        sites.filter((site) => site.kind === 'mathIdentifier').map((site) => site.owner?.kind),
      );
      // The ci sites live in the kinetic laws of reactions.
      expect([...ciOwners]).toEqual(['reaction']);
    } finally {
      session.close();
    }
  });

  it('PREVIEW EQUALS OUTCOME: the references sites + the declaration equal exactly what renameSid reports (25 sites)', async () => {
    const session = await openCholesterol();
    try {
      const baseline = session.serialize();
      const before = issueMultiset(session);
      // The preview the rename dialog composes: the reference sites + the declaration row.
      const preview = session.references('species_7').sites;
      expect(preview.length).toBe(24);

      const result = await session.renameSid('species_7', 'species_7_renamed');
      expect(editResultSchema.safeParse(result).success).toBe(true);
      const sites = result.renameSites ?? [];
      // 24 reference sites + 1 declaration.
      expect(sites.length).toBe(25);

      // The set equality, in both directions: every previewed site is a rewritten rename site
      // with the same path/kind/attribute and `old` = the previewed value, and every rewritten
      // rename site (except the declaration) is a previewed site. A preview that silently
      // under-lists fails here.
      const previewKeys = new Set(preview.map((site) => siteKey(site)));
      const rewritten = sites.filter((site) => site.rewritten);
      expect(rewritten.length).toBe(25);
      const declarations = sites.filter((site) => site.kind === 'declaration');
      expect(declarations.length).toBe(1);
      expect(declarations[0]?.attribute).toBe('id');
      expect(declarations[0]?.old).toBe('species_7');
      expect(declarations[0]?.new).toBe('species_7_renamed');
      const siteKeys = new Set(
        rewritten
          .filter((site) => site.kind !== 'declaration')
          .map((site) => siteKey({ ...site, attribute: site.attribute })),
      );
      expect(siteKeys).toEqual(previewKeys);
      for (const site of rewritten) {
        expect(site.new, site.path).toBe('species_7_renamed');
      }
      // The previewed values were all `species_7` (the scan answers the sites OF that id).
      for (const site of preview) {
        expect(site.value).toBe('species_7');
      }

      // The document moved: the new id is in, the old one is out, and it is ONE history entry.
      const xml = session.serialize();
      expect(xml).toContain('species_7_renamed');
      // Every spelling left behind is a function definition's bound variable, which the rename
      // must not touch: 8 lambdas, each with its `bvar` and one use.
      const leftover = xml.match(/<ci>\s*species_7\s*<\/ci>/g) ?? [];
      expect(leftover.length).toBe(16);
      expect(/(species|id)="species_7"/.test(xml)).toBe(false);
      expect(result.canUndo).toBe(true);

      // SCOPED COMPARISON (the advisor's condition): the issue multiset (rule + structural path,
      // the A4 method) is EQUAL before and after — no issue appeared, none disappeared, none
      // moved. Cholesterol carries 300 pre-existing issues; "validates clean" would be a lie.
      const after = issueMultiset(session);
      expect(before.length).toBe(300);
      expect(after).toEqual(before);

      // Undo: one step back restores the baseline byte-for-byte; redo re-applies.
      await session.undo();
      expect(session.serialize()).toBe(baseline);
      await session.redo();
      expect(session.serialize()).toBe(xml);
    } finally {
      session.close();
    }
  });

  it('the three refusal states come from the bridge\u2019s marker, and a refusal wrote nothing', async () => {
    const session = await openCholesterol();
    try {
      const baseline = session.serialize();

      // alreadyTaken: `species_8` exists in the fixture (the GA4 block names it as the target).
      const taken = await refusalFrom(session, 'species_7', 'species_8');
      expect(taken.rename.kind).toBe('alreadyTaken');
      expect(taken.rename.value).toBe('species_8');

      // invalidNewId: the marker carries the SId syntax explanation (the dialog shows it).
      const invalid = await refusalFrom(session, 'species_7', '9bad');
      expect(invalid.rename.kind).toBe('invalidNewId');
      expect(invalid.rename.value).toBe('9bad');
      expect(invalid.rename.message).toContain('valid SId');

      // unknown: an old value the document does not declare.
      const unknown = await refusalFrom(session, 'no_such_identifier', 'whatever');
      expect(unknown.rename.kind).toBe('unknown');
      expect(unknown.rename.value).toBe('no_such_identifier');

      // ATOMICITY (the A4 contract): every refusal left the document byte-identical, and the
      // history did not move (no transaction was made).
      expect(session.serialize()).toBe(baseline);
      expect(session.historyState().canUndo).toBe(false);
    } finally {
      session.close();
    }
  });

  it('old === new is the bridge\u2019s no-op: no transaction, byte-identical document', async () => {
    const session = await openCholesterol();
    try {
      const baseline = session.serialize();
      const result = await session.renameSid('species_7', 'species_7');
      expect(result.renameSites ?? []).toEqual([]);
      expect(session.serialize()).toBe(baseline);
      expect(session.historyState().canUndo).toBe(false);
    } finally {
      session.close();
    }
  });

  it('the comp chain: an object of a model definition is read and renamed in that definition, the chain site listed but kept', async () => {
    const session = new DocumentSession();
    await session.open(readFixture(COMP_CHAIN));
    try {
      // `p80` is declared in the model definition, whose identifiers are a namespace of their
      // own: the main model only spells it in the chain reference that points into the
      // definition (resolved against the submodel), and declares no `p80` itself.
      expect(session.references('p80').sites.map((site) => site.attribute)).toEqual(['idRef']);

      // Scoped by the declaration's path, the scan covers the definition: its rateRule's
      // `variable` and `<ci>` text, plus the chain reference that spells the identifier.
      const declaration = (await session.search('p80')).matches.find((match) => match.id === 'p80');
      expect(declaration).toBeDefined();
      const scope = declaration?.path ?? '';
      const { sites } = session.references('p80', scope);
      expect(sites.length).toBe(3);
      const chain = sites.find((site) => site.attribute === 'idRef');
      expect(chain?.class).toBe('replacedElement');
      // Every site resolves an owner, including the sites inside the model definition.
      for (const site of sites) {
        expect(site.owner, site.path).not.toBeNull();
      }
      const ciSite = sites.find((site) => site.kind === 'mathIdentifier');
      expect(ciSite?.owner?.kind).toBe('rateRule');

      // The B2-4 gap, from the other side: the definition's parameter is searchable and the
      // component tables stay model-scoped (the navigator's counts are the model's).
      const search = await session.search('p80');
      expect(search.matches.some((match) => match.id === 'p80')).toBe(true);
      const parameters = await session.list('parameters');
      expect(parameters.items.some((row) => row.id === 'p80')).toBe(false);
      expect(parameters.items.some((row) => row.id === 'p8')).toBe(true);

      // The rename: four sites, the chain one listed but NOT rewritten (v1 scope), its `new`
      // equal to its `old` (the library's contract, fixed in A4), and the serialisation keeps
      // the chain value.
      const result = await session.renameSid('p80', 'p80_renamed', scope);
      const sites2 = result.renameSites ?? [];
      expect(sites2.length).toBe(4);
      const rewritten = sites2.filter((site) => site.rewritten);
      const kept = sites2.filter((site) => !site.rewritten);
      expect(rewritten.length).toBe(3);
      expect(kept.length).toBe(1);
      expect(kept[0]?.attribute).toBe('idRef');
      expect(kept[0]?.old).toBe('p80');
      expect(kept[0]?.new).toBe('p80'); // the contract: a listed site reports the kept value
      const xml = session.serialize();
      expect(xml).toContain('comp:idRef="p80"');
      expect(xml).toContain('id="p80_renamed"');
      expect(xml).toContain('variable="p80_renamed"');
    } finally {
      session.close();
    }
  });

  it('a document without a model answers no references (the bridge\u2019s contract, through the worker)', async () => {
    const session = new DocumentSession();
    try {
      // The bare root: no `<model>`, so the scan answers [] and a rename refuses (the bridge's
      // documented no-model contract, reached through the worker's own methods).
      await session.open(
        '<sbml xmlns="http://www.sbml.org/sbml/level3/version2/core" level="3" version="2"/>',
      );
      expect(session.references('anything').sites).toEqual([]);
      let refused: unknown = null;
      try {
        await session.renameSid('a', 'b');
      } catch (error) {
        refused = error;
      }
      expect(refused).not.toBeNull();
      expect((refused as { name: string }).name).toBe('SbmlValueError');
      // The no-model refusal carries NO rename marker (the worker maps it to a plain valueError;
      // the dialog's `other` state).
      expect((refused as { rename?: unknown }).rename).toBeUndefined();
    } finally {
      session.close();
    }
  });
});
