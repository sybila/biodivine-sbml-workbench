/**
 * The comp-package structural walk (task C8 part 2; workbench spec section 8 F-PKG, comp item:
 * "a tree of model definitions, external model definitions and submodels; ports with what they
 * expose; replacements (`replacedElement` and `replacedBy`) shown as links between objects; an
 * explanation that the composed model is not flattened").
 *
 * Like {@link ./qualWalk | qualWalk.ts}, this module is **pure** (decision D39 extending D36): it
 * walks the minimal element-tree interface and extracts the package content as plain JSON. The
 * worker runs it on the live wasm element tree (`read.comp`); the unit tests run the very same
 * code against the built wasm module AND against an independent regex scan of the fixture text.
 *
 * Every value crosses as the STORED TEXT (`null` when absent). The references the comp package
 * carries (`comp:idRef`, `comp:portRef`, `comp:deletion`, `comp:modelRef`, `comp:submodelRef`)
 * are among the reference-table rows the manifest does NOT type (the 16 unmarked rows, API-FINDINGS
 * A4) — they are read off the raw elements here, exactly as the task brief prescribes.
 *
 * Resolution (what a reference POINTS at) is structural and answers here, worker-free:
 *
 *  - a submodel's `comp:modelRef` matches a `comp:modelDefinition` id or a
 *    `comp:externalModelDefinition` id;
 *  - a replacement's `comp:idRef` matches an object INSIDE the referenced definition (the
 *    definition's own subtree — the object index also carries these entries, with its
 *    `definitionPath` marker, task C6/D33);
 *  - a replacement's `comp:portRef` matches a `comp:port` of the referenced definition;
 *  - a replacement's `comp:deletion` matches a `comp:deletion` of the referenced SUBMODEL.
 *
 * The resolved targets carry their structural path, so the view routes them through the D15
 * `@path` form (unambiguous across definitions — the same identifier may repeat in two
 * definitions and in the model itself). An unresolvable reference crosses raw with `null`
 * resolution; the view shows it with the honest marker, never a wrong link.
 *
 * Counting convention (ARCHITECTURE §4h extension, task C8 part 2): one entry per
 * `comp:modelDefinition`, `comp:externalModelDefinition`, `comp:submodel`, `comp:port`,
 * `comp:replacedElement` and `comp:replacedBy` in document order. The submodels' count equals the
 * `read.list` total of `listOfSubmodels` (the only one of the six the object index also sees —
 * the other five lists hang off the ROOT or off objects, and the walk is the dedicated surface
 * for them).
 */

import { findModelElement, identifierOf, type OutlineElement } from './outline';

/* -------------------------------------------------------------------------------------------- */
/* Result shapes (the protocol schemas in messages.ts mirror these)                             */
/* -------------------------------------------------------------------------------------------- */

/** One `<comp:port>` of a model definition: the port's `comp:id` and the object it exposes
 *  (`comp:idRef`), with the exposed object's structural route when it resolves inside the
 *  definition. */
export interface CompPortData {
  id: string | null;
  idRef: string | null;
  path: string;
  /** The local name of the exposed object (`species`, `reaction`, ...) when it resolved. */
  exposedKind: string | null;
  /** The exposed object's structural path (the D15 `@path` route form's payload). */
  exposedPath: string | null;
}

/** One `<comp:modelDefinition>` with its ports. */
export interface CompModelDefinitionData {
  id: string | null;
  name: string | null;
  path: string;
  ports: CompPortData[];
  /** The number of objects the definition declares (items of its `listOf*` containers, one level
   *  down — the same objects the object index carries with a `definitionPath` marker). */
  objectCount: number;
}

/** One `<comp:externalModelDefinition>`. */
export interface CompExternalModelDefinitionData {
  id: string | null;
  source: string | null;
  modelRef: string | null;
  path: string;
}

/** One `<comp:deletion>` of a submodel. */
export interface CompDeletionData {
  id: string | null;
  portRef: string | null;
  metaIdRef: string | null;
  path: string;
}

