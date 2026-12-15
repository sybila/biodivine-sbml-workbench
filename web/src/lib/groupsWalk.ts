/**
 * The groups-package structural walk (task C8; workbench spec section 8 F-PKG, groups item:
 * "groups with kind and members (member links resolved to clickable references)").
 *
 * Pure, like {@link ./qualWalk | qualWalk.ts}: it walks the minimal element-tree interface and
 * extracts every `<groups:group>` with its `groups:kind` and its members. The member resolution
 * is a callback the worker supplies from its object index (an `idRef` matching any indexed object
 * `id`, a `metaIdRef` matching any indexed `metaid`); a member the resolver cannot place crosses
 * `resolved: null` — the view shows it unresolved, honestly (the nested fixture's `ATP_organelle_
 * list` member references a `listOfMembers` element, which is not an object and stays unclickable
 * but is still RESOLVED, via the walk's own collection of `groups:id`-carrying containers).
 *
 * Every value crosses as the STORED TEXT (the C1B/D39 pattern): `kind` is the enum verbatim, and
 * a malformed or unknown value is shown raw by the view rather than dropped.
 *
 * Counting convention (ARCHITECTURE §4h extension, task C8): the walk counts every `<groups:
 * group>` item of `listOfGroups` in document order — the same items the library's typed list
 * (`model().groups()`) holds, which the count test derives independently through `read.list`.
 */

import { findModelElement, type OutlineElement } from './outline';

/* -------------------------------------------------------------------------------------------- */
/* Result shapes (the protocol schemas in messages.ts mirror these)                             */
/* -------------------------------------------------------------------------------------------- */

/** What a member reference resolved to: the referenced object's `id` (null for an id-less
 *  object — the rules, API-FINDINGS C1-4 — which the D15 `@path` route form addresses), the
 *  component kind of the route it opens (`species`, `assignmentRule`, ...), its structural path,
 *  and whether it is clickable — `false` for a resolved-but-not-an-object target (a
 *  `groups:id`-carrying `listOfMembers`, which has no object route). */
export interface GroupsResolvedRef {
  id: string | null;
  kind: string | null;
  path: string | null;
  clickable: boolean;
}

/** One `<groups:member>`. */
export interface GroupsMemberData {
  id: string | null;
  idRef: string | null;
  metaIdRef: string | null;
  name: string | null;
  path: string;
  resolved: GroupsResolvedRef | null;
}

/** One `<groups:group>`. */
export interface GroupsGroupData {
  id: string | null;
  name: string | null;
  kind: string | null;
  path: string;
  members: GroupsMemberData[];
}

/** The result of the walk. `present` is `false` when the model carries no `listOfGroups` at all —
 *  an honest fact, never an error. */
export interface GroupsWalkResult {
  present: boolean;
  groups: GroupsGroupData[];
}

/* -------------------------------------------------------------------------------------------- */
/* The walk                                                                                     */
/* -------------------------------------------------------------------------------------------- */

/** The resolver the worker supplies: the member's `idRef`/`metaIdRef` against the object index.
 *  `null` answers "not found"; the walk then leaves `resolved: null`. */
export type GroupsRefResolver = (ref: {
  idRef: string | null;
  metaIdRef: string | null;
}) => GroupsResolvedRef | null;

/** Reads one attribute by LOCAL name, accepting it when it is in no namespace or in a namespace
 *  whose URI contains `/groups` (the groups tolerance; the layout-walk pattern). */
function groupsAttribute(element: OutlineElement, localName: string): string | null {
  for (const attr of element.attributes()) {
    if (attr.name !== localName || attr.value.length === 0) {
      continue;
    }
    if (attr.namespaceUri === '' || attr.namespaceUri.includes('/groups')) {
      return attr.value;
    }
  }
  return null;
}

function listChild(model: OutlineElement, localName: string): OutlineElement | null {
  for (const child of model.childElements()) {
    if (child.localName() === localName) {
      return child;
    }
  }
  return null;
}

function itemsOf(list: OutlineElement | null): OutlineElement[] {
  return list === null ? [] : list.childElements();
}

/** The groups-package content of the document's model, as plain JSON. */
export function walkGroups(root: OutlineElement, resolveRef: GroupsRefResolver): GroupsWalkResult {
  const model = findModelElement(root);
  const groupsList = model === null ? null : listChild(model, 'listOfGroups');
  if (groupsList === null) {
    return { present: false, groups: [] };
  }

  // The container ids the package itself mints: a `listOfMembers` (or `listOfGroups`) element
  // carrying a `groups:id` is a legal reference target (the nested fixture's `ATP_organelle_list`
  // member points at one). Collected here so those members resolve — unclickably (no object
  // route) but honestly.
  const containerIds = new Map<string, string>();
  const collectContainerIds = (element: OutlineElement): void => {
    const id = groupsAttribute(element, 'id');
    if (id !== null && !containerIds.has(id)) {
      containerIds.set(id, element.path());
    }
    for (const child of element.childElements()) {
      collectContainerIds(child);
    }
  };
  collectContainerIds(groupsList);

  const groups: GroupsGroupData[] = itemsOf(groupsList).map((element) => ({
    id: groupsAttribute(element, 'id'),
    name: groupsAttribute(element, 'name'),
    kind: groupsAttribute(element, 'kind'),
    path: element.path(),
    members: itemsOf(listChild(element, 'listOfMembers')).map((member) => {
      const idRef = groupsAttribute(member, 'idRef');
      const metaIdRef = groupsAttribute(member, 'metaIdRef');
      let resolved = resolveRef({ idRef, metaIdRef });
      if (resolved === null && idRef !== null && containerIds.has(idRef)) {
        resolved = {
          id: idRef,
          kind: null,
          path: containerIds.get(idRef) ?? null,
          clickable: false,
        };
      }
      return {
        id: groupsAttribute(member, 'id'),
        idRef,
        metaIdRef,
        name: groupsAttribute(member, 'name'),
        path: member.path(),
        resolved,
      };
    }),
  }));

  return { present: true, groups };
}
/* -------------------------------------------------------------------------------------------- */
/* Membership (the component tables' badges, task C8)                                           */
/* -------------------------------------------------------------------------------------------- */

/** The membership map the tables' badge column and the CSV export read: an object `id` → the ids
 *  of the groups that carry a member referencing it (`idRef`). A group without an `id` of its own
 *  is keyed by its first member-carrying path fragment... in practice every group in the wild
 *  carries `groups:id`; an id-less group contributes under its structural path (honest, and the
 *  badge's title shows it). */
export function groupMemberships(result: {
  groups: Array<{ id: string | null; path: string; members: Array<{ idRef: string | null }> }>;
}): Map<string, string[]> {
  const memberships = new Map<string, string[]>();
  for (const group of result.groups) {
    const groupKey = group.id ?? group.path;
    for (const member of group.members) {
      if (member.idRef === null) {
        continue;
      }
      const list = memberships.get(member.idRef);
      if (list === undefined) {
        memberships.set(member.idRef, [groupKey]);
      } else if (!list.includes(groupKey)) {
        list.push(groupKey);
      }
    }
  }
  return memberships;
}
