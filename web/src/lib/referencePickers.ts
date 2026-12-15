/**
 * The reference pickers of the SIdRef attributes (task C6; workbench spec section 8 F-EDIT:
 * "reference pickers for `SIdRef` attributes, which list the existing objects of the target
 * classes from `refTargets` and allow free text with a warning when the value matches no
 * target").
 *
 * Everything here is DERIVED FROM THE MANIFEST — nothing about which attribute references which
 * class is hardcoded. The task A4 manifest schema is the single source (workbench spec section
 * 5.5, task A4):
 *
 *  - `type === "SIdRef"` marks the reference attributes that take a picker (a `UnitSId` row IS
 *    `SIdRef`-typed; `refKind` keeps the identifier space);
 *  - `refTargets` present marks the CONCRETE targets: manifest class names (with
 *    `refTargetPackage`, `""` = core). The candidates are the existing objects of those classes;
 *  - `refTargets` ABSENT marks the WILDCARD (any object / any metaid): free text with a warning,
 *    never a candidate list — the workbench cannot enumerate "any object" honestly as a target
 *    list, and validation (not the picker) is what reports an unknown identifier;
 *  - `refKind` absent marks a plain value: no picker at all (a `String`-typed row such as
 *    `Cn.units` keeps its type — the type describes the accessor, `refKind` only marks).
 *
 * The candidate lists themselves come from `read.list` per target: the manifest's `lists` members
 * map an item CLASS to the `listOf*` container whose items are of that class (`itemClass`), and
 * the worker's object index answers the container's rows. A target class with no such container
 * (the layout `GeneralGlyph`, the comp `ModelDefinition`/`ExternalModelDefinition`/`model`
 * targets) is recorded as UNMAPPED and the field degrades to free text with a note naming the
 * target — honest about what it cannot enumerate.
 *
 * The `UnitSId` space adds the predefined units of the Level 3 specification to the unit
 * definitions found in the document. That list is spec knowledge (the L3 spec defines them; the
 * manifest cannot state it), kept here as the one documented constant of the module.
 */

import type { ManifestClass, UnifiedAttribute } from './manifest';

/** The predefined unit names of the SBML Level 3 specification (the units every document may use
 *  without declaring a `<unitDefinition>`). Spec knowledge, not manifest data: the L3 spec's
 *  "Predefined units" table. `l` and `ml` are the litre spellings; `time`, `volume`, `area`,
 *  `item` are the abstract ones. */
export const PREDEFINED_UNITS: readonly string[] = [
  'time',
  'volume',
  'area',
  'litre',
  'item',
  'l',
  'ml',
];

/** What the picker of one attribute offers, derived from the manifest alone. */
export interface PickerPlan {
  /** `picker`: a candidate dropdown (concrete targets). `freeText`: a plain input — the wildcard
   *  (`refTargets` absent) or a non-SIdRef type. */
  mode: 'picker' | 'freeText';
  /** The identifier space of the reference (`refKind`), or `null` for a plain value. */
  refKind: 'SId' | 'UnitSId' | 'MetaId' | null;
  /** The target classes of the manifest's `refTargets`, or `null` for the wildcard. The unit
   *  test walks every SIdRef attribute of the manifest and asserts THIS equals its `refTargets`. */
  targetClasses: string[] | null;
  /** The package of the targets (`refTargetPackage`; `""` = core), or `null`. */
  targetPackage: string | null;
  /** `true` when the identifier space is units: the candidates are the document's unit
   *  definitions PLUS the predefined units above. */
  unitSpace: boolean;
  /** The `read.list` group (`js`) names whose rows are the candidates — the manifest's
   *  `lists.itemClass` mapping of the target classes. Empty for the wildcard and for targets with
   *  no container (those land in `unmappedTargets`). */
  listKinds: string[];
  /** The target classes the manifest gives no `listOf*` container for (the layout
   *  `GeneralGlyph`, the comp definition targets): the field degrades to free text with a note
   *  naming them. Derived, never hardcoded. */
  unmappedTargets: string[];
}