/** One `<comp:submodel>`, with its deletions and the definition its `comp:modelRef` names. */
export interface CompSubmodelData {
  id: string | null;
  modelRef: string | null;
  timeConversionFactor: string | null;
  path: string;
  deletions: CompDeletionData[];
  /** What the `modelRef` resolved to: a model definition or an external model definition. */
  resolvedKind: 'modelDefinition' | 'externalModelDefinition' | null;
  /** The resolved definition's structural path. */
  resolvedPath: string | null;
}

/** One replacement site: a `<comp:replacedElement>` (inside the carrier's
 *  `comp:listOfReplacedElements`) or a `<comp:replacedBy>` (a direct child), with the carrier it
 *  rides on and every reference resolved. */
export interface CompReplacementData {
  kind: 'replacedElement' | 'replacedBy';
  idRef: string | null;
  portRef: string | null;
  /** The `comp:deletion` attribute of a `<comp:replacedElement>` (the deleted element's `comp:id`
   *  inside the referenced submodel). */
  deletion: string | null;
  submodelRef: string | null;
  path: string;
  /** The object the replacement rides on. */
  carrierId: string | null;
  carrierKind: string | null;
  carrierPath: string;
  /** The referenced submodel (when `submodelRef` resolves). */
  submodelPath: string | null;
  submodelId: string | null;
  /** The resolved target of the reference: `idRef` an object inside the referenced definition,
   *  `portRef` a port of it, `deletion` a deletion of the submodel. `null` when nothing resolved
   *  (or the site carries no reference the view can route). */
  targetKind: 'id' | 'port' | 'deletion' | null;
  targetPath: string | null;
  targetValue: string | null;
  /** The target element's local name (`species`, `port`, `deletion`, ...) when it resolved — the
   *  D15 `@path` route form's `<kind>` segment. */
  targetName: string | null;
}

/** The result of the walk. `present` is `false` when the document carries no comp content at all
 *  (no definitions, no external definitions, no submodels, no replacements) — an honest fact,
 *  never an error. */
export interface CompWalkResult {
  present: boolean;
  modelDefinitions: CompModelDefinitionData[];
  externalModelDefinitions: CompExternalModelDefinitionData[];
  submodels: CompSubmodelData[];
  replacements: CompReplacementData[];
}

/* -------------------------------------------------------------------------------------------- */
/* The walk                                                                                     */
/* -------------------------------------------------------------------------------------------- */

/** Reads one attribute by LOCAL name, accepting it when it is in no namespace or in a namespace
 *  whose URI contains `/comp` (the comp package qualifies its own attributes; the tolerance keeps
 *  the walk working across published and unpublished comp URLs — the qual-walk pattern). */
function compAttribute(element: OutlineElement, localName: string): string | null {
  for (const attr of element.attributes()) {
    if (attr.name !== localName || attr.value.length === 0) {
      continue;
    }
    if (attr.namespaceUri === '' || attr.namespaceUri.includes('/comp')) {
      return attr.value;
    }
  }
  return null;
}

/** The direct child named `localName` (a comp list or element). */
function compChild(element: OutlineElement, localName: string): OutlineElement | null {
  for (const child of element.childElements()) {
    if (child.localName() === localName) {
      return child;
    }
  }
  return null;
}

function itemsOf(list: OutlineElement | null): OutlineElement[] {
  return list === null ? [] : list.childElements();
}

/** Finds the element whose `id` attribute (qualified or not) equals `id`, anywhere under
 *  `scope`. The object index carries the same objects (with its `definitionPath` marker), but the
 *  walk answers standalone — and the scan is exactly the scope the comp references live in. */
function findByIdUnder(scope: OutlineElement, id: string): OutlineElement | null {
  for (const child of scope.childElements()) {
    const childId = identifierOf(child, 'id');
    if (childId === id) {
      return child;
    }
    const found = findByIdUnder(child, id);
    if (found !== null) {
      return found;
    }
  }
  return null;
}

/** The number of objects a model definition declares: the items of its direct `listOf*`
 *  containers (the same objects `buildObjectIndex` indexes under the definition's
 *  `definitionPath`). */
