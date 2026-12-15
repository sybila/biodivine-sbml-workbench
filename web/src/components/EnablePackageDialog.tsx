/**
 * The enable-package dialog (task C8 part 2; workbench spec section 8 F-EDIT: "Enable package
 * (P1, needs B3)"). It declares one of the TEN typed packages on the open document: ONE
 * transaction each — the library's `activate_package` (the conventional prefix + the
 * `<prefix>:required` attribute) plus the per-package `required` policy of task B3's finding
 * B3-1, which the workbench's helper (`wasm/src/edit.rs`) enforces:
 *
 *  - five packages carry a rule that REQUIRES `required="true"` — arrays-10203, comp-20212,
 *    distrib-20103, dyn-10203, multi-20103 — so the helper writes `"true"` whatever is
 *    requested (`activate_package`'s default `"false"` would fail exactly those five rules);
 *  - two packages carry a rule that REQUIRES `required="false"` — groups-20103, req-10103
 *    (task C8 part 2's correction of B3-1, API-FINDINGS C8B-1) — so the helper writes `"false"`
 *    whatever is requested;
 *  - fbc, qual and layout carry no value rule (only the boolean-type rules): the dialog offers
 *    the choice for them and defaults to `"false"` (the value `activate_package` writes).
 *
 *  The locked rows show the value and the rule that demands it.
 *
 * The two UNTYPED packages (render, spatial) are not offered: they carry no typed content to
 * enable (spec section 1.2); their raw-XML sections are reachable from the navigator when a
 * document declares them.
 *
 * The honest note the helper's probe earned its keep: declaring a package makes ITS rules apply
 * to the document's existing objects — enabling `fbc` on a model without `fbc:strict`, or `multi`
 * on a compartment without `multi:isType`, reports exactly those rules in the issues panel. The
 * dialog says so before the user commits; the workbench never hides a consequence like this.
 *
 * Accessibility: a labelled `dialog` with the focus on the cancel choice, Escape cancels — the
 * ARIA dialog practice the axe gate holds every dialog to (the ConfirmDialog pattern).
 */

import { useEffect, useRef, useState } from 'react';
import styles from './components.module.css';
import { useWorkbench } from '../state/store';

/** One package of the dialog's list: the conventional prefix the library declares, the `required`
 *  policy of its rules (task B3's finding B3-1, corrected by C8 part 2 — API-FINDINGS C8B-1:
 *  groups-20103 and req-10103 demand `"false"`, the B3 probe tested only the default), and the
 *  one-line description. */
interface PackageEntry {
  name: string;
  prefix: string;
  /** `'true'` / `'false'`: a library rule REQUIRES that value (the dialog shows it locked and
   *  the helper writes it whatever is requested); `'either'`: no value rule — the dialog offers
   *  the choice and defaults to `"false"`. */
  requiredPolicy: 'true' | 'false' | 'either';
  /** The rule id that demands the value, when the policy is not `'either'`. */
  requiredRule: string | null;
  /** What the package adds, one line (the dialog's honest description). */
  blurb: string;
}

const PACKAGES: PackageEntry[] = [
  {
    name: 'qual',
    prefix: 'qual',
    requiredPolicy: 'either',
    requiredRule: null,
    blurb: 'qualitative species and transitions (the regulatory models)',
  },
  {
    name: 'fbc',
    prefix: 'fbc',
    requiredPolicy: 'either',
    requiredRule: null,
    blurb: 'flux bounds, objectives and gene products (constraint-based analysis)',
  },
  {
    name: 'comp',
    prefix: 'comp',
    requiredPolicy: 'true',
    requiredRule: 'comp-20212',
    blurb: 'composed models: model definitions, submodels and replacements',
  },
  {
    name: 'layout',
    prefix: 'layout',
    requiredPolicy: 'either',
    requiredRule: null,
    blurb: 'stored drawings of the model (glyphs and their positions)',
  },
  {
    name: 'groups',
    prefix: 'groups',
    requiredPolicy: 'false',
    requiredRule: 'groups-20103',
    blurb: 'named groups of model elements',
  },
  {
    name: 'multi',
    prefix: 'multi',
    requiredPolicy: 'true',
    requiredRule: 'multi-20103',
    blurb: 'species types, features and binding sites',
  },
  {
    name: 'distrib',
    prefix: 'distrib',
    requiredPolicy: 'true',
    requiredRule: 'distrib-20103',
    blurb: 'distributions over parameters (uncertainties, confidence intervals)',
  },
  {
    name: 'arrays',
    prefix: 'arrays',
    requiredPolicy: 'true',
    requiredRule: 'arrays-10203',
    blurb: 'arrayed compartments, species, reactions and parameters',
  },
  {
    name: 'dyn',
    prefix: 'dyn',
    requiredPolicy: 'true',
    requiredRule: 'dyn-10203',
    blurb: 'dynamic structures (spatial components of events)',
  },
  {
    name: 'req',
    prefix: 'req',
    requiredPolicy: 'false',
    requiredRule: 'req-10103',
    blurb: 'required elements (math changed between revisions)',
  },
];

