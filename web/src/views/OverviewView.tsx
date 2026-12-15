/**
 * The model overview (workbench spec, section 8 F-OVERVIEW, in full as of task C1): level and
 * version, model id and name, the declared packages with their required flag and the
 * typed/untyped/not-modelled badge of section 7.1, the counts per component type, the validation
 * summary, the rendered model notes (sanitised with DOMPurify, section 10.3), the creators and
 * dates from the model annotation when present, and the "What the validator checked" coverage
 * box built from the library's rule table.
 *
 * The honest wording is load-bearing (section 10.3): the app never says a model "is valid"; an
 * empty report means *no issues found by the checks this library implements*, and the coverage
 * box says what those checks are and what they skip.
 */

import { useEffect, useState } from 'react';
import styles from './views.module.css';
import { useWorkbench } from '../state/store';
import { fetchRules, groupRulesByPackage } from '../lib/rules';
import { sanitizeNotes } from '../lib/sanitize';
import { CreateObjectDialog } from '../components/CreateObjectDialog';
import { EnablePackageDialog } from '../components/EnablePackageDialog';
import type { OutlineGroup, RuleInfo } from '../protocol/messages';
import type { HashRoute } from '../lib/hashRoute';

/** The core component kinds the overview's "Create an object" section offers (task C4 part 1).
 *  The group objects are synthetic: a blank document has no `listOfSpecies` yet, and the create
 *  request is what brings the container into existence. Package kinds arrive with C8. */
const CREATABLE_CORE_GROUPS: OutlineGroup[] = [
  { listName: 'listOfSpecies', js: 'species', itemKind: 'species', packageName: 'core', count: 0 },
  {
    listName: 'listOfReactions',
    js: 'reactions',
    itemKind: 'reaction',
    packageName: 'core',
    count: 0,
  },
  {
    listName: 'listOfCompartments',
    js: 'compartments',
    itemKind: 'compartment',
    packageName: 'core',
    count: 0,
  },
  {
    listName: 'listOfParameters',
    js: 'parameters',
    itemKind: 'parameter',
    packageName: 'core',
    count: 0,
  },
];

function severityIcon(severity: string): string {
  if (severity === 'error') return '⛔';
  if (severity === 'warning') return '⚠️';
  return 'ℹ️';
}

