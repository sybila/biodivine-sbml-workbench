/**
 * Element data extraction (workbench spec, sections 4.4 and 8 F-INSPECT/F-TABLES; task C1B).
 *
 * This module is **pure**: it reads the document through the minimal element-tree interface of
 * `lib/outline.ts` plus the typed wrapper instances the worker obtains from
 * `XmlElement.typed()`. The worker runs it on the live wasm tree (`worker/document.ts`); the unit
 * test `tests/elementData.test.ts` runs the same code against the built wasm module in Node, so
 * the typed reads the inspector and the tables rely on — including the malformed-value behaviour
 * that is the "read a broken document" showcase — are pinned without a browser.
 *
 * The typed-read rule (spec section 5.1 rule 3: no panic crosses the boundary): every getter call
 * is guarded. The binding layer's `SbmlValueError` (matched on `name`, never `instanceof` —
 * `docs/API-FINDINGS.md`, seeded finding 1) becomes the `malformed` state carrying the raw text
 * and the parse error, so one broken attribute breaks exactly one cell or field. An unexpected
 * throw (a freed object, a bindings bug) is NOT swallowed: it propagates to the protocol's error
 * channel, where it belongs.
 */

import type {
  AttributeValueRead,
  ReactionEquationData,
  SpeciesRefData,
} from '../protocol/messages';
import { getterNameFor, type ManifestAttribute } from './manifest';
import { parseSbmlError } from './sbmlError';
import { identifierOf, type OutlineElement } from './outline';

export { identifierOf };

/* -------------------------------------------------------------------------------------------- */
/* Typed attribute reads                                                                        */
/* -------------------------------------------------------------------------------------------- */

/** The typed wrapper instances an element dispatches to, most specific first (the `fbc` species
 *  and its `core` upcast). `null` when the element is untyped (no class matches, spec section
 *  5.2: `typed()` answers `undefined`). */
export interface TypedContext {
  instances: ReadonlyArray<unknown>;
}

/** Reads one attribute through the typed wrappers. `attribute` is the manifest record; when no
 *  instance exposes the getter, the answer is `untyped` and the caller attaches the raw text. */
export function typedAttributeRead(
  attribute: ManifestAttribute,
  context: TypedContext | null,
): AttributeValueRead {
  if (context === null) {
    return { state: 'untyped', raw: null };
  }
  const method = getterNameFor(attribute.js);
  for (const instance of context.instances) {
    const candidate = instance as Record<string, unknown>;
    const fn = candidate[method];
    if (typeof fn !== 'function') {
      continue;
    }
    let value: unknown;
    try {
      value = (fn as () => unknown).call(instance);
    } catch (error) {
      const info = parseSbmlError(error);
      if (info.name !== 'SbmlValueError') {
        // Not a value error: a bindings problem (freed object, ...). Surface it, do not mask it.
        throw error;
      }
      return {
        state: 'malformed',
        error: info.message,
        ...(info.raw !== undefined ? { raw: info.raw } : {}),
      };
    }
    if (value === undefined) {
      // The getter exists but the attribute is absent on this instance; a less specific
      // instance in the chain may still answer (the core class reads the unqualified
      // attribute the package class does not).
      continue;
    }
    if (
      typeof value === 'string' ||
      typeof value === 'number' ||
      typeof value === 'boolean' ||
      value === null
    ) {
      return { state: 'ok', value };
    }
    // An unexpected JS shape (an object): fall through to the raw text rather than ship it.
    return { state: 'untyped', raw: null };
  }
  return { state: 'untyped', raw: null };
}

/* -------------------------------------------------------------------------------------------- */
/* Reaction equation data (spec section 8 F-TABLES; rendered by lib/reactionEquation.ts)        */
/* -------------------------------------------------------------------------------------------- */

type ReactionSide = 'reactants' | 'products' | 'modifiers';

const REACTION_SIDES: ReadonlyArray<[string, ReactionSide]> = [
  ['listOfReactants', 'reactants'],
  ['listOfProducts', 'products'],
  ['listOfModifiers', 'modifiers'],
];

