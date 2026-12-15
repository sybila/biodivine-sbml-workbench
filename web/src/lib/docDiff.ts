/**
 * The pure document-comparison logic (task C10.1.1; workbench spec section 8 F-DIFF, P2).
 *
 * The worker extracts one {@link DiffIndexedDocument} per side — a structured object index over a
 * parsed document (the live one read-only, the comparison one from a temporary parse; decision
 * D56) — and this module turns the pair into the added/removed/changed tables WITHOUT touching
 * any document: plain data in, plain data out. The unit test `tests/docDiff.test.ts` runs it on
 * crafted pairs; the worker-level test `tests/workerDiff.test.ts` runs the full path on crafted
 * SBML strings and pins the single-document invariant.
 *
 * **The matching rules** (decision D57 — recorded there in full; summarised here so the code and
 * the decision cannot drift apart):
 *
 *  1. Objects are matched WITHIN a component group: the scope is
 *     (`comp` definition path, `listOf*` container name, element kind). An object that changed
 *     its list or kind is removed on one side and added on the other — honest, never guessed.
 *  2. Inside a scope, the match key is the object's `id` when it carries one; an object WITHOUT
 *     an `id` matches by its `metaid` when it carries one; otherwise by its structural path
 *     (the D15 `@path` form). The path carries the list index, so inserting an id-less object
 *     before another shifts the later paths: the shifted objects then show as removed + added.
 *     That is the documented cost of structural matching (D57); ids and metaids are unaffected.
 *  3. A DUPLICATE id (the same `id` more than once within one scope on at least one side) is
 *     matched POSITIONALLY — the first occurrence with the first, and so on — and the id is
 *     reported in the result's `duplicateIds` so the view can say the pairing is positional
 *     instead of pretending it is meaningful. Occurrences beyond the other side's count fall out
 *     as plain added/removed.
 *  4. Attribute differences are keyed by (namespace URI, local name): package attributes
 *     (`qual:id`, `fbc:charge`, ...) never collide with same-named core ones. An attribute
 *     present on one side only is a difference with `null` on the other. A present-but-malformed
 *     value participates with its raw text and the parse error (the `malformed` state of
 *     `attributeValueSchema`); a malformed → ok transition IS a change, and so is an
 *     ok → malformed one — the states are compared, not just the texts. Unknown/raw attributes
 *     (`untyped` state) participate like any other.
 */

import type {
  AttributeValueRead,
  DiffAttributeChange,
  DiffAttributeValue,
  DiffDocFacts,
  DiffDuplicateId,
  DiffEntry,
  DiffObjectChange,
} from '../protocol/messages';

/* -------------------------------------------------------------------------------------------- */
/* The indexed side (worker-side extraction; plain data, no wasm objects)                        */
/* -------------------------------------------------------------------------------------------- */

/** One attribute of an indexed entry: the stored text plus its typed read (the same
 *  ok/malformed/untyped states the inspector's attribute form carries). */
export interface DiffIndexedAttribute {
  name: string;
  namespaceUri: string;
  raw: string;
  typed: AttributeValueRead;
}

/** One indexed object: identity (as the object index states it) plus its attributes. */
export interface DiffIndexedEntry {
  listName: string | null;
  kind: string;
  id: string | null;
  name: string | null;
  metaid: string | null;
  path: string;
  /** The `comp` model definition path, when the entry comes from one (API-FINDINGS B2-4). */
  definitionPath?: string;
  attributes: DiffIndexedAttribute[];
}

/** One side of the comparison: the document facts plus the indexed objects, in document order. */
export interface DiffIndexedDocument {
  facts: Omit<DiffDocFacts, 'objectCount'>;
  entries: DiffIndexedEntry[];
}

/* -------------------------------------------------------------------------------------------- */
/* The diff                                                                                      */
/* -------------------------------------------------------------------------------------------- */

/** The result of {@link diffDocuments}: the tables (in document order) plus the duplicate-id
 *  reports (decision D57). */
export interface DocDiff {
  added: DiffEntry[];
  removed: DiffEntry[];
  changed: DiffObjectChange[];
  duplicateIds: DiffDuplicateId[];
}

/** The scope of a match: the component group an object lives in, `comp` definition included
 *  (an object of a model definition never matches an object of the model itself). */
function scopeOf(entry: DiffIndexedEntry): string {
  return [entry.definitionPath ?? '', entry.listName ?? '', entry.kind].join('\u0000');
}

/** The match key inside a scope (decision D57): `id`, else `metaid`, else the structural path. */
function keyOf(entry: DiffIndexedEntry): string {
  if (entry.id !== null) {
    return `id:${entry.id}`;
  }
  if (entry.metaid !== null) {
    return `metaid:${entry.metaid}`;
  }
  return `path:${entry.path}`;
}

/** The attribute key: the namespace URI and the local name (a package attribute never collides
 *  with a same-named core one). */
function attrKey(attr: { name: string; namespaceUri: string }): string {
  return `${attr.namespaceUri}\u0000${attr.name}`;
}

/** Two typed reads are equal when their state AND payload are (a malformed → ok transition is a
 *  change even when the raw text happens to match — e.g. a value that now parses). */