/** An index built once from the manifest: every `listOf*` container's item class to the
 *  container's `js` name(s) — the candidate source of the pickers (`read.list` takes the `js`
 *  name; the tables and the pickers share the derivation). */
export function buildItemClassIndex(manifest: readonly ManifestClass[]): Map<string, string[]> {
  const index = new Map<string, string[]>();
  for (const clazz of manifest) {
    for (const list of clazz.lists ?? []) {
      const bucket = index.get(list.itemClass);
      if (bucket === undefined) {
        index.set(list.itemClass, [list.js]);
      } else if (!bucket.includes(list.js)) {
        bucket.push(list.js);
      }
    }
  }
  return index;
}

/** Derives the picker plan of ONE attribute from the manifest schema alone (task C6). The unit
 *  test (`tests/referencePickers.test.ts`) walks EVERY class and EVERY SIdRef attribute of the
 *  real manifest through this function and asserts the plan equals what the manifest states —
 *  the picker surface is derived, never a hand-written list. */
export function pickerPlanFor(
  attribute: Pick<UnifiedAttribute, 'type' | 'refKind' | 'refTargets' | 'refTargetPackage'>,
  itemClasses: ReadonlyMap<string, string[]>,
): PickerPlan {
  const empty: PickerPlan = {
    mode: 'freeText',
    refKind: null,
    targetClasses: null,
    targetPackage: null,
    unitSpace: false,
    listKinds: [],
    unmappedTargets: [],
  };
  // Only an SIdRef-typed attribute takes a picker (the A4 schema: a UnitSId row IS SIdRef-typed;
  // a String-typed reference row keeps its type and gets no picker).
  if (attribute.type !== 'SIdRef') {
    return empty;
  }
  const refKind = attribute.refKind ?? null;
  const unitSpace = refKind === 'UnitSId';
  // The wildcard: `refTargets` absent. Free text with a warning — never a candidate list.
  if (attribute.refTargets === undefined) {
    return { ...empty, refKind, unitSpace };
  }
  const targetClasses = [...attribute.refTargets];
  const listKinds: string[] = [];
  const unmappedTargets: string[] = [];
  for (const target of targetClasses) {
    const kinds = itemClasses.get(target);
    if (kinds === undefined || kinds.length === 0) {
      unmappedTargets.push(target);
      continue;
    }
    for (const kind of kinds) {
      if (!listKinds.includes(kind)) {
        listKinds.push(kind);
      }
    }
  }
  return {
    mode: listKinds.length > 0 ? 'picker' : 'freeText',
    refKind,
    targetClasses,
    targetPackage: attribute.refTargetPackage ?? '',
    unitSpace,
    listKinds,
    unmappedTargets,
  };
}

/** The warning text of a value that matches no candidate (the F-EDIT "free text with a warning
 *  when the value matches no target"), or `null` when the value is fine. `null` candidate set =
 *  the candidates have not loaded (or the field is a free-text one): no warning — the picker must
 *  never warn about a value it cannot check. Pure; the unit test pins it. */
export function candidateWarning(
  value: string,
  candidates: ReadonlySet<string> | null,
  targetLabel: string,
): string | null {
  if (candidates === null || value.length === 0) {
    return null;
  }
  if (candidates.has(value)) {
    return null;
  }
  return `"${value}" matches no existing ${targetLabel} — validation may report it as an unknown identifier.`;
}

/** The label the picker shows for a target class list: the concrete target classes, or the
 *  wildcard note. */
export function targetLabelOf(plan: PickerPlan): string {
  if (plan.targetClasses === null) {
    return 'object (this attribute may reference any)';
  }
  if (plan.unitSpace) {
    return 'unit definitions or predefined units';
  }
  return plan.targetClasses.join(', ');
}