export function EnablePackageDialog({ onClose }: { onClose: () => void }): React.ReactElement {
  const outline = useWorkbench((state) => state.outline);
  const enablePackageAction = useWorkbench((state) => state.enablePackage);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const [requiredChoices, setRequiredChoices] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // The focus lands on the SAFE choice; Escape cancels (captured before the app-level handler).
    cancelRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        if (busy === null) {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose, busy]);

  const declaredNames = new Set<string>();
  for (const decl of outline?.declarations ?? []) {
    if (decl.classification.kind === 'typed' && decl.classification.packageName !== null) {
      declaredNames.add(decl.classification.packageName);
    }
  }

  const enable = async (entry: PackageEntry): Promise<void> => {
    if (busy !== null) {
      return;
    }
    setBusy(entry.name);
    setError(null);
    try {
      // The rule-locked packages ignore the choice (the helper enforces the rule's value); the
      // either-value packages carry it.
      const requested =
        entry.requiredPolicy === 'either'
          ? (requiredChoices[entry.name] ?? false)
          : entry.requiredPolicy === 'true';
      const outcome = await enablePackageAction(entry.name, requested);
      if (outcome === null) {
        // A crash or timeout: the supervisor recorded the incident; the dialog stays for retry.
        setError('the request failed (a worker incident was recorded); nothing was enabled.');
        return;
      }
      if (!outcome.ok) {
        setError(outcome.message);
        return;
      }
      // The transaction moved the document: the declaration scan re-runs (the store refreshes the
      // document facts), so the navigator's package section and the gated table columns appear.
      onClose();
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className={styles.dialogBackdrop} data-testid="enable-package-backdrop">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="enable-package-title"
        className={styles.dialog}
        data-testid="enable-package-dialog"
      >
        <h2 id="enable-package-title" className={styles.dialogTitle}>
          Enable a package
        </h2>
        <p>
          Declaring a package on the document is ONE undoable transaction: the library declares the
          conventional prefix and the <span className={styles.mono}>{'<prefix>:required'}</span>{' '}
          attribute, and the declaration scan re-runs — the navigator&apos;s package section and the
          gated table columns appear at once. Undo (Ctrl/Cmd+Z) removes the declaration in one step.
        </p>
        <p data-testid="enable-package-rules-note">
          <strong>Declaring a package makes its rules apply to your existing objects.</strong> For
          example, enabling <span className={styles.mono}>fbc</span> reports a missing{' '}
          <span className={styles.mono}>fbc:strict</span> on the model, and enabling{' '}
          <span className={styles.mono}>multi</span> reports a missing{' '}
          <span className={styles.mono}>multi:isType</span> on every compartment — the issues panel
          lists what to repair. The workbench shows every consequence; it never hides one.
        </p>
        {error !== null ? (
          <p className={styles.fieldError} data-testid="enable-package-error" role="alert">
            {error}
          </p>
        ) : null}
        <ul className={styles.packageDialogList}>
          {PACKAGES.map((entry) => {
            const declared = declaredNames.has(entry.name);
            const ruleTrue = entry.requiredPolicy !== 'either';
            const lockedRequired = entry.requiredPolicy === 'true' ? 'true' : 'false';
            return (
              <li key={entry.name} data-testid={`enable-package-row-${entry.name}`}>
                <div className={styles.packageDialogRow}>
                  <div>
                    <span className={styles.mono}>{entry.name}</span>{' '}
                    <span className={styles.empty}>
                      ({entry.prefix}: — {entry.blurb})
                    </span>
                    {declared ? (
                      <span
                        className={styles.badgeUntyped}
                        data-testid={`enable-package-declared-${entry.name}`}
                      >
                        already declared
                      </span>
                    ) : null}
                  </div>
                  <div>
                    {ruleTrue ? (
                      <span
                        className={styles.empty}
                        title={`the rule ${entry.requiredRule} requires required="${lockedRequired}" for this package`}
                      >
                        required=&quot;{lockedRequired}&quot;{' '}
                        <span className={styles.mono}>({entry.requiredRule})</span>
                      </span>
                    ) : (
                      <label>
                        <input
                          type="checkbox"
                          data-testid={`enable-package-required-${entry.name}`}
                          checked={requiredChoices[entry.name] ?? false}
                          disabled={declared || busy !== null}
                          onChange={(event) =>
                            setRequiredChoices((current) => ({
                              ...current,
                              [entry.name]: event.target.checked,
                            }))
                          }
                        />{' '}
                        required
                      </label>
                    )}{' '}
                    <button
                      type="button"
                      data-testid={`enable-package-button-${entry.name}`}
                      disabled={declared || busy !== null}
                      onClick={() => void enable(entry)}
                    >
                      {busy === entry.name ? 'Enabling…' : 'Enable'}
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
        <p className={styles.dialogHint}>
          The untyped packages (render, spatial) are not offered: the library types no content for
          them, so there is nothing to enable — a document that declares them shows their content as
          raw XML (the navigator&apos;s entry appears with the declaration).
        </p>
        <div className={styles.confirmActions}>
          <button
            type="button"
            ref={cancelRef}
            data-testid="enable-package-cancel"
            disabled={busy !== null}
            onClick={onClose}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
