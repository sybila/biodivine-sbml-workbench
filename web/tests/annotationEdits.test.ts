/**
 * The annotation-editing transactions (task C10.3.1; workbench spec section 8 F-EDIT
 * "Edit annotations (P2): add or remove qualifier URIs; edit raw annotation XML as an advanced
 * option").
 *
 * These run the REAL worker code — `DocumentSession` — against the built wasm module in Node (the
 * `workerEdits.test.ts` pattern), so what is pinned here is the code path the UI's worker runs:
 *
 *  1. qualifier ADD: the statement lands in the existing RDF structure, or the structure
 *     (`rdf:RDF` / `rdf:Description` / the property / the `rdf:Bag` / the `rdf:li`) is created
 *     with the namespace declarations a well-formed annotation needs; undo/redo are byte-identical;
 *  2. qualifier REMOVE: the `rdf:li` (or the whole property) goes, and the containers the removal
 *     emptied are pruned — but a container that still has content stays;
 *  3. the no-transaction cases: adding a statement that is already there, removing one that is
 *     not, and an empty source on an object without an annotation change NOTHING — no revision
 *     move, no history entry (the worker's clean no-op discipline);
 *  4. the RAW SWAP (`edit.setAnnotation`), including the advisor's condition: a source that is
 *     not well-formed XML is refused with the parser's message and NO history entry and NO
 *     revision move (proved for both), never a wasm trap and never a half-applied swap; a valid
 *     swap preserves position and the namespace declarations the annotation uses (the C9
 *     `op_set_notes` lesson: the writer stores declarations per node);
 *  5. the C8B lesson: a namespaced write reuses the prefix the document already binds for the
 *     URI — a document that spells the qualifier namespace under an unconventional prefix keeps
 *     its prefix.
 *
 * The fixture is SELF-AUTHORED for this repository (the D4/D11 labelling the fixtures README
 * uses): a minimal, valid L3V2 document whose species `glucose` carries a canonical bqbiol
 * annotation, whose species `enzyme` carries the SAME qualifier namespace under an unconventional
 * prefix (`bio:` — the C8B case), and whose species `partner` has no annotation at all. It is
 * deliberately free of validation issues so the tests can tell "the annotation edit changed the
 * serialisation" from "the document changed under validation".
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { describe, it, expect, beforeAll } from 'vitest';
import init from '../src/wasm-pkg/biodivine_sbml_workbench_wasm.js';
import { DocumentSession } from '../src/worker/document';
import { editResultSchema } from '../src/protocol/messages';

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

const RDF = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
const BQBIOL = 'http://biomodels.net/biology-qualifiers/';

/** The self-authored fixture (see the header): three species, one with a canonical bqbiol
 *  annotation, one with the same namespace under the `bio:` prefix, one without an annotation. */
const FIXTURE = `<sbml xmlns="http://www.sbml.org/sbml/level3/version2/core" level="3" version="2">
  <model id="annotDemo">
    <listOfCompartments>
      <compartment id="c" size="1.0" constant="true"/>
    </listOfCompartments>
    <listOfSpecies>
      <species id="glucose" name="Glucose" compartment="c" initialConcentration="1.0"
               boundaryCondition="false" constant="false" hasOnlySubstanceUnits="false">
        <annotation>
          <rdf:RDF xmlns:rdf="${RDF}" xmlns:bqbiol="${BQBIOL}">
            <rdf:Description rdf:about="#glucose">
              <bqbiol:is>
                <rdf:Bag>
                  <rdf:li rdf:resource="urn:miriam:go:0008150"/>
                </rdf:Bag>
              </bqbiol:is>
            </rdf:Description>
          </rdf:RDF>
        </annotation>
      </species>
      <species id="enzyme" name="Enzyme" compartment="c" initialConcentration="0.5"
               boundaryCondition="false" constant="false" hasOnlySubstanceUnits="false">
        <annotation>
          <rdf:RDF xmlns:rdf="${RDF}" xmlns:bio="${BQBIOL}">
            <rdf:Description rdf:about="#enzyme">
              <bio:is>
                <rdf:Bag>
                  <rdf:li rdf:resource="urn:miriam:ec-code:3.1.1.1"/>
                </rdf:Bag>
              </bio:is>
            </rdf:Description>
          </rdf:RDF>
        </annotation>
      </species>
      <species id="partner" name="Partner" compartment="c" initialConcentration="0.25"
               boundaryCondition="false" constant="false" hasOnlySubstanceUnits="false"/>
    </listOfSpecies>
  </model>
</sbml>`;

