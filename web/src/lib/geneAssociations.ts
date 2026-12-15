/**
 * The fbc gene-product association language: a pure parser and printer (task C8; workbench spec
 * section 8 F-PKG, fbc item: "gene products, with gene-product associations rendered as a
 * readable boolean expression (`b3916 or (b1723 and b0001)`)").
 *
 * The stored form is an XML tree of `<fbc:geneProductRef>`, `<fbc:and>` and `<fbc:or>` elements
 * under a reaction's `<fbc:geneProductAssociation>`. {@link parseGeneAssociation} turns that tree
 * into a small AST and {@link formatGeneAssociation} prints the AST as a readable boolean
 * expression over gene labels (falling back to the gene id when a product carries no label).
 *
 * The grammar the package allows (FBC spec, the GeneProductAssociation class): the
 * `geneProductAssociation` element holds exactly ONE expression, which is one `geneProductRef`,
 * one `and` or one `or`; `and`/`or` hold one or more refs or nested `and`/`or`s. Everything the
 * parser cannot read — a container with zero or two expressions, an unknown child element, an
 * empty `and`/`or`, a ref without its `geneProduct` attribute — answers `null`, and the caller
 * shows the stored XML instead. A malformed association therefore degrades to the raw view; it
 * never crashes the fbc view and never renders a wrong expression (the "read a broken document"
 * rule, spec §1).
 *
 * The printer's parentheses follow one rule: **a child is parenthesised when its kind differs
 * from its parent's** — `and` binds tighter than `or` in the printed form, so an `and` under an
 * `or` reads `a or (b and c)` (the spec's own example shape) while same-kind children stay flat
 * (`a and b and c`, `a or b or c`). The unit tests pin this against the library fixture's three
 * associations plus the crafted cases.
 *
 * Attribute reading is namespace-tolerant on purpose: the package qualifies its own attributes
 * (`fbc:geneProduct`), and an unqualified attribute read cannot see them — the parser scans the
 * element's attributes by LOCAL name, the `identifierOf`/layout-walk pattern (API-FINDINGS C1B).
 */

/* -------------------------------------------------------------------------------------------- */
/* The AST                                                                                       */
/* -------------------------------------------------------------------------------------------- */

/** One parsed gene-product association: a boolean combination (`and`/`or`) of refs and nested
 *  combinations, or a single gene reference. */
export type GeneAssociationNode =
  | { kind: 'and'; children: GeneAssociationNode[] }
  | { kind: 'or'; children: GeneAssociationNode[] }
  | { kind: 'ref'; geneProduct: string };

/* -------------------------------------------------------------------------------------------- */
/* The parser                                                                                    */
/* -------------------------------------------------------------------------------------------- */

/** The minimal structural element the parser reads (the wasm `XmlElement`/`OutlineElement`
 *  satisfies it structurally; the unit tests hand-craft plain objects). `attributes()` is optional
 *  — when present, the parser finds package-qualified attributes by local name. */
export interface GeneAssocElement {
  localName(): string;
  attribute(name: string): string | undefined;
  childElements(): GeneAssocElement[];
  attributes?: () => Array<{ name: string; namespaceUri: string; value: string }>;
}

/** Reads one attribute by LOCAL name: the unqualified read first, then a scan of `attributes()`
 *  for a same-local-name entry in a package namespace (the fbc package qualifies its own
 *  attributes; a document may also store them unqualified — both are accepted, any namespace). */
function attributeOf(element: GeneAssocElement, localName: string): string | null {
  const direct = element.attribute(localName);
  if (direct !== undefined && direct.length > 0) {
    return direct;
  }
  if (element.attributes !== undefined) {
    for (const attr of element.attributes()) {
      if (attr.name === localName && attr.value.length > 0) {
        return attr.value;
      }
    }
  }
  return null;
}

/** Parses one association element into the AST, or `null` when the element is absent or carries
 *  anything the grammar does not allow (the caller then shows the stored XML — never a wrong
 *  expression, never a crash). */
export function parseGeneAssociation(
  element: GeneAssocElement | null | undefined,
): GeneAssociationNode | null {
  if (element === null || element === undefined) {
    return null;
  }
  const local = element.localName();
  if (local === 'geneProductAssociation') {
    // The container element: the grammar's expression is its single child. More than one child
    // (or none) is outside the grammar — the raw fallback.
    const children = element.childElements();
    if (children.length !== 1) {
      return null;
    }
    return parseGeneAssociation(children[0]);
  }
  if (local === 'geneProductRef') {
    const geneProduct = attributeOf(element, 'geneProduct');
    return geneProduct === null ? null : { kind: 'ref', geneProduct };
  }
  if (local === 'and' || local === 'or') {
    const children: GeneAssociationNode[] = [];
    for (const child of element.childElements()) {
      const parsed = parseGeneAssociation(child);
      if (parsed === null) {
        // One unreadable child makes the whole association unreadable: printing a PARTIAL
        // expression would claim a meaning the document does not state.
        return null;
      }
      children.push(parsed);
    }
    // The grammar requires at least one child of an `and`/`or` (rule fbc-20510 and friends read
    // the tree as a non-empty combination); an empty one is degenerate — fall back to raw.
    if (children.length === 0) {
      return null;
    }
    return local === 'and' ? { kind: 'and', children } : { kind: 'or', children };
  }
  return null;
}

/* -------------------------------------------------------------------------------------------- */
/* The printer                                                                                   */
/* -------------------------------------------------------------------------------------------- */

/** Prints the AST as a readable boolean expression. `displayName` maps a gene-product id to the
 *  text shown for it (the fbc view passes the label when the product carries one, the id
 *  otherwise — the spec's example shows the labels: `b3916 or (b1723 and b0001)`). A child is
 *  parenthesised when its kind differs from its parent's (the module doc's one rule). */
export function formatGeneAssociation(
  node: GeneAssociationNode,
  displayName: (geneProduct: string) => string,
): string {
  const join = (kind: 'and' | 'or', children: GeneAssociationNode[]): string => {
    const word = kind === 'and' ? ' and ' : ' or ';
    return children
      .map((child) => {
        if (child.kind === 'ref') {
          return displayName(child.geneProduct);
        }
        const inner = join(child.kind, child.children);
        return child.kind === kind ? inner : `(${inner})`;
      })
      .join(word);
  };
  if (node.kind === 'ref') {
    return displayName(node.geneProduct);
  }
  return join(node.kind, node.children);
}