function definitionObjectCount(definition: OutlineElement): number {
  let count = 0;
  for (const child of definition.childElements()) {
    if (child.localName().startsWith('listOf')) {
      count += child.childElements().length;
    }
  }
  return count;
}

/** Every element under `scope` (inclusive) in document order. */
function descendants(scope: OutlineElement): OutlineElement[] {
  const out: OutlineElement[] = [];
  const visit = (element: OutlineElement): void => {
    out.push(element);
    for (const child of element.childElements()) {
      visit(child);
    }
  };
  visit(scope);
  return out;
}

/** The comp-package content of the document, as plain JSON. */
export function walkComp(root: OutlineElement): CompWalkResult {
  const model = findModelElement(root);

  // The definition lists hang off the ROOT in every fixture and in the specification's figures
  // (the L3V1 comp content model); the walk also accepts them under the model, so a document that
  // stores them there is answered too rather than reported empty.
  const definitionHosts = [root];
  if (model !== null && model !== root) {
    definitionHosts.push(model);
  }
  const definitionsList =
    definitionHosts
      .map((host) => compChild(host, 'listOfModelDefinitions'))
      .find((list) => list !== null) ?? null;
  const externalList =
    definitionHosts
      .map((host) => compChild(host, 'listOfExternalModelDefinitions'))
      .find((list) => list !== null) ?? null;
  const submodelsList = model === null ? null : compChild(model, 'listOfSubmodels');

  const definitionElements = itemsOf(definitionsList);
  const externalElements = itemsOf(externalList);
  const submodelElements = itemsOf(submodelsList);

  const modelDefinitions: CompModelDefinitionData[] = definitionElements.map((definition) => ({
    id: identifierOf(definition, 'id'),
    name: identifierOf(definition, 'name'),
    path: definition.path(),
    ports: itemsOf(compChild(definition, 'listOfPorts')).map((port) => {
      const idRef = compAttribute(port, 'idRef');
      const exposed = idRef === null ? null : findByIdUnder(definition, idRef);
      return {
        id: compAttribute(port, 'id'),
        idRef,
        path: port.path(),
        exposedKind: exposed?.localName() ?? null,
        exposedPath: exposed?.path() ?? null,
      };
    }),
    objectCount: definitionObjectCount(definition),
  }));

  const externalModelDefinitions: CompExternalModelDefinitionData[] = externalElements.map(
    (external) => ({
      id: compAttribute(external, 'id') ?? identifierOf(external, 'id'),
      source: compAttribute(external, 'source'),
      modelRef: compAttribute(external, 'modelRef'),
      path: external.path(),
    }),
  );

  // The id → definition/external maps the submodel and replacement resolution need.
  const definitionById = new Map<string, OutlineElement>();
  for (const definition of definitionElements) {
    const id = identifierOf(definition, 'id');
    if (id !== null && !definitionById.has(id)) {
      definitionById.set(id, definition);
    }
  }
  const externalById = new Map<string, OutlineElement>();
  for (const external of externalElements) {
    const id = compAttribute(external, 'id') ?? identifierOf(external, 'id');
    if (id !== null && !externalById.has(id)) {
      externalById.set(id, external);
    }
  }

  const submodels: CompSubmodelData[] = submodelElements.map((submodel) => {
    const modelRef = compAttribute(submodel, 'modelRef');
    const resolved =
      modelRef === null
        ? null
        : definitionById.get(modelRef)
          ? { kind: 'modelDefinition' as const, element: definitionById.get(modelRef)! }
          : externalById.get(modelRef)
            ? { kind: 'externalModelDefinition' as const, element: externalById.get(modelRef)! }
            : null;
    return {
      id: compAttribute(submodel, 'id') ?? identifierOf(submodel, 'id'),
      modelRef,
      timeConversionFactor: compAttribute(submodel, 'timeConversionFactor'),
      path: submodel.path(),
      deletions: itemsOf(compChild(submodel, 'listOfDeletions')).map((deletion) => ({
        id: compAttribute(deletion, 'id'),
        portRef: compAttribute(deletion, 'portRef'),
        metaIdRef: compAttribute(deletion, 'metaIdRef'),
        path: deletion.path(),
      })),
      resolvedKind: resolved?.kind ?? null,
      resolvedPath: resolved?.element.path() ?? null,
    };
  });

  const submodelById = new Map<string, OutlineElement>();
  for (const submodel of submodelElements) {
    const id = compAttribute(submodel, 'id') ?? identifierOf(submodel, 'id');
    if (id !== null && !submodelById.has(id)) {
      submodelById.set(id, submodel);
    }
  }

  // The replacements ride on the MODEL's objects (a carrier is a model object — the comp content
  // model puts the replacement lists on the replaced element's counterpart in the model). The
  // scan covers the model's whole subtree: the carrier may itself carry nested replacements.
  const replacements: CompReplacementData[] = [];
  if (model !== null) {
    for (const carrier of descendants(model)) {
      if (carrier === model) {
        continue;
      }
      const sites: Array<{ element: OutlineElement; kind: 'replacedElement' | 'replacedBy' }> = [];
      for (const list of carrier.childElements()) {
        if (list.localName() === 'listOfReplacedElements') {
          for (const site of list.childElements()) {
            if (site.localName() === 'replacedElement') {
              sites.push({ element: site, kind: 'replacedElement' });
            }
          }
        } else if (list.localName() === 'replacedBy') {
          sites.push({ element: list, kind: 'replacedBy' });
        }
      }
      for (const { element: site, kind } of sites) {
        const idRef = compAttribute(site, 'idRef');
        const portRef = compAttribute(site, 'portRef');
        const deletion = compAttribute(site, 'deletion');
        const submodelRef = compAttribute(site, 'submodelRef');
        const submodelElement =
          submodelRef === null ? null : (submodelById.get(submodelRef) ?? null);

        // The referenced definition: a submodel's modelRef names it.
        let definitionElement: OutlineElement | null = null;
        if (submodelElement !== null) {
          const modelRef = compAttribute(submodelElement, 'modelRef');
          if (modelRef !== null) {
            definitionElement = definitionById.get(modelRef) ?? null;
          }
        }

        let targetKind: 'id' | 'port' | 'deletion' | null = null;
        let targetPath: string | null = null;
        let targetValue: string | null = null;
        let targetName: string | null = null;
        if (idRef !== null && definitionElement !== null) {
          const target = findByIdUnder(definitionElement, idRef);
          if (target !== null) {
            targetKind = 'id';
            targetPath = target.path();
            targetValue = idRef;
            targetName = target.localName();
          }
        } else if (portRef !== null && definitionElement !== null) {
          // A port of the referenced definition: its `comp:id` (the ports the definition exposes).
          for (const port of itemsOf(compChild(definitionElement, 'listOfPorts'))) {
            if (compAttribute(port, 'id') === portRef) {
              targetKind = 'port';
              targetPath = port.path();
              targetValue = portRef;
              targetName = port.localName();
              break;
            }
          }
        } else if (deletion !== null && submodelElement !== null) {
          for (const deletionElement of itemsOf(compChild(submodelElement, 'listOfDeletions'))) {
            if (compAttribute(deletionElement, 'id') === deletion) {
              targetKind = 'deletion';
              targetPath = deletionElement.path();
              targetValue = deletion;
              targetName = deletionElement.localName();
              break;
            }
          }
        }

        replacements.push({
          kind,
          idRef,
          portRef,
          deletion,
          submodelRef,
          path: site.path(),
          carrierId: identifierOf(carrier, 'id'),
          carrierKind: carrier.localName(),
          carrierPath: carrier.path(),
          submodelPath: submodelElement?.path() ?? null,
          submodelId: submodelRef,
          targetKind,
          targetPath,
          targetValue,
          targetName,
        });
      }
    }
  }

  const present =
    modelDefinitions.length > 0 ||
    externalModelDefinitions.length > 0 ||
    submodels.length > 0 ||
    replacements.length > 0;
  return { present, modelDefinitions, externalModelDefinitions, submodels, replacements };
}
