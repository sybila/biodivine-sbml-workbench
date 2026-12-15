/**
 * The reaction equation formatter (workbench spec, section 8 F-TABLES; task C1B).
 *
 * "Reactions show an **equation column** such as `2 A + B ⇌ C` (`→` when irreversible), with
 * modifiers shown as `[E]` after the arrow". This module is the pure formatter the reaction table
 * uses: it takes the species-reference data the worker's `read.list` ships with every reaction row
 * (one request per page, spec section 4.4) and renders the equation string. No DOM, no worker, no
 * library — the unit tests `tests/reactionEquation.test.ts` pin the four cases the spec's
 * acceptance criterion names: stoichiometry 1, non-integer stoichiometry, a missing
 * stoichiometry, and reversible vs irreversible reactions.
 */

/** One `speciesReference`: the species it points at (its `id`; `null` for a broken or absent
 *  reference) and its `stoichiometry` (`null` when the attribute is absent — SBML's default is 1 —
 *  or unreadable). */
export interface SpeciesRefData {
  species: string | null;
  stoichiometry: number | null;
}

/** The equation data of one reaction, as the worker's reaction rows carry it. `reversible` is the
 *  reaction's `reversible` attribute with SBML's default applied (the attribute is absent → the
 *  reaction is reversible). */
export interface ReactionEquation {
  reactants: SpeciesRefData[];
  products: SpeciesRefData[];
  modifiers: SpeciesRefData[];
  reversible: boolean;
}

/** The stoichiometry prefix of a reference: `''` for 1 and for a missing stoichiometry (SBML's
 *  default is 1, so the equation shows the bare species), otherwise the number with trailing zeros
 *  trimmed (`2`, `1.5`, `0.5`). */
export function formatStoichiometry(value: number | null): string {
  if (value === null || value === 1) {
    return '';
  }
  return String(value);
}

/** One reference as an equation term: `2 A`, `A`, `1.5 C`. A reference with no species (a broken
 *  document) shows `?` — the app is honest about what the document says, it does not invent an
 *  identifier. */
export function formatTerm(ref: SpeciesRefData): string {
  const prefix = formatStoichiometry(ref.stoichiometry);
  const species = ref.species ?? '?';
  return prefix === '' ? species : `${prefix} ${species}`;
}

/** One side of the equation (` + `-joined); `(none)` for an empty side (a broken document — the
 *  app does not pretend the side has content). */
export function formatSide(refs: SpeciesRefData[]): string {
  if (refs.length === 0) {
    return '(none)';
  }
  return refs.map(formatTerm).join(' + ');
}

/** The full equation: `2 A + B ⇌ C`, `A → B`, with the modifiers after the arrow as `[E] [F]`
 *  (spec section 8 F-TABLES). */
export function formatReactionEquation(equation: ReactionEquation): string {
  const arrow = equation.reversible ? '⇌' : '→';
  const left = formatSide(equation.reactants);
  const right = formatSide(equation.products);
  const modifiers = equation.modifiers.map((ref) => `[${ref.species ?? '?'}]`).join(' ');
  const base = `${left} ${arrow} ${right}`;
  return modifiers === '' ? base : `${base} ${modifiers}`;
}
