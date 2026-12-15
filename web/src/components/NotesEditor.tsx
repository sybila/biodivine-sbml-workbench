/**
 * The notes editor (workbench spec, section 8 F-EDIT "Edit notes (P1)"; task C9).
 *
 * The spec allows two shapes — "a minimal rich-text editor that produces valid XHTML in the
 * XHTML namespace, or a plain textarea for XHTML source with live preview". This is the LIGHTER
 * allowed shape (decision D45): a plain textarea holding the `<notes>` CONTENT as XHTML source,
 * with a live preview of what the browser will render. The preview is DOMPurify-sanitised with
 * the same `lib/sanitize` rules as the read-only rendering — an unsanitised note is never
 * inserted, not even as a preview (spec section 10.3).
 *
 * Apply is ONE transaction (`edit.setNotes` → one history entry; undo restores the previous
 * notes in one step). The stored bytes are the source as written — sanitising happens at RENDER
 * time, never on the store — so the round trip is the library's own: the helper puts unqualified
 * elements in the XHTML namespace, and serialise → re-open → serialise leaves the content
 * byte-stable (pinned by `tests/workerSetNotes.test.ts`).
 *
 * A source that is not well-formed XML is refused by the worker with the parser's message, shown
 * inline; nothing was written.
 */

import { useState } from 'react';
import styles from './components.module.css';
import { useWorkbench } from '../state/store';
import { sanitizeNotes } from '../lib/sanitize';

/** Strips the `<notes>` wrapper from the serialised notes element, leaving its content — the
 *  source the textarea starts from. `null` (no notes yet) yields ''. */
export function notesContentOf(notesXml: string | null): string {
  if (notesXml === null) {
    return '';
  }
  const open = notesXml.indexOf('>');
  const close = notesXml.lastIndexOf('</notes>');
  if (open === -1 || close === -1 || close < open) {
    // Not the shape we expect (it always is — the worker serialises the element): show it whole
    // rather than lose it.
    return notesXml;
  }
  return notesXml.slice(open + 1, close);
}

export function NotesEditor({
  path,
  initialXml,
  onClose,
}: {
  /** The structural path of the object whose notes are edited (the edit addresses the object;
   *  the helper finds or creates its `<notes>`). */
  path: string;
  /** The current `<notes>` element as XML text (the `read.object` answer), or `null`. */
  initialXml: string | null;
  /** Called when the editor closes (applied or cancelled). */
  onClose: () => void;
}): React.ReactElement {
  const setNotes = useWorkbench((state) => state.setNotes);
  const [source, setSource] = useState(() => notesContentOf(initialXml));
  const [error, setError] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);

  const apply = async () => {
    setApplying(true);
    setError(null);
    const outcome = await setNotes({ path }, source);
    setApplying(false);
    if (outcome === null) {
      setError('The edit did not complete (the worker recorded an incident and rolled back).');
      return;
    }
    if (!outcome.ok) {
      // A typed refusal (a malformed source, most often): shown inline; nothing was written.
      setError(outcome.message);
      return;
    }
    onClose();
  };

  return (
    <div className={styles.notesEditor} data-testid="notes-editor">
      <label className={styles.settingsLabel} htmlFor="notes-source">
        Notes source (XHTML) — the content of the <code>&lt;notes&gt;</code> element:
      </label>
      <textarea
        id="notes-source"
        className={styles.settingsTextarea}
        rows={8}
        value={source}
        data-testid="notes-source"
        onChange={(event) => setSource(event.target.value)}
      />
      <div aria-label="Notes preview" data-testid="notes-preview">
        {/* The preview goes through the SAME sanitiser as the read-only rendering: an unsanitised
            note is never inserted, not even here (spec section 10.3). */}
        <div className={styles.notes} dangerouslySetInnerHTML={{ __html: sanitizeNotes(source) }} />
      </div>
      {error !== null ? (
        <p role="alert" className={styles.notesEditorError} data-testid="notes-editor-error">
          {error}
        </p>
      ) : null}
      <div className={styles.settingsActions}>
        <button
          type="button"
          data-testid="notes-apply"
          disabled={applying}
          onClick={() => void apply()}
        >
          Apply
        </button>
        <button type="button" data-testid="notes-cancel" onClick={onClose}>
          Cancel
        </button>
        <span className={styles.menuHint}>
          Apply commits ONE edit transaction — undo (Ctrl/Cmd+Z) restores the previous notes.
        </span>
      </div>
    </div>
  );
}
