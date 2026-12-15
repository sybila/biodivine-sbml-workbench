/**
 * The raw-XML sections of the two UNTYPED packages (task C8 part 2; workbench spec section 8
 * F-PKG, the render/spatial item: "a raw XML section with the library's `unmodelled-package`
 * explanation", and section 1.2: "Rendering-package styling and Spatial Processes. These are
 * untyped in the library. Show their content only as raw XML").
 *
 * The data is the `read.unmodelledPackage` walk (`lib/unmodelledWalk.ts`): the declaration, the
 * root's package attributes (the `<prefix>:required` flag) and every element in the package's
 * namespace, with its raw XML. The explanation is the workbench's own plain-words text for the
 * library's `unmodelled-package` lint (`lib/issues.ts::unmodelledExplanation` — the same wording
 * the issues panel shows), plus the library's OWN lint message when the open document's issue
 * stream carries one (the lint names what was skipped; the rule table's summary rides along).
 *
 * The view gates on the declaration scan like the package views do (decision D40): a route for an
 * undeclared package gets the honest not-declared state. A document that DECLARES the package but
 * carries no elements in it gets the honest empty state — never an error, never invented content.
 */

import { useEffect, useState } from 'react';
import styles from './packageViews.module.css';
import { useWorkbench } from '../state/store';
import { unmodelledExplanation } from '../lib/issues';
import type { RawPackageName } from '../lib/hashRoute';
import type { UnmodelledResult } from '../protocol/messages';

const TITLES: Record<RawPackageName, string> = {
  render: 'Rendering (render)',
  spatial: 'Spatial Processes (spatial)',
};

export function RawPackageView({ name }: { name: RawPackageName }): React.ReactElement {
  const outline = useWorkbench((state) => state.outline);
  const issues = useWorkbench((state) => state.issues);
  const issuesRevision = useWorkbench((state) => state.issuesRevision);
  const revision = useWorkbench((state) => state.document?.revision ?? null);
  const fetchUnmodelled = useWorkbench((state) => state.fetchUnmodelled);
  const [result, setResult] = useState<UnmodelledResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  // The declaration gate (decision D40): the outline's namespace-declaration scan classifies the
  // URL as this untyped package. The route always parses; an undeclared name gets the honest
  // not-declared state below.
  const declared = (outline?.declarations ?? []).some(
    (decl) => decl.classification.kind === 'untyped' && decl.classification.packageName === name,
  );

  useEffect(() => {
    if (revision === null || !declared) {
      setResult(null);
      setError(null);
      return;
    }
    let cancelled = false;
    setResult(null);
    setError(null);
    void (async () => {
      try {
        const response = await fetchUnmodelled(name);
        if (cancelled) {
          return;
        }
        if (!response.ok) {
          setError(response.error.message);
          return;
        }
        setResult(response.result);
      } catch {
        if (!cancelled) {
          setError('the package content could not be read (worker incident)');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [revision, declared, name, fetchUnmodelled]);

  if (!declared) {
    return (
      <div className={styles.view} data-testid={`untyped-view-undeclared-${name}`}>
        <h2 className={styles.title}>{TITLES[name]}</h2>
        <p className={styles.empty} data-testid="untyped-view-undeclared">
          This document does not declare the <span className={styles.mono}>{name}</span> package
          (the outline's namespace-declaration scan finds no declaration). There is no {name}{' '}
          content to show.
        </p>
      </div>
    );
  }

  // The library's own lint for this package, when the issue stream carries one (the lint names
  // what was skipped; its message and the rule table's summary are the library's own words).
  const lint =
    issues !== null && issuesRevision === revision
      ? (issues.find((issue) => issue.rule === 'unmodelled-package') ?? null)
      : null;

  if (error !== null) {
    return (
      <div className={styles.view} data-testid="untyped-view-error">
        <p>
          The {name} content could not be read: {error}
        </p>
      </div>
    );
  }
  if (result === null) {
    return (
      <div className={styles.view} data-testid="untyped-view-loading">
        <p>Reading the {name} content…</p>
      </div>
    );
  }

  return (
    <div className={styles.view} data-testid="untyped-view">
      <h2 className={styles.title}>{TITLES[name]}</h2>
      <div data-testid="unmodelled-explanation">
        <p>{unmodelledExplanation('unmodelled-package')}</p>
        {lint !== null ? (
          <p className={styles.empty} data-testid="unmodelled-lint" title={lint.rule ?? undefined}>
            The library's <span className={styles.mono}>{lint.rule}</span> report: {lint.message}
            {lint.ruleSummary !== null ? ` (${lint.ruleSummary})` : ''}
          </p>
        ) : null}
      </div>

      {result.url !== null ? (
        <p className={styles.empty} data-testid="untyped-view-url">
          Declared namespace: <span className={styles.mono}>{result.url}</span>
        </p>
      ) : null}

      {result.rootAttributes.length > 0 ? (
        <section className={styles.section} aria-label="Root attributes">
          <h3 className={styles.sectionTitle}>Root attributes</h3>
          <table className={styles.table} data-testid="untyped-root-attributes">
            <thead>
              <tr>
                <th>attribute</th>
                <th>value</th>
              </tr>
            </thead>
            <tbody>
              {result.rootAttributes.map((attr) => (
                <tr key={attr.name} data-testid="untyped-root-attribute-row">
                  <td className={styles.mono}>{attr.name}</td>
                  <td className={styles.mono}>{attr.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}

      <section className={styles.section} aria-label={`${name} content`}>
        <h3 className={styles.sectionTitle}>
          {name} content <span className={styles.badge}>{result.elements.length}</span>
        </h3>
        {result.elements.length === 0 ? (
          <p className={styles.empty} data-testid="untyped-view-no-content">
            The document declares the package but carries no elements in its namespace — there is no
            content to show. (A declaration with{' '}
            <span className={styles.mono}>required="false"</span> and no elements is a valid, if
            unused, declaration.)
          </p>
        ) : (
          result.elements.map((element) => (
            <details key={element.path} data-testid="untyped-element">
              <summary>
                <span className={styles.mono}>{element.name}</span>{' '}
                <span className={styles.empty}>{element.path}</span>
              </summary>
              <pre className={styles.rawXml} data-testid="untyped-element-xml">
                {element.xml}
              </pre>
            </details>
          ))
        )}
      </section>
    </div>
  );
}
