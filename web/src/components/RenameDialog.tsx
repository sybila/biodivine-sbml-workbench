/**
 * The rename refactoring dialog (task C6; workbench spec section 8 F-EDIT: "Rename identifier
 * with refactoring (P1, needs B2): preview the changed sites, then apply as one transaction").
 *
 * The flow:
 *
 *  1. **preview** — the dialog opens by fetching `read.references` for the old identifier (the
 *     A4 bridge's `referencesTo` scan): every reference site is a row, plus the declaration row
 *     (the scan lists references, NOT the declaration — the rename changes declaration + sites,
 *     so the preview is the sites + 1, and the unit test pins that the preview's set EQUALS the
 *     sites `renameSid` reports as changed);
 *  2. **apply** — one `edit.renameSid` transaction: the bridge changes the declaration and every
 *     reference (the MathML `<ci>` texts included) in a single walk; ONE history entry, undoable
 *     in one step;
 *  3. **outcome** — the dialog shows what the rename ACTUALLY reported (`renameSites`), including
 *     the comp chain references with `rewritten: false`, which render as "not rewritten (v1
 *     scope)" (the library's contract: their `new` equals their `old` — a listed site the v1
 *     rename does not write).
 *
 * A refusal is the A4 bridge's marker and NOTHING ELSE: the dialog branches on
 * `detail.rename.kind` (`invalidNewId` / `alreadyTaken` / `unknown`) — see
 * {@link refusalStateOf}, which validates the marker through the protocol schema and never reads
 * the message text to decide the state. A refusal wrote nothing (the bridge checks before it
 * writes): the document stays byte-identical and the dialog stays open.
 */

import { useEffect, useRef, useState } from 'react';
import styles from './components.module.css';
import { useWorkbench } from '../state/store';
import { isValidSId } from '../lib/identifiers';
import {
  renameRefusalSchema,
  type ReferenceSite,
  type RenameSite,
  type WorkerError,
} from '../protocol/messages';

/** The dialog's refusal states, one per marker kind plus the no-marker fallback. */
export type RefusalState =
  | { kind: 'invalidNewId'; value: string; detail: string }
  | { kind: 'alreadyTaken'; value: string }
  | { kind: 'unknown'; value: string }
  | { kind: 'other'; detail: string };

/** Maps a protocol error to the dialog's refusal state — on the A4 MARKER ALONE (the advisor's
 *  condition: a test proves the dialog branches on the marker, never on the message). The marker
 *  is validated through the protocol schema at the point of use; anything else (no marker, a
 *  malformed marker, a non-value error) is the `other` state with the error's message. */
export function refusalStateOf(error: WorkerError | undefined, fallback: string): RefusalState {
  const detail = error?.detail;
  if (typeof detail === 'object' && detail !== null && 'rename' in detail) {
    const parsed = renameRefusalSchema.safeParse((detail as { rename: unknown }).rename);
    if (parsed.success) {
      const refusal = parsed.data;
      switch (refusal.kind) {
        case 'invalidNewId':
          return {
            kind: 'invalidNewId',
            value: refusal.value,
            // The marker's message IS the identifier type's syntax explanation (task A4); the
            // protocol error's message is only the fallback when the marker carries none.
            detail: refusal.message ?? error?.message ?? fallback,
          };
        case 'alreadyTaken':
          return { kind: 'alreadyTaken', value: refusal.value };
        case 'unknown':
          return { kind: 'unknown', value: refusal.value };
      }
    }
  }
  return { kind: 'other', detail: error?.message ?? fallback };
}

/** The outcome summary of a rename (task C6): the changed sites and the comp chain references
 *  the v1 scope lists but does not rewrite. Pure, so the rendering path is unit-testable on
 *  crafted site objects (the advisor's condition for the `rewritten: false` state). */
export interface RenameOutcomeSummary {
  /** The sites whose value changed (`rewritten: true`), declaration first as the bridge orders. */
  changed: RenameSite[];
  /** The sites the rename lists but does not write (`rewritten: false` — `new === old`). */
  notRewritten: RenameSite[];
}

