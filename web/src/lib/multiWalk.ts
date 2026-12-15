/**
 * The multi-package structural walk (task C10.2.2; workbench spec section 8 F-PKG, multi item:
 * "species types, their features and possible values, and the binding sites").
 *
 * Pure, like {@link ./qualWalk | qualWalk.ts} and {@link ./compWalk | compWalk.ts} (decision D39,
 * extended by D63): it walks the minimal element-tree interface and extracts the package content as
 * plain JSON. The worker runs it on the live wasm element tree (`read.multi`); the unit tests run
 * the very same code against the built wasm module AND against an independent regex scan of the
 * fixture text.
 *
 * Every value crosses as the STORED TEXT (`null` when absent): the view parses what it can display
 * and shows what it cannot raw with a marker (the C1B malformed-value pattern), so a single broken
 * attribute never breaks the view (`present: false` is a fact — the honest absent state — never an
 * error).
 *
 * Package-qualified attributes (`multi:id`, `multi:speciesType`, ...) are read by LOCAL name with a
 * namespace-tolerance scan (the `identifierOf`/qual-walk pattern): the unqualified attribute read
 * cannot see them. The tolerance accepts the empty namespace and any URI containing `/multi`, which
 * keeps the walk working across published and unpublished multi URLs.
 *
 * What the walk collects (the four things the spec names, plus the package's two core-object
 * extensions and its MathML extension):
 *
 *  - **species types** — the items of the model-level `multi:listOfSpeciesTypes` (both spellings,
 *    `multi:speciesType` and `multi:bindingSiteSpeciesType`, cross verbatim as `kind`), each with
 *    its `listOfSpeciesTypeInstances` (components), `listOfSpeciesTypeComponentIndexes` (names for
 *    repeated components), `listOfInSpeciesTypeBonds` (bonds between binding sites inside the
 *    type) and `listOfSpeciesFeatureTypes` (the states the components can be in);
 *  - **possible values** — the `multi:possibleSpeciesFeatureValue` items of each feature type's
 *    `listOfPossibleSpeciesFeatureValues` (id, name, numericValue);
 *  - **features** — the `multi:listOfSpeciesFeatures` content of each core species: a recursive
 *    tree of `multi:speciesFeature` (with its `multi:listOfSpeciesFeatureValues` →
 *    `multi:speciesFeatureValue`) and `multi:subListOfSpeciesFeatures` (with their `multi:relation`
 *    grouping);
 *  - **binding sites** — the `multi:listOfOutwardBindingSites` content of each core species
 *    (`multi:outwardBindingSite` with component + bindingStatus), plus the in-species-type bonds
 *    above (the view groups both under "binding sites");
 *  - **compartment annotations** — the compartments carrying `multi:isType` /
 *    `multi:compartmentType` and their `multi:listOfCompartmentReferences` content;
 *  - **ci annotations** — every `ci` element under the model carrying `multi:speciesReference` or
 *    `multi:representationType` (the package's MathML extension, rules multi-10201..10203), each
 *    attributed to the nearest enclosing reaction. The walk reads them off the RAW elements (the
 *    generic element path, as the task brief prescribes) and crosses them verbatim: the view
 *    degrades the formulas carrying them honestly — the library's text verdict flags them as not
 *    losslessly editable, and the workbench's raw-XML view is the sanctioned fallback (spec section
 *    8 F-MATH); the walk never claims an infix rendering for them.
 *
 * Resolution is structural and answers here, worker-free, exactly where it is unambiguous:
 *
 *  - a `multi:speciesType` reference (on a species or on a speciesTypeInstance) is checked against
 *    the ids the walk collected from `listOfSpeciesTypes` — `null` when the attribute is absent,
 *    `true`/`false` for a reference that names a declared species type or not. The partial-model
 *    fixtures (multi_example2 names species types it does not declare — the library README records
 *    it as the negative case of the reference checks) therefore show the honest unresolved marker;
 *  - a species type's `multi:compartment` is checked against the ids of the model's compartments;
 *  - a ci annotation's reaction is the nearest enclosing `reaction` element during the descent
 *    (`null` when the ci sits outside any reaction — honest, never a wrong attribution).
 *
 * Feature-type / component / bond-site / feature-value references are NOT resolved: the library
 * looks a component up four ways inside the species type that has to contain it (instance id,
 * component-index id, the container itself, ...) and a feature type through the species' type
 * chain — that is validation territory (rules multi-214xx), and a read-only view crossing the
 * stored text makes no claim. Recorded in D63.
 *
 * Counting convention (ARCHITECTURE §4h extension, the C8 discipline): one entry per item of
 * `multi:listOfSpeciesTypes` in document order — the same items the library's typed list
 * (`model().species_types()`) holds, which the count test derives independently through
 * `read.list` — and one entry per `multi:speciesFeature` / `multi:possibleSpeciesFeatureValue` /
 * `multi:outwardBindingSite` / `multi:inSpeciesTypeBond` / `multi:compartmentReference` element
 * and per annotated `ci` element, which the count test derives independently from the fixture text.
 * `notes` and `annotation` children (the core SBase payloads) are never features, sites or bonds;
 * any OTHER unexpected child of a package container crosses verbatim with its local name as
 * `kind` — counted, never dropped (the qual-walk discipline for open element sets).
 */

