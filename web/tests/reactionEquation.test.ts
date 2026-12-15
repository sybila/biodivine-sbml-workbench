/**
 * The equation formatter's acceptance tests (task C1B; workbench spec section 8 F-TABLES):
 * "the equation formatter covers stoichiometry 1, non-integer values, a missing stoichiometry,
 * and reversible and irreversible reactions (unit tests)".
 */

import { describe, it, expect } from 'vitest';
import {
  formatReactionEquation,
  formatSide,
  formatStoichiometry,
  formatTerm,
  type ReactionEquation,
} from '../src/lib/reactionEquation';

function equation(overrides: Partial<ReactionEquation> = {}): ReactionEquation {
  return {
    reactants: [{ species: 'A', stoichiometry: 1 }],
    products: [{ species: 'C', stoichiometry: 1 }],
    modifiers: [],
    reversible: true,
    ...overrides,
  };
}

describe('formatStoichiometry (the four spec cases start here)', () => {
  it('omits the coefficient for stoichiometry 1', () => {
    expect(formatStoichiometry(1)).toBe('');
  });

  it('shows integer stoichiometries other than 1 without decimals', () => {
    expect(formatStoichiometry(2)).toBe('2');
    expect(formatStoichiometry(12)).toBe('12');
    // A document spelling "2.0" parses to 2 — the equation shows the plain integer.
    expect(formatStoichiometry(Number.parseFloat('2.0'))).toBe('2');
  });

  it('shows non-integer stoichiometries with their decimals', () => {
    expect(formatStoichiometry(1.5)).toBe('1.5');
    expect(formatStoichiometry(0.5)).toBe('0.5');
    expect(formatStoichiometry(2.25)).toBe('2.25');
  });

  it('omits the coefficient for a missing stoichiometry (SBML default 1)', () => {
    expect(formatStoichiometry(null)).toBe('');
  });
});

describe('formatTerm', () => {
  it('prefixes the coefficient when there is one', () => {
    expect(formatTerm({ species: 'A', stoichiometry: 2 })).toBe('2 A');
    expect(formatTerm({ species: 'B', stoichiometry: 1.5 })).toBe('1.5 B');
  });

  it('shows the bare species for stoichiometry 1 and for a missing one', () => {
    expect(formatTerm({ species: 'A', stoichiometry: 1 })).toBe('A');
    expect(formatTerm({ species: 'A', stoichiometry: null })).toBe('A');
  });

  it('is honest about a reference with no species', () => {
    expect(formatTerm({ species: null, stoichiometry: null })).toBe('?');
    expect(formatTerm({ species: null, stoichiometry: 2 })).toBe('2 ?');
  });
});

describe('formatSide', () => {
  it('joins terms with " + "', () => {
    expect(
      formatSide([
        { species: 'A', stoichiometry: 2 },
        { species: 'B', stoichiometry: 1 },
      ]),
    ).toBe('2 A + B');
  });

  it('says (none) for an empty side', () => {
    expect(formatSide([])).toBe('(none)');
  });
});

describe('formatReactionEquation (the spec example and the four cases)', () => {
  it('renders the spec example 2 A + B ⇌ C', () => {
    expect(
      formatReactionEquation(
        equation({
          reactants: [
            { species: 'A', stoichiometry: 2 },
            { species: 'B', stoichiometry: 1 },
          ],
        }),
      ),
    ).toBe('2 A + B ⇌ C');
  });

  it('uses ⇌ for a reversible reaction and → for an irreversible one', () => {
    expect(formatReactionEquation(equation({ reversible: true }))).toBe('A ⇌ C');
    expect(formatReactionEquation(equation({ reversible: false }))).toBe('A → C');
  });

  it('shows modifiers as [E] after the arrow, in document order', () => {
    expect(
      formatReactionEquation(
        equation({
          reactants: [{ species: 'A', stoichiometry: null }],
          products: [{ species: 'C', stoichiometry: 1.5 }],
          modifiers: [
            { species: 'E', stoichiometry: null },
            { species: 'F', stoichiometry: 1 },
          ],
          reversible: false,
        }),
      ),
    ).toBe('A → 1.5 C [E] [F]');
  });

  it('covers the missing-stoichiometry default in a full equation', () => {
    expect(
      formatReactionEquation(
        equation({
          reactants: [{ species: 'glucose', stoichiometry: null }],
          products: [{ species: 'pyruvate', stoichiometry: null }],
        }),
      ),
    ).toBe('glucose ⇌ pyruvate');
  });

  it('is honest about broken sides', () => {
    expect(formatReactionEquation(equation({ reactants: [], products: [] }))).toBe(
      '(none) ⇌ (none)',
    );
  });
});