export function OverviewView({ route }: { route: HashRoute }) {
  const document = useWorkbench((state) => state.document);
  const issues = useWorkbench((state) => state.issues);
  const issuesRevision = useWorkbench((state) => state.issuesRevision);
  const outline = useWorkbench((state) => state.outline);
  const navigate = useWorkbench((state) => state.navigate);

  const [rules, setRules] = useState<RuleInfo[] | null>(null);
  const [rulesError, setRulesError] = useState<string | null>(null);
  /** The group of the open "Create an object" dialog (task C4 part 1). */
  const [creating, setCreating] = useState<OutlineGroup | null>(null);
  /** The open "Enable a package" dialog (task C8 part 2, spec section 8 F-EDIT). */
  const [enableOpen, setEnableOpen] = useState(false);
  useEffect(() => {
    let live = true;
    fetchRules()
      .then((fetched) => {
        if (live) {
          setRules(fetched);
        }
      })
      .catch((error: unknown) => {
        if (live) {
          setRulesError(error instanceof Error ? error.message : String(error));
        }
      });
    return () => {
      live = false;
    };
  }, []);

  if (document === null) {
    return null;
  }
  const { summary, fileName, revision } = document;
  const levelVersion =
    summary.level === null || summary.version === null
      ? 'the root does not declare a readable level/version'
      : `Level ${summary.level} version ${summary.version}`;

  const counts =
    issues === null
      ? null
      : {
          error: issues.filter((issue) => issue.severity === 'error').length,
          warning: issues.filter((issue) => issue.severity === 'warning').length,
          info: issues.filter((issue) => issue.severity === 'info').length,
        };

  // The `unmodelled-level` lint (spec section 8 F-OPEN: a Level 1 document opens with the
  // library's notice prominent and the views read-only). It arrives in the issue stream — the
  // library has no other channel for it — so the overview reads it from there.
  const unmodelledLevel = issues?.find((issue) => issue.rule === 'unmodelled-level') ?? null;

  const annotationTexts = outline?.annotationTexts ?? [];
  const creators = annotationTexts
    .filter((entry) => entry.term === 'creator')
    .map((entry) => entry.text);
  const dates = annotationTexts
    .filter(
      (entry) =>
        entry.term === 'date' ||
        entry.term === 'created' ||
        entry.term === 'modified' ||
        entry.term === 'issued',
    )
    .map((entry) => `${entry.term}: ${entry.text}`);

  return (
    <div className={styles.views}>
      {unmodelledLevel !== null ? (
        <section
          className={styles.unmodelledNotice}
          role="alert"
          aria-label="Unmodelled level"
          data-testid="unmodelled-level-notice"
        >
          <h2 className={styles.cardTitle}>
            ⚠️ This document declares a level the library does not model
          </h2>
          {/* The library's own message, verbatim (spec section 8 F-OPEN). */}
          <p data-testid="unmodelled-level-message">{unmodelledLevel.message}</p>
          <p className={styles.coverageNote}>
            The views for this document are <strong>read-only</strong>: no object model resolves for
            it, so there is nothing typed to show and nothing the validator checked. What you see in
            the navigator is the document&apos;s structure, counted structurally.
          </p>
        </section>
      ) : null}

      <section className={styles.card} aria-label="Model overview">
        <h2 className={styles.cardTitle}>Model overview</h2>
        <dl className={styles.kv}>
          <dt>Level and version</dt>
          <dd data-testid="summary-level">{levelVersion}</dd>
          <dt>Model id</dt>
          <dd className={styles.mono} data-testid="summary-model-id">
            {summary.modelId ?? '—'}
          </dd>
          <dt>Model name</dt>
          <dd data-testid="summary-model-name">{summary.modelName ?? '—'}</dd>
          <dt>File</dt>
          <dd>{fileName ?? 'a new blank document'}</dd>
          <dt>Revision</dt>
          <dd>{revision}</dd>
          {creators.length > 0 ? (
            <>
              <dt>Creator{creators.length === 1 ? '' : 's'}</dt>
              <dd data-testid="model-creators">{creators.join('; ')}</dd>
            </>
          ) : null}
          {dates.length > 0 ? (
            <>
              <dt>Dates from the annotation</dt>
              <dd data-testid="model-dates">{dates.join('; ')}</dd>
            </>
          ) : null}
          <dt>Declared packages</dt>
          <dd>
            <PackageBadges />{' '}
            <button
              type="button"
              data-testid="enable-package-open"
              title="Declare one of the ten typed packages on this document (one undoable transaction)"
              onClick={() => setEnableOpen(true)}
            >
              Enable package…
            </button>
          </dd>
        </dl>
      </section>

      <section className={styles.card} aria-label="Component counts">
        <h2 className={styles.cardTitle}>Components</h2>
        {outline === null ? (
          <p data-testid="component-counts">Reading the document structure…</p>
        ) : outline.groups.length === 0 ? (
          <p data-testid="component-counts">
            The document has no component lists
            {outline.model === null ? ' (it resolves no model)' : ''}.
          </p>
        ) : (
          <ul className={styles.countGrid} data-testid="component-counts">
            {outline.groups.map((group) => (
              <li key={group.listName}>
                <button
                  type="button"
                  className={styles.countCell}
                  aria-pressed={route.view === 'group' && route.js === group.js}
                  data-testid={`overview-count-${group.js}`}
                  onClick={() => navigate({ view: 'group', js: group.js })}
                >
                  <span className={styles.countValue}>{group.count}</span>
                  <span className={styles.countLabel}>
                    {group.itemKind}
                    {group.packageName === 'core' ? '' : ` (${group.packageName})`}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* The create entry points of task C4 part 1 (spec section 8 F-EDIT: "Add species/reaction/…").
          The overview carries them because a BLANK document has no `listOfSpecies`/`listOfReactions`
          group yet — the navigator and the tables only show the groups the document HAS, and the
          create request is what brings the container into existence. An unmodelled level stays
          read-only (spec section 8 F-OPEN), so the section hides there. */}
      {summary.hasModel ? (
        <section className={styles.card} aria-label="Create an object">
          <h2 className={styles.cardTitle}>Create an object</h2>
          <div className={styles.createRow} data-testid="create-row">
            {CREATABLE_CORE_GROUPS.map((group) => (
              <button
                key={group.itemKind}
                type="button"
                data-testid={`create-from-overview-${group.itemKind}`}
                onClick={() => setCreating(group)}
              >
                + {group.itemKind}
              </button>
            ))}
          </div>
          <p className={styles.cardHint}>
            Each create is one transaction — undo (Ctrl/Cmd+Z) removes it in one step. Package
            objects are created from their component group&apos;s table once the package is declared
            — use “Enable package…” above to declare one.
          </p>
        </section>
      ) : null}

      <section className={styles.card} aria-label="Validation summary">
        <h2 className={styles.cardTitle}>Validation</h2>
        {issues === null ? (
          <p data-testid="issue-count">
            Validation has not produced results for this revision yet.
          </p>
        ) : issues.length === 0 ? (
          <p className={styles.issueLine} data-testid="issue-count">
            No issues found by the checks this library implements.{' '}
            <a href="#coverage-box">See what was checked.</a>
          </p>
        ) : (
          <p className={styles.issueLine} data-testid="issue-count">
            {issues.length} issue{issues.length === 1 ? '' : 's'} found by the checks this library
            implements
            {counts !== null ? (
              <>
                {' — '}
                {counts.error > 0 ? `${severityIcon('error')} ${counts.error} error` : ''}
                {counts.error > 0 && (counts.warning > 0 || counts.info > 0) ? ', ' : ''}
                {counts.warning > 0 ? `${severityIcon('warning')} ${counts.warning} warning` : ''}
                {counts.warning > 0 && counts.info > 0 ? ', ' : ''}
                {counts.info > 0 ? `${severityIcon('info')} ${counts.info} info` : ''}
              </>
            ) : null}
            {issuesRevision !== null ? ` (revision ${issuesRevision})` : ''}. Open the issues panel
            (status bar) to group, filter and export them.
          </p>
        )}
      </section>

      <section
        className={styles.card}
        id="coverage-box"
        aria-label="What the validator checked"
        data-testid="coverage-box"
      >
        <h2 className={styles.cardTitle}>What the validator checked</h2>
        {rulesError !== null ? (
          <p>The rule table could not be read ({rulesError}).</p>
        ) : rules === null ? (
          <p>Reading the rule table…</p>
        ) : (
          <>
            <p>
              The library implements <strong>{rules.length} rules</strong>, grouped by the package
              they belong to:
            </p>
            <ul className={styles.ruleCoverageList}>
              {groupRulesByPackage(rules).map((entry) => (
                <li key={entry.packageName}>
                  <span className={styles.mono}>{entry.packageName}</span>: {entry.count} rule
                  {entry.count === 1 ? '' : 's'}
                </li>
              ))}
            </ul>
            <p className={styles.coverageNote}>
              It does <strong>not</strong> perform unit-consistency or modelling-practice checks
              (the spec&apos;s `consistency` and `modeling` rules), and it does not model every
              package — the `unmodelled-package` and `unmodelled-level` diagnostics name what was
              skipped for this document. An empty report means{' '}
              <em>no issues found by the checks this library implements</em>, not a guarantee about
              the model.
            </p>
          </>
        )}
      </section>

      {outline?.notesXml !== null && outline?.notesXml !== undefined ? (
        <section className={styles.card} aria-label="Model notes">
          <h2 className={styles.cardTitle}>Model notes</h2>
          {/* Sanitised with DOMPurify before insertion (spec section 10.3: no scripts, no event
              handlers, no external resources). The XSS guard in the e2e suite proves it. */}
          <div
            className={styles.notes}
            data-testid="model-notes"
            dangerouslySetInnerHTML={{ __html: sanitizeNotes(outline.notesXml) }}
          />
        </section>
      ) : null}

      {enableOpen ? <EnablePackageDialog onClose={() => setEnableOpen(false)} /> : null}
      {creating !== null ? (
        <CreateObjectDialog group={creating} onClose={() => setCreating(null)} />
      ) : null}
    </div>
  );
}

/** The declared packages with the required flag and the typed/untyped/not-modelled badge (spec
 *  sections 7.1 and 8 F-OVERVIEW). The source is the outline's namespace-declaration scan — the
 *  library's `packages()` answers only for the packages it types and only for URLs it knows, so
 *  a document declaring an untyped or unknown package would otherwise vanish from the report;
 *  the scan shows every declaration and badges it honestly. */
function PackageBadges() {
  const outline = useWorkbench((state) => state.outline);
  const document = useWorkbench((state) => state.document);
  if (outline === null || document === null) {
    return <span>reading…</span>;
  }
  const relevant = outline.declarations.filter((decl) => decl.classification.kind !== 'core');
  if (relevant.length === 0) {
    return <span>none declared</span>;
  }
  return (
    <ul className={styles.packageList}>
      {relevant.map((decl) => {
        const name = decl.classification.packageName ?? decl.url;
        const declared = document.summary.packages.find(
          (pkg) => pkg.url === decl.url || pkg.name === name,
        );
        const classification = decl.classification;
        return (
          <li key={decl.url} className={styles.packageBadge} data-testid="package-badge">
            <span className={styles.mono}>{name}</span>
            {declared?.version !== null && declared?.version !== undefined
              ? ` v${declared.version}`
              : ''}
            {declared?.required === true ? ' (required)' : ''}{' '}
            {classification.kind === 'typed' ? (
              <span className={styles.badgeTyped}>typed</span>
            ) : classification.kind === 'untyped' ? (
              <span className={styles.badgeUntyped}>untyped (raw XML only)</span>
            ) : (
              <span className={styles.badgeUnknown}>not modelled</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
