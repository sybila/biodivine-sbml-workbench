/**
 * The worker's notes editing (task C9 acceptance; workbench spec sections 4.3, 4.6 and 8 F-EDIT
 * "Edit notes (P1)") — the worker half, run against the built wasm module in Node (the
 * `workerSetMath.test.ts` pattern), so what is pinned here is the code path the UI's worker runs.
 *
 * The load-bearing facts (the advisor's conditions for C9):
 *
 *  1. **one transaction per edit**: the history grows by exactly one; ONE undo restores the
 *     previous notes BYTE-IDENTICALLY; the redo re-applies;
 *  2. **round-trip fidelity**: notes edit → serialise → re-open → serialise leaves the notes
 *     content byte-stable (the §2 round-trip guarantee extends to edited notes) — the XHTML
 *     namespace declaration the helper ensures on `<notes>` is what makes it stable (the
 *     xml-dom writer writes exactly the declarations stored per node);
 *  3. **unqualified source elements land in the XHTML namespace** the content model requires,
 *     prefixed sources with their own declarations are honoured as written, and the edit does not
 *     add validation issues to a document that had none on that element;
 *  4. **an empty source clears**; an empty source on an object WITHOUT notes is a clean no-op
 *     (no history entry, no revision move);
 *  5. **a malformed source is refused** with the parser's message and writes NOTHING;
 *  6. **the stored bytes are never sanitised — rendering is**: a `<script>` in the source is
 *     stored verbatim (the document is the user's) and `sanitizeNotes` strips it at render time
 *     (the section 10.3 policy, pinned here for the editor path).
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

/** A small self-authored L3V2 document (MIT, like the rest of it): one species WITHOUT notes,
 *  one WITH notes, one reaction without notes. */
const NOTES_DOC = `<sbml xmlns="http://www.sbml.org/sbml/level3/version2/core" level="3" version="2">
  <model id="notesDemo" name="Notes demo (self-authored)">
    <listOfCompartments>
      <compartment id="cell" name="cell" constant="true" size="1"/>
    </listOfCompartments>
    <listOfSpecies>
      <species id="s1" name="No notes" compartment="cell" initialConcentration="1" hasOnlySubstanceUnits="false" boundaryCondition="false" constant="false"/>
      <species id="s2" name="With notes" compartment="cell" initialConcentration="2" hasOnlySubstanceUnits="false" boundaryCondition="false" constant="false">
        <notes><p xmlns="http://www.w3.org/1999/xhtml">Old note.</p></notes>
      </species>
    </listOfSpecies>
    <listOfReactions>
      <reaction id="r1" name="Reaction one" reversible="false"/>
    </listOfReactions>
  </model>
</sbml>`;

// The structural path convention (C0): every non-root segment is `tagName[index]`, the index
// among the parent's element children. The model's children: listOfCompartments[0],
// listOfSpecies[1], listOfReactions[2].
const P = {
  species1: 'sbml/model[0]/listOfSpecies[1]/species[0]',
  species2: 'sbml/model[0]/listOfSpecies[1]/species[1]',
  reaction: 'sbml/model[0]/listOfReactions[2]/reaction[0]',
};

async function openDoc(text = NOTES_DOC): Promise<DocumentSession> {
  const session = new DocumentSession();
  await session.open(text);
  return session;
}

