/**
 * The keyboard-shortcut sheet (spec section 7.2; opened with `?`). The shortcuts that are
 * meaningful at C1 are wired and listed as such; the rest are documented with the task they land
 * in, so the sheet never promises what the app cannot yet do.
 */

import { useEffect, useRef } from 'react';
import styles from './components.module.css';

interface ShortcutsDialogProps {
  onClose: () => void;
}

const SHORTCUTS: Array<{ keys: string; action: string; state: 'wired' | 'later'; later?: string }> =
  [
    { keys: 'Ctrl/Cmd+O', action: 'Open a file', state: 'wired' },
    { keys: 'K', action: 'Focus the object search', state: 'wired' },
    { keys: '?', action: 'This shortcut sheet', state: 'wired' },
    { keys: 'Esc', action: 'Close panels and dialogs', state: 'wired' },
    {
      keys: 'F8',
      action: 'Next issue (selects its element; opens the issues panel)',
      state: 'wired',
    },
    { keys: 'Ctrl/Cmd+S', action: 'Save / download', state: 'later', later: 'task C4 (F-SAVE)' },
    { keys: 'Ctrl/Cmd+Z', action: 'Undo', state: 'later', later: 'task C4 (snapshot history)' },
    {
      keys: 'Ctrl/Cmd+Shift+Z',
      action: 'Redo',
      state: 'later',
      later: 'task C4 (snapshot history)',
    },
  ];

export function ShortcutsDialog({ onClose }: ShortcutsDialogProps) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  return (
    <div className={styles.dialogBackdrop} data-testid="shortcuts-dialog">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcuts-title"
        className={styles.dialog}
      >
        <h2 id="shortcuts-title" className={styles.dialogTitle}>
          Keyboard shortcuts
        </h2>
        <table className={styles.shortcutTable}>
          <tbody>
            {SHORTCUTS.map((shortcut) => (
              <tr key={shortcut.keys}>
                <td>
                  <kbd>{shortcut.keys}</kbd>
                </td>
                <td>{shortcut.action}</td>
                <td>
                  {shortcut.state === 'wired' ? (
                    <span className={styles.badgeTyped}>wired</span>
                  ) : (
                    <span className={styles.badgeUnknown}>{shortcut.later}</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <button type="button" ref={closeRef} onClick={onClose} data-testid="shortcuts-close">
          Close
        </button>
      </div>
    </div>
  );
}