import { findModelElement, identifierOf, type OutlineElement } from './outline';

/* -------------------------------------------------------------------------------------------- */
/* Result shapes (the protocol schemas in messages.ts mirror these)                             */
/* -------------------------------------------------------------------------------------------- */

/** One `<multi:possibleSpeciesFeatureValue>`: one permitted state of a feature type. */
export interface MultiPossibleValueData {
  id: string | null;
  name: string | null;
  /** The `multi:numericValue` attribute: the identifier of the parameter giving the state its
   *  numeric meaning (an SIdRef — crossed as stored text, not resolved; validation territory). */
  numericValue: string | null;
  path: string;
}

/** One `<multi:speciesFeatureType>`: the states a component of its species type can be in. */
export interface MultiFeatureTypeData {
  id: string | null;
  name: string | null;
  /** The `multi:occur` attribute as stored text. */
  occur: string | null;
  path: string;
  possibleValues: MultiPossibleValueData[];
}

/** One `<multi:speciesTypeInstance>`: a component of a species type. */
export interface MultiInstanceData {
  id: string | null;
  name: string | null;
  /** The `multi:speciesType` attribute: the type this component instantiates. */
  speciesType: string | null;
  /** `null` when the attribute is absent, else whether it names a species type declared in this
   *  document (the walk's collected `listOfSpeciesTypes` ids). */
  speciesTypeResolved: boolean | null;
  /** The `multi:compartmentReference` attribute as stored text (an id inside the owning
   *  compartment's `listOfCompartmentReferences` — NOT resolved; recorded in D63). */
  compartmentReference: string | null;
  path: string;
}

/** One `<multi:speciesTypeComponentIndex>`: a name for a component that occurs more than once. */
export interface MultiComponentIndexData {
  id: string | null;
  name: string | null;
  component: string | null;
  identifyingParent: string | null;
  path: string;
}

/** One `<multi:inSpeciesTypeBond>`: a bond between two binding sites inside a species type. */
export interface MultiBondData {
  id: string | null;
  bindingSite1: string | null;
  bindingSite2: string | null;
  path: string;
}

/** One item of `multi:listOfSpeciesTypes` (either spelling — `kind` is the local name verbatim). */
export interface MultiSpeciesTypeData {
  id: string | null;
  name: string | null;
  /** The `multi:compartment` attribute as stored text. */
  compartment: string | null;
  /** `null` when the attribute is absent, else whether it names a compartment of the model. */
  compartmentResolved: boolean | null;
  /** The element's local name verbatim: `speciesType`, `bindingSiteSpeciesType`, or an unknown
   *  name crossed verbatim (counted, never dropped). */
  kind: string;
  path: string;
  instances: MultiInstanceData[];
  componentIndexes: MultiComponentIndexData[];
  bonds: MultiBondData[];
  featureTypes: MultiFeatureTypeData[];
}