describe('the notes editing (task C9, F-EDIT "Edit notes")', () => {
  beforeAll(ensureModule);

  it('replaces the notes of an object that has them, as exactly ONE transaction', async () => {
    const session = await openDoc();
    const before = session.serialize();
    const result = await session.setNotes({ path: P.species2 }, '<p>New note.</p>');
    expect(editResultSchema.parse(result)).toEqual(result);
    expect(result.historyDepth).toBe(2); // the opened baseline plus this transaction

    const xml = session.serialize();
    expect(xml).toContain('New note.');
    expect(xml).not.toContain('Old note.');

    // ONE undo restores the previous notes byte-identically; the redo re-applies.
    await session.undo();
    expect(session.serialize()).toBe(before);
    await session.redo();
    expect(session.serialize()).toBe(xml);
  });

  it('creates the <notes> of an object that has none, and the edit is round-trip stable', async () => {
    const session = await openDoc();
    const result = await session.setNotes({ path: P.species1 }, '<p>Brand new.</p>');
    expect(result.historyDepth).toBe(2);

    const xml = session.serialize();
    expect(xml).toContain('Brand new.');
    // The XHTML namespace is declared (unqualified source elements land in it)...
    expect(xml).toContain('xmlns="http://www.w3.org/1999/xhtml"');

    // ...and the round trip is byte-stable: edit → serialise → re-open → serialise.
    const reopened = await openDoc(xml);
    expect(reopened.serialize()).toBe(xml);
  });

  it('honours a prefixed source with its own declaration, as written', async () => {
    const session = await openDoc();
    await session.setNotes(
      { path: P.species1 },
      '<xhtml:p xmlns:xhtml="http://www.w3.org/1999/xhtml">Prefixed.</xhtml:p>',
    );
    const xml = session.serialize();
    expect(xml).toContain('xhtml:p');
    expect(xml).toContain('xmlns:xhtml="http://www.w3.org/1999/xhtml"');
    const reopened = await openDoc(xml);
    expect(reopened.serialize()).toBe(xml);
  });

  it('carries several top-level elements and text', async () => {
    const session = await openDoc();
    await session.setNotes({ path: P.species1 }, '<p>One.</p>\n  <p>Two.</p>');
    const xml = session.serialize();
    expect(xml).toContain('One.');
    expect(xml).toContain('Two.');
  });

  it('adding notes to a valid document adds no validation issues', async () => {
    const session = await openDoc();
    const beforeCount = session.validate().length;
    await session.setNotes({ path: P.reaction }, '<p>A note on a reaction.</p>');
    const after = await openDoc(session.serialize());
    const afterCount = after.validate().length;
    expect(afterCount).toBe(beforeCount);
  });

  it('an empty source clears the notes; on an object without notes it is a clean no-op', async () => {
    const session = await openDoc();
    await session.setNotes({ path: P.species2 }, '');
    const cleared = session.serialize();
    expect(cleared).not.toContain('Old note.');
    // A second empty edit on an object that now has empty notes is still a change (the content
    // moved) — the no-op case is the object that NEVER had notes:
    const depth = session.historyState().depth;
    const revision = session.historyState().revision;
    const noop = await session.setNotes({ path: P.species1 }, '');
    expect(noop.historyDepth).toBe(depth); // no history entry
    expect(session.historyState().revision).toBe(revision); // the revision did not move
    expect(session.serialize()).toBe(cleared);
  });

  it('refuses a malformed source and writes nothing', async () => {
    const session = await openDoc();
    const before = session.serialize();
    const depth = session.historyState().depth;
    let thrown: { name?: string; kind?: string; message?: string } | undefined;
    try {
      await session.setNotes({ path: P.species1 }, '<p>unclosed');
    } catch (error) {
      thrown = error as { name?: string; kind?: string; message?: string };
    }
    expect(thrown).toBeDefined();
    expect(thrown?.message).toContain('well-formed');
    expect(session.serialize()).toBe(before); // nothing was written
    expect(session.historyState().depth).toBe(depth); // and no history entry
  });

  it("stores a hostile source verbatim — sanitising is the RENDERER's job (section 10.3)", async () => {
    const session = await openDoc();
    const hostile = '<p>hi</p><script>alert(1)</script><img src="http://example.com/x.png"/>';
    await session.setNotes({ path: P.species1 }, hostile);
    const xml = session.serialize();
    // The document is the user's: the STORED bytes are NOT sanitised (the edit writes what the
    // user wrote). The sanitiser runs at render time only — `sanitizeNotes` (lib/sanitize.ts,
    // pinned by `sanitize.test.ts` on the malicious-notes fixture) strips the script and the
    // external resource from the preview and the read-only view, and the e2e notes test drives
    // the editor path end to end. (This file runs in the plain-Node environment the wasm tests
    // need; DOMPurify binds to a DOM at import time, so the sanitiser itself is tested where a
    // DOM exists.)
    expect(xml).toContain('<script>');
    expect(xml).toContain('http://example.com');
  });
});
