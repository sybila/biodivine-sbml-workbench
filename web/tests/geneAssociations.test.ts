// @vitest-environment node
/**
 * The gene-product association parser/printer's tests (task C8 acceptance criterion 3; workbench
 * spec section 8 F-PKG fbc: "gene-product associations rendered as a readable boolean expression
 * (`b3916 or (b1723 and b0001)`)").
 *
 * Two halves, per the advisor's condition — beyond the happy path:
 *
 *  1. the PRINTER on crafted trees: the spec's own example shape, single genes, nested and/or in
 *     every nesting (the one parenthesis rule: a child is parenthesised when its kind differs
 *     from its parent's), same-kind flat combinations;
 *  2. the PARSER on crafted elements AND on the library fixture's actual associations (through
 *     the built wasm module and the worker's own `read.fbc` walk): nested and/or, a single ref,
 *     empty/degenerate combinations, an unknown child element and a ref without its attribute —
 *     every unreadable form answers `null` (the caller shows the stored XML; never a crash, never
 *     a wrong expression), and the fixture's four associations print exactly as the table pins.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { describe, it, expect, beforeAll } from 'vitest';
import init from '../src/wasm-pkg/biodivine_sbml_workbench_wasm.js';
import { DocumentSession } from '../src/worker/document';
import {
  parseGeneAssociation,
  formatGeneAssociation,
  type GeneAssociationNode,
  type GeneAssocElement,
} from '../src/lib/geneAssociations';

/* -------------------------------------------------------------------------------------------- */
/* Crafted elements (the minimal structural interface)                                          */
/* -------------------------------------------------------------------------------------------- */

function element(
  localName: string,
  children: GeneAssocElement[] = [],
  attributes: Record<string, string> = {},
): GeneAssocElement {
  return {
    localName: () => localName,
    attribute: (name: string) => attributes[name],
    childElements: () => children,
    attributes: () =>
      Object.entries(attributes).map(([name, value]) => ({
        name,
        namespaceUri: 'http://www.sbml.org/sbml/level3/version1/fbc/version2',
        value,
      })),
  };
}

const ref = (geneProduct: string): GeneAssocElement =>
  element('geneProductRef', [], { geneProduct });

// The fixture's gene labels (test-fbc/example_fbc.xml: g1=b3670, g2=b3671, g3=b0077, g4=b0078)
// plus the spec example's own ids; the crafted trees use a/b/c with the generic labels.
const LABELS: Record<string, string> = {
  b3916: 'b3916',
  b1723: 'b1723',
  b0001: 'b0001',
  g1: 'b3670',
  g2: 'b3671',
  g3: 'b0077',
  g4: 'b0078',
  a1: 'geneA',
  a2: 'geneB',
  a3: 'geneC',
};
const display = (id: string): string => LABELS[id] ?? id;

describe('formatGeneAssociation (the printer)', () => {
  it('prints the spec example shape: b3916 or (b1723 and b0001)', () => {
    // or(g1, and(g2, g3)) — the spec's own example: an `and` under an `or` reads parenthesised.
    const node: GeneAssociationNode = {
      kind: 'or',
      children: [
        { kind: 'ref', geneProduct: 'b3916' },
        {
          kind: 'and',
          children: [
            { kind: 'ref', geneProduct: 'b1723' },
            { kind: 'ref', geneProduct: 'b0001' },
          ],
        },
      ],
    };
    expect(formatGeneAssociation(node, display)).toBe('b3916 or (b1723 and b0001)');
  });

  it('prints a single gene', () => {
    const node: GeneAssociationNode = { kind: 'ref', geneProduct: 'b3916' };
    expect(formatGeneAssociation(node, display)).toBe('b3916');
    // An id with no label entry falls back to the id itself.
    expect(formatGeneAssociation({ kind: 'ref', geneProduct: 'a9' }, display)).toBe('a9');
  });

  it('keeps same-kind children flat and parenthesises the other kind', () => {
    const flatAnd: GeneAssociationNode = {
      kind: 'and',
      children: [
        { kind: 'ref', geneProduct: 'a1' },
        { kind: 'ref', geneProduct: 'a2' },
        { kind: 'ref', geneProduct: 'a3' },
      ],
    };
    expect(formatGeneAssociation(flatAnd, display)).toBe('geneA and geneB and geneC');

    const flatOr: GeneAssociationNode = {
      kind: 'or',
      children: [
        { kind: 'ref', geneProduct: 'a1' },
        { kind: 'ref', geneProduct: 'a2' },
      ],
    };
    expect(formatGeneAssociation(flatOr, display)).toBe('geneA or geneB');

    // an `or` under an `and` is parenthesised (the and binds tighter in the printed form)
    const orUnderAnd: GeneAssociationNode = {
      kind: 'and',
      children: [
        { kind: 'ref', geneProduct: 'a1' },
        {
          kind: 'or',
          children: [
            { kind: 'ref', geneProduct: 'a2' },
            { kind: 'ref', geneProduct: 'a3' },
          ],
        },
      ],
    };
    expect(formatGeneAssociation(orUnderAnd, display)).toBe('geneA and (geneB or geneC)');

    // nested or-under-or stays flat
    const nestedOr: GeneAssociationNode = {
      kind: 'or',
      children: [
        { kind: 'ref', geneProduct: 'a1' },
        {
          kind: 'or',
          children: [
            { kind: 'ref', geneProduct: 'a2' },
            { kind: 'ref', geneProduct: 'a3' },
          ],
        },
      ],
    };
    expect(formatGeneAssociation(nestedOr, display)).toBe('geneA or geneB or geneC');
  });

  it('falls back to the id when the label resolver has no entry', () => {
    const node: GeneAssociationNode = { kind: 'ref', geneProduct: 'unknown-gene' };
    expect(formatGeneAssociation(node, display)).toBe('unknown-gene');
  });
});

