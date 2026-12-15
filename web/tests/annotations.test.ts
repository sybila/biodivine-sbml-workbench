/**
 * The annotation and SBO helpers of the inspector (task C1B; workbench spec section 8
 * F-INSPECT): qualifier → URI lists with readable namespace names, identifiers.org links, and
 * the bundled SBO label table (no network calls — the labels are static, `lib/sbo.ts`).
 */

import { describe, it, expect } from 'vitest';
import {
  identifiersOrgLink,
  qualifierLabel,
  renderStatement,
  shortUriLabel,
} from '../src/lib/annotations';
import { sboLabel, SBO_LABELS } from '../src/lib/sbo';

describe('qualifierLabel (readable names for the common namespaces)', () => {
  it('names the BioModels qualifier namespaces', () => {
    expect(qualifierLabel('http://biomodels.net/biology-terms#', 'isDescribedBy')).toBe(
      'is described by (bqbiol)',
    );
    expect(qualifierLabel('http://biomodels.net/model-qualifiers#', 'isAbout')).toBe(
      'is about (bqmodel)',
    );
  });

  it('falls back to the qualifier name for unknown qualifiers and namespaces', () => {
    expect(qualifierLabel('http://example.com/custom#', 'isSomethingOdd')).toBe(
      'isSomethingOdd (custom)',
    );
  });
});

describe('identifiersOrgLink (the link table; no network calls in the app)', () => {
  it('maps the CHEBI and GO OLS patterns', () => {
    expect(identifiersOrgLink('http://purl.obolibrary.org/obo/CHEBI_17234')).toBe(
      'https://identifiers.org/chebi/17234',
    );
    expect(identifiersOrgLink('http://purl.obolibrary.org/obo/GO_0006096')).toBe(
      'https://identifiers.org/go/0006096',
    );
  });

  it('maps KEGG, PubChem, UniProt and SBO patterns', () => {
    expect(identifiersOrgLink('http://www.kegg.jp/entry/c00031')).toBe(
      'https://identifiers.org/kegg.compound/c00031',
    );
    expect(identifiersOrgLink('http://pubchem.ncbi.nlm.nih.gov/compound/5793')).toBe(
      'https://identifiers.org/pubchem.compound/5793',
    );
    expect(identifiersOrgLink('http://www.uniprot.org/uniprot/P00720')).toBe(
      'https://identifiers.org/uniprot/P00720',
    );
    expect(identifiersOrgLink('http://biomodels.net/SBO/SBO_0000291')).toBe(
      'https://identifiers.org/sbo/SBO_0000291',
    );
  });

  it('passes identifiers.org URIs through (upgraded to https)', () => {
    expect(identifiersOrgLink('http://identifiers.org/chebi/17234')).toBe(
      'https://identifiers.org/chebi/17234',
    );
  });

  it('returns null for unknown URIs (the caller links the URI itself)', () => {
    expect(identifiersOrgLink('http://www.ebi.ac.uk/something/else')).toBeNull();
  });
});

describe("renderStatement (the inspector's qualifier → URI rows)", () => {
  it('renders a bqbiol statement with its identifiers.org link', () => {
    const rendered = renderStatement({
      qualifier: 'isDescribedBy',
      namespaceUri: 'http://biomodels.net/biology-terms#',
      resource: 'http://purl.obolibrary.org/obo/CHEBI_17234',
      about: '#s1',
    });
    expect(rendered.qualifierLabel).toBe('is described by (bqbiol)');
    expect(rendered.href).toBe('https://identifiers.org/chebi/17234');
    expect(rendered.label).toBe('CHEBI_17234');
    expect(rendered.about).toBe('#s1');
  });

  it('links unknown resources at the URI itself', () => {
    const rendered = renderStatement({
      qualifier: 'isAbout',
      namespaceUri: 'http://biomodels.net/model-qualifiers#',
      resource: 'http://www.ebi.ac.uk/webo/123',
      about: null,
    });
    expect(rendered.href).toBe('http://www.ebi.ac.uk/webo/123');
    expect(rendered.about).toBeNull();
  });
});

describe('shortUriLabel', () => {
  it('shows the last meaningful segment', () => {
    expect(shortUriLabel('http://purl.obolibrary.org/obo/CHEBI_17234')).toBe('CHEBI_17234');
    expect(shortUriLabel('https://identifiers.org/chebi/17234')).toBe('17234');
  });
});

describe('the bundled SBO label table (no network calls)', () => {
  it('labels the terms the bundled models use', () => {
    expect(sboLabel('SBO:0000291')).toBe('empty set');
    expect(sboLabel('SBO:0000247')).toBe('simple chemical');
    expect(sboLabel('SBO:0000001')).toBe('rate law');
  });

  it('answers null for an unknown term (the UI says "no bundled label")', () => {
    expect(sboLabel('SBO:0009999')).toBeNull();
  });

  it('the table is small and static (the spec allows a small bundled table)', () => {
    expect(Object.keys(SBO_LABELS).length).toBeLessThanOrEqual(40);
    for (const [term, label] of Object.entries(SBO_LABELS)) {
      expect(term).toMatch(/^SBO:\d{7}$/);
      expect(label.length).toBeGreaterThan(0);
    }
  });
});
