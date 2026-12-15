/**
 * The worker's `read.math` (task C3, workbench spec section 8 F-MATH): the formula tree the UI
 * renders, read through the SAME code path the UI uses — `DocumentSession.math()` — in a Node
 * vitest test, like `issueCountParity.test.ts` does for validation.
 *
 * What it pins:
 *
 *  - a representable formula comes back as a JSON tree whose shapes the renderer consumes
 *    (checked against the protocol's own `mathResultSchema`, so the boundary stays honest);
 *  - the three unrepresentable verdicts — `<semantics>`, an operator outside the subset
 *    (`<gcd/>`), and a `rational` number literal whose `<sep/>` the tree cannot carry — answer
 *    `representable: false` with an explanation and the stored XML (the fallback's source), on
 *    the self-authored `math_fallbacks_selfauthored.xml` fixture;
 *  - the ci label resolution (the renderer's "labels by name" mode) reads the object index;
 *  - the field addressing errors are typed (`InvalidRequest` for a missing field,
 *    `HandleNotFound` for a missing element) — a broken formula request can never masquerade as
 *    a successful empty tree.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { describe, it, expect, beforeAll } from 'vitest';
import init, * as sbml from '../src/wasm-pkg/biodivine_sbml_workbench_wasm.js';
import { DocumentSession } from '../src/worker/document';
import { mathResultSchema } from '../src/protocol/messages';
import type { MathJsonNode } from '../src/protocol/messages';

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = resolve(here, '..');
const CHOLESTEROL = resolve(
  webRoot,
  'public/examples/cholesterol_metabolism_and_atherosclerosis.xml',
);
const FALLBACKS = resolve(webRoot, 'e2e/fixtures/math_fallbacks_selfauthored.xml');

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

type WasmElement = sbml.XmlElement;

function findAll(element: WasmElement, name: string): WasmElement[] {
  const found: WasmElement[] = [];
  const visit = (node: WasmElement): void => {
    if (node.localName() === name) {
      found.push(node);
    }
    for (const child of node.childElements()) {
      visit(child);
    }
  };
  visit(element);
  return found;
}

function identifierOf(element: WasmElement, name: string): string | null {
  for (const attribute of element.attributes()) {
    if (attribute.name === name) {
      return attribute.value;
    }
  }
  return null;
}

/** The structural path of the first element with the given `id` (the path form the inspector's
 *  math fields carry). */
function pathOfId(file: string, id: string): string {
  const doc = sbml.SbmlDocument.read(readFileSync(file, 'utf8'));
  try {
    for (const element of findAll(doc.root(), 'assignmentRule').concat(
      findAll(doc.root(), 'reaction'),
    )) {
      if (identifierOf(element, 'id') === id) {
        return element.path();
      }
    }
    throw new Error(`no element with id "${id}" in ${file}`);
  } finally {
    doc.free();
  }
}

/** The structural path of the first element of the given kind (for the id-less rules). */
function firstPathOfKind(file: string, kind: string): string {
  const doc = sbml.SbmlDocument.read(readFileSync(file, 'utf8'));
  try {
    const first = findAll(doc.root(), kind)[0];
    if (first === undefined) {
      throw new Error(`the fixture has no ${kind}`);
    }
    return first.path();
  } finally {
    doc.free();
  }
}

function kindsOf(node: MathJsonNode, into: string[] = []): string[] {
  into.push(node.kind);
  for (const child of node.children) {
    kindsOf(child, into);
  }
  return into;
}

function findCi(node: MathJsonNode, name: string): MathJsonNode | null {
  if (node.kind === 'ci' && node.ci === name) {
    return node;
  }
  for (const child of node.children) {
    const found = findCi(child, name);
    if (found !== null) {
      return found;
    }
  }
  return null;
}

