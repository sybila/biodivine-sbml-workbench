/**
 * The qual-package structural walk (task C8; workbench spec section 8 F-PKG, qual item).
 *
 * Like {@link ./layoutWalk | layoutWalk.ts}, this module is **pure**: it walks the minimal
 * element-tree interface and extracts the package content as plain JSON — the qualitative species
 * (with their level bounds), every transition with its inputs, outputs and function terms. The
 * worker runs it on the live wasm element tree (`worker/document.ts`, the `read.qual` request);
 * the unit tests run the very same code against the built wasm module.
 *
 * Why a structural walk and not the typed qual classes (decision D39, extending D36): the walk
 * answers for every document the library reads — including documents whose values are malformed —
 * and every value crosses as the STORED TEXT. The view parses what it can display and shows what
 * it cannot parse raw with a marker (the "read a broken document" rule, spec §1; the C1B
 * malformed-value pattern), so a single broken attribute never breaks the view.
 *
 * Package-qualified attributes (`qual:id`, `qual:sign`, ...) are read by LOCAL name with a
 * namespace-tolerance scan (the `identifierOf`/layout-walk pattern, API-FINDINGS C1B): the
 * unqualified attribute read cannot see them. The namespace tolerance accepts the empty namespace
 * and any URI containing `/qual`, which keeps the walk working across the published and
 * unpublished qual URLs.
 *
 * Counting convention (ARCHITECTURE §4h extension, task C8): the walk counts every item of
 * `listOfQualitativeSpecies` / `listOfTransitions` in document order — the same items the library's
 * typed lists (`model().qual_species()`, `model().transitions()`) hold, which the count test
 * derives independently through `read.list`.
 */

import { findModelElement, identifierOf, type OutlineElement } from './outline';

/* -------------------------------------------------------------------------------------------- */
/* Result shapes (the protocol schemas in messages.ts mirror these)                             */
/* -------------------------------------------------------------------------------------------- */

/** One `<qual:qualitativeSpecies>`: every value crosses as the stored text (`null` when absent).
 *  `initialLevel`/`maxLevel`/`constant` are shown raw by the view — a malformed value is displayed
 *  with a marker rather than dropped. */
export interface QualSpeciesData {
  id: string | null;
  name: string | null;
  compartment: string | null;
  maxLevel: string | null;
  initialLevel: string | null;
  constant: string | null;
  path: string;
}

/** One `<qual:input>` / `<qual:output>` of a transition. `sign` is the package's enum verbatim
 *  (`positive`, `negative`, `dual`, `unknown`). */
export interface QualInputData {
  id: string | null;
  qualitativeSpecies: string | null;
  sign: string | null;
  thresholdLevel: string | null;
  transitionEffect: string | null;
  path: string;
}

export interface QualOutputData {
  id: string | null;
  qualitativeSpecies: string | null;
  outputLevel: string | null;
  transitionEffect: string | null;
  path: string;
}

/** One term of a transition's `listOfFunctionTerms`: `kind` discriminates the stored element
 *  (`defaultTerm` — no formula — from `functionTerm` — its `math` child the view fetches through
 *  `read.math` with this term's `path` and the field `math`). An unknown term element crosses
 *  verbatim as its local name and is counted, never dropped. */
export interface QualTermData {
  kind: string;
  resultLevel: string | null;
  path: string;
}

/** One `<qual:transition>`. */
export interface QualTransitionData {
  id: string | null;
  name: string | null;
  path: string;
  inputs: QualInputData[];
  outputs: QualOutputData[];
  terms: QualTermData[];
}

/** The result of the walk. `present` is `false` when the document's model carries no qual lists
 *  at all — an honest fact (the view then says the package content is absent), never an error. */
export interface QualWalkResult {
  present: boolean;
  species: QualSpeciesData[];
  transitions: QualTransitionData[];
}

/* -------------------------------------------------------------------------------------------- */
/* The walk                                                                                     */
/* -------------------------------------------------------------------------------------------- */

/** Reads one attribute by LOCAL name, accepting it when it is in no namespace or in a namespace
 *  whose URI contains `/qual` (the qual package qualifies its own attributes; the tolerance keeps
 *  the walk working across published and unpublished qual URLs — the layout-walk pattern). */
function qualAttribute(element: OutlineElement, localName: string): string | null {
  for (const attr of element.attributes()) {
    if (attr.name !== localName || attr.value.length === 0) {
      continue;
    }
    if (attr.namespaceUri === '' || attr.namespaceUri.includes('/qual')) {
      return attr.value;
    }
  }
  return null;
}

/** The model's direct child named `localName` (a package list, e.g. `listOfQualitativeSpecies`). */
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

/** The qual-package content of the document's model, as plain JSON. */
export function walkQual(root: OutlineElement): Omit<QualWalkResult, 'present'> & {
  present: boolean;
} {
  const model = findModelElement(root);
  if (model === null) {
    return { present: false, species: [], transitions: [] };
  }
  const speciesList = listChild(model, 'listOfQualitativeSpecies');
  const transitionsList = listChild(model, 'listOfTransitions');
  if (speciesList === null && transitionsList === null) {
    return { present: false, species: [], transitions: [] };
  }

  const species: QualSpeciesData[] = itemsOf(speciesList).map((element) => ({
    id: qualAttribute(element, 'id') ?? identifierOf(element, 'id'),
    name: qualAttribute(element, 'name'),
    compartment: qualAttribute(element, 'compartment'),
    maxLevel: qualAttribute(element, 'maxLevel'),
    initialLevel: qualAttribute(element, 'initialLevel'),
    constant: qualAttribute(element, 'constant'),
    path: element.path(),
  }));

  const transitions: QualTransitionData[] = itemsOf(transitionsList).map((element) => ({
    id: qualAttribute(element, 'id') ?? identifierOf(element, 'id'),
    name: qualAttribute(element, 'name'),
    path: element.path(),
    inputs: itemsOf(listChild(element, 'listOfInputs')).map((input) => ({
      id: qualAttribute(input, 'id') ?? identifierOf(input, 'id'),
      qualitativeSpecies: qualAttribute(input, 'qualitativeSpecies'),
      sign: qualAttribute(input, 'sign'),
      thresholdLevel: qualAttribute(input, 'thresholdLevel'),
      transitionEffect: qualAttribute(input, 'transitionEffect'),
      path: input.path(),
    })),
    outputs: itemsOf(listChild(element, 'listOfOutputs')).map((output) => ({
      id: qualAttribute(output, 'id') ?? identifierOf(output, 'id'),
      qualitativeSpecies: qualAttribute(output, 'qualitativeSpecies'),
      outputLevel: qualAttribute(output, 'outputLevel'),
      transitionEffect: qualAttribute(output, 'transitionEffect'),
      path: output.path(),
    })),
    terms: itemsOf(listChild(element, 'listOfFunctionTerms')).map((term) => ({
      kind: term.localName(),
      resultLevel: qualAttribute(term, 'resultLevel'),
      path: term.path(),
    })),
  }));

  return { present: true, species, transitions };
}
