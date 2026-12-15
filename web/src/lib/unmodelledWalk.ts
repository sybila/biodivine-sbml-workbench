/**
 * The unmodelled-package raw-XML walk (task C8 part 2; workbench spec section 8 F-PKG, the
 * render/spatial item: "a raw XML section with the library's `unmodelled-package` explanation",
 * and section 1.2: "Rendering-package styling and Spatial Processes. These are untyped in the
 * library. Show their content only as raw XML").
 *
 * Pure like the other package walks (decision D39 extending D36): the worker runs it on the live
 * wasm element tree (`read.unmodelledPackage`); the unit tests run the very same code against the
 * built wasm module.
 *
 * The walk answers three things the raw section shows:
 *
 *  - the declared URL of the package (the root's namespace declarations that the outline's scan
 *    classified as this untyped package — re-derived here so the walk stands alone);
 *  - the root's attributes in the package's namespace (the `<prefix>:required` flag and any
 *    other namespaced attribute the root carries);
 *  - every element ANYWHERE in the document whose namespace URI is the package's — with its
 *    structural path and its serialized subtree. A document that declares the package but carries
 *    no elements in it answers an empty `elements` list (the honest empty state: "declared, no
 *    content found"), never an error.
 *
 * The namespace match is the declaration classification's own spelling
 * ({@link ./outline | outline.ts}'s `untypedPackageOfUrl`), so what the navigator badges "untyped"
 * and what this walk collects can never diverge.
 */

import { untypedPackageOfUrl, type OutlineElement } from './outline';

/* -------------------------------------------------------------------------------------------- */
/* Result shape (the protocol schema in messages.ts mirrors it)                                 */
/* -------------------------------------------------------------------------------------------- */

/** One element of the untyped package, with its raw XML. */
export interface UnmodelledElementData {
  /** The structural path (the D15 `@path` route form's payload). */
  path: string;
  /** The element's local name (the raw section shows it next to the XML). */
  name: string;
  /** The element's serialized subtree. */
  xml: string;
}

/** The result of the walk. */
export interface UnmodelledWalkResult {
  package: 'render' | 'spatial';
  /** `true` when the document DECLARES the package (a namespace declaration classifies as it). */
  declared: boolean;
  /** The first declared URL that classifies as this package (`null` when undeclared). */
  url: string | null;
  /** The root's attributes in the package's namespace (`required` and friends), as stored text. */
  rootAttributes: Array<{ name: string; value: string }>;
  /** Every element of the package in the document, in document order. */
  elements: UnmodelledElementData[];
}

/* -------------------------------------------------------------------------------------------- */
/* The walk                                                                                     */
/* -------------------------------------------------------------------------------------------- */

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

/** The unmodelled-package content of the document: the declaration, the root's package
 *  attributes and every element in the package's namespace. */
export function walkUnmodelled(
  root: OutlineElement,
  pkg: 'render' | 'spatial',
): UnmodelledWalkResult {
  // The declared URLs: the root's own namespace declarations (the outline's scan reads the
  // original text too; the live root carries the same bindings, and a document that declares the
  // package necessarily binds it on the root — the `xmlns:` and `required` spellings both land
  // there in every SBML document the library reads).
  const candidates: string[] = [
    root.namespaceUri(),
    ...root.attributes().map((attr) => attr.namespaceUri),
  ];
  let declaredUrl: string | null = null;
  for (const candidate of candidates) {
    if (candidate.length > 0 && untypedPackageOfUrl(candidate) === pkg) {
      declaredUrl = candidate;
      break;
    }
  }
  // The attribute scan sees the namespace URIs the root's namespaced ATTRIBUTES carry; the
  // declaration scan itself is the outline's job (the navigator's entry gates on it). The element
  // scan below is the authoritative "is there content" answer either way.

  const rootAttributes: Array<{ name: string; value: string }> = [];
  if (declaredUrl !== null) {
    for (const attr of root.attributes()) {
      if (untypedPackageOfUrl(attr.namespaceUri) === pkg) {
        rootAttributes.push({ name: attr.name, value: attr.value });
      }
    }
  }

  const elements: UnmodelledElementData[] = [];
  for (const element of descendants(root)) {
    if (element === root) {
      continue;
    }
    if (untypedPackageOfUrl(element.namespaceUri()) === pkg) {
      elements.push({
        path: element.path(),
        name: element.localName(),
        xml: element.toXmlString(),
      });
    }
  }

  // A document can carry elements in the package's namespace without the root declaring it
  // (unusual, but the walk reports what is THERE). `declared` stays the declaration fact. The
  // walk is model-independent: render/spatial content may sit anywhere in the document.
  const declared = declaredUrl !== null || elements.length > 0;
  return { package: pkg, declared, url: declaredUrl, rootAttributes, elements };
}