/** One `<multi:speciesFeatureValue>`: one value of a species feature. */
export interface MultiFeatureValueData {
  value: string | null;
  path: string;
}

/** One node of a species' `multi:listOfSpeciesFeatures` tree: a `multi:speciesFeature` (with its
 *  values) or a `multi:subListOfSpeciesFeatures` (with its `multi:relation` and nested features).
 *  An unexpected child crosses verbatim with its local name as `kind`. */
export interface MultiFeatureNodeData {
  kind: string;
  id: string | null;
  name: string | null;
  /** speciesFeature: the `multi:speciesFeatureType` it states (stored text, not resolved — D63). */
  speciesFeatureType: string | null;
  /** speciesFeature: the `multi:occur` attribute as stored text. */
  occur: string | null;
  /** speciesFeature / subList: the `multi:component` attribute as stored text. */
  component: string | null;
  /** subList only: the `multi:relation` attribute as stored text (the state grouping). */
  relation: string | null;
  values: MultiFeatureValueData[];
  /** subList only: the nested feature nodes, in document order. */
  children: MultiFeatureNodeData[];
  path: string;
}

/** One `<multi:outwardBindingSite>`: a binding site of a species, with its binding status. */
export interface MultiOutwardSiteData {
  id: string | null;
  name: string | null;
  /** The `multi:component` attribute as stored text (not resolved — D63). */
  component: string | null;
  /** The `multi:bindingStatus` enum verbatim (`bound` / `unbound` / `either`, or an unknown value
   *  crossed verbatim — the view shows what it cannot parse raw). */
  bindingStatus: string | null;
  path: string;
}

/** One core species carrying multi content: its `multi:speciesType` attribute, its feature tree
 *  and its outward binding sites. A species with none of the three is not in the result. */
export interface MultiSpeciesMultiData {
  speciesId: string | null;
  speciesName: string | null;
  path: string;
  /** The species' `multi:speciesType` attribute as stored text. */
  speciesType: string | null;
  /** `null` when the attribute is absent, else whether it names a species type declared in this
   *  document. */
  speciesTypeResolved: boolean | null;
  features: MultiFeatureNodeData[];
  outwardSites: MultiOutwardSiteData[];
}

/** One `<multi:compartmentReference>`. */
export interface MultiCompartmentRefData {
  id: string | null;
  /** The referenced compartment id as stored text. */
  compartment: string | null;
  path: string;
}

/** One compartment carrying multi content: type annotations and/or compartment references. */
export interface MultiCompartmentAnnotationData {
  compartmentId: string | null;
  compartmentName: string | null;
  /** The `multi:isType` attribute verbatim (a boolean spelled as stored text). */
  isType: string | null;
  /** The `multi:compartmentType` attribute as stored text. */
  compartmentType: string | null;
  references: MultiCompartmentRefData[];
  path: string;
}

/** One `ci` element carrying the package's MathML extension attributes (rules multi-10201..
 *  10203), read off the RAW element. `reactionId` is the nearest enclosing reaction — `null` when
 *  the ci sits outside any reaction (honest, never a wrong attribution). The walk crosses the
 *  attributes verbatim: whether the formula carrying them is losslessly editable as text is the
 *  A3 verdict's answer (`read.math`), not this walk's — the view degrades the formula honestly
 *  (the raw-XML fallback is the sanctioned path; spec section 8 F-MATH). */
export interface MultiCiAnnotationData {
  reactionId: string | null;
  /** The ci's text content, trimmed: the species symbol the formula carries. */
  symbol: string | null;
  speciesReference: string | null;
  representationType: string | null;
  path: string;
}