function speciesRefsOf(container: OutlineElement): SpeciesRefData[] {
  const refs: SpeciesRefData[] = [];
  for (const child of container.childElements()) {
    // The reactant/product sides hold `<speciesReference>`; the modifier side holds
    // `<modifierSpeciesReference>` (task C7: the network view's modifier edges read the same
    // equation data, and the F-TABLES `[E]` suffix needs it too — before C7 this filter dropped
    // every modifier, silently).
    if (
      child.localName() !== 'speciesReference' &&
      child.localName() !== 'modifierSpeciesReference'
    ) {
      continue;
    }
    const stoichRaw = child.attribute('stoichiometry');
    const stoichiometry = stoichRaw === undefined ? null : Number.parseFloat(stoichRaw);
    refs.push({
      species: child.attribute('species') ?? null,
      stoichiometry:
        stoichiometry !== null && Number.isFinite(stoichiometry) ? stoichiometry : null,
    });
  }
  return refs;
}

/** The equation data of a reaction element. `reversible` carries SBML's default: the attribute
 *  absent (or unreadable) means the reaction IS reversible (`reversible="false"` is the only
 *  spelling that makes it irreversible). */
export function reactionEquationOf(reaction: OutlineElement): ReactionEquationData {
  const equation: ReactionEquationData = {
    reactants: [],
    products: [],
    modifiers: [],
    reversible: true,
  };
  const reversibleRaw = reaction.attribute('reversible');
  if (reversibleRaw !== undefined) {
    // Only the literal spelling `false` makes a reaction irreversible; a malformed value keeps
    // SBML's default (reversible) here, and the inspector's typed read reports the malformed
    // attribute separately.
    equation.reversible = reversibleRaw !== 'false';
  }
  for (const child of reaction.childElements()) {
    const name = child.localName();
    for (const [listName, field] of REACTION_SIDES) {
      if (name === listName) {
        equation[field] = speciesRefsOf(child);
      }
    }
  }
  return equation;
}

/** `true` when a group's items are reactions (the equation and rate-law columns of F-TABLES). */
export function isReactionItem(listName: string, itemKind: string): boolean {
  return listName === 'listOfReactions' || itemKind === 'reaction';
}

/** The `<kineticLaw>`'s `<math>` element of a reaction, or `null` (no kinetic law, or a kinetic
 *  law with no math — a broken document shows nothing rather than a guess). The rate-law column's
 *  two renderings start here: the infix text goes through the A3 bridge on this element
 *  (`worker/document.ts`, task GHGAPS gap GAP-1), the stored source is its `toXmlString()`. */
export function kineticLawMathElement(reaction: OutlineElement): OutlineElement | null {
  for (const child of reaction.childElements()) {
    if (child.localName() !== 'kineticLaw') {
      continue;
    }
    for (const grand of child.childElements()) {
      if (grand.localName() === 'math') {
        return grand;
      }
    }
  }
  return null;
}

/** The `<math>` subtree of the reaction's kinetic law, as XML text, or `null` (no kinetic law, or
 *  a kinetic law with no math — a broken document shows nothing rather than a guess). */
export function kineticLawMathXml(reaction: OutlineElement): string | null {
  const math = kineticLawMathElement(reaction);
  return math === null ? null : math.toXmlString();
}

/* -------------------------------------------------------------------------------------------- */
/* Reaction reference sides (spec section 8 F-EDIT "Reaction editor"; task GHGAPS gap GAP-3)     */
/* -------------------------------------------------------------------------------------------- */

/** One reactant/product/modifier reference of a reaction, with the STORED attribute text and the
 *  structural path the edit surface addresses it by (a `speciesReference` carries no id and
 *  appears in no component table). */
export interface ReactionRefInfo {
  listName: string;
  path: string;
  species: string | null;
  stoichiometry: string | null;
  constant: string | null;
}

/** The three reference sides of a reaction element (the `read.object` `reactionSides` field). */
export interface ReactionSidesData {
  reactants: ReactionRefInfo[];
  products: ReactionRefInfo[];
  modifiers: ReactionRefInfo[];
}

const REACTION_SIDE_FIELDS: ReadonlyArray<[string, keyof ReactionSidesData]> = [
  ['listOfReactants', 'reactants'],
  ['listOfProducts', 'products'],
  ['listOfModifiers', 'modifiers'],
];

/** The reaction's reference sides, read off the raw element tree. Every reaction answers the
 *  three sides (a reaction with no reference containers yet gets empty sides — the add controls
 *  of the inspector's section are what fill them, one transaction each). Non-reference elements
 *  inside the containers are skipped (the containers hold `speciesReference` /
 *  `modifierSpeciesReference` items; an `annotation` or a broken-document stray is not a
 *  reference). Pure; `tests/workerReactionSides.test.ts` pins it against the built wasm module. */
