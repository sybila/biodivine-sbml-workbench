/**
 * The navigator (workbench spec, section 7.1, pane 1): the document outline — Model, component
 * groups with counts, package sections that appear only when the document declares the package —
 * and the fuzzy search by id, name or metaid (section 7.1; decision D10: a subsequence/substring
 * match, no dependency).
 *
 * The outline comes from the worker's `read.outline` (the structural walk of `lib/outline.ts`,
 * pinned to the library's typed list lengths by `tests/outlineCounts.test.ts`). Selecting a group
 * or an object writes the URL hash (section 7.2, decision D8); the typed inspector that renders
 * the selection lands with C1B — until then the inspector pane names what is selected.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import styles from './components.module.css';
import { useWorkbench } from '../state/store';
import { groupListNameOfPath } from '../lib/issues';
import {
  PACKAGE_VIEW_NAMES,
  RAW_PACKAGE_NAMES,
  type HashRoute,
  type PackageViewName,
  type RawPackageName,
} from '../lib/hashRoute';
import type { Issue, OutlineGroup, SearchMatch } from '../protocol/messages';

/** The navigator labels of the dedicated package views (task C8; spec section 8 F-PKG). The set
 *  is `PACKAGE_VIEW_NAMES` (the route's); C8B extended both together, and so did C10.2.2 (multi). */
const PACKAGE_VIEW_LABELS: Record<PackageViewName, string> = {
  qual: 'Regulatory graph & transitions',
  fbc: 'Constraint-based analysis',
  groups: 'Groups overview',
  comp: 'Composed models',
  multi: 'Species types & binding sites',
};

/** The navigator labels of the raw-XML sections of the two untyped packages (task C8 part 2;
 *  spec section 8 F-PKG render/spatial, section 1.2). The set is `RAW_PACKAGE_NAMES` (the route's). */
const RAW_PACKAGE_LABELS: Record<RawPackageName, string> = {
  render: 'Raw XML (render)',
  spatial: 'Raw XML (spatial)',
};

interface NavigatorProps {
  onNavigate: (route: HashRoute) => void;
}

/** The search box debounces by this much before asking the worker (the store also guards stale
 *  answers). */
const SEARCH_DEBOUNCE_MS = 200;

