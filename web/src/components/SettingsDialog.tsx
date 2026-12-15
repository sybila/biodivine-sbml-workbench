/**
 * The settings dialog (workbench spec, section 8 F-SETTINGS; task C9): theme (system, light or
 * dark), labels by name or id, automatic validation on/off with its debounce interval, the
 * currency-metabolite list of the network view's filter, and "clearing local data".
 *
 * Every change takes effect LIVE (the store is reactive: the theme re-pins the document element,
 * the label mode re-renders the labels, the validation switch and the debounce are read by the
 * scheduling path on the next trigger) and PERSISTS across reload (localStorage under the
 * `sbml-workbench:` prefix — the label-mode and currency-list keys predate this dialog,
 * decisions D19 and D38; the theme, the validation switch and the debounce join them).
 *
 * The debounce input clamps to [100, 2000] ms (the store's `clampValidationDebounce`): a
 * pathological configuration is refused, never silently accepted (the advisor's condition).
 *
 * "Clearing local data" is a two-step confirmation: it wipes the IndexedDB stores (autosave,
 * recent files) and every `sbml-workbench:` localStorage key, and resets the in-memory settings
 * to their defaults. Nothing leaves the machine at any point (spec section 10.3).
 */

import { useEffect, useRef, useState } from 'react';
import styles from './components.module.css';
import { useWorkbench } from '../state/store';
import {
  VALIDATION_DEBOUNCE_MAX_MS,
  VALIDATION_DEBOUNCE_MIN_MS,
  VALIDATION_DEBOUNCE_MS,
} from '../state/store';
import type { Theme } from '../state/store';

const THEME_CHOICES: Array<{ value: Theme; label: string; hint: string }> = [
  { value: 'system', label: 'System', hint: 'follow the operating system preference' },
  { value: 'light', label: 'Light', hint: 'pin the light theme' },
  { value: 'dark', label: 'Dark', hint: 'pin the dark theme' },
];

