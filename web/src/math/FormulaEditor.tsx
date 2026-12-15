/**
 * The infix formula editor (task C5, workbench spec section 8 F-MATH — the editing half).
 *
 * A CodeMirror 6 field (§4.2's decided editor tech; bundled, project-local, no CDN) over the
 * libSBML Level 3 formula subset:
 *
 *  - **parse on each keystroke** (debounced) through the worker's `edit.checkMath` — the library's
 *    `math::infix` parser via the A3 bridge. The findings come back as `{start, end, message}`
 *    with the spans in UTF-16 code-unit offsets (the bridge's conversion), which map 1:1 onto
 *    CodeMirror's character offsets; they are shown as lint diagnostics, underlining exactly the
 *    offending text (the span-mapping unit test pins a non-ASCII case).
 *  - **autocomplete** of the identifiers in scope — fetched once from `read.mathScope`, which the
 *    worker derives from the object index (species, parameters, compartments, reactions, function
 *    definitions) plus the kinetic law's own local parameters. Nothing is hardcoded.
 *  - **live preview** of the typeset result: the parsed tree (the same JSON shape `read.math`
 *    answers) rendered with the C3 renderer. When the text parses but the renderer cannot typeset
 *    it faithfully, the editor says so instead of rendering wrong math — the Apply decision rests
 *    on the parser's findings, never on the preview.
 *  - **Apply** commits EXACTLY ONE transaction (`edit.setMath` through the store's edit funnel:
 *    one history entry, then the normal validation hook); repeated Applies without edits are
 *    disabled, not duplicate history entries.
 *
 * Failure isolation (the C3 pattern): a check or apply failure breaks only this editor — the
 * message shows inline and the document does not move.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EditorState, type Extension } from '@codemirror/state';
import { EditorView, keymap, drawSelection, highlightActiveLine } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import {
  autocompletion,
  completionKeymap,
  completionStatus,
  type CompletionResult,
  type CompletionSource,
} from '@codemirror/autocomplete';
import { lintGutter, setDiagnostics, type Diagnostic } from '@codemirror/lint';

import { useWorkbench } from '../state/store';
import { renderFormula } from './renderMath';
import styles from './math.module.css';
import type { MathCheckResult, MathScopeResult } from '../protocol/messages';

/** The parse-on-keystroke debounce: long enough that a fast typist does not flood the worker
 *  with parses, short enough that the underline feels live (spec section 8 F-MATH: "parse on each
 *  keystroke in the worker, with errors underlined at their spans"). */
const CHECK_DEBOUNCE_MS = 250;

/** The completion cap: the scope can be large (a 5 000-species model); the popup shows the best
 *  matches, the worker answered them all. */
const COMPLETION_CAP = 200;

export interface FormulaEditorProps {
  /** The structural path of the OBJECT carrying the formula (spec section 4.4) — the same
   *  address `read.math` and `edit.setMath` take. */
  path: string;
  /** The field name (`math`, `kineticLaw.math`, ...), as the object's `mathFields` carry it. */
  field: string;
  /** The infix text the editor starts from (the A3 verdict's `text`, or `""` for a formula site
   *  that does not exist yet — a reaction without a kinetic law). */
  initialInfix: string;
  /** Called after a successful Apply: the parent closes the editor and re-fetches the field
   *  (the revision moved, so `read.math` answers the new formula). */
  onApplied: () => void;
  /** Called on Cancel / Escape: the editor closes, the document never moved. */
  onCancel: () => void;
}

/** The completion options for a typed prefix over a scope snapshot: prefix matches first, then
 *  substring matches, capped. Pure and exported so the unit tests pin it without a CodeMirror
 *  context; the scope itself is data (the worker's `read.mathScope`), never hardcoded. */
export function computeScopeOptions(
  scope: MathScopeResult['identifiers'],
  typed: string,
): Array<{ label: string; type: string; detail?: string; apply: string; boost: number }> {
  const needle = typed.toLowerCase();
  const prefix: MathScopeResult['identifiers'] = [];
  const inside: MathScopeResult['identifiers'] = [];
  for (const identifier of scope) {
    const name = identifier.name.toLowerCase();
    if (name.startsWith(needle)) {
      prefix.push(identifier);
    } else if (name.includes(needle)) {
      inside.push(identifier);
    }
  }
  return [...prefix, ...inside].slice(0, COMPLETION_CAP).map((identifier) => ({
    label: identifier.name,
    // The kind rides as the completion's type chip (species, parameter, ...); the object's
    // name, when it has one, is the detail.
    type: identifier.kind,
    detail: identifier.label ?? undefined,
    apply: identifier.name,
    boost: identifier.name === typed ? 2 : identifier.kind === 'localParameter' ? 1 : 0,
  }));
}

