/**
 * Package-name helpers for the manifest consumers (workbench spec, section 5.5).
 *
 * The manifest gives every class member the `package` of origin, and the UI shows package
 * attributes only when the document declares that package (`SbmlDocument.packages()` at runtime,
 * decision recorded in `docs/API-FINDINGS.md`, C0-3). Two quirks of the generated manifest are
 * encoded here, both recorded by task A2:
 *
 *  - the package name `mathml` is **not** an SBML package: it names the MathML element layer, so
 *    declarations never gate on it (only the SBML names are checked against `packages()`);
 *  - `core` is the base package: core members are never gated on a declaration.
 */

/** The package names a document can declare and that gate manifest members (SBML names only). */
export const SBML_PACKAGE_NAMES: ReadonlySet<string> = new Set([
  'qual',
  'fbc',
  'comp',
  'layout',
  'groups',
  'multi',
  'distrib',
  'arrays',
  'dyn',
  'req',
  'render',
  'spatial',
]);

/** `true` when a manifest member `package` is an SBML package name whose declaration can gate it.
 *  `core` and `mathml` are never gated. */
export function isGatedPackage(packageName: string): boolean {
  return SBML_PACKAGE_NAMES.has(packageName);
}

/** The set of packages the open document DECLARES, from the outline's namespace-declaration
 *  scan (API-FINDINGS C1-2 — `packages()` is not the declaration source: it lists only typed
 *  packages at known URLs). Shared by the navigator's package sections, the tables' column
 *  gating (task C1B) and the dedicated package views' visibility (task C8, decision D40). */
export function declaredPackagesOf(
  declarations: ReadonlyArray<{ classification: { kind: string; packageName: string | null } }>,
): Set<string> {
  const declared = new Set<string>();
  for (const decl of declarations) {
    if (decl.classification.kind === 'typed' && decl.classification.packageName !== null) {
      declared.add(decl.classification.packageName);
    }
  }
  return declared;
}
