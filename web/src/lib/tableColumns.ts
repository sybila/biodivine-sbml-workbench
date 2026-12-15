/**
 * The component table's column model (workbench spec, section 8 F-TABLES; task C1B).
 *
 * "Columns come from the manifest, with a sensible default set per class and the rest available
 * through a column picker." This module builds that model: the available columns of a component
 * group are the manifest attributes of the group's item class (deduplicated, each with the
 * package that contributes it — spec section 5.5 keeps the origin, and the UI shows package
 * attributes only when the document declares that package), plus the special columns
 * (`equation`/`rateLaw` of reactions, `mathXml` of the MathML-carrying types). The default set
 * per class is a hand-picked table; the fallback is `id`, `name` and the first core attributes,
 * so an unknown package class still gets a usable table (the generic view of spec section 8
 * F-PKG).
 *
 * The math columns (task GHGAPS, closing gaps GAP-1/GAP-2): the reaction table's `rate law`
 * column shows the kinetic law as INFIX text (the A3 bridge, computed worker-side inside the
 * one-request-per-page batch), the `math (stored)` column keeps the raw MathML reachable through
 * the column picker, and the MathML-carrying kinds get a `formula` column rendering
 * `x = f(...)` / `d(x)/dt = f(...)` (`lib/ruleFormula.ts`).
 */

import { unifiedAttributes, type ManifestClass } from './manifest';
import { FORMULA_BEARING_KINDS } from './ruleFormula';

/** What a column reads from: the row's identity fields, the row's typed attribute values (the
 *  worker's `values` record), or the row's special fields / the `mathXml` column. */
export type ColumnOrigin = 'identity' | 'attribute' | 'special';

export interface TableColumn {
  /** The column key: `id`/`name`/`metaid` (identity), a manifest attribute name, or a special
   *  name (`equation`, `rateLaw`, `mathXml`). It is also the key the worker's row `values`
   *  record uses for attribute columns. */
  key: string;
  label: string;
  origin: ColumnOrigin;
  /** The package that contributes an attribute column (`core` for the core attributes). */
  packageName?: string;
  /** `true` when the column's value comes from the worker's typed read and can be malformed. */
  typed: boolean;
}

/** The special columns the tables add to the manifest attributes. */
export const EQUATION_COLUMN = 'equation';
export const RATE_LAW_COLUMN = 'rateLaw';
export const MATH_XML_COLUMN = 'mathXml';
/** The `x = f(...)` / `d(x)/dt = f(...)` column of the MathML-carrying kinds (gap GAP-2, task
 *  GHGAPS; spec section 8 F-TABLES). The value is computed WORKER-SIDE: the row's `values` record
 *  carries it like any requested column, the infix text coming from the A3 bridge
 *  (`MathNode.toInfix`) inside the same one-request-per-page batch (spec section 4.4). The
 *  formatter is `lib/ruleFormula.ts`; the kinds without a left-hand side (algebraic rules,
 *  constraints) answer the honest empty state, and the stored source stays reachable through
 *  the `mathXml` column. */
export const MATH_FORMULA_COLUMN = 'mathFormula';

/** The item kinds whose objects carry MathML the table shows as the `mathXml` column (the stored
 *  source) and as the `mathFormula` column (the `x = f(...)` form where the kind has a
 *  left-hand side). The set is DERIVED from `lib/ruleFormula.ts`'s coverage list, so the two can
 *  never diverge. The typeset rendering of a formula lives in the inspector's maths section
 *  (task C3, spec section 8 F-MATH). */
export const MATH_COLUMN_KINDS: ReadonlySet<string> = new Set(FORMULA_BEARING_KINDS);

/** The sensible default set per class (spec section 8 F-TABLES). Keys must name columns the
 *  manifest (or the special set) actually offers; `defaultVisibleColumns` filters whatever is
 *  not available, so a stale entry degrades instead of breaking. */
const DEFAULT_TABLE_COLUMNS: Readonly<Record<string, readonly string[]>> = {
  compartment: ['id', 'name', 'size', 'constant'],
  species: [
    'id',
    'name',
    'compartment',
    'initialAmount',
    'initialConcentration',
    'constant',
    'boundaryCondition',
  ],
  parameter: ['id', 'name', 'value', 'constant'],
  reaction: ['id', 'name', 'reversible', EQUATION_COLUMN, RATE_LAW_COLUMN],
  assignmentRule: ['variable', MATH_FORMULA_COLUMN, 'name'],
  rateRule: ['variable', MATH_FORMULA_COLUMN, 'name'],
  // No left-hand side: the formula cell would be honestly empty, so the stored source is the
  // default here (the `mathFormula` column stays available through the column picker).
  algebraicRule: [MATH_XML_COLUMN, 'name'],
  event: ['id', 'name', 'useValuesFromTriggerTime'],
  functionDefinition: ['id', 'name'],
  unitDefinition: ['id', 'name'],
  initialAssignment: ['symbol', MATH_FORMULA_COLUMN, 'name'],
  constraint: ['name', MATH_XML_COLUMN],
  qualitativeSpecies: ['id', 'compartment', 'initialLevel', 'maxLevel', 'constant'],
  qualitativeTransition: ['id', 'name', 'compartment'],
  modelIdentity: ['id', 'name'],
};