/** Builds the autocomplete source over a scope snapshot. */
function buildScopeSource(readScope: () => MathScopeResult['identifiers']): CompletionSource {
  return (context): CompletionResult | null => {
    const word = context.matchBefore(/[\w]+/);
    if (word === null) {
      return null;
    }
    if (word.from === word.to && !context.explicit) {
      return null;
    }
    return { from: word.from, options: computeScopeOptions(readScope(), word.text) };
  };
}

/** Maps the parser's UTF-16-offset findings onto CodeMirror diagnostics. CodeMirror's positions
 *  are UTF-16 code-unit offsets within the line — the same units the A3 bridge exposes — so the
 *  mapping is a clamp to the document (a span the editor has already moved past cannot point
 *  outside it) and nothing else. An empty span (end == start) is a point marker, which
 *  CodeMirror accepts. */
export function toDiagnostics(
  errors: MathCheckResult['errors'],
  documentText: string,
): Diagnostic[] {
  const length = documentText.length;
  return errors.map((error) => {
    const from = Math.min(Math.max(error.start, 0), length);
    const to = Math.min(Math.max(error.end, from), length);
    return { from, to, severity: 'error' as const, message: error.message };
  });
}

export function FormulaEditor({
  path,
  field,
  initialInfix,
  onApplied,
  onCancel,
}: FormulaEditorProps) {
  const checkMath = useWorkbench((state) => state.checkMath);
  const setMath = useWorkbench((state) => state.setMath);
  const fetchMathScope = useWorkbench((state) => state.fetchMathScope);
  const labelMode = useWorkbench((state) => state.labelMode);

  const hostRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Every check carries its sequence number; a stale answer (the text moved on, or the editor
  // closed) is discarded, never applied to the current document state.
  const sequenceRef = useRef(0);
  const scopeRef = useRef<MathScopeResult['identifiers']>([]);
  const applyRef = useRef<() => void>(() => {});

  const [text, setText] = useState(initialInfix);
  const [check, setCheck] = useState<MathCheckResult | null>(null);
  const [checking, setChecking] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);

  // The autocomplete scope: fetched once per opened editor (the document does not move while the
  // editor is open except through this editor's own Apply, which closes it).
  useEffect(() => {
    let live = true;
    void (async () => {
      const result = await fetchMathScope({ path });
      if (live && result.ok) {
        scopeRef.current = result.result.identifiers;
      }
    })();
    return () => {
      live = false;
    };
  }, [fetchMathScope, path]);

  /** One debounced parse-on-keystroke: the worker answers the findings and the preview tree; the
   *  diagnostics land as CodeMirror lint state underlining the exact spans. */
  const scheduleCheck = useCallback(
    (next: string) => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      const sequence = ++sequenceRef.current;
      setChecking(true);
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        void (async () => {
          try {
            const result = await checkMath(next);
            // Stale: a newer keystroke (or the editor's teardown) owns the state now.
            if (sequence !== sequenceRef.current) {
              return;
            }
            setChecking(false);
            if (!result.ok) {
              setCheck(null);
              return;
            }
            setCheck(result.result);
            const view = viewRef.current;
            if (view !== null && view.state.doc.toString() === next) {
              // `setDiagnostics` answers the whole transaction spec (the lint package's API).
              view.dispatch(setDiagnostics(view.state, toDiagnostics(result.result.errors, next)));
            }
          } catch {
            // A crash or timeout: the supervisor recorded the incident; the editor keeps its
            // last state and the Apply stays available only while the last check was clean.
            if (sequence === sequenceRef.current) {
              setChecking(false);
            }
          }
        })();
      }, CHECK_DEBOUNCE_MS);
    },
    [checkMath],
  );

  const apply = useCallback(async () => {
    // Apply is enabled only on a clean, un-applied text: repeated Applies without edits are
    // disabled, never duplicate history entries (the C5 advisor's condition).
    const view = viewRef.current;
    if (view === null) {
      return;
    }
    const current = view.state.doc.toString();
    if (current === initialInfix || check === null || check.errors.length > 0 || checking) {
      return;
    }
    setApplyError(null);
    const outcome = await setMath({ path }, field, current);
    if (outcome === null) {
      setApplyError('the apply request failed (worker incident); nothing was changed.');
      return;
    }
    if (!outcome.ok) {
      setApplyError(outcome.message);
      return;
    }
    onApplied();
  }, [check, checking, field, initialInfix, onApplied, path, setMath]);
  applyRef.current = () => void apply();

  // The editor itself: created once per open (the parent remounts it per field/revision).
  const scopeSource = useMemo(() => buildScopeSource(() => scopeRef.current), []);
  useEffect(() => {
    const host = hostRef.current;
    if (host === null) {
      return;
    }
    const extensions: Extension[] = [
      history(),
      drawSelection(),
      highlightActiveLine(),
      EditorView.lineWrapping,
      // Escape closes the completion popup first (completionKeymap owns it while open) and
      // cancels the editor otherwise (spec section 7.2); Mod-Enter applies.
      keymap.of([
        {
          key: 'Escape',
          run: (view) => {
            if (completionStatus(view.state) !== null) {
              // The completion popup owns Escape while it is open (close it first).
              return false;
            }
            onCancel();
            return true;
          },
        },
        {
          key: 'Mod-Enter',
          run: () => {
            applyRef.current();
            return true;
          },
        },
      ]),
      keymap.of([...defaultKeymap, ...historyKeymap, ...completionKeymap]),
      autocompletion({ override: [scopeSource], activateOnTyping: true }),
      lintGutter(),
      // The CodeMirror content element is a `role="textbox"`; it carries the field's accessible
      // name (the axe gate of the accessibility suite pins it).
      EditorView.contentAttributes.of({
        'aria-label': `Infix formula editor for ${field}`,
      }),
      EditorView.updateListener.of((update) => {
        if (update.docChanged) {
          const next = update.state.doc.toString();
          setText(next);
          setApplyError(null);
          scheduleCheck(next);
        }
      }),
    ];
    const view = new EditorView({
      state: EditorState.create({ doc: initialInfix, extensions }),
      parent: host,
    });
    viewRef.current = view;
    // The first parse runs immediately (the opening text deserves its underline/preview without
    // waiting for a keystroke).
    scheduleCheck(initialInfix);
    return () => {
      sequenceRef.current += 1; // any in-flight answer goes stale
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      view.destroy();
      viewRef.current = null;
    };
    // The editor is created once per open: the identities of onCancel/scheduleCheck must not
    // tear it down mid-session (the props' callbacks are stable in the parent's usage). The
    // exhaustive-deps rule is not configured in this repo, so no disable directive is needed.
  }, [initialInfix, scopeSource]);

  // The live preview: the parsed tree rendered with the C3 renderer (DOM-built; injection-free).
  useEffect(() => {
    const container = previewRef.current;
    if (container === null) {
      return;
    }
    container.replaceChildren();
    if (check !== null && check.errors.length === 0 && check.tree !== null) {
      container.append(renderFormula(check.tree, { labelMode }));
    }
  }, [check, labelMode]);

  const dirty = text !== initialInfix;
  const parseClean = check !== null && check.errors.length === 0;
  const canApply = dirty && parseClean && !checking;
  const errorCount = check !== null ? check.errors.length : 0;

  return (
    <div data-testid="formula-editor" data-field={field}>
      <div className={styles.toolbar} role="group" aria-label="Formula editing">
        <button
          type="button"
          className={styles.viewButton}
          disabled={!canApply}
          title={
            !dirty
              ? 'The text is unchanged since the formula was opened.'
              : !parseClean || checking
                ? 'The formula text does not parse (or is still being checked); fix the underlined errors first.'
                : 'Commit the formula as one edit transaction (Ctrl/Cmd+Enter).'
          }
          data-testid="formula-apply"
          onClick={() => void apply()}
        >
          Apply
        </button>
        <button
          type="button"
          className={styles.viewButton}
          data-testid="formula-cancel"
          onClick={onCancel}
        >
          Cancel
        </button>
        <span className={styles.editorStatus} data-testid="formula-status" role="status">
          {checking
            ? 'checking…'
            : check === null
              ? 'the formula text has not been checked yet.'
              : errorCount > 0
                ? `${errorCount} ${errorCount === 1 ? 'error' : 'errors'} in the formula text.`
                : dirty
                  ? 'the formula parses; Apply commits it as one edit.'
                  : 'the formula parses (unchanged since it was opened).'}
        </span>
      </div>

      <div
        className={styles.editorHost}
        ref={hostRef}
        data-testid="formula-editor-cm"
        aria-label={`Infix formula editor for ${field}`}
      />

      {check !== null && errorCount > 0 ? (
        <ul className={styles.editorErrors} data-testid="formula-errors">
          {check.errors.map((error, index) => (
            // The key carries the span: the same message can occur twice, and a re-render must
            // not shuffle the list under the reader.
            <li key={`${error.start}:${index}`}>
              <span className={styles.mono}>
                {error.start}–{error.end}
              </span>{' '}
              {error.message}
            </li>
          ))}
        </ul>
      ) : null}

      <div className={styles.previewLabel}>Preview</div>
      <div className={styles.rendered} ref={previewRef} data-testid="formula-preview" />
      {check !== null && parseClean && check.tree === null ? (
        <p className={styles.fallback} data-testid="formula-preview-note">
          The text parses, but the workbench cannot typeset it faithfully (the formula contains a
          construct outside what the tree renderer shows), so no preview is rendered. Applying still
          stores the formula — the raw XML view shows what was written.
        </p>
      ) : null}

      {applyError !== null ? (
        <p className={styles.editorError} data-testid="formula-apply-error" role="alert">
          {applyError}
        </p>
      ) : null}
    </div>
  );
}
