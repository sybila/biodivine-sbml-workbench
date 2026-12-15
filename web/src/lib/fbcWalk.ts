/**
 * The fbc-package structural walk (task C8; workbench spec section 8 F-PKG, fbc item).
 *
 * Pure, like {@link ./qualWalk | qualWalk.ts} and {@link ./layoutWalk | layoutWalk.ts}: it walks
 * the minimal element-tree interface and extracts the constraint-based content as plain JSON —
 * the model's `fbc:strict` flag, the flux bounds of every reaction (with the bound PARAMETER
 * resolved to its stored value), the objectives with their flux objectives and coefficients, the
 * gene products, and every reaction's gene-product association parsed into the boolean AST of
 * {@link ./geneAssociations | geneAssociations.ts} (an unreadable association crosses with a
 * `null` node and its stored XML — the raw fallback, never a crash, never a wrong expression).
 *
 * **Every value crosses as the STORED TEXT.** The fixture that motivates this (`test-fbc/
 * strict_model.xml`, the library's `unreadable_attributes` source) proves the point: the view
 * parses what it can and shows what it cannot raw with a marker (the C1B malformed-value
 * pattern; spec §1's "read a broken document"). Package-qualified attributes (`fbc:charge`,
 * `fbc:lowerFluxBound`, ...) are read by LOCAL name with a namespace-tolerance scan (the
 * `identifierOf`/layout-walk pattern, API-FINDINGS C1B).
 *
 * Bound resolution is sid → parameter `value`, worker-side: the walk collects the model's
 * parameters once and resolves each bound against them. A bound whose sid names no parameter
 * crosses `resolved: false` with the sid kept — the view shows it unresolved, honestly. A bound
 * parameter with a MALFORMED value still resolves (the sid matched); the raw text crosses and the
 * view marks it.
 */

import { findModelElement, identifierOf, type OutlineElement } from './outline';
import { parseGeneAssociation, type GeneAssociationNode } from './geneAssociations';

/* -------------------------------------------------------------------------------------------- */
/* Result shapes (the protocol schemas in messages.ts mirror these)                             */
/* -------------------------------------------------------------------------------------------- */

/** One flux bound of a reaction: the referenced parameter sid, its resolved VALUE (the stored
 *  text, malformed or not), and whether the sid resolved to a parameter at all. */
export interface FluxBoundData {
  sid: string | null;
  value: string | null;
  resolved: boolean;
}

/** One reaction's fbc face: its flux bounds and its gene-product association. */
export interface FbcReactionData {
  id: string | null;
  name: string | null;
  path: string;
  lower: FluxBoundData;
  upper: FluxBoundData;
  /** The parsed association AST, or `null` when the reaction carries an association the grammar
   *  does not allow (or none at all — then `associationXml` is `null` too). */
  association: GeneAssociationNode | null;
  /** The stored XML of the association element — the raw fallback the view shows when the AST is
   *  `null`, and what the raw-XML view offers either way. */
  associationXml: string | null;
  associationId: string | null;
}

/** One `<fbc:fluxObjective>`. */
export interface FluxObjectiveData {
  reaction: string | null;
  coefficient: string | null;
  path: string;
}

/** One `<fbc:objective>`. `active` is the model's `fbc:activeObjective` match. */
export interface FbcObjectiveData {
  id: string | null;
  name: string | null;
  boundType: string | null;
  active: boolean;
  path: string;
  fluxObjectives: FluxObjectiveData[];
}

/** One `<fbc:geneProduct>`. */
export interface GeneProductData {
  id: string | null;
  label: string | null;
  name: string | null;
  associatedSpecies: string | null;
  path: string;
}

/** One `<fbc:species>`-carried attribute pair (the species keeps its core identity in the core
 *  table; this is the fbc extension the view shows as charge/formula columns). */
export interface FbcSpeciesData {
  id: string | null;
  charge: string | null;
  formula: string | null;
}

/** The result of the walk. `present` is `false` when the model carries no fbc content at all —
 *  an honest fact, never an error. */
export interface FbcWalkResult {
  present: boolean;
  strict: string | null;
  /** The model's parameters (id → stored value text): the resolution source of the flux bounds,
   *  crossed so the view can explain an unresolved bound. */
  parameters: Array<{ id: string | null; value: string | null }>;
  species: FbcSpeciesData[];
  reactions: FbcReactionData[];
  objectives: FbcObjectiveData[];
  geneProducts: GeneProductData[];
}

/* -------------------------------------------------------------------------------------------- */
/* The walk                                                                                     */
/* -------------------------------------------------------------------------------------------- */

/** Reads one attribute by LOCAL name, accepting it when it is in no namespace or in a namespace
 *  whose URI contains `/fbc` (the fbc tolerance; the layout-walk pattern). */
