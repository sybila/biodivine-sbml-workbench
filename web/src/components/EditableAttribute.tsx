/**
 * One editable attribute field of the inspector's typed form (task C4 part 1; workbench spec
 * section 8 F-EDIT: "Edit attributes in the inspector form, with type-appropriate widgets").
 *
 * The widget follows the manifest type (decision D23 for the commit policy):
 *
 *  - **boolean** → a checkbox (commits on toggle);
 *  - **double / integer** (`f64`, `u32`, `i32`) → a text input accepting scientific notation,
 *    validated on input (decision D23: feedback on input, commit on blur/Enter);
 *  - **enumeration** → a dropdown of the manifest's values (commits on change);
 *  - **SId / SIdRef / MetaId / SboTerm** → a text input with the syntax validation on input
 *    (`lib/identifiers.ts`, the same patterns the worker's edit helpers enforce authoritatively);
 *    the reference PICKER (a dropdown of the existing target objects) is task C6's;
 *  - **String** → a plain text input.
 *
 * The repair path (spec section 8 F-INSPECT: "Malformed values are shown raw with a red marker
 * and the parse error. The user can correct them"): a malformed or untyped value renders its raw
 * text in the input with the parse error beside it; committing a corrected value clears the error
 * (the inspector re-reads the object after every transaction). An ABSENT optional attribute offers
 * a "set" control; a present optional attribute offers "clear".
 *
 * Every commit is ONE transaction through the worker protocol (spec section 4.3): the field shows
 * the refusal inline when the worker rejects the value (a malformed SId, a namespaced attribute
 * the C4 edit surface does not carry yet).
 */

import { useEffect, useState } from 'react';
import styles from './components.module.css';
import { useWorkbench } from '../state/store';
import { isValidSId, isValidSboTerm, isValidSbmlNumber } from '../lib/identifiers';
import type { UnifiedAttribute } from '../lib/manifest';
import type { AttributeValueRead } from '../protocol/messages';

/** The manifest types that take a numeric input (the binding layer's spellings). */
const NUMERIC_TYPES = new Set(['f64', 'double', 'float', 'u32', 'i32', 'integer', 'long', 'int']);

/** The value of a typed read as the text the input starts from. */
function textOf(read: AttributeValueRead, raw: string | null): string {
  if (read.state === 'ok') {
    return read.value === null ? '' : String(read.value);
  }
  if (read.state === 'malformed') {
    return read.raw ?? raw ?? '';
  }
  if (read.state === 'untyped') {
    return read.raw ?? raw ?? '';
  }
  return '';
}

/** The inline syntax check of one draft value, answered as the message to show (or `null`). */
function syntaxError(type: UnifiedAttribute['type'], value: string): string | null {
  if (typeof type === 'object') {
    return type.values.includes(value) ? null : `"${value}" is not one of the allowed values.`;
  }
  switch (type) {
    case 'SId':
    case 'SIdRef':
      return isValidSId(value)
        ? null
        : `"${value}" is not a valid SId: it starts with a letter or "_" and continues with letters, digits or "_" (no dots, dashes or colons).`;
    case 'MetaId':
      return isValidSId(value)
        ? null
        : `"${value}" is not a valid metaid: it must be a valid XML name (NCName).`;
    case 'SboTerm':
      return isValidSboTerm(value)
        ? null
        : `"${value}" is not a valid SBO term: the form is "SBO:" plus seven digits.`;
    default:
      if (NUMERIC_TYPES.has(type)) {
        return isValidSbmlNumber(value)
          ? null
          : `"${value}" is not a number (scientific notation like 1.5e-3 is accepted).`;
      }
      return null;
  }
}

