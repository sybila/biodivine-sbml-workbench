/**
 * The URL-hash routing of the workbench: everything selectable is linkable, because selection is
 * reflected in the URL hash, so the back and forward buttons work within a session. The object
 * selection a route carries is *rendered* by the inspector.
 *
 * The scheme:
 *
 *  - `#/overview` — the model overview dashboard (the default route of an open document);
 *  - `#/group/<js>` — a component group of the navigator (`species`, `compartments`, ...);
 *  - `#/object/<kind>/<id>` — one object, addressed by its component kind and its SBML `id`.
 *    The id is URI-encoded.
 *
 * Anything else — an empty hash, a malformed route, a route naming a group or object the
 * document does not have — falls back to `#/overview` when a document is open, and to no route
 * (the welcome view) when none is. The hash is only ever *assigned*, never replaced, so the
 * browser's back and forward buttons walk the session's navigation history.
 */

/** The dedicated package views. Layout's dedicated drawing lives at `#/layout` instead. A
 *  dedicated view is additive: the package's generic manifest-driven tables stay as they are. */
export const PACKAGE_VIEW_NAMES = ['qual', 'fbc', 'groups', 'comp', 'multi'] as const;
export type PackageViewName = (typeof PACKAGE_VIEW_NAMES)[number];

/** The two UNTYPED packages (render, spatial — untyped in the library, shown as raw XML only).
 *  They get a raw-XML section instead of a typed view, addressed by their own route family
 *  `#/untyped/<name>`.
 *  The navigator offers the entry only when the document DECLARES the package (the outline's
 *  declaration scan classifies the URL as untyped — the same source the overview's badges use). */
export const RAW_PACKAGE_NAMES = ['render', 'spatial'] as const;
export type RawPackageName = (typeof RAW_PACKAGE_NAMES)[number];

/** What the hash points at. */
export type HashRoute =
  | { view: 'welcome' }
  | { view: 'overview' }
  | { view: 'group'; js: string }
  | { view: 'object'; kind: string; id: string }
  | { view: 'objectByPath'; kind: string; path: string }
  | { view: 'network' }
  | { view: 'layout' }
  /** The "About this library" page: `#/about`. It
   *  needs NO open document (the version and the rule table come from the wasm module, not from
   *  a document), so the shell renders it even on the welcome screen. */
  | { view: 'about' }
  /** The document comparison view: `#/diff`. It compares the OPEN document against a second
   *  document loaded in the view; like the other document views it needs an open document (the
   *  shell falls back to the welcome route without one). The view is a lazy-loaded chunk. */
  | { view: 'diff' }
  /** A dedicated package view: `#/package/qual`, `#/package/fbc`, `#/package/groups`,
   *  `#/package/comp`, `#/package/multi`. The route always parses; the VIEW gates on the
   *  document's declaration scan (a route for an undeclared package shows the not-declared
   *  state). */
  | { view: 'package'; name: PackageViewName }
  /** The raw-XML section of one of the two untyped packages: `#/untyped/render`,
   *  `#/untyped/spatial`. The route
   *  always parses; the view gates on the declaration scan like the package views do. */
  | { view: 'untypedPackage'; name: RawPackageName };

/** Parses a `location.hash` into a route. An unparseable hash is the welcome route (the caller
 *  decides whether an open document promotes it to `#/overview`). */
export function parseHash(hash: string): HashRoute {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  if (raw.length === 0) {
    return { view: 'welcome' };
  }
  const parts = raw.split('/').filter((part) => part.length > 0);
  if (parts[0] !== undefined && parts[0] === 'overview' && parts.length === 1) {
    return { view: 'overview' };
  }
  // The network view and the layout drawing: `#/network` and `#/layout`. Neither takes a
  // payload — the views read the open document themselves.
  if (parts[0] === 'network' && parts.length === 1) {
    return { view: 'network' };
  }
  if (parts[0] === 'layout' && parts.length === 1) {
    return { view: 'layout' };
  }
  if (parts[0] === 'about' && parts.length === 1) {
    return { view: 'about' };
  }
  if (parts[0] === 'diff' && parts.length === 1) {
    return { view: 'diff' };
  }
  if (parts[0] === 'package' && parts.length === 2 && parts[1] !== undefined) {
    const name = safeDecode(parts[1]);
    if ((PACKAGE_VIEW_NAMES as readonly string[]).includes(name)) {
      return { view: 'package', name: name as PackageViewName };
    }
  }
  if (parts[0] === 'untyped' && parts.length === 2 && parts[1] !== undefined) {
    const name = safeDecode(parts[1]);
    if ((RAW_PACKAGE_NAMES as readonly string[]).includes(name)) {
      return { view: 'untypedPackage', name: name as RawPackageName };
    }
  }
  if (parts[0] === 'group' && parts.length === 2 && parts[1] !== undefined) {
    return { view: 'group', js: safeDecode(parts[1]) };
  }
  if (
    parts[0] === 'object' &&
    parts.length === 3 &&
    parts[1] !== undefined &&
    parts[2] !== undefined
  ) {
    const last = safeDecode(parts[2]);
    if (last.startsWith('@')) {
      // The path form: objects without an `id` — such as the rules — are addressed by their
      // structural path, URI-encoded into one
      // segment. `@` is the marker; an id can never start with it (SId syntax).
      return { view: 'objectByPath', kind: safeDecode(parts[1]), path: last.slice(1) };
    }
    return { view: 'object', kind: safeDecode(parts[1]), id: last };
  }
  return { view: 'welcome' };
}

function safeDecode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/** The hash string for a route (without the leading `#`; `location.hash = ...` adds it). */
export function formatHash(route: HashRoute): string {
  switch (route.view) {
    case 'welcome':
      return '';
    case 'overview':
      return '#/overview';
    case 'group':
      return `#/group/${encodeURIComponent(route.js)}`;
    case 'object':
      return `#/object/${encodeURIComponent(route.kind)}/${encodeURIComponent(route.id)}`;
    case 'objectByPath':
      // The `@` marker survives encoding (unreserved character); the path's slashes do not.
      return `#/object/${encodeURIComponent(route.kind)}/@${encodeURIComponent(route.path)}`;
    case 'network':
      return '#/network';
    case 'layout':
      return '#/layout';
    case 'about':
      return '#/about';
    case 'diff':
      return '#/diff';
    case 'package':
      return `#/package/${route.name}`;
    case 'untypedPackage':
      return `#/untyped/${route.name}`;
  }
}

/** `true` when two routes address the same place (used to skip no-op hash writes). */
export function sameRoute(a: HashRoute, b: HashRoute): boolean {
  return formatHash(a) === formatHash(b);
}
