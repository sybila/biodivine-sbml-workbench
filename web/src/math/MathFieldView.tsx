/**
 * The inspector's formula field (workbench spec, section 8 F-MATH — display and editing; tasks
 * C3 and C5).
 *
 * Fetches the field's formula with `read.math` (the tree for the typeset view, the stored XML for
 * the fallbacks, and — since task C5 — the A3 bridge's infix verdict) and offers three views:
 *
 *  - **Typeset** — the rendered MathML (the default);
 *  - **Raw XML** — the stored subtree (also what the not-representable fallback and the
 *    not-losslessly-editable refusal show, each with its explanation, so a formula the workbench
 *    cannot carry faithfully never renders or edits as wrong content);
 *  - **Infix** — the CodeMirror formula editor (task C5, `FormulaEditor`): parse-on-keystroke
 *    with the errors underlined at their spans, autocomplete of the in-scope identifiers, a live
 *    typeset preview, and an Apply that commits exactly one transaction.
 *
 * The infix editor opens exactly when the A3 verdict says the formula is losslessly editable as
 * text; otherwise the button routes to the raw-XML view with the explanation (spec section 8
 * F-MATH: "Formulas the printer cannot render losslessly as text open in raw XML mode with an
 * explanation"). The two verdicts are independent: `representable` (C3) says whether the renderer
 * can typeset, `losslesslyEditable` (A3) says whether the text syntax can carry the formula — a
 * `rational` number literal is the former not and the latter yes.
 *
 * Failure isolation (the C3 pattern): a `read.math` failure — a malformed or unrepresentable
 * formula, a worker error — breaks only THIS field: the component shows the failure and the
 * stored XML, and the rest of the object's inspector form is untouched.
 */

import { useEffect, useRef, useState } from 'react';
import { useWorkbench } from '../state/store';
import type { MathResult } from '../protocol/messages';
import { renderFormula } from './renderMath';
import { FormulaEditor } from './FormulaEditor';
import styles from './math.module.css';

type FieldState =
  { phase: 'loading' } | { phase: 'ok'; result: MathResult } | { phase: 'error'; message: string };

type FieldView = 'typeset' | 'raw' | 'infix';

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

/** The explanation shown when the infix editor refuses a formula (task C5): what the verdict
 *  says, in the worker's own words about the offenders. */
function infixRefusalText(result: MathResult): string {
  const infix = result.infix;
  if (infix === null) {
    return (
      'This formula is outside the MathML subset the library models, so it has no text form the ' +
      'workbench could edit; the raw XML is shown instead.'
    );
  }
  const count = infix.offenders.length;
  const where =
    count === 0
      ? 'the printer reports the loss without naming a subtree'
      : `the printer flags ${count} ${count === 1 ? 'subtree' : 'subtrees'} it cannot carry as text (shown below)`;
  return (
    'This formula cannot round-trip losslessly as text: ' +
    where +
    '. The infix editor opens only for formulas the text syntax carries without loss, so the ' +
    'raw XML is shown instead — it remains the honest view of what is stored.'
  );
}

export function MathFieldView({ field, path, fallbackXml }: MathFieldViewProps) {
  const fetchMath = useWorkbench((state) => state.fetchMath);
  const labelMode = useWorkbench((state) => state.labelMode);
  // The revision the field re-fetches on: every transaction (this field's own Apply included)
  // moves it, and the typeset view must show the formula that is stored NOW.
  const revision = useWorkbench((state) => state.document?.revision ?? -1);
  const [state, setState] = useState<FieldState>({ phase: 'loading' });
  const [view, setView] = useState<FieldView>('typeset');
  const [infixRefusal, setInfixRefusal] = useState<string | null>(null);
  const renderedRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    setState({ phase: 'loading' });
    // A revision move (an edit applied anywhere, an undo) closes an open editor: its initial
    // text is stale the moment the document moved under it.
    setView('typeset');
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
  }, [fetchMath, path, field, revision]);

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

  /** The Infix button's action (task C5): open the editor when the A3 verdict says the formula
   *  is losslessly editable as text; otherwise route to the raw-XML view with the explanation. */
  const openInfix = (): void => {
    if (state.phase !== 'ok') {
      return;
    }
    const result = state.result;
    const verdict = result.infix;
    if (verdict !== null && verdict.losslesslyEditable) {
      setInfixRefusal(null);
      setView('infix');
      return;
    }
    setInfixRefusal(infixRefusalText(result));
    setView('raw');
  };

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
        {/* The infix editing control (task C5): enabled once the field's formula is fetched; the
            A3 verdict decides whether it opens the editor or the raw-XML refusal (spec section 8
            F-MATH). */}
        <button
          type="button"
          className={
            view === 'infix' ? `${styles.viewButton} ${styles.viewButtonActive}` : styles.viewButton
          }
          aria-pressed={view === 'infix'}
          disabled={state.phase !== 'ok'}
          title={
            state.phase !== 'ok'
              ? 'The formula has not been fetched yet.'
              : 'Edit the formula as text in the libSBML Level 3 formula syntax.'
          }
          data-testid="math-infix-button"
          onClick={openInfix}
        >
          Infix ✎
        </button>
      </div>

      {infixRefusal !== null && view === 'raw' ? (
        <p className={styles.fallback} data-testid="math-infix-refusal">
          {infixRefusal}
        </p>
      ) : null}

      {typesetVisible ? (
        <div className={styles.rendered} ref={renderedRef} data-testid="math-rendered" />
      ) : null}

      {view === 'infix' && state.phase === 'ok' && state.result.infix !== null ? (
        <FormulaEditor
          path={path}
          field={field}
          initialInfix={state.result.infix.text}
          onApplied={() => setView('typeset')}
          onCancel={() => setView('typeset')}
        />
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