export function EditableAttribute({
  path,
  field,
  read,
  rawValue,
  readOnly = false,
}: {
  /** The structural path of the owning object — the edit address (spec section 4.4). */
  path: string;
  field: UnifiedAttribute;
  read: AttributeValueRead;
  /** The unparsed attribute text, when the element carries the attribute. */
  rawValue: string | null;
  /** `true` renders the value read-only: an unmodelled level (a Level 1/2 document) opens with
   *  the library's `unmodelled-level` notice and READ-ONLY generic views (spec section 8
   *  F-OPEN) — the library's object model describes Level 3, so the workbench does not pretend
   *  to type an unmodelled document. */
  readOnly?: boolean;
}): React.ReactElement {
  const setAttribute = useWorkbench((state) => state.setAttribute);
  const clearAttribute = useWorkbench((state) => state.clearAttribute);

  const [draft, setDraft] = useState<string>(() => textOf(read, rawValue));
  const [error, setError] = useState<string | null>(null);
  const [setting, setSetting] = useState(false);
  const [busy, setBusy] = useState(false);

  // After every transaction the inspector re-reads the object; the new read resets the field
  // (a committed value lands here, a refusal keeps the draft below it as the inline error).
  // The dependency is a STABLE KEY of the read, not the object: the parent builds a fresh
  // `{state:'absent'}` literal per render for absent attributes, and an object dependency would
  // reset the draft on every unrelated re-render (typing would be wiped mid-flight).
  const readKey =
    read.state === 'ok'
      ? `ok:${String(read.value)}`
      : read.state === 'malformed'
        ? `malformed:${read.error}:${read.raw ?? ''}`
        : read.state === 'untyped'
          ? `untyped:${read.raw ?? ''}`
          : 'absent';
  useEffect(() => {
    setDraft(textOf(read, rawValue));
    setSetting(false);
  }, [readKey, rawValue]);

  if (readOnly) {
    return <ReadOnlyValue read={read} rawValue={rawValue} />;
  }

  const type = field.type;
  const isEnum = typeof type === 'object';
  const isBool = !isEnum && type === 'bool';
  const present = read.state === 'ok' || read.state === 'malformed' || read.state === 'untyped';
  const optional = !field.required;

  const commit = async (value: string): Promise<void> => {
    if (busy) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const outcome = await setAttribute({ path }, field.name, value);
      if (outcome !== null && !outcome.ok) {
        setError(outcome.message);
      }
    } finally {
      setBusy(false);
    }
  };

  const clear = async (): Promise<void> => {
    if (busy) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const outcome = await clearAttribute({ path }, field.name);
      if (outcome !== null && !outcome.ok) {
        setError(outcome.message);
      }
    } finally {
      setBusy(false);
    }
  };

  /** The input widget for a draft value, shared by the set/clear/malformed/repair paths. */
  const input = (options?: { allowInvalid?: boolean }): React.ReactElement => (
    <span className={styles.fieldEditor}>
      <input
        type="text"
        className={
          styles.fieldInput + (read.state === 'malformed' ? ` ${styles.fieldInputMalformed}` : '')
        }
        aria-label={`${field.name} value`}
        data-testid={`field-input-${field.name}`}
        value={draft}
        disabled={busy}
        spellCheck={false}
        onChange={(event) => {
          setDraft(event.target.value);
          setError(null);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            const message = syntaxError(type, draft);
            if (message !== null && options?.allowInvalid !== true && read.state !== 'malformed') {
              setError(message);
              return;
            }
            if (draft !== textOf(read, rawValue)) {
              void commit(draft);
            }
          } else if (event.key === 'Escape') {
            setDraft(textOf(read, rawValue));
            setError(null);
          }
        }}
        onBlur={() => {
          const message = syntaxError(type, draft);
          if (message !== null) {
            // On blur an invalid value does not commit (decision D23); the message stays as
            // feedback and the draft is kept so the user can finish it.
            setError(message);
            return;
          }
          if (draft !== textOf(read, rawValue)) {
            void commit(draft);
          }
        }}
      />
      {optional && present ? (
        <button
          type="button"
          className={styles.fieldClear}
          data-testid={`field-clear-${field.name}`}
          title={`Clear the ${field.name} attribute`}
          aria-label={`Clear the ${field.name} attribute`}
          disabled={busy}
          onClick={() => void clear()}
        >
          ✕
        </button>
      ) : null}
    </span>
  );

  let widget: React.ReactElement;
  if (isBool && read.state === 'ok' && typeof read.value === 'boolean') {
    widget = (
      <label className={styles.fieldCheck}>
        <input
          type="checkbox"
          data-testid={`field-checkbox-${field.name}`}
          checked={read.value}
          disabled={busy}
          onChange={(event) => void commit(String(event.target.checked))}
        />
        <span className="sr-only">{field.name}</span>
      </label>
    );
  } else if (isEnum && read.state === 'ok') {
    const values = (type as { values: string[] }).values;
    const current = read.value === null ? '' : String(read.value);
    widget = (
      <select
        className={styles.fieldInput}
        aria-label={`${field.name} value`}
        data-testid={`field-select-${field.name}`}
        value={current}
        disabled={busy}
        onChange={(event) => void commit(event.target.value)}
      >
        {values.map((value) => (
          <option key={value} value={value}>
            {value}
          </option>
        ))}
      </select>
    );
  } else if (!present && !setting) {
    // The attribute is absent: an em dash and the "set" control that reveals the widget.
    widget = (
      <span className={styles.fieldAbsent}>
        <span className={styles.emDash}>—</span>
        <button
          type="button"
          className={styles.fieldSet}
          data-testid={`field-set-${field.name}`}
          title={`Set the ${field.name} attribute`}
          onClick={() => setSetting(true)}
        >
          set
        </button>
      </span>
    );
  } else if (isBool && read.state !== 'ok') {
    // A boolean that is absent, malformed or untyped: the true/false picker (the repair path and
    // the "set" path share it — `constant` on a compartment without the attribute is exactly this
    // case, and the rule-20517 repair AC drives it).
    widget =
      setting || (read.state !== 'malformed' && read.state !== 'untyped') ? (
        <select
          className={styles.fieldInput}
          aria-label={`${field.name} value`}
          data-testid={`field-select-${field.name}`}
          value=""
          disabled={busy}
          onChange={(event) => {
            if (event.target.value.length > 0) {
              void commit(event.target.value);
            }
          }}
        >
          <option value="">choose…</option>
          <option value="true">true</option>
          <option value="false">false</option>
        </select>
      ) : (
        input({ allowInvalid: true })
      );
  } else {
    widget = input();
  }

  const malformedError = read.state === 'malformed' ? read.error : null;
  const inlineError = error;

  return (
    <span className={styles.fieldWrapper}>
      {widget}
      {read.state === 'malformed' ? (
        <span
          className={styles.malformedValue}
          title={read.error}
          aria-label={`malformed value: ${read.error}`}
        >
          <span aria-hidden="true">⛔ </span>
          {malformedError}
        </span>
      ) : null}
      {inlineError !== null ? (
        <span className={styles.fieldError} role="alert" data-testid={`field-error-${field.name}`}>
          {inlineError}
        </span>
      ) : null}
    </span>
  );
}
/** The read-only rendering of one attribute value (the unmodelled-level case, spec section 8
 *  F-OPEN): the typed value, or the raw text with the red marker and the parse error for a
 *  malformed one — the same honest states the editable form shows, without the controls. */
function ReadOnlyValue({
  read,
  rawValue,
}: {
  read: AttributeValueRead;
  rawValue: string | null;
}): React.ReactElement {
  switch (read.state) {
    case 'ok': {
      if (read.value === null) {
        return <span className={styles.emDash}>—</span>;
      }
      return <span className={styles.mono}>{String(read.value)}</span>;
    }
    case 'malformed':
      return (
        <span
          className={styles.malformedValue}
          title={read.error}
          aria-label={`malformed value: ${read.error}`}
        >
          <span aria-hidden="true">⛔ </span>
          <code className={styles.mono}>{read.raw ?? rawValue ?? '?'}</code>
          <span> — {read.error}</span>
        </span>
      );
    case 'untyped':
      return read.raw === null && rawValue === null ? (
        <span className={styles.emDash}>—</span>
      ) : (
        <span className={styles.mono}>{read.raw ?? rawValue}</span>
      );
    case 'absent':
      return <span className={styles.emDash}>—</span>;
  }
}
