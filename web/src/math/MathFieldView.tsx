/**
 * The inspector's formula field (workbench spec, section 8 F-MATH — the display half; task C3).
 *
 * Fetches the field's formula tree with `read.math` and renders it typeset from the JSON tree
 * (presentation MathML, built with DOM APIs — `renderFormula` never injects markup). The views
 * are a documented pair for now:
 *
 *  - **Typeset** — the rendered MathML (the default);
 *  - **Raw XML** — the stored subtree (also what the not-representable fallback shows, with the
 *    worker's explanation, so a formula the tree cannot represent faithfully never renders as
 *    wrong math);
 *
 * the **infix** control stays a disabled placeholder: formula *editing* is task C5 and needs the
 * A3 bridge over the library's `math::infix` module (task B1), which does not exist yet.
 *
 * Failure isolation (the brief of task C3): a `read.math` failure — a malformed or unrepresentable
 * formula, a worker error — breaks only THIS field: the component shows the failure and the
 * stored XML, and the rest of the object's inspector form is untouched (it comes from the
 * separate `read.object` request).
 */

import { useEffect, useRef, useState } from 'react';
import { useWorkbench } from '../state/store';
import type { MathResult } from '../protocol/messages';
import { renderFormula } from './renderMath';
import styles from './math.module.css';

type FieldState =
  { phase: 'loading' } | { phase: 'ok'; result: MathResult } | { phase: 'error'; message: string };

export interface MathFieldViewProps {
  /** The field name the object's `mathFields` carry (`math`, `kineticLaw.math`, ...). */
  field: string;
  /** The structural path of the OBJECT carrying the field (spec section 4.4): `read.math`
   *  resolves it and walks the field name down to the `<math>` element. */
  path: string;
  /** The stored XML from `read.object` — the fallback while the fetch is in flight, and if it
   *  fails (the field must never be the reason the object looks broken). */
  fallbackXml: string;
}

export function MathFieldView({ field, path, fallbackXml }: MathFieldViewProps) {
  const fetchMath = useWorkbench((state) => state.fetchMath);
  const labelMode = useWorkbench((state) => state.labelMode);
  const [state, setState] = useState<FieldState>({ phase: 'loading' });
  const [view, setView] = useState<'typeset' | 'raw'>('typeset');
  const renderedRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    setState({ phase: 'loading' });
    void (async () => {
      try {
        const result = await fetchMath({ path, field });
        if (!live) {
          return;
        }
        setState(
          result.ok
            ? { phase: 'ok', result: result.result }
            : { phase: 'error', message: result.error.message },
        );
      } catch {
        // A crash or timeout: the supervisor recorded the incident; this field falls back.
        if (live) {
          setState({ phase: 'error', message: 'the formula request failed (worker incident)' });
        }
      }
    })();
    return () => {
      live = false;
    };
  }, [fetchMath, path, field]);

  // The typeset surface: rebuilt from the tree whenever the result, the label mode or the view
  // changes. The renderer builds DOM nodes (no `innerHTML`), so this insertion is injection-free
  // by construction (spec section 10.3).
  useEffect(() => {
    const container = renderedRef.current;
    if (container === null) {
      return;
    }
    container.replaceChildren();
    if (
      view !== 'typeset' ||
      state.phase !== 'ok' ||
      !state.result.representable ||
      state.result.tree === null
    ) {
      return;
    }
    container.append(renderFormula(state.result.tree, { labelMode }));
  }, [state, labelMode, view]);

  const xml = state.phase === 'ok' ? state.result.xml : fallbackXml;
  const typesetVisible =
    view === 'typeset' &&
    state.phase === 'ok' &&
    state.result.representable &&
    state.result.tree !== null;

  return (
    <div data-testid={`math-field-${field}`}>
      <div className={styles.toolbar} role="group" aria-label={`Formula views for ${field}`}>
        <button
          type="button"
          className={
            view === 'typeset'
              ? `${styles.viewButton} ${styles.viewButtonActive}`
              : styles.viewButton
          }
          aria-pressed={view === 'typeset'}
          onClick={() => setView('typeset')}
        >
          Typeset
        </button>
        <button
          type="button"
          className={
            view === 'raw' ? `${styles.viewButton} ${styles.viewButtonActive}` : styles.viewButton
          }
          aria-pressed={view === 'raw'}
          onClick={() => setView('raw')}
        >
          Raw XML
        </button>
        {/* The infix editing control is task C5's (it needs the A3 bridge over the library's
            `math::infix` module, task B1). A disabled control with the honest reason beats a
            missing one. */}
        <button
          type="button"
          className={styles.infixPlaceholder}
          disabled
          title="Formula editing in the infix syntax lands with task C5 (it needs the library's math::infix module, task B1)."
        >
          Infix ✎
        </button>
      </div>

      {typesetVisible ? (
        <div className={styles.rendered} ref={renderedRef} data-testid="math-rendered" />
      ) : null}

      {state.phase === 'loading' && view === 'typeset' ? (
        <p className={styles.fallback}>Loading the formula…</p>
      ) : null}

      {view === 'typeset' && state.phase === 'ok' && !state.result.representable ? (
        <p className={styles.fallback} data-testid="math-fallback">
          {state.result.reason ??
            'This formula has no typeset form the workbench can render faithfully.'}
        </p>
      ) : null}

      {view === 'typeset' && state.phase === 'error' ? (
        <p className={styles.fallback} data-testid="math-error">
          The formula could not be fetched: {state.message}. Showing the stored XML instead.
        </p>
      ) : null}

      {view === 'raw' ||
      (view === 'typeset' &&
        (state.phase === 'error' || (state.phase === 'ok' && !state.result.representable))) ? (
        <pre className={styles.rawBlock} data-testid="math-raw">
          {xml}
        </pre>
      ) : null}
    </div>
  );
}