export function summarizeRenameSites(sites: RenameSite[]): RenameOutcomeSummary {
  return {
    changed: sites.filter((site) => site.rewritten),
    notRewritten: sites.filter((site) => !site.rewritten),
  };
}

/** One preview/outcome row's label: the carrying class and what it carries (the attribute's
 *  local name, or the MathML `<ci>` text for a formula identifier). Accepts both site shapes
 *  (the reference site's `kind` and the rename site's `declaration` included). */
export function siteLabel(site: { kind: string; class: string; attribute: string | null }): string {
  const carrier = site.attribute === null ? site.class : `${site.class}.${site.attribute}`;
  return site.kind === 'mathIdentifier' ? `${carrier} — formula identifier (MathML <ci>)` : carrier;
}

export function RenameDialog({
  kind,
  old,
  scope,
  onClose,
}: {
  /** The manifest kind of the object being renamed (the route's `kind`; the dialog shows it). */
  kind: string;
  /** The identifier to rename (the selected object's `id`). */
  old: string;
  /** The structural path of the object being renamed, which decides the identifier namespace
   *  (the main model, or the `comp` model definition that contains the object). */
  scope?: string;
  onClose: () => void;
}): React.ReactElement {
  const fetchReferences = useWorkbench((state) => state.fetchReferences);
  const rename = useWorkbench((state) => state.renameSid);
  const navigate = useWorkbench((state) => state.navigate);

  const [sites, setSites] = useState<ReferenceSite[] | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<RefusalState | null>(null);
  const [outcome, setOutcome] = useState<RenameOutcomeSummary | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // The preview: one `read.references` scan when the dialog opens (a user action — the scan
  // walks the model once; task A4's cost note).
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const result = await fetchReferences(old, scope);
        if (!live) {
          return;
        }
        if (result.ok) {
          setSites(result.result.sites);
        } else {
          setPreviewError(result.error.message);
        }
      } catch {
        if (live) {
          setPreviewError('the request failed (worker incident)');
        }
      }
    })();
    return () => {
      live = false;
    };
  }, [old, scope, fetchReferences]);

  useEffect(() => {
    // Focus lands on the new-identifier input; Escape closes (captured before the app-level
    // handler), the dialog pattern the axe gate holds every dialog to.
    inputRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        if (!busy) {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [busy, onClose]);

  const syntaxError =
    draft.length > 0 && !isValidSId(draft)
      ? `"${draft}" is not a valid SId: it starts with a letter or "_" and continues with letters, digits or "_" (no dots, dashes or colons).`
      : null;

  const apply = (): void => {
    if (busy || syntaxError !== null || draft.length === 0 || draft === old) {
      return;
    }
    setBusy(true);
    setRefusal(null);
    void (async () => {
      try {
        const result = await rename(old, draft, scope);
        if (result === null) {
          setRefusal({
            kind: 'other',
            detail: 'the request failed (a worker incident was recorded).',
          });
          return;
        }
        if (!result.ok) {
          // The marker decides the state — never the message text.
          setRefusal(refusalStateOf(result.error, result.message));
          return;
        }
        const summary = summarizeRenameSites(result.result.renameSites ?? []);
        setOutcome(summary);
        // The selection names the old identifier, which the document no longer has: point it at
        // the renamed object (the store's stale-selection guard stands down when the route moves
        // under it — spec section 4.4's selection contract).
        navigate({ view: 'object', kind, id: draft });
      } finally {
        setBusy(false);
      }
    })();
  };

  const previewCount = sites === null ? null : sites.length + 1; // the sites + the declaration

  return (
    <div className={styles.dialogBackdrop} data-testid="rename-dialog-backdrop">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="rename-dialog-title"
        className={styles.dialog}
        data-testid="rename-dialog"
      >
        <h2 id="rename-dialog-title" className={styles.dialogTitle}>
          Rename <span className={styles.mono}>{old}</span> ({kind})
        </h2>

        {outcome !== null ? (
          <div data-testid="rename-outcome">
            <p data-testid="rename-outcome-summary">
              Renamed <span className={styles.mono}>{old}</span> →{' '}
              <span className={styles.mono}>{draft}</span>: {outcome.changed.length} site
              {outcome.changed.length === 1 ? '' : 's'} changed (the declaration and every
              reference, the formula <span className={styles.mono}>{'<ci>'}</span> texts included).
              Validation re-ran automatically; undo (Ctrl/Cmd+Z) brings the identifier back in one
              step.
            </p>
            {outcome.notRewritten.length > 0 ? (
              <div data-testid="rename-not-rewritten">
                <p>
                  {outcome.notRewritten.length} site
                  {outcome.notRewritten.length === 1 ? '' : 's'} listed but{' '}
                  <strong>not rewritten (v1 scope)</strong> — a{' '}
                  <span className={styles.mono}>comp</span> chain reference whose value resolves in
                  a submodel&apos;s namespace; it keeps its value:
                </p>
                <ul>
                  {outcome.notRewritten.map((site, index) => (
                    <li key={`${site.path}-${index}`} data-testid="rename-not-rewritten-row">
                      <span className={styles.mono}>{siteLabel(site)}</span> keeps{' '}
                      <span className={styles.mono}>{site.old}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <div className={styles.confirmActions}>
              <button type="button" data-testid="rename-close" onClick={onClose}>
                Close
              </button>
            </div>
          </div>
        ) : (
          <div>
            <div data-testid="rename-preview">
              {sites === null ? (
                <p data-testid="rename-preview-loading">
                  {previewError === null
                    ? 'Scanning the document for references…'
                    : `The reference scan failed: ${previewError}`}
                </p>
              ) : (
                <>
                  <p data-testid="rename-preview-count">
                    {previewCount} site{previewCount === 1 ? '' : 's'} will change: the declaration
                    of <span className={styles.mono}>{old}</span> and {sites.length} reference site
                    {sites.length === 1 ? '' : 's'}.
                  </p>
                  <ul className={styles.renameSiteList} data-testid="rename-site-list">
                    <li data-testid="rename-site-row">
                      <span className={styles.mono}>{kind}.id</span> — the declaration (this object)
                    </li>
                    {sites.map((site, index) => (
                      <li key={`${site.path}-${index}`} data-testid="rename-site-row">
                        <span className={styles.mono}>{siteLabel(site)}</span>
                        {site.owner !== null ? (
                          <span className={styles.inspectorHint}>
                            {' '}
                            in {site.owner.id ?? site.owner.kind}
                          </span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>

            <label className={styles.renameLabel} htmlFor="rename-new-id">
              New identifier
            </label>
            <input
              id="rename-new-id"
              ref={inputRef}
              type="text"
              className={styles.fieldInput}
              data-testid="rename-new-id"
              value={draft}
              disabled={busy}
              spellCheck={false}
              placeholder={old}
              onChange={(event) => {
                setDraft(event.target.value);
                setRefusal(null);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  apply();
                }
              }}
            />
            {syntaxError !== null ? (
              <p className={styles.fieldError} role="alert" data-testid="rename-syntax-error">
                {syntaxError}
              </p>
            ) : null}
            {refusal !== null ? (
              <p className={styles.fieldError} role="alert" data-testid="rename-refusal">
                {refusal.kind === 'invalidNewId'
                  ? `The new identifier was refused: ${refusal.detail}`
                  : refusal.kind === 'alreadyTaken'
                    ? `"${refusal.value}" is already taken — the rename refuses a new value that is the id of anything in the document. Choose another.`
                    : refusal.kind === 'unknown'
                      ? `The document has no identifier "${refusal.value}" to rename — it may have changed since the dialog opened. Nothing was written.`
                      : `The rename was refused: ${refusal.detail}`}
              </p>
            ) : null}
            <div className={styles.confirmActions}>
              <button type="button" data-testid="rename-cancel" disabled={busy} onClick={onClose}>
                Cancel
              </button>
              <button
                type="button"
                className={styles.dangerButton}
                data-testid="rename-apply"
                disabled={
                  busy ||
                  sites === null ||
                  syntaxError !== null ||
                  draft.length === 0 ||
                  draft === old
                }
                onClick={apply}
              >
                {busy ? 'Renaming…' : 'Rename'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