describe('read.math through the DocumentSession (the UI’s code path)', () => {
  beforeAll(async () => {
    await ensureModule();
  });

  it('a cholesterol assignment rule renders: the tree validates against the protocol schema', async () => {
    const session = new DocumentSession();
    await session.open(readFileSync(CHOLESTEROL, 'utf8'));
    // The cholesterol rules carry no id of their own (API-FINDINGS C1-4), so take the first
    // assignment rule's path — the object address `read.math` takes, with the field name below
    // it, exactly the way the inspector addresses it.
    const rulePath = firstPathOfKind(CHOLESTEROL, 'assignmentRule');
    const object = await session.object({ path: rulePath });
    const field = object.mathFields.find((candidate) => candidate.field === 'math');
    expect(field).toBeDefined();
    if (field === undefined) {
      return;
    }
    const raw = session.math({ path: rulePath, field: 'math' });
    const parsed = mathResultSchema.parse(raw); // the boundary discipline: the schema accepts it
    expect(parsed.representable).toBe(true);
    expect(parsed.reason).toBeNull();
    expect(parsed.tree).not.toBeNull();
    const tree = parsed.tree as MathJsonNode;
    expect(tree.kind).toBe('math');
    const kinds = kindsOf(tree);
    expect(kinds).toContain('apply');
    expect(kinds).toContain('plus');
    expect(parsed.xml).toContain('<math');
  });

  it('a reaction’s kinetic law comes through `kineticLaw.math`', async () => {
    const session = new DocumentSession();
    await session.open(readFileSync(CHOLESTEROL, 'utf8'));
    // `reaction_1` is the id (COPASI41 is its metaid); its law is `k1 * species_1`.
    const reactionPath = pathOfId(CHOLESTEROL, 'reaction_1');
    const raw = session.math({ path: reactionPath, field: 'kineticLaw.math' });
    const parsed = mathResultSchema.parse(raw);
    expect(parsed.representable).toBe(true);
    const kinds = kindsOf(parsed.tree as MathJsonNode);
    expect(kinds).toContain('times');
    expect(kinds).toContain('ci');
  });

  it('the ci label resolution reads the object index (the "labels by name" mode)', async () => {
    const session = new DocumentSession();
    await session.open(readFileSync(FALLBACKS, 'utf8'));
    const raw = session.math({
      path: pathOfId(FALLBACKS, 'rule_plain_math'),
      field: 'math',
    });
    const parsed = mathResultSchema.parse(raw);
    expect(parsed.representable).toBe(true);
    // `p1` is the parameter's id; its name is "p1 concentration".
    const p1 = findCi(parsed.tree as MathJsonNode, 'p1');
    expect(p1).not.toBeNull();
    expect(p1?.label).toBe('p1 concentration');
  });

  it('a <semantics> formula is not representable: explanation + stored XML, no tree', async () => {
    const session = new DocumentSession();
    await session.open(readFileSync(FALLBACKS, 'utf8'));
    const raw = session.math({
      path: pathOfId(FALLBACKS, 'rule_with_semantics'),
      field: 'math',
    });
    const parsed = mathResultSchema.parse(raw);
    expect(parsed.representable).toBe(false);
    expect(parsed.tree).toBeNull();
    expect(parsed.reason).toContain('<semantics>');
    expect(parsed.xml).toContain('<semantics>');
  });

  it('an operator outside the subset (<gcd/>) is not representable', async () => {
    const session = new DocumentSession();
    await session.open(readFileSync(FALLBACKS, 'utf8'));
    const raw = session.math({ path: pathOfId(FALLBACKS, 'rule_with_gcd'), field: 'math' });
    const parsed = mathResultSchema.parse(raw);
    expect(parsed.representable).toBe(false);
    expect(parsed.tree).toBeNull();
    expect(parsed.reason).toContain('<gcd>');
  });

  it('a rational number literal (the <sep/> the tree cannot carry) is not representable', async () => {
    const session = new DocumentSession();
    await session.open(readFileSync(FALLBACKS, 'utf8'));
    const raw = session.math({
      path: pathOfId(FALLBACKS, 'rule_with_rational_cn'),
      field: 'math',
    });
    const parsed = mathResultSchema.parse(raw);
    expect(parsed.representable).toBe(false);
    expect(parsed.tree).toBeNull();
    expect(parsed.reason).toContain('<sep>');
    expect(parsed.xml).toContain('rational');
  });

  it('a missing field is an InvalidRequest, a missing element a HandleNotFound', async () => {
    const session = new DocumentSession();
    await session.open(readFileSync(FALLBACKS, 'utf8'));
    const rulePath = pathOfId(FALLBACKS, 'rule_plain_math');
    expect(() => session.math({ path: rulePath, field: 'noSuchChild.math' })).toThrow(/no field/);
    expect(() =>
      session.math({ path: 'sbml/model[0]/listOfRules[99]/assignmentRule[0]', field: 'math' }),
    ).toThrow(/resolves/);
  });
});