export function Navigator({ onNavigate }: NavigatorProps) {
  const document = useWorkbench((state) => state.document);
  const outline = useWorkbench((state) => state.outline);
  const searchResults = useWorkbench((state) => state.searchResults);
  const searchTruncated = useWorkbench((state) => state.searchTruncated);
  const search = useWorkbench((state) => state.search);
  const route = useWorkbench((state) => state.route);
  const issues = useWorkbench((state) => state.issues);

  /** Issue counts per component group (spec section 8 F-VALIDATE: "issue badges in the
   *  navigator groups"). An issue belongs to the group of its element — the FIRST `listOf*`
   *  after the model, so issues on elements nested inside a reaction badge the REACTIONS group,
   *  the table that can show them. The tooltip breaks the count down by rule (cheap, and it
   *  answers "which rules are firing here" without opening the panel). */
  const issueBadges = useMemo(() => issueBadgesByGroup(issues ?? []), [issues]);

  const [query, setQuery] = useState('');
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // A new document clears the search box (the results belong to the old one).
  useEffect(() => {
    setQuery('');
  }, [document?.revision]);

  const onQueryChange = (value: string) => {
    setQuery(value);
    if (debounceRef.current !== null) {
      clearTimeout(debounceRef.current);
    }
    if (value.trim().length === 0) {
      void search('');
      return;
    }
    debounceRef.current = setTimeout(() => void search(value), SEARCH_DEBOUNCE_MS);
  };

  if (document === null) {
    return (
      <div className={styles.navigatorEmpty} data-testid="navigator-empty">
        Open a document to see its outline here.
      </div>
    );
  }

  const searching = searchResults !== null;

  return (
    <div className={styles.navigator} data-testid="navigator">
      <div className={styles.searchBox}>
        <label className={styles.searchLabel} htmlFor="object-search">
          Search
        </label>
        <input
          id="object-search"
          type="search"
          placeholder="id, name or metaid (K)"
          value={query}
          aria-label="Search objects by id, name or metaid"
          data-testid="object-search"
          onChange={(event) => onQueryChange(event.target.value)}
        />
      </div>

      {searching ? (
        <SearchResults
          results={searchResults}
          truncated={searchTruncated}
          query={query}
          onNavigate={onNavigate}
        />
      ) : (
        <Outline
          outline={outline}
          route={route}
          onNavigate={onNavigate}
          fileName={document.fileName}
          issueBadges={issueBadges}
        />
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------------------------- */

function SearchResults({
  results,
  truncated,
  query,
  onNavigate,
}: {
  results: SearchMatch[];
  truncated: boolean;
  query: string;
  onNavigate: (route: HashRoute) => void;
}) {
  return (
    <div className={styles.searchResults} data-testid="search-results">
      <p className={styles.searchSummary}>
        {results.length === 0
          ? `No object matches “${query}”.`
          : `${results.length} match${results.length === 1 ? '' : 'es'}${truncated ? ' (the first 100; keep typing to narrow down)' : ''}.`}
      </p>
      <ul role="list" className={styles.searchList}>
        {results.map((match) => (
          <li key={match.path}>
            <button
              type="button"
              className={styles.searchResult}
              data-testid="search-result"
              onClick={() =>
                match.id !== null
                  ? onNavigate({ view: 'object', kind: match.kind, id: match.id })
                  : undefined
              }
            >
              <span className={styles.resultKind}>{match.kind}</span>
              <span className={styles.mono}>{match.id ?? '(no id)'}</span>
              {match.name !== null ? <span className={styles.resultName}>{match.name}</span> : null}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* -------------------------------------------------------------------------------------------- */

function Outline({
  outline,
  route,
  onNavigate,
  fileName,
  issueBadges,
}: {
  outline: ReturnType<typeof useWorkbench.getState>['outline'];
  route: HashRoute;
  onNavigate: (route: HashRoute) => void;
  fileName: string | null;
  issueBadges: Map<string, IssueGroupBadge>;
}) {
  if (outline === null) {
    return <p className={styles.navigatorEmpty}>Reading the document outline…</p>;
  }

  const coreGroups = outline.groups.filter((group) => group.packageName === 'core');
  // Package sections appear only for packages the document declares (spec section 7.1).
  const declaredPackages = outline.declarations.filter(
    (decl) => decl.classification.kind === 'typed' && decl.classification.packageName !== null,
  );
  const otherDeclarations = outline.declarations.filter(
    (decl) => decl.classification.kind === 'untyped' || decl.classification.kind === 'unknown',
  );

  // List semantics, not ARIA tree: the outline is a flat, always-expanded list of links, and a
  // botched `role="tree"` is worse for keyboard and screen-reader users than an honest list
  // (the axe gate caught exactly that). `aria-current` carries the selection. A true collapsible
  // tree can join with the issue badges of C2, if the design wants one.
  const groupButton = (group: OutlineGroup) => {
    const badge = issueBadges.get(group.listName);
    return (
      <li key={group.listName}>
        <button
          type="button"
          aria-current={route.view === 'group' && route.js === group.js ? 'true' : undefined}
          className={styles.outlineItem}
          data-testid={`group-${group.js}`}
          onClick={() => onNavigate({ view: 'group', js: group.js })}
        >
          <span className={styles.outlineLabel}>{humanise(group.itemKind)}s</span>
          <span className={styles.outlineCount} data-testid={`count-${group.js}`}>
            {group.count}
          </span>
          {badge !== undefined ? (
            <span
              className={styles.outlineIssueBadge}
              data-testid={`issue-badge-${group.js}`}
              title={`${badge.total} issue${badge.total === 1 ? '' : 's'} on this group's elements (${badge.detail})`}
            >
              ⚠ {badge.total}
            </span>
          ) : null}
        </button>
      </li>
    );
  };

  return (
    <div className={styles.outline} aria-label="Document outline" data-testid="outline">
      <p className={styles.outlineFile}>{fileName ?? 'a new blank document'}</p>
      <ul className={styles.outlineList}>
        <li>
          <button
            type="button"
            aria-current={route.view === 'overview' ? 'true' : undefined}
            className={styles.outlineItem}
            data-testid="outline-model"
            onClick={() => onNavigate({ view: 'overview' })}
          >
            <span className={styles.outlineLabel}>
              Model
              {outline.model?.id !== null && outline.model?.id !== undefined ? (
                <span className={`${styles.mono} ${styles.outlineSub}`}>{outline.model.id}</span>
              ) : outline.model === null ? (
                <span className={styles.outlineSub}>the document resolves no model</span>
              ) : null}
            </span>
            {issueBadges.get('(root)') !== undefined ? (
              <span
                className={styles.outlineIssueBadge}
                data-testid="issue-badge-root"
                title={`${issueBadges.get('(root)')?.total} issue${issueBadges.get('(root)')?.total === 1 ? '' : 's'} outside the component groups (${issueBadges.get('(root)')?.detail})`}
              >
                ⚠ {issueBadges.get('(root)')?.total}
              </span>
            ) : null}
          </button>
        </li>
      </ul>

      {coreGroups.length > 0 ? (
        <>
          <h3 className={styles.outlineSection}>Core components</h3>
          <ul className={styles.outlineList}>{coreGroups.map(groupButton)}</ul>
        </>
      ) : null}

      {/* The two view routes of task C7 (F-NET and the F-PKG layout drawing). Always offered:
          a document without reactions or without a layout gets the view's honest empty state —
          the navigator does not gate on facts the views answer better than the outline can. */}
      <h3 className={styles.outlineSection}>Views</h3>
      <ul className={styles.outlineList}>
        <li>
          <button
            type="button"
            aria-current={route.view === 'network' ? 'true' : undefined}
            className={styles.outlineItem}
            data-testid="nav-network"
            onClick={() => onNavigate({ view: 'network' })}
          >
            <span className={styles.outlineLabel}>Reaction network</span>
          </button>
        </li>
        <li>
          <button
            type="button"
            aria-current={route.view === 'layout' ? 'true' : undefined}
            className={styles.outlineItem}
            data-testid="nav-layout"
            onClick={() => onNavigate({ view: 'layout' })}
          >
            <span className={styles.outlineLabel}>Layout drawing</span>
          </button>
        </li>
      </ul>

      {declaredPackages.map((decl) => {
        const name = decl.classification.packageName ?? decl.url;
        const groups = outline.groups.filter((group) => group.packageName === name);
        // The dedicated package view of task C8 (spec section 8 F-PKG): offered ONLY for a
        // package the document declares (the declaration scan — API-FINDINGS C1-2) and only for
        // the three this task builds (C8B extends the set). Decision D40.
        const viewName: PackageViewName | null = (PACKAGE_VIEW_NAMES as readonly string[]).includes(
          name,
        )
          ? (name as PackageViewName)
          : null;
        const dedicatedView = viewName === null ? undefined : PACKAGE_VIEW_LABELS[viewName];
        return (
          <section
            key={decl.url}
            className={styles.outlineSectionWrap}
            aria-label={`${name} package`}
          >
            <h3 className={styles.outlineSection}>
              {name} <span className={styles.badgeTyped}>typed</span>
            </h3>
            {dedicatedView !== undefined ? (
              <ul className={styles.outlineList}>
                <li>
                  <button
                    type="button"
                    aria-current={
                      route.view === 'package' && route.name === name ? 'true' : undefined
                    }
                    className={styles.outlineItem}
                    data-testid={`nav-${name}-view`}
                    onClick={() => {
                      if (viewName !== null) {
                        onNavigate({ view: 'package', name: viewName });
                      }
                    }}
                  >
                    <span className={styles.outlineLabel}>{dedicatedView}</span>
                  </button>
                </li>
              </ul>
            ) : null}
            {groups.length === 0 ? (
              <p className={styles.navigatorEmpty}>declared; no objects of this package found</p>
            ) : (
              <ul className={styles.outlineList}>{groups.map(groupButton)}</ul>
            )}
          </section>
        );
      })}

      {otherDeclarations.length > 0 ? (
        <section aria-label="Other namespace declarations">
          <h3 className={styles.outlineSection}>Other declarations</h3>
          <ul className={styles.outlineList}>
            {otherDeclarations.map((decl) => {
              // The raw-XML sections of task C8 part 2 (spec section 8 F-PKG render/spatial,
              // section 1.2): an untyped declaration the workbench knows how to show raw gets a
              // link; every other declaration stays the honest static badge below.
              const rawName: RawPackageName | null =
                decl.classification.kind === 'untyped' &&
                decl.classification.packageName !== null &&
                (RAW_PACKAGE_NAMES as readonly string[]).includes(decl.classification.packageName)
                  ? (decl.classification.packageName as RawPackageName)
                  : null;
              return (
                <li key={decl.url}>
                  {rawName !== null ? (
                    <button
                      type="button"
                      aria-current={
                        route.view === 'untypedPackage' && route.name === rawName
                          ? 'true'
                          : undefined
                      }
                      className={styles.outlineItem}
                      data-testid={`nav-untyped-${rawName}`}
                      onClick={() => onNavigate({ view: 'untypedPackage', name: rawName })}
                    >
                      <span className={styles.outlineLabel}>{RAW_PACKAGE_LABELS[rawName]}</span>
                      <span className={styles.badgeUntyped}>untyped</span>
                    </button>
                  ) : (
                    <span className={styles.outlineItemStatic}>
                      <span
                        className={
                          decl.classification.kind === 'untyped'
                            ? styles.badgeUntyped
                            : styles.badgeUnknown
                        }
                      >
                        {decl.classification.kind === 'untyped'
                          ? 'untyped (raw XML only)'
                          : 'not modelled'}
                      </span>
                      <span className={`${styles.mono} ${styles.outlineSub}`}>{decl.url}</span>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

/** `species` → `Species` (the group labels name the item class). */
function humanise(kind: string): string {
  return kind.charAt(0).toUpperCase() + kind.slice(1);
}

/** One navigator group's issue badge: the total and a per-rule breakdown for the tooltip. */
export interface IssueGroupBadge {
  total: number;
  detail: string;
}

/** Groups the issues by the component group of their element (the FIRST `listOf*` after the
 *  model — so an issue on a `speciesReference` inside a reaction badges the REACTIONS group, the
 *  table that contains a row for it). Issues on no group at all (the document root, the model —
 *  e.g. the `unmodelled-package` lint) badge the KEY `'(root)'`, shown on the Model item. */
export function issueBadgesByGroup(issues: readonly Issue[]): Map<string, IssueGroupBadge> {
  const byList = new Map<string, Map<string, number>>();
  for (const issue of issues) {
    const listName = groupListNameOfPath(issue.element.path) ?? '(root)';
    const byRule = byList.get(listName);
    if (byRule === undefined) {
      byList.set(listName, new Map([[issue.rule, 1]]));
    } else {
      byRule.set(issue.rule, (byRule.get(issue.rule) ?? 0) + 1);
    }
  }
  const badges = new Map<string, IssueGroupBadge>();
  for (const [listName, byRule] of byList) {
    const total = [...byRule.values()].reduce((sum, count) => sum + count, 0);
    const detail = [...byRule.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([rule, count]) => `${rule} ×${count}`)
      .join(', ');
    badges.set(listName, { total, detail });
  }
  return badges;
}
