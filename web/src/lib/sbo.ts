/**
 * The bundled SBO label table (workbench spec, section 8 F-INSPECT: "SBO term: show the id and,
 * if bundled, a label. A small static SBO label table is acceptable; no network calls.").
 *
 * Provenance: the labels below were fetched at build time (2026-12-14) from the EBI Ontology
 * Lookup Service (`https://www.ebi.ac.uk/ols4/api/search?ontology=sbo`) for the SBO terms the
 * bundled models and the library's fixtures actually use, and are bundled as a static table —
 * the app makes NO network calls (spec section 10.3). An unknown term shows its id and says
 * there is no bundled label; that is honest, and extending the table is a one-line change.
 *
 * Note: the term labels are the OLS labels, not interpretations — `SBO:0000291` is "empty set"
 * (the sink/source species of models like the cholesterol one), not what a casual reader might
 * guess from its position in a reaction.
 */

/** The bundled labels: SBO id → label. */
export const SBO_LABELS: Readonly<Record<string, string>> = Object.freeze({
  'SBO:0000000': 'systems biology representation',
  'SBO:0000001': 'rate law',
  'SBO:0000027': 'Michaelis constant',
  'SBO:0000176': 'biochemical reaction',
  'SBO:0000186': 'maximal velocity',
  'SBO:0000247': 'simple chemical',
  'SBO:0000248': 'chemical macromolecule',
  'SBO:0000252': 'polypeptide chain',
  'SBO:0000290': 'physical compartment',
  'SBO:0000291': 'empty set',
  'SBO:0000293': 'non-spatial continuous framework',
  'SBO:0000599': 'port',
  'SBO:0000612': 'rate of reaction',
  'SBO:0000627': 'exchange reaction',
});

/** The label of an SBO term, or `null` when the term is not bundled (the UI says so). */
export function sboLabel(term: string): string | null {
  return SBO_LABELS[term] ?? null;
}
