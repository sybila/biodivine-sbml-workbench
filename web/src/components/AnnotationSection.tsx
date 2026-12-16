/**
 * The annotation section of the inspector (workbench spec section 8 F-INSPECT "Annotations" and
 * F-EDIT "Edit annotations (P2)"; task C10.3.1).
 *
 * The READ side is task C1B's, moved here unchanged: the RDF statements (`bqbiol:*`/`bqmodel:*`
 * qualifiers) render as qualifier → URI lists with readable namespace labels and identifiers.org
 * links (every link `rel="noopener noreferrer"`, spec section 10.3), the text-valued terms
 * (`dc:creator`, ...) as term → text rows, and the raw `<annotation>` XML in a collapsible
 * `<details>`. Nothing here sanitises or rewrites the stored bytes — the raw view shows the
 * source as it is.
 *
 * The EDIT side is task C10.3.1's (spec section 8 F-EDIT "Edit annotations (P2): add or remove
 * qualifier URIs; edit raw annotation XML as an advanced option"):
 *
 *  - **qualifier add/remove** — each statement row carries a Remove button; the "Add qualifier…"
 *    form offers the two qualifier namespace families (the URI the document already spells when
 *    it has one — `lib/annotations.ts`'s `observedQualifierUri`), a qualifier name (suggestions,
 *    never a gate) and the resource URI. Every change is ONE edit transaction
 *    (`edit.annotationQualifier`): the worker creates or prunes the RDF structure around the
 *    statement, undo restores the previous annotation in one step;
 *  - **raw annotation XML** — the advanced option: a textarea holding the FULL `<annotation>`
 *    element as the raw view shows it. Apply is ONE transaction (`edit.setAnnotation`); a source
 *    that is not well-formed XML is refused by the worker with the parser's message and NOTHING
 *    moves (no history entry, no revision move — the advisor's condition, pinned by
 *    `tests/annotationEdits.test.ts`), shown inline here exactly like the notes editor's
 *    malformed-source refusal. An empty source removes the annotation.
 *
 * The edit controls are hidden on the read-only Level 1/2 documents like every other edit
 * control (the `readOnly` gate the inspector passes down).
 */

import { useState } from 'react';
import styles from '../views/views.module.css';
import { useWorkbench } from '../state/store';
import {
  QUALIFIER_FAMILIES,
  QUALIFIER_SUGGESTIONS,
  observedQualifierUri,
  renderStatement,
} from '../lib/annotations';
import type { ObjectAnnotation } from '../protocol/messages';

/** The raw-XML editor's state: open or closed (the textarea starts from the CURRENT raw XML —
 *  a successful apply moves the revision, which remounts the section with fresh data). */