describe('parseGeneAssociation (the parser, on crafted elements)', () => {
  it('parses a single ref, reading the package-qualified attribute by local name', () => {
    expect(parseGeneAssociation(ref('g1'))).toEqual({ kind: 'ref', geneProduct: 'g1' });
  });

  it('parses nested and/or combinations', () => {
    const parsed = parseGeneAssociation(
      element('geneProductAssociation', [
        element('or', [ref('g1'), element('and', [ref('g2'), ref('g3')])]),
      ]),
    );
    expect(parsed).toEqual({
      kind: 'or',
      children: [
        { kind: 'ref', geneProduct: 'g1' },
        {
          kind: 'and',
          children: [
            { kind: 'ref', geneProduct: 'g2' },
            { kind: 'ref', geneProduct: 'g3' },
          ],
        },
      ],
    });
  });

  it('refuses degenerate and malformed forms with null (the raw fallback)', () => {
    // An empty and/or: the grammar requires at least one child.
    expect(parseGeneAssociation(element('and', []))).toBeNull();
    expect(parseGeneAssociation(element('or', []))).toBeNull();
    // An unknown child element anywhere makes the whole association unreadable.
    expect(parseGeneAssociation(element('and', [element('mysteryElement')]))).toBeNull();
    // A ref without its geneProduct attribute.
    expect(parseGeneAssociation(element('geneProductRef'))).toBeNull();
    // A null/undefined element (the reaction carries no association).
    expect(parseGeneAssociation(null)).toBeNull();
    expect(parseGeneAssociation(undefined)).toBeNull();
    // A container with two expressions (the grammar allows exactly one).
    expect(
      parseGeneAssociation(element('geneProductAssociation', [ref('g1'), ref('g2')])),
    ).toBeNull();
    // An empty container.
    expect(parseGeneAssociation(element('geneProductAssociation', []))).toBeNull();
    // A container around a well-formed expression parses to it.
    expect(parseGeneAssociation(element('geneProductAssociation', [ref('g1')]))).toEqual({
      kind: 'ref',
      geneProduct: 'g1',
    });
  });

  it('parses and prints the round trip', () => {
    const parsed = parseGeneAssociation(
      element('or', [ref('b3916'), element('and', [ref('b1723'), ref('b0001')])]),
    );
    expect(parsed).not.toBeNull();
    expect(formatGeneAssociation(parsed as GeneAssociationNode, display)).toBe(
      'b3916 or (b1723 and b0001)',
    );
  });
});

/* -------------------------------------------------------------------------------------------- */
/* The library fixture's actual associations, through the worker's own walk                      */
/* -------------------------------------------------------------------------------------------- */

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = resolve(here, '..');
const FIXTURE = resolve(webRoot, 'e2e/fixtures/fbc_example_library.xml');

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

describe('the library fixture gene-product associations (test-fbc/example_fbc.xml)', () => {
  beforeAll(ensureModule);

  it('renders every association as the readable expression the fixture states', async () => {
    const text = readFileSync(FIXTURE, 'utf8');
    const session = new DocumentSession();
    await session.open(text);
    const result = session.fbc();
    const printed = new Map<string, string>();
    for (const reaction of result.reactions) {
      if (reaction.association !== null) {
        printed.set(reaction.id ?? '', formatGeneAssociation(reaction.association, display));
      }
    }
    // The fixture's four associations (its gene labels: g1=b3670, g2=b3671, g3=b0077, g4=b0078):
    // GK: a single ref; ATPPROD: a root-level and(g1, g4) — flat, no parentheses (the rule
    // parenthesises a child whose kind DIFFERS from its parent's; a root has no parent);
    // EX_glc: or(g2, g3); EX_g6p: or(and(g1,g4), and(g1,g3)) — the two ands parenthesised.
    expect(printed.get('GK')).toBe('b3670');
    expect(printed.get('ATPPROD')).toBe('b3670 and b0078');
    expect(printed.get('EX_glc')).toBe('b3671 or b0077');
    expect(printed.get('EX_g6p')).toBe('(b3670 and b0078) or (b3670 and b0077)');
    // Every reaction that carries an association parsed (none falls back on this fixture).
    const withAssociation = result.reactions.filter((r) => r.associationXml !== null);
    expect(withAssociation.length).toBe(4);
    for (const reaction of withAssociation) {
      expect(reaction.association).not.toBeNull();
    }
  });
});