/** The result of the walk. `present` is `false` when the model carries no multi content at all
 *  (no species-types list, no species with multi content, no compartment annotations, no ci
 *  annotations) — an honest fact (the view then says the package content is absent), never an
 *  error. An EXISTING but empty `listOfSpeciesTypes` container counts as content: the walk reports
 *  `present: true` with empty lists, and the view shows the per-section empty states. */
export interface MultiWalkResult {
  present: boolean;
  speciesTypes: MultiSpeciesTypeData[];
  species: MultiSpeciesMultiData[];
  compartmentAnnotations: MultiCompartmentAnnotationData[];
  ciAnnotations: MultiCiAnnotationData[];
}

/* -------------------------------------------------------------------------------------------- */
/* The walk                                                                                     */
/* -------------------------------------------------------------------------------------------- */

/** Reads one attribute by LOCAL name, accepting it when it is in no namespace or in a namespace
 *  whose URI contains `/multi` (the multi package qualifies its own attributes; the tolerance
 *  keeps the walk working across published and unpublished multi URLs — the qual-walk pattern). */
function multiAttribute(element: OutlineElement, localName: string): string | null {
  for (const attr of element.attributes()) {
    if (attr.name !== localName || attr.value.length === 0) {
      continue;
    }
    if (attr.namespaceUri === '' || attr.namespaceUri.includes('/multi')) {
      return attr.value;
    }
  }
  return null;
}

/** The direct child named `localName` (a package list or container, e.g.
 *  `listOfSpeciesTypes`, `listOfSpeciesFeatures`). */
