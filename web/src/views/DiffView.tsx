/**
 * The document comparison view (task C10.1.1; workbench spec section 8 F-DIFF, P2).
 *
 * It compares the OPEN document with a SECOND document loaded here — by file picker or by paste.
 * The comparison is the stateless `diff.compare` worker request (decision D56): the worker parses
 * the second document into a TEMPORARY document, extracts a structured object index, diffs it
 * against a read-only index of the open document and frees the temporary one. The open document
 * is never touched — no revision move, no history entry, no autosave, no recent-files write — and
 * the view says so instead of implying otherwise.
 *
 * The matching rules live in the pure `lib/docDiff.ts` (decision D57): objects match by `id`,
 * then `metaid`, then structural path, within their component group; duplicate ids pair
 * positionally and are reported. Attribute-level differences carry the manifest value states
 * honestly: a malformed value shows its raw text with the parse error (the C1B marker pattern),
 * an absent attribute shows as absent, and unknown/raw attributes participate like any other.
 *
 * The view is a lazy boundary (D34's accounting): the diff LOGIC is worker-side, so this chunk
 * carries presentation only.
 */

import { useRef, useState } from 'react';
import styles from './packageViews.module.css';
import { useWorkbench } from '../state/store';
import type { DiffAttributeValue, DiffEntry, DiffResult } from '../protocol/messages';

/** One attribute value as the table shows it: parsed when it parses, raw-with-marker when the
 *  typed read says malformed (the tooltip carries the parse error), raw for untyped, and an
 *  honest "absent" for a side that does not carry the attribute at all. */
function ValueCell({ value }: { value: DiffAttributeValue | null }): React.ReactElement {
  if (value === null) {
    return (
      <span className={styles.empty} title="the attribute is absent on this side">
        — absent —
      </span>
    );
  }
  const typed = value.typed;
  if (typed.state === 'malformed') {
    return (
      <span
        className={styles.malformed}
        data-testid="diff-malformed-value"
        title={`the stored value does not parse: ${typed.error}`}
      >
        ⚠ <span className={styles.malformedText}>{value.raw}</span>
      </span>
    );
  }
  if (typed.state === 'ok') {
    return <span className={styles.mono}>{typed.value === null ? '""' : String(typed.value)}</span>;
  }
  // untyped: the stored text, with its namespace when there is one (the title states it).
  return (
    <span className={styles.mono} title={value.raw.length > 0 ? undefined : '(empty)'}>
      {value.raw.length > 0 ? value.raw : '""'}
    </span>
  );
}

/** The attribute's display name: the local name, with the namespace URI in the tooltip when the
 *  attribute is namespaced (a package attribute — `qual:id`, `fbc:charge`, ...). */
function AttributeName({
  name,
  namespaceUri,
}: {
  name: string;
  namespaceUri: string;
}): React.ReactElement {
  if (namespaceUri.length === 0) {
    return <span className={styles.mono}>{name}</span>;
  }
  return (
    <span className={styles.mono} title={`namespace ${namespaceUri}`}>
      {name}
    </span>
  );
}

/** One matched object's identity as the table shows it: kind, then the best address the object
 *  has — `id`, else `metaid`, else the structural path (the D15 form) — plus the occurrence
 *  marker when the match key is shared (duplicate ids, decision D57). */
function EntryIdentity({ entry }: { entry: DiffEntry }): React.ReactElement {
  const address =
    entry.id !== null ? entry.id : entry.metaid !== null ? `metaid ${entry.metaid}` : entry.path;
  const occurrence =
    entry.groupSize > 1 ? ` (occurrence ${entry.ordinal + 1} of ${entry.groupSize})` : '';
  return (
    <span>
      <span className={styles.badge}>{entry.kind}</span>{' '}
      <span className={styles.mono}>{address}</span>
      {entry.name !== null ? ` — ${entry.name}` : ''}
      {occurrence}
      {entry.definitionPath !== null ? (
        <span className={styles.countLine}> (in model definition {entry.definitionPath})</span>
      ) : null}
    </span>
  );
}