export function reactionSidesOf(reaction: OutlineElement): ReactionSidesData {
  const sides: ReactionSidesData = { reactants: [], products: [], modifiers: [] };
  for (const child of reaction.childElements()) {
    const name = child.localName();
    const field = REACTION_SIDE_FIELDS.find(([listName]) => listName === name);
    if (field === undefined) {
      continue;
    }
    for (const ref of child.childElements()) {
      const refName = ref.localName();
      if (refName !== 'speciesReference' && refName !== 'modifierSpeciesReference') {
        continue;
      }
      sides[field[1]].push({
        listName: name,
        path: ref.path(),
        species: ref.attribute('species') ?? null,
        stoichiometry: ref.attribute('stoichiometry') ?? null,
        constant: ref.attribute('constant') ?? null,
      });
    }
  }
  return sides;
}

/* -------------------------------------------------------------------------------------------- */
/* Math fields, notes, child lists                                                              */
/* -------------------------------------------------------------------------------------------- */

/** The MathML fields of an element (spec section 8 F-INSPECT): a `<math>` direct child is the
 *  field `math` (the rules, the initial assignments, the constraints); a `<math>` below a named
 *  child is `<child>.math` (`kineticLaw.math` of a reaction, ...); a `<math>` below an item of a
 *  `listOf*` container is `<item>.math` (an event's `trigger.math` — the trigger sits inside
 *  `listOfTriggers`, task C5). The inspector renders a field with `read.math`, addressed by the
 *  OBJECT's path plus the field name (task C3); the worker's field walk resolves the same names
 *  (through the list containers). */
export function mathFieldsOf(element: OutlineElement): Array<{ field: string; xml: string }> {
  const fields: Array<{ field: string; xml: string }> = [];
  for (const child of element.childElements()) {
    if (child.localName() === 'math') {
      fields.push({ field: 'math', xml: child.toXmlString() });
      continue;
    }
    for (const grand of child.childElements()) {
      if (grand.localName() === 'math') {
        fields.push({ field: `${child.localName()}.math`, xml: grand.toXmlString() });
      }
    }
    // The `listOf*` containers (task C5): an event's triggers and event assignments sit in
    // `listOfTriggers`/`listOfEventAssignments`, and their items carry the `<math>`. The field
    // takes the ITEM's name (`trigger.math`), which is what `read.math` and `edit.setMath`
    // resolve through the container.
    if (child.localName().startsWith('listOf')) {
      for (const item of child.childElements()) {
        for (const deep of item.childElements()) {
          if (deep.localName() === 'math') {
            fields.push({ field: `${item.localName()}.math`, xml: deep.toXmlString() });
          }
        }
      }
    }
  }
  return fields;
}

/** The first `<math>` element at or below the element (the tree node the worker's bridge walks),
 *  or `null`. */
export function firstMathElement(element: OutlineElement): OutlineElement | null {
  if (element.localName() === 'math') {
    return element;
  }
  const stack: OutlineElement[] = [...element.childElements()];
  while (stack.length > 0) {
    const child = stack.pop() as OutlineElement;
    if (child.localName() === 'math') {
      return child;
    }
    stack.push(...child.childElements());
  }
  return null;
}

/** The first `<math>` element at or below the element (the table's `mathXml` column for rules,
 *  constraints and initial assignments), or `null`. */
export function firstMathXml(element: OutlineElement): string | null {
  const math = firstMathElement(element);
  return math === null ? null : math.toXmlString();
}

/** The element's `<notes>` child as XML text, or `null` (the inspector sanitises it with
 *  DOMPurify before rendering, spec section 10.3). */
export function notesXmlOf(element: OutlineElement): string | null {
  for (const child of element.childElements()) {
    if (child.localName() === 'notes') {
      return child.toXmlString();
    }
  }
  return null;
}

/** The `listOf*` children of an element with their item counts (the inspector's structural
 *  summary; `js` follows the manifest convention — `listOfSpecies` → `species`). */
export function childListsOf(
  element: OutlineElement,
  jsNameOf: (listName: string) => string,
): Array<{ listName: string; js: string; itemKind: string; count: number }> {
  const lists: Array<{ listName: string; js: string; itemKind: string; count: number }> = [];
  for (const child of element.childElements()) {
    const name = child.localName();
    if (!name.startsWith('listOf')) {
      continue;
    }
    const items = child.childElements();
    lists.push({
      listName: name,
      js: jsNameOf(name),
      itemKind: items.length > 0 ? items[0].localName() : name.slice('listOf'.length),
      count: items.length,
    });
  }
  return lists;
}
