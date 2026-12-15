/**
 * Identifier and value syntax helpers for the editing UI (task C4 part 1; workbench spec section
 * 8 F-EDIT: "text inputs for SId/SIdRef with syntax validation on input").
 *
 * The patterns mirror the library's validation layer (`src/core/validation`: SId = a letter or
 * `_`, then letters, digits and `_`; metaid = an XML ID, whose character rule is the NCName rule;
 * sboTerm = `SBO:` plus seven digits). The worker's edit helpers validate the SAME patterns
 * authoritatively (`wasm/src/edit.rs`); this module is the input-time feedback — decision D23:
 * validation runs on input, an invalid value simply does not commit.
 */

/** The SId pattern (the library's `matches_sid_pattern`). */
const SID_PATTERN = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

/** `true` when `value` is a valid SBML identifier (SId, SIdRef, and — same character rule — a
 *  metaid / XML ID). */
export function isValidSId(value: string): boolean {
  return SID_PATTERN.test(value);
}

/** `true` when `value` is a valid `sboTerm` (`SBO:` plus exactly seven digits). */
export function isValidSboTerm(value: string): boolean {
  return /^SBO:\d{7}$/.test(value);
}

/** A number in the syntax SBML accepts for `double`/`integer` attributes: an optional sign,
 *  digits with an optional fraction, and an optional e-notation exponent (spec section 8 F-EDIT:
 *  "numeric inputs that accept scientific notation for doubles"). */
const NUMBER_PATTERN = /^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/;

export function isValidSbmlNumber(value: string): boolean {
  return NUMBER_PATTERN.test(value);
}

/** The identifier prefix the "add" dialogs suggest (`s1`, `s2`, ...): the first letter of the
 *  item kind for the core component kinds the dialogs offer, and `<kind>_` otherwise. */
const ID_PREFIXES: Record<string, string> = {
  species: 's',
  reaction: 'r',
  compartment: 'c',
  parameter: 'p',
  rule: 'rule',
  event: 'event',
  functionDefinition: 'f',
  unitDefinition: 'u',
  initialAssignment: 'ia',
  constraint: 'constraint',
};

export function idPrefixFor(itemKind: string): string {
  return ID_PREFIXES[itemKind] ?? `${itemKind}_`;
}

/** The first free suggested id: `<prefix><n>` for the smallest `n >= 1` that none of `taken`
 *  holds (the dialog's "sensible default suggestions", spec section 8 F-EDIT). */
export function suggestId(prefix: string, taken: ReadonlySet<string>): string {
  for (let n = 1; ; n += 1) {
    const candidate = `${prefix}${n}`;
    if (!taken.has(candidate)) {
      return candidate;
    }
  }
}
