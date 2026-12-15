/**
 * The API peek panel (task C9 part 2, workbench spec section 8 F-SHOWCASE: "API peek: in the
 * inspector, a small '</>' toggle shows how to obtain the selected value with the library: a Rust
 * snippet (`model.species().get()...get(12).initial_amount().get()`) and the JS binding call.
 * Generate the snippet from the manifest and the path; do not hand-write snippets.").
 *
 * The panel is a pure view over `lib/apiPeek.ts`'s generator: the attribute selector lists the
 * form's visible fields (the manifest's, gated by the declared packages — the same list the form
 * above renders), and every keystroke of selection regenerates both snippets from the manifest +
 * the object's structural path. Nothing here is hand-written per object.
 */

import { useMemo, useState } from 'react';
import styles from './components.module.css';
import { generateApiPeek } from '../lib/apiPeek';
import type { ManifestClass, UnifiedAttribute } from '../lib/manifest';

interface ApiPeekPanelProps {
  manifest: ManifestClass[];
  /** The selected object's element local name (`read.object`'s `kind`). */
  kind: string;
  /** The selected object's structural path (`read.object`'s `path`). */
  path: string;
  /** The form's visible fields (the selector's candidates, in the form's order). */
  fields: readonly UnifiedAttribute[];
}

export function ApiPeekPanel({ manifest, kind, path, fields }: ApiPeekPanelProps) {
  const defaultAttribute = useMemo(() => {
    const byName = fields.find((field) => field.name === 'id');
    return (byName ?? fields[0])?.name ?? null;
  }, [fields]);
  const [selected, setSelected] = useState<string | null>(defaultAttribute);
  // The selector's value: the selected attribute when it is still a visible field, else the
  // default (the selection outlives a column/visibility change honestly — it falls back).
  const attributeName =
    selected !== null && fields.some((field) => field.name === selected)
      ? selected
      : defaultAttribute;

  const peek = useMemo(
    () => generateApiPeek({ manifest, kind, path, attributeName }),
    [manifest, kind, path, attributeName],
  );

  return (
    <div className={styles.apiPeek} data-testid="api-peek">
      <div className={styles.apiPeekControls}>
        <label className={styles.apiPeekLabel} htmlFor="api-peek-attr">
          Read the value of
        </label>
        <select
          id="api-peek-attr"
          data-testid="api-peek-attr"
          className={styles.apiPeekSelect}
          value={attributeName ?? ''}
          onChange={(event) => setSelected(event.target.value)}
        >
          {fields.map((field) => (
            <option key={field.name} value={field.name}>
              {field.name}
              {field.packageName !== 'core' ? ` (${field.packageName})` : ''}
            </option>
          ))}
        </select>
      </div>
      {!peek.complete ? (
        <p className={styles.apiPeekNote} role="status">
          The generator could not carry the whole chain for this object; the snippets below stop
          where the manifest runs out.
        </p>
      ) : null}
      <h4 className={styles.apiPeekTitle}>Rust — the library API</h4>
      {/* The snippets can overflow horizontally; a scrollable region must be focusable (the axe
          rule `scrollable-region-focusable` — tabIndex 0 is the fix, and it makes the snippets
          keyboard-selectable for copying). */}
      <pre
        className={styles.apiPeekCode}
        data-testid="api-peek-rust"
        tabIndex={0}
        aria-label="The Rust snippet"
      >
        <code>{peek.rust}</code>
      </pre>
      <h4 className={styles.apiPeekTitle}>JavaScript — the thin bindings</h4>
      <pre
        className={styles.apiPeekCode}
        data-testid="api-peek-js"
        tabIndex={0}
        aria-label="The JavaScript snippet"
      >
        <code>{peek.js}</code>
      </pre>
      {peek.notes.length > 0 ? (
        <ul className={styles.apiPeekNotes}>
          {peek.notes.map((note, index) => (
            <li key={index}>{note}</li>
          ))}
        </ul>
      ) : null}
      <p className={styles.apiPeekProvenance}>
        Generated from the section 5.5 manifest and this object&apos;s structural path (
        <code className={styles.monoInline}>{path}</code>) — not hand-written.
      </p>
    </div>
  );
}
