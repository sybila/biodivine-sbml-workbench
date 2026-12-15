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
 *  - **SId / MetaId / SboTerm** → a text input with the syntax validation on input
 *    (`lib/identifiers.ts`, the same patterns the worker's edit helpers enforce authoritatively);
 *  - **SIdRef** → the same input PLUS the reference picker (task C6; spec section 8 F-EDIT:
 *    "reference pickers for `SIdRef` attributes, which list the existing objects of the target
 *    classes from `refTargets` and allow free text with a warning when the value matches no
 *    target"). The picker is DERIVED FROM THE MANIFEST (`lib/referencePickers.ts`): the A4
 *    `refTargets` state the target classes, the manifest's `lists.itemClass` mapping states which
 *    `read.list` group holds them, and the wildcard (`refTargets` absent) degrades to free text
 *    with a note. Nothing about the target classes is hardcoded.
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

import { useEffect, useMemo, useState } from 'react';
import styles from './components.module.css';
import { useWorkbench } from '../state/store';
import { isValidSId, isValidSboTerm, isValidSbmlNumber } from '../lib/identifiers';
import {
  buildItemClassIndex,
  candidateWarning,
  pickerPlanFor,
  PREDEFINED_UNITS,
  targetLabelOf,
} from '../lib/referencePickers';
import type { ManifestClass, UnifiedAttribute } from '../lib/manifest';
import type { AttributeValueRead } from '../protocol/messages';

/** The manifest types that take a numeric input (the binding layer's spellings). */
const NUMERIC_TYPES = new Set(['f64', 'double', 'float', 'u32', 'i32', 'integer', 'long', 'int']);

/** The candidate cap of one picker list (decision D32): the picker fetches each target group
 *  with this cap in ONE `read.list` request; a longer list says so honestly ("showing the first
 *  …") instead of pretending to be exhaustive. Free text stays available either way. */
const PICKER_ROW_CAP = 1000;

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
  namespaceUri,
  readOnly = false,
}: {
  /** The structural path of the owning object — the edit address (spec section 4.4). */
  path: string;
  field: UnifiedAttribute;
  read: AttributeValueRead;
  /** The unparsed attribute text, when the element carries the attribute. */
  rawValue: string | null;
  /** The attribute's namespace URI (task C8 part 2): the raw attribute read's `namespaceUri`.
   *  Absent or empty = an unqualified (core) attribute; a namespaced attribute (`fbc:charge`,
   *  `qual:compartment`, ...) is written in the binding the document gives that URI. */
  namespaceUri?: string;
  /** `true` renders the value read-only: an unmodelled level (a Level 1/2 document) opens with
   *  the library's `unmodelled-level` notice and READ-ONLY generic views (spec section 8
   *  F-OPEN) — the library's object model describes Level 3, so the workbench does not pretend
   *  to type an unmodelled document. */
  readOnly?: boolean;
}): React.ReactElement {
  const setAttribute = useWorkbench((state) => state.setAttribute);
  const clearAttribute = useWorkbench((state) => state.clearAttribute);
  const fetchList = useWorkbench((state) => state.fetchList);
  const manifest = useWorkbench((state) => state.manifest);
  const revision = useWorkbench((state) => state.document?.revision ?? -1);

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

  /* --- The reference picker (task C6; spec section 8 F-EDIT). The plan is derived from the
     manifest ALONE (`lib/referencePickers.ts`): `type === "SIdRef"` takes a picker, the A4
     `refTargets` state the target classes, the manifest's `lists.itemClass` mapping states which
     `read.list` group holds their objects, and the wildcard (`refTargets` absent) degrades to
     free text with a note. The unit test walks every SIdRef attribute of the real manifest and
     asserts the derivation — nothing here is a hand-written list. --- */
  const itemClassIndex = useMemo(
    () => buildItemClassIndex(manifest ?? ([] as readonly ManifestClass[])),
    [manifest],
  );
  const plan = useMemo(() => pickerPlanFor(field, itemClassIndex), [field, itemClassIndex]);
  const [picker, setPicker] = useState<{
    rows: Array<{ id: string; name: string | null }>;
    ids: Set<string>;
    truncated: boolean;
    error: string | null;
  } | null>(null);

  useEffect(() => {
    if (plan.mode !== 'picker' || readOnly) {
      setPicker(null);
      return;
    }
    let live = true;
    setPicker(null);
    void (async () => {
      const rows: Array<{ id: string; name: string | null }> = [];
      const ids = new Set<string>();
      let truncated = false;
      let error: string | null = null;
      for (const listKind of plan.listKinds) {
        try {
          const result = await fetchList(listKind, { offset: 0, limit: PICKER_ROW_CAP });
          if (!live) {
            return;
          }
          if (!result.ok) {
            // A group the document does not have (no `<listOfUnitDefinitions>` yet, say) is
            // simply no candidates from that target — not an error the user has to read.
            if (result.error.kind !== 'notFound') {
              error = result.error.message;
            }
            continue;
          }
          if (result.result.total > PICKER_ROW_CAP) {
            truncated = true;
          }
          for (const row of result.result.items) {
            if (row.id !== null && !ids.has(row.id)) {
              ids.add(row.id);
              rows.push({ id: row.id, name: row.name });
            }
          }
        } catch {
          if (live) {
            error = 'the request failed (worker incident)';
          }
        }
      }
      // The unit space adds the predefined units of the Level 3 specification (documented spec
      // knowledge in `lib/referencePickers.ts` — the manifest cannot state them).
      if (plan.unitSpace) {
        for (const unit of PREDEFINED_UNITS) {
          if (!ids.has(unit)) {
            ids.add(unit);
            rows.push({ id: unit, name: 'predefined unit' });
          }
        }
      }
      if (live) {
        setPicker({ rows, ids, truncated, error });
      }
    })();
    return () => {
      live = false;
    };
  }, [plan, readOnly, fetchList, revision]);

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
      const outcome = await setAttribute({ path }, field.name, value, namespaceUri);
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
      const outcome = await clearAttribute({ path }, field.name, namespaceUri);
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

  /* The picker's warning (spec section 8 F-EDIT: "free text with a warning when the value
     matches no target"): computed from the DRAFT, so picking a valid target clears it and typing
     a non-matching value shows it. `null` while the candidates load or when the scan failed —
     the picker never warns about a value it cannot check. */
  const pickerWarning =
    field.type === 'SIdRef' && plan.mode === 'picker' && picker !== null && picker.error === null
      ? candidateWarning(draft, picker.ids, targetLabelOf(plan))
      : null;

  return (
    <span className={styles.fieldWrapper}>
      {widget}
      {field.type === 'SIdRef' ? (
        plan.mode === 'picker' ? (
          <span className={styles.fieldEditor}>
            <select
              className={styles.fieldInput}
              aria-label={`Pick an existing value for ${field.name}`}
              data-testid={`field-picker-${field.name}`}
              value=""
              disabled={busy || picker === null}
              onChange={(event) => {
                if (event.target.value.length > 0) {
                  void commit(event.target.value);
                }
              }}
            >
              <option value="">
                {picker === null
                  ? 'loading targets…'
                  : `choose an existing ${targetLabelOf(plan)}…`}
              </option>
              {picker?.rows.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name !== null ? `${row.id} — ${row.name}` : row.id}
                </option>
              ))}
            </select>
            {picker !== null && picker.truncated ? (
              <span
                className={styles.pickerNote}
                data-testid={`field-picker-truncated-${field.name}`}
              >
                showing the first {PICKER_ROW_CAP} candidates — type the identifier freely for the
                rest
              </span>
            ) : null}
            {picker !== null && picker.error !== null ? (
              <span
                className={styles.pickerNote}
                role="alert"
                data-testid={`field-picker-error-${field.name}`}
              >
                the target list could not be loaded: {picker.error} — type the identifier freely.
              </span>
            ) : null}
          </span>
        ) : (
          /* The wildcard (the A4 schema's absent `refTargets`: any object / any metaid) or the
             targets the manifest gives no enumerable list for — free text, honestly noted. */
          <span className={styles.pickerNote} data-testid={`field-targets-note-${field.name}`}>
            {plan.targetClasses === null
              ? 'This attribute may reference any object — the workbench cannot enumerate a target list for it; validation reports an unknown identifier.'
              : `The target classes of this attribute (${plan.unmappedTargets.join(', ')}) have no enumerable list in the current view — type the identifier freely.`}
          </span>
        )
      ) : null}
      {pickerWarning !== null ? (
        <span
          className={styles.pickerWarning}
          role="status"
          data-testid={`field-picker-warning-${field.name}`}
        >
          ⚠ {pickerWarning}
        </span>
      ) : null}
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