export function DiffView(): React.ReactElement {
  const compareWith = useWorkbench((state) => state.compareWith);
  const leftFileName = useWorkbench((state) => state.document?.fileName ?? null);
  const [pasteText, setPasteText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ kind: string; message: string } | null>(null);
  const [result, setResult] = useState<DiffResult | null>(null);
  const [rightLabel, setRightLabel] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function runCompare(text: string, label: string): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      const response = await compareWith(text);
      if (response.ok) {
        setResult(response.result);
        setRightLabel(label);
      } else {
        // The honest error (the advisor's condition): the parse message as reported, and the
        // app stays exactly as usable as before — the open document was never touched.
        setResult(null);
        setError({ kind: response.error.kind, message: response.error.message });
      }
    } catch {
      setResult(null);
      setError({
        kind: 'internal',
        message: 'the comparison could not be run (worker incident — see the status chip)',
      });
    } finally {
      setBusy(false);
    }
  }

  const hasText = pasteText.trim().length > 0;

  return (
    <div className={styles.view} data-testid="diff-view">
      <div className={styles.header}>
        <h2 className={styles.title}>Compare documents</h2>
        <p className={styles.subtitle}>
          The open document{leftFileName === null ? '' : ` (${leftFileName})`} is the baseline. Load
          a second document below — by file or by pasting its XML. The comparison runs in the worker
          against a temporary copy of the second document: the open document is not changed, gets no
          history entry and is not autosaved.
        </p>
      </div>

      <div className={styles.section} data-testid="diff-loader">
        <h3 className={styles.sectionTitle}>The document to compare with</h3>
        <div className={styles.diffControls}>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xml,.sbml,text/xml,application/xml,application sbml+xml"
            data-testid="diff-file-input"
            className={styles.hiddenFileInput}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = ''; // the same file twice in a row must fire change again
              if (file !== undefined) {
                void file.text().then((text) => {
                  void runCompare(text, file.name);
                });
              }
            }}
          />
          <button
            type="button"
            data-testid="diff-choose-file"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
          >
            Choose file…
          </button>
          <span className={styles.countLine}>or paste the XML below, then Compare.</span>
        </div>
        <textarea
          className={styles.diffPaste}
          data-testid="diff-paste-input"
          aria-label="XML of the document to compare with"
          placeholder="Paste SBML / XML text here…"
          value={pasteText}
          onChange={(event) => setPasteText(event.target.value)}
          rows={6}
        />
        <div className={styles.diffControls}>
          <button
            type="button"
            data-testid="diff-compare-button"
            disabled={busy || !hasText}
            onClick={() => void runCompare(pasteText, 'pasted text')}
          >
            {busy ? 'Comparing…' : 'Compare'}
          </button>
          {result !== null ? (
            <span className={styles.countLine} data-testid="diff-source-name">
              comparing with: {rightLabel}
            </span>
          ) : null}
        </div>
      </div>

      {error !== null ? (
        <div className={styles.section} role="alert" data-testid="diff-error">
          <h3 className={styles.sectionTitle}>The comparison document could not be read</h3>
          {/* The error kind and the parse message as reported — never reworded into a guess,
              never a crash. */}
          <p>
            <span className={styles.badge} data-testid="diff-error-kind">
              {error.kind}
            </span>
          </p>
          <p className={styles.rawXml}>{error.message}</p>
          <p className={styles.countLine}>
            The open document is unaffected; you can load another comparison document.
          </p>
        </div>
      ) : null}

      {result !== null ? (
        <>
          <div className={styles.section} data-testid="diff-facts">
            <h3 className={styles.sectionTitle}>What is being compared</h3>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col" />
                  <th scope="col">Open document (baseline)</th>
                  <th scope="col">Comparison document ({rightLabel})</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">Model</th>
                  <td>
                    {result.left.hasModel ? (
                      <span className={styles.mono}>
                        {result.left.modelId ?? '(no id)'}
                        {result.left.modelName === null ? '' : ` — ${result.left.modelName}`}
                      </span>
                    ) : (
                      <span className={styles.empty}>no &lt;model&gt; element resolved</span>
                    )}
                  </td>
                  <td>
                    {result.right.hasModel ? (
                      <span className={styles.mono}>
                        {result.right.modelId ?? '(no id)'}
                        {result.right.modelName === null ? '' : ` — ${result.right.modelName}`}
                      </span>
                    ) : (
                      <span className={styles.empty}>no &lt;model&gt; element resolved</span>
                    )}
                  </td>
                </tr>
                <tr>
                  <th scope="row">Level / version</th>
                  <td className={styles.mono}>
                    {result.left.level === null ? '?' : result.left.level} /{' '}
                    {result.left.version === null ? '?' : result.left.version}
                  </td>
                  <td className={styles.mono}>
                    {result.right.level === null ? '?' : result.right.level} /{' '}
                    {result.right.version === null ? '?' : result.right.version}
                  </td>
                </tr>
                <tr>
                  <th scope="row">Indexed objects</th>
                  <td className={styles.mono}>{result.left.objectCount}</td>
                  <td className={styles.mono}>{result.right.objectCount}</td>
                </tr>
              </tbody>
            </table>
            <p className={styles.countLine}>
              Objects are matched within their component group by id, then metaid, then structural
              path (decision D57). Attribute differences carry the typed read states: a malformed
              value shows its stored text with the parse error.
            </p>
          </div>

          {result.duplicateIds.length > 0 ? (
            <div className={styles.section} data-testid="diff-duplicates" role="status">
              <h3 className={styles.sectionTitle}>Duplicate identifiers — matched positionally</h3>
              <ul className={styles.plainList}>
                {result.duplicateIds.map((duplicate) => (
                  <li key={`${duplicate.kind}:${duplicate.id}`}>
                    <span className={styles.mono}>{duplicate.id}</span> occurs {duplicate.leftCount}
                    × in the baseline and {duplicate.rightCount}× in the comparison document (
                    {duplicate.kind}) — the occurrences were paired in document order; treat those
                    pairings as positional, not semantic.
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className={styles.section} data-testid="diff-counts" role="status">
            <span data-testid="diff-count-added">
              <strong>{result.added.length}</strong> added
            </span>{' '}
            ·{' '}
            <span data-testid="diff-count-removed">
              <strong>{result.removed.length}</strong> removed
            </span>{' '}
            ·{' '}
            <span data-testid="diff-count-changed">
              <strong>{result.changed.length}</strong> changed
            </span>
            <span className={styles.countLine}>
              {' '}
              — counted over the indexed objects (items of the component lists and the model
              itself).
            </span>
          </div>

          {renderEntryTable('Added', 'only in the comparison document', result.added, 'diff-added')}
          {renderEntryTable('Removed', 'only in the open document', result.removed, 'diff-removed')}

          <div className={styles.section} data-testid="diff-changed">
            <h3 className={styles.sectionTitle}>
              Changed ({result.changed.length}) — matched objects with attribute-level differences
            </h3>
            {result.changed.length === 0 ? (
              <p className={styles.empty}>
                Every object present on both sides carries the same attributes — as far as the
                stored text and the typed reads go.
              </p>
            ) : (
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Object</th>
                    <th scope="col">Attribute</th>
                    <th scope="col">Open document</th>
                    <th scope="col">Comparison document</th>
                  </tr>
                </thead>
                <tbody>
                  {result.changed.flatMap((change) =>
                    change.changes.map((attribute, index) => (
                      <tr key={`${change.entry.path}:${attribute.name}:${attribute.namespaceUri}`}>
                        {index === 0 ? (
                          <td rowSpan={change.changes.length} data-testid="diff-changed-object">
                            <EntryIdentity entry={change.entry} />
                          </td>
                        ) : null}
                        <td>
                          <AttributeName
                            name={attribute.name}
                            namespaceUri={attribute.namespaceUri}
                          />
                        </td>
                        <td>
                          <ValueCell value={attribute.left} />
                        </td>
                        <td>
                          <ValueCell value={attribute.right} />
                        </td>
                      </tr>
                    )),
                  )}
                </tbody>
              </table>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}

/** The added/removed tables: identity only (the other side carries nothing to compare
 *  attributes against — an honest table, not a guessed one). */
function renderEntryTable(
  title: string,
  note: string,
  entries: DiffEntry[],
  testId: string,
): React.ReactElement {
  return (
    <div className={styles.section} data-testid={testId}>
      <h3 className={styles.sectionTitle}>
        {title} ({entries.length}) — {note}
      </h3>
      {entries.length === 0 ? (
        <p className={styles.empty}>None.</p>
      ) : (
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Object</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => (
              <tr key={`${entry.path}:${entry.kind}`} data-testid="diff-entry-row">
                <td>
                  <EntryIdentity entry={entry} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