export function SettingsDialog({ onClose }: { onClose: () => void }): React.ReactElement {
  const theme = useWorkbench((state) => state.theme);
  const setTheme = useWorkbench((state) => state.setTheme);
  const labelMode = useWorkbench((state) => state.labelMode);
  const setLabelMode = useWorkbench((state) => state.setLabelMode);
  const validationEnabled = useWorkbench((state) => state.validationEnabled);
  const setValidationEnabled = useWorkbench((state) => state.setValidationEnabled);
  const validationDebounceMs = useWorkbench((state) => state.validationDebounceMs);
  const setValidationDebounceMs = useWorkbench((state) => state.setValidationDebounceMs);
  const currencyMetabolites = useWorkbench((state) => state.currencyMetabolites);
  const setCurrencyMetabolites = useWorkbench((state) => state.setCurrencyMetabolites);
  const resetCurrencyMetabolites = useWorkbench((state) => state.resetCurrencyMetabolites);
  const clearAllLocalData = useWorkbench((state) => state.clearAllLocalData);

  const dialogRef = useRef<HTMLDivElement>(null);
  const [currencyDraft, setCurrencyDraft] = useState(() => currencyMetabolites.join('\n'));
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [clearNotice, setClearNotice] = useState<string | null>(null);
  const [debounceDraft, setDebounceDraft] = useState(String(validationDebounceMs));

  useEffect(() => {
    // The focus lands on the dialog itself (a labelled container): the user starts reading, then
    // Tabs into the controls. Escape closes (captured before the app-level handler, as in the
    // other dialogs). On close, the focus returns to the control that opened the dialog (the
    // ARIA dialog practice the keyboard-only test holds it to).
    const opener = document.activeElement;
    dialogRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      if (opener instanceof HTMLElement) {
        opener.focus();
      }
    };
  }, [onClose]);

  /** Commits the debounce draft, clamped (the input says the range; the store enforces it —
   *  the draft then shows the CLAMPED value, so the field never lies about what is stored). */
  const commitDebounce = () => {
    const parsed = Number(debounceDraft);
    if (Number.isFinite(parsed)) {
      setValidationDebounceMs(parsed);
      setDebounceDraft(String(useWorkbench.getState().validationDebounceMs));
    } else {
      setDebounceDraft(String(validationDebounceMs));
    }
  };

  const commitCurrency = () => {
    setCurrencyMetabolites(currencyDraft.split('\n'));
  };

  return (
    <div className={styles.dialogBackdrop} data-testid="settings-backdrop">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        tabIndex={-1}
        ref={dialogRef}
        className={styles.settingsDialog}
        data-testid="settings-dialog"
      >
        <h2 id="settings-title" className={styles.dialogTitle}>
          Settings
        </h2>

        <fieldset className={styles.settingsSection}>
          <legend>Theme</legend>
          <div role="radiogroup" aria-label="Theme">
            {THEME_CHOICES.map((choice) => (
              <label key={choice.value} className={styles.settingsOption}>
                <input
                  type="radio"
                  name="settings-theme"
                  value={choice.value}
                  checked={theme === choice.value}
                  data-testid={`settings-theme-${choice.value}`}
                  onChange={() => setTheme(choice.value)}
                />{' '}
                {choice.label} <span className={styles.menuHint}>— {choice.hint}</span>
              </label>
            ))}
          </div>
          <p className={styles.dialogHint}>
            The theme toggle in the top bar cycles the same three values.
          </p>
        </fieldset>

        <fieldset className={styles.settingsSection}>
          <legend>Labels</legend>
          <div role="radiogroup" aria-label="Label mode">
            <label className={styles.settingsOption}>
              <input
                type="radio"
                name="settings-labels"
                value="name"
                checked={labelMode === 'name'}
                data-testid="settings-labels-name"
                onChange={() => setLabelMode('name')}
              />{' '}
              Prefer names <span className={styles.menuHint}>— with the id as secondary text</span>
            </label>
            <label className={styles.settingsOption}>
              <input
                type="radio"
                name="settings-labels"
                value="id"
                checked={labelMode === 'id'}
                data-testid="settings-labels-id"
                onChange={() => setLabelMode('id')}
              />{' '}
              Prefer ids <span className={styles.menuHint}>— identifiers only</span>
            </label>
          </div>
        </fieldset>

        <fieldset className={styles.settingsSection}>
          <legend>Validation</legend>
          <label className={styles.settingsOption}>
            <input
              type="checkbox"
              checked={validationEnabled}
              data-testid="settings-validation-enabled"
              onChange={(event) => setValidationEnabled(event.target.checked)}
            />{' '}
            Validate automatically after opening and after each edit
          </label>
          <p className={styles.dialogHint}>
            When this is off, the top bar&rsquo;s Validate button still runs the checks on demand —
            turning it off never hides a way to check.
          </p>
          <label className={styles.settingsOption}>
            Debounce (ms) between the last edit and the automatic run:{' '}
            <input
              type="number"
              className={styles.settingsNumberInput}
              min={VALIDATION_DEBOUNCE_MIN_MS}
              max={VALIDATION_DEBOUNCE_MAX_MS}
              step={50}
              value={debounceDraft}
              data-testid="settings-validation-debounce"
              onChange={(event) => setDebounceDraft(event.target.value)}
              onBlur={commitDebounce}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  commitDebounce();
                }
              }}
            />
          </label>
          <p className={styles.dialogHint}>
            Between {VALIDATION_DEBOUNCE_MIN_MS} and {VALIDATION_DEBOUNCE_MAX_MS} ms; the default is{' '}
            {VALIDATION_DEBOUNCE_MS} ms. Values outside the range clamp on commit.
          </p>
        </fieldset>

        <fieldset className={styles.settingsSection}>
          <legend>Currency metabolites (network view filter)</legend>
          <label className={styles.settingsLabel} htmlFor="settings-currency">
            One identifier per line — species whose edges the network view can hide:
          </label>
          <textarea
            id="settings-currency"
            className={styles.settingsTextarea}
            rows={5}
            value={currencyDraft}
            data-testid="settings-currency"
            onChange={(event) => setCurrencyDraft(event.target.value)}
            onBlur={commitCurrency}
          />
          <div className={styles.settingsActions}>
            <button type="button" data-testid="settings-currency-apply" onClick={commitCurrency}>
              Apply list
            </button>
            <button
              type="button"
              data-testid="settings-currency-reset"
              onClick={() => {
                resetCurrencyMetabolites();
                setCurrencyDraft(useWorkbench.getState().currencyMetabolites.join('\n'));
              }}
            >
              Reset to defaults
            </button>
          </div>
        </fieldset>

        <fieldset className={styles.settingsSection}>
          <legend>Local data</legend>
          <p className={styles.dialogHint}>
            The workbench stores the autosave, the recent-files list and these settings in this
            browser only (IndexedDB and localStorage). Nothing is sent anywhere.
          </p>
          {confirmingClear ? (
            <div className={styles.settingsActions} data-testid="settings-clear-confirm">
              <span>
                Delete the autosave, the recent-files list and all workbench settings from this
                browser?
              </span>
              <button
                type="button"
                data-testid="settings-clear-yes"
                onClick={() => {
                  void clearAllLocalData().then(() => {
                    setConfirmingClear(false);
                    setClearNotice(
                      'Cleared: the autosave, the recent-files list and every workbench setting ' +
                        '(theme, labels, validation, currency list). The defaults are active.',
                    );
                  });
                }}
              >
                Yes, clear everything
              </button>
              <button
                type="button"
                data-testid="settings-clear-no"
                onClick={() => setConfirmingClear(false)}
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              data-testid="settings-clear"
              onClick={() => setConfirmingClear(true)}
            >
              Clear all local data…
            </button>
          )}
          {clearNotice !== null ? (
            <p className={styles.dialogHint} role="status" data-testid="settings-clear-notice">
              {clearNotice}
            </p>
          ) : null}
        </fieldset>

        <div className={styles.confirmActions}>
          <button type="button" data-testid="settings-close" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
