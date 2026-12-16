/**
 * The annotation helpers of the inspector (workbench spec, section 8 F-INSPECT): "Annotations:
 * parse the RDF (`bqbiol:*` and `bqmodel:*` qualifiers) into a qualifier → URI list with readable
 * names for common namespaces. Links go to identifiers.org."
 *
 * The worker's `read.object` ships the RDF statements (qualifier, the qualifier's namespace URI,
 * resource, `rdf:about`); this module turns them into what the UI shows:
 *
 *  - a readable name for the qualifier (its namespace is what tells `bqbiol:isDescribedBy` from
 *    `bqmodel:isAbout` and plain RDF apart);
 *  - an identifiers.org link for the resource URI where a known pattern exists, the URI itself
 *    otherwise — every link opens with `rel="noopener noreferrer"` (spec section 10.3).
 *
 * No network calls happen here or anywhere in the app beyond the user's explicit actions; the
 * identifiers.org mapping is a static pattern table.
 */

/** One rendered annotation statement. */
export interface RenderedStatement {
  qualifier: string;
  /** The readable qualifier label, e.g. `is described by (bqbiol)`. */
  qualifierLabel: string;
  /** The qualifier element's namespace URI (what tells `bqbiol:is` from plain RDF apart); the
   *  editor's Remove button addresses the statement through it (task C10.3.1). */
  namespaceUri: string;
  resource: string;
  /** The link target: the identifiers.org resolution where known, otherwise the URI itself when
   *  it is an `http`/`https` URL, and `null` for any other URI (a `urn:`, or a scheme a document
   *  could use to run something), which is shown as text. */
  href: string | null;
  /** The short display text of the URI (the last meaningful segment). */
  label: string;
  about: string | null;
}

