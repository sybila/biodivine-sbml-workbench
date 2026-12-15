/**
 * The top bar (workbench spec, section 7.1: "The top bar holds the file menu (New, Open, Open
 * URL, Examples, Save/Download, Recent), Undo/Redo, Validate, the settings, and 'About this
 * library'").
 *
 * The wired items are New (the blank document — with a model and one compartment, and validating
 * cleanly, since task C4 part 1), Open… (the file picker), Examples and — since task C4 part 2 —
 * Save (spec section 8 F-SAVE: the File System Access picker where the browser offers it, a
 * download otherwise; the first save of a tab session shows the formatting notice first). The
 * Export menu beside it gathers the exports that exist (the validation report CSV/JSON from C2,
 * the current table as CSV); the graph entries are disabled with a tooltip naming C7, which owns
 * them. The rest are present and honestly disabled with the task they land in (Open URL is
 * F-OPEN's P1, Recent is C9). Undo/Redo are the snapshot history of spec section 4.6 (task C4
 * part 1): enabled while the history has the state to move to. Validate (task C2, F-VALIDATE)
 * re-runs the checks on demand; validation also runs automatically after open and after each
 * edit transaction, debounced by 400 ms. The theme toggle and the shortcut sheet are here too
 * (section 7.2).
 */

import { useEffect, useRef, useState } from 'react';
import styles from './components.module.css';
import { WorkerStatusChip } from './WorkerStatusChip';
import { ExportMenu } from './ExportMenu';
import { useWorkbench, type Theme } from '../state/store';

interface TopBarProps {
  galleryOpen: boolean;
  onToggleExamples: () => void;
  onOpenFileClick: () => void;
  onOpenShortcuts: () => void;
}

const THEME_ORDER: Theme[] = ['system', 'light', 'dark'];

export function TopBar({
  galleryOpen,
  onToggleExamples,
  onOpenFileClick,
  onOpenShortcuts,
}: TopBarProps) {
  const busy = useWorkbench((state) => state.busy);
  const newDocument = useWorkbench((state) => state.newDocument);
  const theme = useWorkbench((state) => state.theme);
  const setTheme = useWorkbench((state) => state.setTheme);
  const validateNow = useWorkbench((state) => state.validateNow);
  const canUndo = useWorkbench((state) => state.canUndo);
  const canRedo = useWorkbench((state) => state.canRedo);
  const undo = useWorkbench((state) => state.undo);
  const redo = useWorkbench((state) => state.redo);
  const hasDocument = useWorkbench((state) => state.document !== null);
  const saving = useWorkbench((state) => state.saving);
  const requestSave = useWorkbench((state) => state.requestSave);

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // The file menu closes on Escape and on a click outside (ARIA menu practice).
  useEffect(() => {
    if (!menuOpen) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setMenuOpen(false);
      }
    };
    const onClick = (event: MouseEvent) => {
      if (menuRef.current !== null && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('mousedown', onClick);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('mousedown', onClick);
    };
  }, [menuOpen]);

  const nextTheme = THEME_ORDER[(THEME_ORDER.indexOf(theme) + 1) % THEME_ORDER.length];
  if (nextTheme === undefined) {
    // Unreachable: THEME_ORDER is non-empty. Kept so the type stays honest.
    return null;
  }

  return (
    <header className={styles.topBar}>
      <span className={styles.title}>SBML Workbench</span>

      <div ref={menuRef} className={styles.menuWrap}>
        <button
          type="button"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          data-testid="file-menu"
          onClick={() => setMenuOpen((open) => !open)}
        >
          File
        </button>
        {menuOpen ? (
          <div className={styles.fileMenu} role="menu" aria-label="File menu">
            <button
              type="button"
              role="menuitem"
              disabled={busy}
              data-testid="new-document"
              onClick={() => {
                setMenuOpen(false);
                void newDocument();
              }}
            >
              New{' '}
              <span className={styles.menuHint}>
                blank Level 3 Version 2, with model + compartment
              </span>
            </button>
            <button
              type="button"
              role="menuitem"
              data-testid="open-file"
              onClick={() => {
                setMenuOpen(false);
                onOpenFileClick();
              }}
            >
              Open… <span className={styles.menuHint}>Ctrl/Cmd+O</span>
            </button>
            <button
              type="button"
              role="menuitem"
              aria-expanded={galleryOpen}
              data-testid="examples-toggle"
              onClick={() => {
                setMenuOpen(false);
                onToggleExamples();
              }}
            >
              Examples
            </button>
            <hr className={styles.menuSeparator} />
            <button
              type="button"
              role="menuitem"
              disabled={busy || saving || !hasDocument}
              data-testid="save-document"
              title={
                hasDocument
                  ? 'Save the document as XML (Ctrl/Cmd+S) — the first save of a session shows a notice about the formatting inside tags (spec section 8, F-SAVE)'
                  : 'Open a document to save it'
              }
              onClick={() => {
                setMenuOpen(false);
                requestSave();
              }}
            >
              Save <span className={styles.menuHint}>Ctrl/Cmd+S</span>
            </button>
            <button
              type="button"
              role="menuitem"
              disabled
              title="Open from URL lands later in C1 (P1 feature)"
            >
              Open URL… <span className={styles.menuHint}>P1</span>
            </button>
            <button
              type="button"
              role="menuitem"
              disabled
              title="Recent files land with task C9 (F-PERSIST)"
            >
              Recent <span className={styles.menuHint}>C9</span>
            </button>
          </div>
        ) : null}
      </div>

      <ExportMenu />

      <button
        type="button"
        disabled={!canUndo}
        title={
          canUndo
            ? 'Undo the last edit (Ctrl/Cmd+Z) — the snapshot history re-parses the previous state (spec section 4.6)'
            : 'Nothing to undo'
        }
        data-testid="undo-button"
        onClick={() => void undo()}
      >
        Undo
      </button>
      <button
        type="button"
        disabled={!canRedo}
        title={canRedo ? 'Redo the undone edit (Ctrl/Cmd+Shift+Z)' : 'Nothing to redo'}
        data-testid="redo-button"
        onClick={() => void redo()}
      >
        Redo
      </button>
      <button
        type="button"
        data-testid="validate-button"
        title="Run the checks now (validation also runs automatically after open and after each edit, debounced by 400 ms)"
        onClick={() => void validateNow()}
      >
        Validate
      </button>

      <span className={styles.spacer} />

      <button
        type="button"
        aria-label={`Theme: ${theme}. Switch to ${nextTheme}`}
        data-testid="theme-toggle"
        onClick={() => setTheme(nextTheme)}
      >
        {theme === 'system' ? '◐' : theme === 'light' ? '☀' : '☾'} {theme}
      </button>
      <button
        type="button"
        aria-label="Keyboard shortcuts"
        data-testid="shortcuts-toggle"
        onClick={onOpenShortcuts}
      >
        ?
      </button>
      <WorkerStatusChip />
    </header>
  );
}