function fbcAttribute(element: OutlineElement, localName: string): string | null {
  for (const attr of element.attributes()) {
    if (attr.name !== localName || attr.value.length === 0) {
      continue;
    }
    if (attr.namespaceUri === '' || attr.namespaceUri.includes('/fbc')) {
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

/** The fbc-package content of the document's model, as plain JSON. */
export function walkFbc(root: OutlineElement): FbcWalkResult {
  const model = findModelElement(root);
  if (model === null) {
    return {
      present: false,
      strict: null,
      parameters: [],
      species: [],
      reactions: [],
      objectives: [],
      geneProducts: [],
    };
  }
  const strict = fbcAttribute(model, 'strict');
  const speciesList = listChild(model, 'listOfSpecies');
  const reactionList = listChild(model, 'listOfReactions');
  const objectivesList = listChild(model, 'listOfObjectives');
  const geneProductsList = listChild(model, 'listOfGeneProducts');
  const parameterList = listChild(model, 'listOfParameters');

  // Any fbc-flavoured content counts: the strict flag alone (on a model with no other fbc
  // element) is still package content the view should offer.
  const present =
    strict !== null ||
    speciesList !== null ||
    reactionList !== null ||
    objectivesList !== null ||
    geneProductsList !== null;

  // The parameters: the bound-resolution source. They are collected for EVERY document (they are
  // a core list; the sweep compares them wherever the document has them) even when the model
  // carries no other fbc content — `present` gates what the VIEW offers, not what the walk
  // reports honestly. `identifierOf` reads a namespaced `id` too
  // (the package's own fixtures qualify some identifiers).
  const parameters = itemsOf(parameterList).map((parameter) => ({
    id: identifierOf(parameter, 'id'),
    value: parameter.attribute('value') ?? null,
  }));
  const parameterValue = new Map<string, string | null>();
  for (const parameter of parameters) {
    if (parameter.id !== null && !parameterValue.has(parameter.id)) {
      parameterValue.set(parameter.id, parameter.value);
    }
  }
  const resolve = (sid: string | null): FluxBoundData => {
    if (sid === null) {
      return { sid: null, value: null, resolved: false };
    }
    if (!parameterValue.has(sid)) {
      return { sid, value: null, resolved: false };
    }
    return { sid, value: parameterValue.get(sid) ?? null, resolved: true };
  };

  const species: FbcSpeciesData[] = itemsOf(speciesList).map((element) => ({
    id: identifierOf(element, 'id'),
    charge: fbcAttribute(element, 'charge'),
    formula: fbcAttribute(element, 'chemicalFormula'),
  }));

  const reactions: FbcReactionData[] = itemsOf(reactionList).map((element) => {
    let associationElement: OutlineElement | null = null;
    for (const child of element.childElements()) {
      if (child.localName() === 'geneProductAssociation') {
        associationElement = child;
        break;
      }
    }
    // `OutlineElement` satisfies `GeneAssocElement` structurally (the optional `attributes()`
    // scan is how the parser sees the package-qualified `fbc:geneProduct`).
    const association = parseGeneAssociation(associationElement);
    return {
      id: identifierOf(element, 'id'),
      name: identifierOf(element, 'name'),
      path: element.path(),
      lower: resolve(fbcAttribute(element, 'lowerFluxBound')),
      upper: resolve(fbcAttribute(element, 'upperFluxBound')),
      association,
      associationXml: associationElement === null ? null : associationElement.toXmlString(),
      associationId:
        associationElement === null ? null : (fbcAttribute(associationElement, 'id') ?? null),
    };
  });

  const activeObjective =
    objectivesList === null ? null : fbcAttribute(objectivesList, 'activeObjective');
  const objectives: FbcObjectiveData[] = itemsOf(objectivesList).map((element) => ({
    id: fbcAttribute(element, 'id') ?? identifierOf(element, 'id'),
    name: fbcAttribute(element, 'name'),
    boundType: fbcAttribute(element, 'type'),
    active:
      activeObjective !== null &&
      activeObjective === (fbcAttribute(element, 'id') ?? identifierOf(element, 'id')),
    path: element.path(),
    fluxObjectives: itemsOf(listChild(element, 'listOfFluxObjectives')).map((flux) => ({
      reaction: fbcAttribute(flux, 'reaction'),
      coefficient: fbcAttribute(flux, 'coefficient'),
      path: flux.path(),
    })),
  }));

  const geneProducts: GeneProductData[] = itemsOf(geneProductsList).map((element) => ({
    id: fbcAttribute(element, 'id') ?? identifierOf(element, 'id'),
    label: fbcAttribute(element, 'label'),
    name: fbcAttribute(element, 'name'),
    associatedSpecies: fbcAttribute(element, 'associatedSpecies'),
    path: element.path(),
  }));

  return { present, strict, parameters, species, reactions, objectives, geneProducts };
}