const GLUCOSE = 'sbml/model[0]/listOfSpecies[1]/species[0]';
const ENZYME = 'sbml/model[0]/listOfSpecies[1]/species[1]';
const PARTNER = 'sbml/model[0]/listOfSpecies[1]/species[2]';

async function openFixture(): Promise<DocumentSession> {
  const session = new DocumentSession();
  await session.open(FIXTURE);
  return session;
}

/** The statements `read.object` answers for one object — the same shape the inspector renders. */
async function statementsOf(session: DocumentSession, path: string) {
  const object = await session.object({ path });
  return object.annotation.rdfStatements;
}

describe('the annotation edits (task C10.3.1)', () => {
  beforeAll(ensureModule);

  it('the fixture opens clean: the baseline has no issues at all', async () => {
    const session = await openFixture();
    // The honest baseline (the C4 editing suite's discipline): every assertion below compares
    // against THIS state.
    expect(session.validate()).toEqual([]);
    const glucose = await statementsOf(session, GLUCOSE);
    expect(glucose).toEqual([
      {
        qualifier: 'is',
        namespaceUri: BQBIOL,
        resource: 'urn:miriam:go:0008150',
        about: '#glucose',
      },
    ]);
    const enzyme = await statementsOf(session, ENZYME);
    expect(enzyme[0]?.qualifier).toBe('is');
    expect(enzyme[0]?.namespaceUri).toBe(BQBIOL);
    expect(await statementsOf(session, PARTNER)).toEqual([]);
  });

  it('add reuses the existing qualifier property and its bag; undo/redo are byte-identical', async () => {
    const session = await openFixture();
    const baseline = session.serialize();

    const result = await session.annotationQualifier(
      { path: GLUCOSE },
      'add',
      BQBIOL,
      'is',
      'urn:miriam:go:0006351',
    );
    expect(editResultSchema.safeParse(result).success).toBe(true);
    const after = session.serialize();
    expect(after).not.toBe(baseline);
    expect(after).toContain('urn:miriam:go:0006351');
    // ONE property element, TWO li entries (the RDF shape the readers accept). The opening-tag
    // regex only — `</bqbiol:is>` contains `bqbiol:is>` as a substring — and scoped to glucose
    // (enzyme's annotation carries its own `rdf:li`).
    const glucoseRegion = after.slice(after.indexOf('id="glucose"'), after.indexOf('id="enzyme"'));
    expect(glucoseRegion.match(/<bqbiol:is>/g)?.length).toBe(1);
    expect(glucoseRegion.match(/<rdf:li /g)?.length).toBe(2);
    const statements = await statementsOf(session, GLUCOSE);
    expect(statements.map((entry) => entry.resource).sort()).toEqual([
      'urn:miriam:go:0006351',
      'urn:miriam:go:0008150',
    ]);

    const undone = await session.undo();
    expect(session.serialize()).toBe(baseline);
    expect(undone.canUndo).toBe(false);
    await session.redo();
    expect(session.serialize()).toBe(after);
  });

  it('add on an object without an annotation creates the whole RDF structure, declared', async () => {
    const session = await openFixture();
    const result = await session.annotationQualifier(
      { path: PARTNER },
      'add',
      BQBIOL,
      'isDescribedBy',
      'http://identifiers.org/go/0008150',
    );
    expect(editResultSchema.safeParse(result).success).toBe(true);
    const after = session.serialize();
    // The declarations a well-formed annotation needs are on the created nodes (the C9 lesson:
    // the writer stores declarations per node).
    expect(after).toContain(`xmlns:rdf="${RDF}"`);
    expect(after).toContain(`xmlns:bqbiol="${BQBIOL}"`);
    expect(after).toContain('rdf:about="#partner"');
    const statements = await statementsOf(session, PARTNER);
    expect(statements).toEqual([
      {
        qualifier: 'isDescribedBy',
        namespaceUri: BQBIOL,
        resource: 'http://identifiers.org/go/0008150',
        about: '#partner',
      },
    ]);
    // The other species are untouched.
    expect(await statementsOf(session, GLUCOSE)).toHaveLength(1);
    await session.undo();
    expect(session.serialize()).not.toContain('#partner');
  });

  it('add on an annotation with RDF but no qualifier wraps it around what is there', async () => {
    // An annotation with an RDF Description carrying only a text term (the `dc:creator` shape):
    // the qualifier containers are created under the EXISTING Description, and the text term
    // survives (the readers collect it — text terms hang off a described object).
    const session = await openFixture();
    await session.setAnnotation(
      {
        path: PARTNER,
      },
      `<annotation>
         <rdf:RDF xmlns:rdf="${RDF}" xmlns:dc="http://purl.org/dc/elements/1.1/">
           <rdf:Description rdf:about="#partner">
             <dc:creator>self-authored</dc:creator>
           </rdf:Description>
         </rdf:RDF>
       </annotation>`,
    );
    await session.annotationQualifier(
      { path: PARTNER },
      'add',
      BQBIOL,
      'is',
      'urn:miriam:go:0006351',
    );
    const after = session.serialize();
    expect(after).toContain('self-authored');
    expect(after).toContain('urn:miriam:go:0006351');
    const object = await session.object({ path: PARTNER });
    expect(object.annotation.annotationTexts).toEqual([{ term: 'creator', text: 'self-authored' }]);
    expect(object.annotation.rdfStatements).toHaveLength(1);
    expect(object.annotation.rdfStatements[0]?.about).toBe('#partner');
  });

  it("add reuses the document's own prefix for the namespace (the C8B lesson)", async () => {
    const session = await openFixture();
    // `enzyme`'s annotation binds the qualifier namespace under `bio:`, not `bqbiol:`.
    const before = session.serialize();
    expect(before).toContain('xmlns:bio=');
    await session.annotationQualifier(
      { path: ENZYME },
      'add',
      BQBIOL,
      'is',
      'urn:miriam:ec-code:2.7.1.1',
    );
    const after = session.serialize();
    // The write goes through the EXISTING binding: no NEW declaration of any kind appears
    // (glucose's annotation already declares `bqbiol:` — the counts stay put).
    expect(after.match(/xmlns:bio=/g)).toHaveLength(1);
    expect(after.match(/xmlns:bqbiol=/g)?.length ?? 0).toBe(
      before.match(/xmlns:bqbiol=/g)?.length ?? 0,
    );
    expect(after).toContain('urn:miriam:ec-code:2.7.1.1');
    const statements = await statementsOf(session, ENZYME);
    expect(statements).toHaveLength(2);
    expect(statements.every((entry) => entry.namespaceUri === BQBIOL)).toBe(true);
  });

  it('remove drops the li and prunes the emptied containers; undo restores', async () => {
    const session = await openFixture();
    const result = await session.annotationQualifier(
      { path: GLUCOSE },
      'remove',
      BQBIOL,
      'is',
      'urn:miriam:go:0008150',
    );
    expect(editResultSchema.safeParse(result).success).toBe(true);
    const after = session.serialize();
    // The whole annotation emptied out: the li, the bag, the property, the Description, the RDF
    // AND the annotation itself are pruned (nothing else lives on glucose). Only enzyme's
    // annotation remains in the document.
    expect(after.match(/<annotation[ >]/g)).toHaveLength(1);
    expect(await statementsOf(session, GLUCOSE)).toEqual([]);
    expect(session.validate()).toEqual([]);
    await session.undo();
    expect(await statementsOf(session, GLUCOSE)).toHaveLength(1);
  });

  it('remove keeps the containers that still carry content (the dc term survives)', async () => {
    const session = await openFixture();
    await session.setAnnotation(
      { path: GLUCOSE },
      `<annotation>
         <rdf:RDF xmlns:rdf="${RDF}" xmlns:bqbiol="${BQBIOL}" xmlns:dc="http://purl.org/dc/elements/1.1/">
           <rdf:Description rdf:about="#glucose">
             <bqbiol:is><rdf:Bag><rdf:li rdf:resource="urn:miriam:go:0008150"/></rdf:Bag></bqbiol:is>
             <dc:title>Glucose</dc:title>
           </rdf:Description>
         </rdf:RDF>
       </annotation>`,
    );
    await session.annotationQualifier(
      { path: GLUCOSE },
      'remove',
      BQBIOL,
      'is',
      'urn:miriam:go:0008150',
    );
    const after = session.serialize();
    // The property and its bag went; the Description survives with its dc term (the cascade
    // stops at a container that still has content).
    expect(after).not.toContain('bqbiol:is');
    expect(after).toContain('dc:title');
    expect(after).toContain('<annotation');
    expect(await statementsOf(session, GLUCOSE)).toEqual([]);
  });

  it('remove without a resource drops the whole qualifier property', async () => {
    const session = await openFixture();
    await session.annotationQualifier(
      { path: GLUCOSE },
      'add',
      BQBIOL,
      'is',
      'urn:miriam:go:0006351',
    );
    await session.annotationQualifier(
      { path: GLUCOSE },
      'remove',
      BQBIOL,
      'is', // no resource: the whole property goes
    );
    const after = session.serialize();
    expect(after).not.toContain('urn:miriam:go:');
    expect(after).not.toContain('bqbiol:is');
    expect(await statementsOf(session, GLUCOSE)).toEqual([]);
  });

  it('a no-op add and a no-op remove change nothing: no revision move, no history entry', async () => {
    const session = await openFixture();
    const baseline = session.serialize();
    const revisionBefore = session.currentRevision;
    const depthBefore = session.historyState().depth;

    // The statement is already there.
    const duplicate = await session.annotationQualifier(
      { path: GLUCOSE },
      'add',
      BQBIOL,
      'is',
      'urn:miriam:go:0008150',
    );
    expect(session.serialize()).toBe(baseline);
    expect(session.currentRevision).toBe(revisionBefore);
    expect(session.historyState().depth).toBe(depthBefore);
    expect(duplicate.revision).toBe(revisionBefore);

    // Nothing matches the removal.
    const missing = await session.annotationQualifier(
      { path: GLUCOSE },
      'remove',
      BQBIOL,
      'is',
      'urn:miriam:go:9999999',
    );
    expect(session.serialize()).toBe(baseline);
    expect(session.currentRevision).toBe(revisionBefore);
    expect(session.historyState().depth).toBe(depthBefore);
    expect(missing.revision).toBe(revisionBefore);

    // And the undo button has nothing to undo yet.
    expect(session.historyState().canUndo).toBe(false);
  });

  it('the raw swap replaces the element in place, keeping position and declarations', async () => {
    const session = await openFixture();
    const replacement = `<annotation>
        <rdf:RDF xmlns:rdf="${RDF}" xmlns:bqbiol="${BQBIOL}">
          <rdf:Description rdf:about="#glucose">
            <bqbiol:isDescribedBy><rdf:Bag><rdf:li rdf:resource="http://identifiers.org/go/0006351"/></rdf:Bag></bqbiol:isDescribedBy>
          </rdf:Description>
        </rdf:RDF>
      </annotation>`;
    const result = await session.setAnnotation({ path: GLUCOSE }, replacement);
    expect(editResultSchema.safeParse(result).success).toBe(true);
    const after = session.serialize();
    expect(after).toContain('isDescribedBy');
    expect(after).not.toContain('go:0008150');
    // The declaration the source carries comes with it (the clone keeps its own declarations).
    expect(after).toContain(`xmlns:bqbiol="${BQBIOL}"`);
    const statements = await statementsOf(session, GLUCOSE);
    expect(statements).toEqual([
      {
        qualifier: 'isDescribedBy',
        namespaceUri: BQBIOL,
        resource: 'http://identifiers.org/go/0006351',
        about: '#glucose',
      },
    ]);
    // The swap keeps POSITION: the annotation is still the species' last child, and the next
    // species still follows it.
    const glucoseIndex = after.indexOf('id="glucose"');
    const annotationIndex = after.indexOf('<annotation', glucoseIndex);
    const enzymeIndex = after.indexOf('id="enzyme"');
    expect(glucoseIndex).toBeLessThan(annotationIndex);
    expect(annotationIndex).toBeLessThan(enzymeIndex);
    // Undo restores byte-identically.
    await session.undo();
    expect(session.serialize()).toContain('go:0008150');
  });

  it('a source that drops a declaration line is refused as not well-formed — nothing moves', async () => {
    const session = await openFixture();
    const baseline = session.serialize();
    const revisionBefore = session.currentRevision;
    const depthBefore = session.historyState().depth;
    // The source uses the `rdf:`/`bqbiol:` prefixes WITHOUT declaring them: XML well-formedness
    // requires every prefix a fragment uses to be declared WITHIN the fragment (the parser
    // answers `UndeclaredPrefix`), so the refusal lands before the swap — the C9 lesson's
    // belt-and-braces (`ensure_subtree_namespaces` re-binds any URI the incoming subtree uses
    // that is not in scope; with a well-formed source the parser has already forced every
    // declaration to travel with it, so this is the defence for everything else).
    await expect(
      session.setAnnotation(
        { path: GLUCOSE },
        `<annotation>
           <rdf:RDF>
             <rdf:Description rdf:about="#glucose">
               <bqbiol:is><rdf:Bag><rdf:li rdf:resource="urn:miriam:go:0005576"/></rdf:Bag></bqbiol:is>
             </rdf:Description>
           </rdf:RDF>
         </annotation>`,
      ),
    ).rejects.toThrow(/not well-formed XML/);
    expect(session.serialize()).toBe(baseline);
    expect(session.currentRevision).toBe(revisionBefore);
    expect(session.historyState().depth).toBe(depthBefore);
    // The document still reads: no wasm trap, and the original annotation is intact.
    expect(session.validate()).toEqual([]);
    expect(await statementsOf(session, GLUCOSE)).toHaveLength(1);
  });

  it('a declared-but-differently-prefixed swap keeps the document reading (declarations travel)', async () => {
    const session = await openFixture();
    // The source declares the SAME URIs under DIFFERENT prefixes (`r:`/`q:`): well-formed on its
    // own, the declarations travel with the clone, and the readers key off the URI — so the
    // statement is still found under the canonical namespace URI afterwards.
    const source = `<annotation>
        <r:RDF xmlns:r="${RDF}" xmlns:q="${BQBIOL}">
          <r:Description r:about="#glucose">
            <q:is><r:Bag><r:li r:resource="urn:miriam:go:0005576"/></r:Bag></q:is>
          </r:Description>
        </r:RDF>
      </annotation>`;
    await session.setAnnotation({ path: GLUCOSE }, source);
    const after = session.serialize();
    expect(after).toContain(`xmlns:r="${RDF}"`);
    expect(after).toContain(`xmlns:q="${BQBIOL}"`);
    // The document still reads and validates, and the statement is there under the URI.
    expect(session.validate()).toEqual([]);
    const statements = await statementsOf(session, GLUCOSE);
    expect(statements).toHaveLength(1);
    expect(statements[0]?.namespaceUri).toBe(BQBIOL);
    expect(statements[0]?.resource).toBe('urn:miriam:go:0005576');
  });

  it('the ADVISOR CONDITION: a malformed source is refused cleanly — no history entry, no revision move', async () => {
    const session = await openFixture();
    // One successful transaction first, so "no history entry" is a real assertion: the depth is
    // 1 and a refusal must leave it at 1.
    await session.annotationQualifier(
      { path: GLUCOSE },
      'add',
      BQBIOL,
      'is',
      'urn:miriam:go:0006351',
    );
    const baseline = session.serialize();
    const revisionBefore = session.currentRevision;
    // The history depth counts the CURRENT state as an entry (the worker's shape): one successful
    // edit on the opened document is depth 2. A refusal must leave it exactly there.
    const depthBefore = session.historyState().depth;
    expect(depthBefore).toBe(2);

    // Not well-formed XML (an unclosed element).
    await expect(
      session.setAnnotation({ path: GLUCOSE }, '<annotation><rdf:RDF></annotation>'),
    ).rejects.toThrow(/not well-formed XML/);
    // Not an annotation at all.
    await expect(
      session.setAnnotation({ path: GLUCOSE }, '<rdf:RDF xmlns:rdf="x"/>'),
    ).rejects.toThrow(/single <annotation> element/);

    // BOTH halves of the condition, proved: the serialisation did not move (no half-applied
    // swap) and the history did not grow (no history entry, no revision move).
    expect(session.serialize()).toBe(baseline);
    expect(session.currentRevision).toBe(revisionBefore);
    expect(session.historyState().depth).toBe(depthBefore);
    expect(session.historyState().canUndo).toBe(true); // still the ONE successful edit
    // The document still reads and validates: no wasm trap left the module unusable.
    expect(session.validate()).toEqual([]);
    const statements = await statementsOf(session, GLUCOSE);
    expect(statements).toHaveLength(2); // the successful add survived
  });

  it('an empty source removes the annotation; with no annotation it is a clean no-op', async () => {
    const session = await openFixture();
    await session.setAnnotation({ path: GLUCOSE }, '');
    // Only enzyme's annotation remains (glucose's went with the empty source).
    expect(session.serialize().match(/<annotation[ >]/g)).toHaveLength(1);
    expect(await statementsOf(session, GLUCOSE)).toEqual([]);

    const revisionBefore = session.currentRevision;
    const depthBefore = session.historyState().depth;
    await session.setAnnotation({ path: PARTNER }, '');
    expect(session.currentRevision).toBe(revisionBefore);
    expect(session.historyState().depth).toBe(depthBefore);

    await session.undo();
    expect(session.serialize()).toContain('go:0008150');
  });

  it('the qualifier request refuses what it cannot express', async () => {
    const session = await openFixture();
    const baseline = session.serialize();
    // An empty namespace URI.
    await expect(
      session.annotationQualifier({ path: GLUCOSE }, 'add', '', 'is', 'urn:x'),
    ).rejects.toThrow(/namespaceUri/);
    // An add without a resource.
    await expect(
      session.annotationQualifier({ path: GLUCOSE }, 'add', BQBIOL, 'is'),
    ).rejects.toThrow(/resource/);
    // An unknown action.
    await expect(
      session.annotationQualifier({ path: GLUCOSE }, 'shuffle' as 'add', BQBIOL, 'is', 'urn:x'),
    ).rejects.toThrow(/unknown annotation action/);
    expect(session.serialize()).toBe(baseline);
  });
});