function labelOf(key: string): string {
  // `initialAmount` → `initial amount`; acronyms stay readable enough for a first pass.
  return key
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, (first) => first.toUpperCase())
    .trim();
}

/** The available columns of one component group: identity columns first, then the special
 *  columns the kind offers, then the manifest attributes (core first, then packages). */
export function availableColumns(
  itemKind: string,
  classes: readonly ManifestClass[],
): TableColumn[] {
  const columns: TableColumn[] = [
    { key: 'id', label: 'id', origin: 'identity', typed: false },
    { key: 'name', label: 'name', origin: 'identity', typed: false },
    { key: 'metaid', label: 'metaid', origin: 'identity', typed: false },
  ];
  if (itemKind === 'reaction') {
    columns.push(
      { key: EQUATION_COLUMN, label: 'equation', origin: 'special', typed: false },
      { key: RATE_LAW_COLUMN, label: 'rate law', origin: 'special', typed: false },
      // The stored MathML source of the kinetic law (gap GAP-1): the rate-law column shows the
      // infix text by default, and this column keeps the raw source reachable through the column
      // picker — no information is lost by the infix default.
      { key: MATH_XML_COLUMN, label: 'math (stored)', origin: 'special', typed: false },
    );
  }
  if (MATH_COLUMN_KINDS.has(itemKind)) {
    columns.push(
      { key: MATH_FORMULA_COLUMN, label: 'formula', origin: 'special', typed: false },
      { key: MATH_XML_COLUMN, label: 'math', origin: 'special', typed: false },
    );
  }
  const unified = unifiedAttributes(classes);
  for (const attribute of unified) {
    columns.push({
      key: attribute.name,
      label: labelOf(attribute.name),
      origin: 'attribute',
      packageName: attribute.packageName,
      typed: true,
    });
  }
  // A class may declare `id`/`name`/`metaid` as manifest attributes; the identity columns above
  // already cover them, so drop the duplicates.
  return columns.filter((column, index) => {
    if (index < 3) {
      return true;
    }
    return !['id', 'name', 'metaid'].includes(column.key);
  });
}

/** The per-class default columns a DECLARED package adds (task C8, spec section 8 F-PKG fbc:
 *  "species charge and chemical-formula columns in the species table when fbc is declared").
 *  The manifest already offers the columns (its per-member package provenance); this is only the
 *  default-set extension, gated on the declaration scan. */
const PACKAGE_DEFAULT_COLUMNS: ReadonlyArray<{
  packageName: string;
  itemKind: string;
  columns: readonly string[];
}> = [{ packageName: 'fbc', itemKind: 'species', columns: ['charge', 'chemicalFormula'] }];

/** The default visible column keys of one item kind: the hand-picked set, filtered to what the
 *  group actually offers; an unknown kind falls back to `id`, `name` and the first core
 *  attributes (the generic view of spec section 8 F-PKG). When the document declares a package
 *  that extends the class's defaults (`PACKAGE_DEFAULT_COLUMNS`), those columns join the set. */
export function defaultVisibleColumns(
  itemKind: string,
  columns: readonly TableColumn[],
  declaredPackages?: ReadonlySet<string>,
): string[] {
  const available = new Set(columns.map((column) => column.key));
  const picked = DEFAULT_TABLE_COLUMNS[itemKind];
  let visible: string[] | null = null;
  if (picked !== undefined) {
    const filtered = picked.filter((key) => available.has(key));
    if (filtered.length > 0) {
      visible = filtered;
    }
  }
  if (declaredPackages !== undefined) {
    for (const extension of PACKAGE_DEFAULT_COLUMNS) {
      if (extension.itemKind !== itemKind || !declaredPackages.has(extension.packageName)) {
        continue;
      }
      const additions = extension.columns.filter((key) => available.has(key));
      if (additions.length === 0) {
        continue;
      }
      visible = visible ?? [];
      for (const key of additions) {
        if (!visible.includes(key)) {
          visible.push(key);
        }
      }
    }
  }
  if (visible !== null) {
    return visible;
  }
  const fallback = ['id', 'name'];
  for (const column of columns) {
    if (fallback.length >= 6) {
      break;
    }
    if (
      column.origin === 'attribute' &&
      column.packageName === 'core' &&
      !fallback.includes(column.key)
    ) {
      fallback.push(column.key);
    }
  }
  return fallback;
}

/** `true` when the attribute column may show by default: core attributes always, package
 *  attributes only when the document declares that package (spec section 8 F-INSPECT/F-TABLES;
 *  the declaration source is the outline's namespace scan — API-FINDINGS C1-2, `mathml` is not a
 *  package and `core` is never gated: `lib/packages.ts`). */
export function columnVisibleByDefault(
  column: TableColumn,
  declaredPackages: ReadonlySet<string>,
): boolean {
  if (column.origin !== 'attribute') {
    return true; // identity and special columns are not package-gated
  }
  if (column.packageName === undefined || column.packageName === 'core') {
    return true;
  }
  return declaredPackages.has(column.packageName);
}