function typedEqual(a: AttributeValueRead, b: AttributeValueRead): boolean {
  if (a.state !== b.state) {
    return false;
  }
  switch (a.state) {
    case 'ok':
      return b.state === 'ok' && a.value === (b as { value: unknown }).value;
    case 'malformed':
      return (
        b.state === 'malformed' &&
        a.error === (b as { error: string }).error &&
        (a.raw ?? '') === ((b as { raw?: string }).raw ?? '')
      );
    case 'untyped':
      return b.state === 'untyped' && (a.raw ?? '') === ((b as { raw?: string }).raw ?? '');
    case 'absent':
      return true;
  }
}

/** One side's attribute value as the wire shape carries it. */
function sideValue(attr: DiffIndexedAttribute): DiffAttributeValue {
  return { raw: attr.raw, typed: attr.typed };
}

/** The identity of an indexed entry as the wire shape carries it, with the match-group numbers
 *  (decision D57). */
function identityOf(entry: DiffIndexedEntry, ordinal: number, groupSize: number): DiffEntry {
  return {
    listName: entry.listName,
    kind: entry.kind,
    id: entry.id,
    name: entry.name,
    metaid: entry.metaid,
    path: entry.path,
    ordinal,
    groupSize,
    definitionPath: entry.definitionPath ?? null,
  };
}

/** The attribute-level differences of one matched pair (empty when the two sides agree on every
 *  attribute they carry, states included). */
function changesOf(left: DiffIndexedEntry, right: DiffIndexedEntry): DiffAttributeChange[] {
  const leftByKey = new Map<string, DiffIndexedAttribute>();
  for (const attr of left.attributes) {
    leftByKey.set(attrKey(attr), attr);
  }
  const rightByKey = new Map<string, DiffIndexedAttribute>();
  for (const attr of right.attributes) {
    rightByKey.set(attrKey(attr), attr);
  }
  const changes: DiffAttributeChange[] = [];
  // Left order first (the stable presentation), then the right-only attributes.
  const seen = new Set<string>();
  for (const [key, leftAttr] of leftByKey) {
    seen.add(key);
    const rightAttr = rightByKey.get(key);
    const same =
      rightAttr !== undefined &&
      leftAttr.raw === rightAttr.raw &&
      typedEqual(leftAttr.typed, rightAttr.typed);
    if (!same) {
      changes.push({
        name: leftAttr.name,
        namespaceUri: leftAttr.namespaceUri,
        left: sideValue(leftAttr),
        right: rightAttr === undefined ? null : sideValue(rightAttr),
      });
    }
  }
  for (const [key, rightAttr] of rightByKey) {
    if (seen.has(key)) {
      continue;
    }
    changes.push({
      name: rightAttr.name,
      namespaceUri: rightAttr.namespaceUri,
      left: null,
      right: sideValue(rightAttr),
    });
  }
  return changes;
}

/** Diffs two indexed documents (spec section 8 F-DIFF). Pure: neither input is mutated, and no
 *  document is involved — the caller (the worker) owns the documents' lifetimes. */
export function diffDocuments(left: DiffIndexedDocument, right: DiffIndexedDocument): DocDiff {
  const added: DiffEntry[] = [];
  const removed: DiffEntry[] = [];
  const changed: DiffObjectChange[] = [];
  const duplicateIds: DiffDuplicateId[] = [];

  const group = (doc: DiffIndexedDocument): Map<string, DiffIndexedEntry[]> => {
    const groups = new Map<string, DiffIndexedEntry[]>();
    for (const entry of doc.entries) {
      const key = `${scopeOf(entry)}\u0000${keyOf(entry)}`;
      const bucket = groups.get(key);
      if (bucket === undefined) {
        groups.set(key, [entry]);
      } else {
        bucket.push(entry);
      }
    }
    return groups;
  };

  const leftGroups = group(left);
  const rightGroups = group(right);
  const keys = new Set<string>([...leftGroups.keys(), ...rightGroups.keys()]);

  for (const key of keys) {
    const leftEntries = leftGroups.get(key) ?? [];
    const rightEntries = rightGroups.get(key) ?? [];
    // The scope/kind of the group (every entry of a bucket shares it by construction).
    const sample = (leftEntries[0] ?? rightEntries[0]) as DiffIndexedEntry;
    const idKey = keyOf(sample);
    const duplicate =
      idKey.startsWith('id:') && (leftEntries.length > 1 || rightEntries.length > 1);
    if (duplicate) {
      duplicateIds.push({
        kind: sample.kind,
        id: idKey.slice('id:'.length),
        listName: sample.listName,
        leftCount: leftEntries.length,
        rightCount: rightEntries.length,
      });
    }
    const pairs = Math.max(leftEntries.length, rightEntries.length);
    for (let i = 0; i < pairs; i += 1) {
      const l = leftEntries[i];
      const r = rightEntries[i];
      if (l !== undefined && r !== undefined) {
        const changes = changesOf(l, r);
        if (changes.length > 0) {
          changed.push({
            entry: identityOf(l, i, leftEntries.length),
            changes,
          });
        }
      } else if (l !== undefined) {
        removed.push(identityOf(l, i, leftEntries.length));
      } else if (r !== undefined) {
        added.push(identityOf(r, i, rightEntries.length));
      }
    }
  }

  // The group walk above yields groups in first-seen order; within a document that is document
  // order, which is what the tables show. No further sort is needed (and a path sort would
  // misorder `species[10]` before `species[2]`).

  return { added, removed, changed, duplicateIds };
}