export function AnnotationSection({
  path,
  annotation,
  readOnly,
}: {
  /** The structural path of the object whose annotation is shown/edited. */
  path: string;
  /** The annotation `read.object` answered (statements, text terms, raw XML). */
  annotation: ObjectAnnotation;
  /** The read-only gate (unmodelled Level 1/2 documents): every edit control hides. */
  readOnly: boolean;
}): React.ReactElement {
  const statements = annotation.rdfStatements.map(renderStatement);
  const editAnnotationQualifier = useWorkbench((state) => state.editAnnotationQualifier);
  const setAnnotation = useWorkbench((state) => state.setAnnotation);
  const [actionError, setActionError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [rawEditing, setRawEditing] = useState(false);
  // The add form's fields.
  const [familyIndex, setFamilyIndex] = useState(0);
  const [qualifier, setQualifier] = useState('');
  const [resource, setResource] = useState('');
  // The raw editor's source and busy flag.
  const [rawSource, setRawSource] = useState('');
  const [applying, setApplying] = useState(false);

  /** Runs one qualifier transaction and reports the outcome (a refusal lands inline; a success
   *  moves the revision, which remounts the section — the forms close with it). */
  const runQualifier = async (
    action: 'add' | 'remove',
    namespaceUri: string,
    name: string,
    uri: string | undefined,
  ) => {
    setActionError(null);
    const outcome = await editAnnotationQualifier({ path }, action, namespaceUri, name, uri);
    if (outcome === null) {
      setActionError(
        'The edit did not complete (the worker recorded an incident and rolled back).',
      );
      return;
    }
    if (!outcome.ok) {
      setActionError(outcome.message);
      return;
    }
    setAdding(false);
    setQualifier('');
    setResource('');
  };

  const applyRaw = async () => {
    setApplying(true);
    setActionError(null);
    const outcome = await setAnnotation({ path }, rawSource);
    setApplying(false);
    if (outcome === null) {
      setActionError(
        'The edit did not complete (the worker recorded an incident and rolled back).',
      );
      return;
    }
    if (!outcome.ok) {
      // The typed refusal: a source that is not well-formed XML, most often. Shown inline;
      // NOTHING was written (no history entry, no revision move — the worker's parse-first
      // discipline), so the textarea keeps the user's source for correction.
      setActionError(outcome.message);
      return;
    }
    setRawEditing(false);
  };

  const family = QUALIFIER_FAMILIES[familyIndex] ?? QUALIFIER_FAMILIES[0];

  return (
    <section aria-label="Annotation">
      <div className={styles.sectionHeader}>
        <h3 className={styles.sectionTitle}>Annotation</h3>
        {!readOnly && !adding && !rawEditing ? (
          <button
            type="button"
            className={styles.showAllButton}
            data-testid="annotation-add-toggle"
            title="Add one qualifier statement (bqbiol/bqmodel) — one undoable edit transaction"
            onClick={() => {
              setActionError(null);
              setAdding(true);
            }}
          >
            Add qualifier…
          </button>
        ) : null}
        {!readOnly && !adding && !rawEditing && annotation.rawXml !== null ? (
          <button
            type="button"
            className={styles.showAllButton}
            data-testid="annotation-raw-edit-toggle"
            title="Advanced: edit the raw <annotation> XML. Apply commits one undoable transaction; a source that is not well-formed XML is refused and nothing moves."
            onClick={() => {
              setActionError(null);
              setRawSource(annotation.rawXml ?? '');
              setRawEditing(true);
            }}
          >
            Edit raw XML…
          </button>
        ) : null}
      </div>
      {actionError !== null ? (
        <p role="alert" className={styles.objectActionError} data-testid="annotation-error">
          {actionError}
        </p>
      ) : null}
      {statements.length === 0 && annotation.annotationTexts.length === 0 ? (
        <p className={styles.inspectorHint}>
          {annotation.rawXml === null
            ? 'No annotation.'
            : 'No RDF statements; the raw annotation XML is below.'}
        </p>
      ) : (
        <>
          {statements.length > 0 ? (
            <dl className={styles.formGrid} data-testid="inspector-rdf">
              {statements.map((statement, index) => (
                <div
                  key={`${statement.qualifier}-${statement.resource}-${index}`}
                  className={styles.formRow}
                >
                  <dt className={styles.formLabel}>
                    <span className={styles.mono}>{statement.qualifierLabel}</span>
                  </dt>
                  <dd className={styles.formValue}>
                    {statement.href !== null ? (
                      <a
                        href={statement.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={statement.resource}
                      >
                        <span className={styles.mono}>{statement.label}</span>
                      </a>
                    ) : (
                      <span className={styles.mono} title={statement.resource}>
                        {statement.label}
                      </span>
                    )}
                    {statement.about !== null ? (
                      <span className={styles.aboutTag} title={`rdf:about ${statement.about}`}>
                        about {statement.about}
                      </span>
                    ) : null}
                    {!readOnly && statement.namespaceUri !== '' ? (
                      <button
                        type="button"
                        className={styles.showAllButton}
                        data-testid="annotation-remove"
                        title={`Remove this ${statement.qualifierLabel} statement — one undoable edit transaction`}
                        onClick={() =>
                          void runQualifier(
                            'remove',
                            statement.namespaceUri,
                            statement.qualifier,
                            statement.resource,
                          )
                        }
                      >
                        Remove
                      </button>
                    ) : null}
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}
          {annotation.annotationTexts.length > 0 ? (
            <dl className={styles.formGrid}>
              {annotation.annotationTexts.map((entry, index) => (
                <div key={`${entry.term}-${index}`} className={styles.formRow}>
                  <dt className={styles.formLabel}>
                    <span className={styles.mono}>{entry.term}</span>
                  </dt>
                  <dd className={styles.formValue}>{entry.text}</dd>
                </div>
              ))}
            </dl>
          ) : null}
        </>
      )}
      {adding ? (
        <div data-testid="annotation-add-form">
          <label className={styles.formLabel} htmlFor="annotation-qualifier-namespace">
            Qualifier namespace
          </label>
          <select
            id="annotation-qualifier-namespace"
            data-testid="annotation-qualifier-namespace"
            value={familyIndex}
            onChange={(event) => setFamilyIndex(Number(event.target.value))}
          >
            {QUALIFIER_FAMILIES.map((entry, index) => (
              <option key={entry.prefix} value={index}>
                {entry.prefix} — {observedQualifierUri(annotation.rdfStatements, entry)}
              </option>
            ))}
          </select>
          <label className={styles.formLabel} htmlFor="annotation-qualifier-name">
            Qualifier
          </label>
          <input
            id="annotation-qualifier-name"
            className={styles.mono}
            data-testid="annotation-qualifier-name"
            list="annotation-qualifier-suggestions"
            value={qualifier}
            placeholder="is, isDescribedBy, ..."
            onChange={(event) => setQualifier(event.target.value)}
          />
          <datalist id="annotation-qualifier-suggestions">
            {QUALIFIER_SUGGESTIONS.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
          <label className={styles.formLabel} htmlFor="annotation-qualifier-resource">
            Resource URI
          </label>
          <input
            id="annotation-qualifier-resource"
            className={styles.mono}
            data-testid="annotation-qualifier-resource"
            value={resource}
            placeholder="urn:miriam:go:0008150, https://identifiers.org/..."
            onChange={(event) => setResource(event.target.value)}
          />
          <div className={styles.settingsActions}>
            <button
              type="button"
              data-testid="annotation-add-apply"
              disabled={qualifier.trim() === '' || resource.trim() === ''}
              onClick={() =>
                void runQualifier(
                  'add',
                  observedQualifierUri(annotation.rdfStatements, family),
                  qualifier.trim(),
                  resource.trim(),
                )
              }
            >
              Add
            </button>
            <button
              type="button"
              data-testid="annotation-add-cancel"
              onClick={() => {
                setAdding(false);
                setQualifier('');
                setResource('');
              }}
            >
              Cancel
            </button>
            <span className={styles.menuHint}>
              Add commits ONE edit transaction — undo (Ctrl/Cmd+Z) restores the previous annotation.
            </span>
          </div>
        </div>
      ) : null}
      {rawEditing ? (
        <div data-testid="annotation-raw-editor">
          <label className={styles.formLabel} htmlFor="annotation-raw-source">
            The full <code>&lt;annotation&gt;</code> element as XML — a source that is not
            well-formed is refused and nothing moves; an empty source removes the annotation.
          </label>
          <textarea
            id="annotation-raw-source"
            className={styles.settingsTextarea}
            rows={10}
            data-testid="annotation-raw-source"
            value={rawSource}
            onChange={(event) => setRawSource(event.target.value)}
          />
          <div className={styles.settingsActions}>
            <button
              type="button"
              data-testid="annotation-raw-apply"
              disabled={applying}
              onClick={() => void applyRaw()}
            >
              Apply
            </button>
            <button
              type="button"
              data-testid="annotation-raw-cancel"
              onClick={() => setRawEditing(false)}
            >
              Cancel
            </button>
            <span className={styles.menuHint}>
              Apply commits ONE edit transaction — undo (Ctrl/Cmd+Z) restores the previous
              annotation.
            </span>
          </div>
        </div>
      ) : null}
      {annotation.rawXml !== null && !rawEditing ? (
        <details className={styles.rawDetails} data-testid="annotation-raw">
          <summary>Raw annotation XML</summary>
          <pre className={styles.xmlBlock}>{annotation.rawXml}</pre>
        </details>
      ) : null}
    </section>
  );
}