function listChild(element: OutlineElement, localName: string): OutlineElement | null {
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

/** The items of a package list whose local name is one of `wanted` — the library's typed
 *  accessors filter by element name the same way (a `notes`/`annotation` child is not content). */
function itemsNamed(list: OutlineElement | null, ...wanted: string[]): OutlineElement[] {
  return itemsOf(list).filter((item) => wanted.includes(item.localName()));
}

function possibleValuesOf(featureType: OutlineElement): MultiPossibleValueData[] {
  return itemsNamed(
    listChild(featureType, 'listOfPossibleSpeciesFeatureValues'),
    'possibleSpeciesFeatureValue',
  ).map((value) => ({
    id: multiAttribute(value, 'id') ?? identifierOf(value, 'id'),
    name: multiAttribute(value, 'name'),
    numericValue: multiAttribute(value, 'numericValue'),
    path: value.path(),
  }));
}

function featureTypesOf(speciesType: OutlineElement): MultiFeatureTypeData[] {
  return itemsNamed(listChild(speciesType, 'listOfSpeciesFeatureTypes'), 'speciesFeatureType').map(
    (featureType) => ({
      id: multiAttribute(featureType, 'id') ?? identifierOf(featureType, 'id'),
      name: multiAttribute(featureType, 'name'),
      occur: multiAttribute(featureType, 'occur'),
      path: featureType.path(),
      possibleValues: possibleValuesOf(featureType),
    }),
  );
}

/** One node of a species' feature tree (recursive: a subList nests features, which may nest
 *  subLists). */
function featureNodes(container: OutlineElement | null): MultiFeatureNodeData[] {
  const nodes: MultiFeatureNodeData[] = [];
  for (const child of itemsOf(container)) {
    const localName = child.localName();
    if (localName === 'speciesFeature') {
      nodes.push({
        kind: localName,
        id: multiAttribute(child, 'id') ?? identifierOf(child, 'id'),
        name: multiAttribute(child, 'name'),
        speciesFeatureType: multiAttribute(child, 'speciesFeatureType'),
        occur: multiAttribute(child, 'occur'),
        component: multiAttribute(child, 'component'),
        relation: null,
        values: itemsNamed(
          listChild(child, 'listOfSpeciesFeatureValues'),
          'speciesFeatureValue',
        ).map((value) => ({ value: multiAttribute(value, 'value'), path: value.path() })),
        children: [],
        path: child.path(),
      });
    } else if (localName === 'subListOfSpeciesFeatures') {
      nodes.push({
        kind: localName,
        id: multiAttribute(child, 'id') ?? identifierOf(child, 'id'),
        name: multiAttribute(child, 'name'),
        speciesFeatureType: null,
        occur: null,
        component: multiAttribute(child, 'component'),
        relation: multiAttribute(child, 'relation'),
        values: [],
        children: featureNodes(child),
        path: child.path(),
      });
    } else if (localName !== 'notes' && localName !== 'annotation') {
      // An unexpected child of the feature container: crossed verbatim (counted, never dropped).
      nodes.push({
        kind: localName,
        id: identifierOf(child, 'id'),
        name: identifierOf(child, 'name'),
        speciesFeatureType: null,
        occur: null,
        component: null,
        relation: null,
        values: [],
        children: [],
        path: child.path(),
      });
    }
  }
  return nodes;
}

function outwardSitesOf(species: OutlineElement): MultiOutwardSiteData[] {
  return itemsNamed(listChild(species, 'listOfOutwardBindingSites'), 'outwardBindingSite').map(
    (site) => ({
      id: multiAttribute(site, 'id') ?? identifierOf(site, 'id'),
      name: multiAttribute(site, 'name'),
      component: multiAttribute(site, 'component'),
      bindingStatus: multiAttribute(site, 'bindingStatus'),
      path: site.path(),
    }),
  );
}

/** The recursive descent for the package's MathML extension: every `ci` element under the model
 *  carrying `multi:speciesReference` or `multi:representationType`, attributed to the nearest
 *  enclosing reaction. The attributes are read off the RAW elements (the generic element path). */
function collectCiAnnotations(
  element: OutlineElement,
  reactionId: string | null,
  out: MultiCiAnnotationData[],
): void {
  let currentReaction = reactionId;
  if (element.localName() === 'reaction') {
    currentReaction = identifierOf(element, 'id');
  }
  if (element.localName() === 'ci') {
    const speciesReference = multiAttribute(element, 'speciesReference');
    const representationType = multiAttribute(element, 'representationType');
    if (speciesReference !== null || representationType !== null) {
      const symbol = element.textContent().trim();
      out.push({
        reactionId: currentReaction,
        symbol: symbol.length > 0 ? symbol : null,
        speciesReference,
        representationType,
        path: element.path(),
      });
    }
  }
  for (const child of element.childElements()) {
    collectCiAnnotations(child, currentReaction, out);
  }
}

/** The multi-package content of the document's model, as plain JSON. */
export function walkMulti(root: OutlineElement): MultiWalkResult {
  const model = findModelElement(root);
  if (model === null) {
    return {
      present: false,
      speciesTypes: [],
      species: [],
      compartmentAnnotations: [],
      ciAnnotations: [],
    };
  }

  // The id sets the walk resolves against (collected BEFORE the references that use them, so a
  // reference resolves against the whole document, not against what precedes it).
  const speciesTypesList = listChild(model, 'listOfSpeciesTypes');
  const speciesTypeItems = itemsOf(speciesTypesList);
  const speciesTypeIds = new Set<string>();
  for (const item of speciesTypeItems) {
    const id = multiAttribute(item, 'id') ?? identifierOf(item, 'id');
    if (id !== null) {
      speciesTypeIds.add(id);
    }
  }
  const compartmentItems = itemsOf(listChild(model, 'listOfCompartments'));
  const compartmentIds = new Set<string>();
  for (const compartment of compartmentItems) {
    const id = identifierOf(compartment, 'id');
    if (id !== null) {
      compartmentIds.add(id);
    }
  }

  const resolveSpeciesType = (value: string | null): boolean | null =>
    value === null ? null : speciesTypeIds.has(value);

  // The species types, with their nested content.
  const speciesTypes: MultiSpeciesTypeData[] = speciesTypeItems.map((item) => {
    const compartment = multiAttribute(item, 'compartment');
    return {
      id: multiAttribute(item, 'id') ?? identifierOf(item, 'id'),
      name: multiAttribute(item, 'name'),
      compartment,
      compartmentResolved: compartment === null ? null : compartmentIds.has(compartment),
      kind: item.localName(),
      path: item.path(),
      instances: itemsNamed(
        listChild(item, 'listOfSpeciesTypeInstances'),
        'speciesTypeInstance',
      ).map((instance) => {
        const speciesType = multiAttribute(instance, 'speciesType');
        return {
          id: multiAttribute(instance, 'id') ?? identifierOf(instance, 'id'),
          name: multiAttribute(instance, 'name'),
          speciesType,
          speciesTypeResolved: resolveSpeciesType(speciesType),
          compartmentReference: multiAttribute(instance, 'compartmentReference'),
          path: instance.path(),
        };
      }),
      componentIndexes: itemsNamed(
        listChild(item, 'listOfSpeciesTypeComponentIndexes'),
        'speciesTypeComponentIndex',
      ).map((index) => ({
        id: multiAttribute(index, 'id') ?? identifierOf(index, 'id'),
        name: multiAttribute(index, 'name'),
        component: multiAttribute(index, 'component'),
        identifyingParent: multiAttribute(index, 'identifyingParent'),
        path: index.path(),
      })),
      bonds: itemsNamed(listChild(item, 'listOfInSpeciesTypeBonds'), 'inSpeciesTypeBond').map(
        (bond) => ({
          id: multiAttribute(bond, 'id') ?? identifierOf(bond, 'id'),
          bindingSite1: multiAttribute(bond, 'bindingSite1'),
          bindingSite2: multiAttribute(bond, 'bindingSite2'),
          path: bond.path(),
        }),
      ),
      featureTypes: featureTypesOf(item),
    };
  });

  // The species carrying multi content: the speciesType attribute, the feature tree, or the
  // outward binding sites.
  const species: MultiSpeciesMultiData[] = [];
  for (const item of itemsOf(listChild(model, 'listOfSpecies'))) {
    const speciesType = multiAttribute(item, 'speciesType');
    const featuresList = listChild(item, 'listOfSpeciesFeatures');
    const features = featureNodes(featuresList);
    const outwardSites = outwardSitesOf(item);
    if (speciesType === null && features.length === 0 && outwardSites.length === 0) {
      continue;
    }
    species.push({
      speciesId: identifierOf(item, 'id'),
      speciesName: identifierOf(item, 'name'),
      path: item.path(),
      speciesType,
      speciesTypeResolved: resolveSpeciesType(speciesType),
      features,
      outwardSites,
    });
  }

  // The compartments carrying multi content.
  const compartmentAnnotations: MultiCompartmentAnnotationData[] = [];
  for (const compartment of compartmentItems) {
    const isType = multiAttribute(compartment, 'isType');
    const compartmentType = multiAttribute(compartment, 'compartmentType');
    const references = itemsNamed(
      listChild(compartment, 'listOfCompartmentReferences'),
      'compartmentReference',
    ).map((reference) => ({
      id: multiAttribute(reference, 'id') ?? identifierOf(reference, 'id'),
      compartment: multiAttribute(reference, 'compartment'),
      path: reference.path(),
    }));
    if (isType === null && compartmentType === null && references.length === 0) {
      continue;
    }
    compartmentAnnotations.push({
      compartmentId: identifierOf(compartment, 'id'),
      compartmentName: identifierOf(compartment, 'name'),
      isType,
      compartmentType,
      references,
      path: compartment.path(),
    });
  }

  // The ci annotations (the package's MathML extension), read off the raw elements.
  const ciAnnotations: MultiCiAnnotationData[] = [];
  collectCiAnnotations(model, null, ciAnnotations);

  const present =
    speciesTypesList !== null ||
    speciesTypes.length > 0 ||
    species.length > 0 ||
    compartmentAnnotations.length > 0 ||
    ciAnnotations.length > 0;

  return { present, speciesTypes, species, compartmentAnnotations, ciAnnotations };
}
