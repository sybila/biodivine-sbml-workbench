/**
 * The "Copy share link" dialog (workbench spec, section 8 F-SHARE, P2; task C10.1.2).
 *
 * The dialog computes the share link of the open document (the store's `computeShareLink()`:
 * serialise → gzip → the 200 KB-compressed threshold of decision D58 → the `#share-` fragment of
 * decision D59) and shows:
 *
 *  - **accepted**: the compressed size, the warning that anyone with the link can read the
 *    model (the spec's own requirement), and the link itself in a selectable, read-only field —
 *    the "Copy" button writes it to the clipboard and falls back to selecting the field with an
 *    honest note when the browser refuses (the clipboard API needs a permission the page may not
 *    have; the field always works);
 *  - **refused** (over the threshold): the refusal WITH THE COMPRESSED SIZE SHOWN, in bytes and
 *    KB, and no link — the spec's "oversized documents are refused with the size shown";
 *  - **error**: the honest failure message.
 *
 * No network request is made or needed: the payload rides the URL fragment, which the browser
 * never sends to a server (spec section 10.3; decision D59). The component is a LAZY chunk (the
 * D34 accounting): it loads with the first click on the File menu's entry, never with the shell.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import styles from './components.module.css';
import { SHARE_LIMIT_BYTES, formatShareSize, type ShareOutcome } from '../lib/shareLink';
import { useWorkbench } from '../state/store';

export function ShareLinkDialog({ onClose }: { onClose: () => void }): React.ReactElement {
  const computeShareLink = useWorkbench((state) => state.computeShareLink);
  const [outcome, setOutcome] = useState<ShareOutcome | 'computing'>('computing');
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const linkFieldRef = useRef<HTMLTextAreaElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let cancelled = false;
    void computeShareLink().then((result) => {
      if (!cancelled) {
        setOutcome(result);
        closeRef.current?.focus();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [computeShareLink]);

  // Escape closes (captured before the app-level handler, as in the other dialogs).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  const copy = useCallback(async () => {
    if (typeof outcome !== 'object' || outcome.status !== 'ok') {
      return;
    }
    try {
      await navigator.clipboard.writeText(outcome.link);
      setCopyState('copied');
    } catch {
      // The clipboard API refused (no permission, no focus): select the field so the user can
      // copy manually — the link is always visible, the copy is a convenience.
      setCopyState('failed');
      linkFieldRef.current?.select();
    }
  }, [outcome]);

  return (
    <div className={styles.dialogBackdrop} data-testid="share-backdrop">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-dialog-title"
        className={styles.dialog}
        data-testid="share-dialog"
      >
        <h2 id="share-dialog-title" className={styles.dialogTitle}>
          Copy share link
        </h2>
        {outcome === 'computing' ? (
          <p data-testid="share-computing">Compressing the document…</p>
        ) : outcome.status === 'ok' ? (
          <div>
            <p data-testid="share-size">
              Compressed size: <strong>{formatShareSize(outcome.compressedBytes)}</strong> (
              {outcome.compressedBytes.toLocaleString('en-US')} bytes — the limit is{' '}
              {SHARE_LIMIT_BYTES.toLocaleString('en-US')} bytes of gzip).
            </p>
            <p data-testid="share-warning">
              <strong>Anyone with this link can read the model.</strong> The whole document rides in
              the URL fragment — it is never sent to a server, but the link itself carries the model
              to whoever you send it to.
            </p>
            <textarea
              ref={linkFieldRef}
              readOnly
              data-testid="share-link-text"
              aria-label="Share link"
              rows={3}
              value={outcome.link}
              onFocus={(event) => event.target.select()}
            />
            <div className={styles.confirmActions}>
              <button type="button" data-testid="share-copy-button" onClick={() => void copy()}>
                {copyState === 'copied' ? 'Copied' : 'Copy link'}
              </button>
              <button type="button" ref={closeRef} data-testid="share-close" onClick={onClose}>
                Close
              </button>
            </div>
            {copyState === 'failed' ? (
              <p data-testid="share-copy-failed">
                The clipboard was refused — the link is selected; copy it manually (Ctrl/Cmd+C).
              </p>
            ) : null}
          </div>
        ) : outcome.status === 'oversized' ? (
          <div>
            <p data-testid="share-oversized">
              This document is too large for a share link: it compresses to{' '}
              <strong>
                {outcome.compressedBytes.toLocaleString('en-US')} bytes (
                {formatShareSize(outcome.compressedBytes)})
              </strong>{' '}
              — the limit is {SHARE_LIMIT_BYTES.toLocaleString('en-US')} bytes of gzip. No link was
              created.
            </p>
            <div className={styles.confirmActions}>
              <button type="button" ref={closeRef} data-testid="share-close" onClick={onClose}>
                Close
              </button>
            </div>
          </div>
        ) : (
          <div>
            <p data-testid="share-error">The share link could not be built: {outcome.message}</p>
            <div className={styles.confirmActions}>
              <button type="button" ref={closeRef} data-testid="share-close" onClick={onClose}>
                Close
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
