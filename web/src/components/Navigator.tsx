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

import { useEffect, useRef, useState } from 'react';
import styles from './components.module.css';
import { useWorkbench } from '../state/store';
import type { HashRoute } from '../lib/hashRoute';
import type { OutlineGroup, SearchMatch } from '../protocol/messages';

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
}: {
  outline: ReturnType<typeof useWorkbench.getState>['outline'];
  route: HashRoute;
  onNavigate: (route: HashRoute) => void;
  fileName: string | null;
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
  const groupButton = (group: OutlineGroup) => (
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
      </button>
    </li>
  );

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
          </button>
        </li>
      </ul>

      {coreGroups.length > 0 ? (
        <>
          <h3 className={styles.outlineSection}>Core components</h3>
          <ul className={styles.outlineList}>{coreGroups.map(groupButton)}</ul>
        </>
      ) : null}

      {declaredPackages.map((decl) => {
        const name = decl.classification.packageName ?? decl.url;
        const groups = outline.groups.filter((group) => group.packageName === name);
        return (
          <section
            key={decl.url}
            className={styles.outlineSectionWrap}
            aria-label={`${name} package`}
          >
            <h3 className={styles.outlineSection}>
              {name} <span className={styles.badgeTyped}>typed</span>
            </h3>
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
            {otherDeclarations.map((decl) => (
              <li key={decl.url} className={styles.outlineItemStatic}>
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
              </li>
            ))}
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