/** The readable names of the qualifier namespaces the workbench meets in SBML annotations. */
function namespaceLabel(namespaceUri: string): string {
  if (namespaceUri.includes('biology-terms')) {
    return 'bqbiol';
  }
  if (namespaceUri.includes('model-qualifiers')) {
    return 'bqmodel';
  }
  if (namespaceUri.includes('rdf-syntax-ns')) {
    return 'RDF';
  }
  if (namespaceUri.includes('purl.org/dc')) {
    return 'Dublin Core';
  }
  if (namespaceUri.includes('bioprotocols') || namespaceUri.includes('humansbml')) {
    return namespaceUri;
  }
  // An unknown namespace: its last path/fragment segment, which is usually readable.
  const match = /[#/]([^#/]+)[#/]?$/.exec(namespaceUri);
  return match?.[1] ?? namespaceUri;
}

const QUALIFIER_LABELS: Readonly<Record<string, string>> = Object.freeze({
  isDescribedBy: 'is described by',
  isAbout: 'is about',
  isDerivedFrom: 'is derived from',
  isInsertedBy: 'is inserted by',
  isDefinedBy: 'is defined by',
  hasRelatedObject: 'has related object',
  hasPart: 'has part',
  isPartOf: 'is part of',
  usesEntry: 'uses entry',
  hasFbcEntry: 'has fbc entry',
  isControlledBy: 'is controlled by',
  hasCandidatePluginConfiguration: 'has candidate plugin configuration',
});

/** The readable label of one qualifier: the qualifier's own label plus its namespace in
 *  parentheses (`is described by (bqbiol)`). */
export function qualifierLabel(namespaceUri: string, qualifier: string): string {
  const base = QUALIFIER_LABELS[qualifier] ?? qualifier;
  const ns = namespaceLabel(namespaceUri);
  return ns === '' || ns === namespaceUri ? base : `${base} (${ns})`;
}

/** The identifiers.org patterns the annotation resources in SBML models actually use. The first
 *  match wins; `$1`... are the capture groups. */
const IDENTIFIERS_ORG_PATTERNS: ReadonlyArray<[RegExp, string]> = [
  [/^https?:\/\/identifiers\.org\/(.+)$/, 'https://identifiers.org/$1'],
  [/^http:\/\/purl\.obolibrary\.org\/obo\/CHEBI_(\d+)$/, 'https://identifiers.org/chebi/$1'],
  [/^http:\/\/purl\.obolibrary\.org\/obo\/GO_(\d+)$/, 'https://identifiers.org/go/$1'],
  [/^http:\/\/purl\.obolibrary\.org\/obo\/SO_(.+)$/, 'https://identifiers.org/so/$1'],
  [/^http:\/\/www\.kegg\.jp\/entry\/([^/]+)$/, 'https://identifiers.org/kegg.compound/$1'],
  [/^http:\/\/www\.kegg\.jp\/ethics\/([^/]+)$/, 'https://identifiers.org/kegg.enzyme/$1'],
  [
    /^http:\/\/pubchem\.ncbi\.nlm\.nih\.gov\/compound\/(\d+)$/,
    'https://identifiers.org/pubchem.compound/$1',
  ],
  [/^http:\/\/www\.uniprot\.org\/uniprot\/([A-Za-z0-9]+)$/, 'https://identifiers.org/uniprot/$1'],
  [/^http:\/\/biomodels\.net\/SBO\/(SBO_\d+)$/, 'https://identifiers.org/sbo/$1'],
  [/^http:\/\/www\.sbml\.org\/sbml\/level[0-9].*#(\w+)$/, 'https://identifiers.org/$1'],
];

/** The identifiers.org resolution of a resource URI, or `null` when no known pattern matches
 *  (the caller then links the URI itself — still with `rel="noopener noreferrer"`). */
export function identifiersOrgLink(uri: string): string | null {
  for (const [pattern, replacement] of IDENTIFIERS_ORG_PATTERNS) {
    const match = pattern.exec(uri);
    if (match !== null) {
      return uri.replace(pattern, replacement);
    }
  }
  return null;
}

/** `uri` itself when it is an `http` or `https` URL, `null` otherwise. */
export function webLink(uri: string): string | null {
  try {
    const parsed = new URL(uri);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

/** The short display text of a URI: the last meaningful segment (the part after the final `/`,
 *  `#` or `:`), which is what a reader recognises. */
export function shortUriLabel(uri: string): string {
  const segments = uri.split(/[/#:]/).filter((segment) => segment.length > 0);
  return segments[segments.length - 1] ?? uri;
}

/** Renders one RDF statement (from `read.object`'s `annotation.rdfStatements`) for the UI. */
export function renderStatement(statement: {
  qualifier: string;
  namespaceUri: string;
  resource: string;
  about: string | null;
}): RenderedStatement {
  return {
    qualifier: statement.qualifier,
    qualifierLabel: qualifierLabel(statement.namespaceUri, statement.qualifier),
    namespaceUri: statement.namespaceUri,
    resource: statement.resource,
    href: identifiersOrgLink(statement.resource) ?? webLink(statement.resource),
    label: shortUriLabel(statement.resource),
    about: statement.about,
  };
}

/* -------------------------------------------------------------------------------------------- */
/* The annotation editor's inputs (task C10.3.1; spec section 8 F-EDIT "Edit annotations (P2)")   */
/* -------------------------------------------------------------------------------------------- */

/** One qualifier namespace family the add-qualifier form offers. `family` is the substring the
 *  readable label keys off (`namespaceLabel`); `canonical` is the URI a write targets when the
 *  document does not spell the family itself. Documents spell the families with a trailing `/`
 *  OR `#` (both occur in the wild — the cholesterol example carries a `#` bqmodel), so the form
 *  targets the variant the document already uses when it has one ({@link observedQualifierUri}). */
export const QUALIFIER_FAMILIES = Object.freeze([
  Object.freeze({
    prefix: 'bqbiol',
    family: 'biology-qualifiers',
    canonical: 'http://biomodels.net/biology-qualifiers/',
  }),
  Object.freeze({
    prefix: 'bqmodel',
    family: 'model-qualifiers',
    canonical: 'http://biomodels.net/model-qualifiers/',
  }),
] as const);

export type QualifierFamily = (typeof QUALIFIER_FAMILIES)[number];

/** The URI a write into `family` targets: the variant the document's statements already use,
 *  the canonical one otherwise. The readers key off the family substring, so both variants
 *  render under the same label — the write joins the document's spelling, never invents a
 *  second namespace for the same family. */
export function observedQualifierUri(
  statements: ReadonlyArray<{ namespaceUri: string }>,
  family: QualifierFamily,
): string {
  return (
    statements.find((statement) => statement.namespaceUri.includes(family.family))?.namespaceUri ??
    family.canonical
  );
}

/** The qualifier names the form's suggestion list offers: the labels the reader knows
 *  ({@link QUALIFIER_LABELS}) plus the two the qualifier specifications use most. A free-text
 *  input accepts anything — the suggestion list is a convenience, never a gate. */
export const QUALIFIER_SUGGESTIONS: ReadonlyArray<string> = Object.freeze([
  ...Object.keys(QUALIFIER_LABELS),
  'is',
  'hasPart',
]);
