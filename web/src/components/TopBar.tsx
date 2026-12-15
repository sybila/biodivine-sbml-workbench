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
 * them. Since task C9 part 2 the File menu also carries the two remote open paths of F-OPEN P1
 * (Open URL… and Open from BioModels… — the app's only network actions, spec section 10.3) and
 * the top bar an About button (spec section 8 F-SHOWCASE: the "About this library" page). Since
 * task C9 the File menu also carries the RECENT FILES list (spec section 8
 * F-PERSIST: up to 10 entries — name, size, date, snapshot — clearable) and the top bar a
 * Settings button (spec section 8 F-SETTINGS). Undo/Redo are the snapshot history of spec section
 * 4.6 (task C4 part 1): enabled while the history has the state to move to. Validate (task C2,
 * F-VALIDATE) re-runs the checks on demand; validation also runs automatically after open and
 * after each edit transaction, debounced (400 ms by default; the settings adjust it). The theme
 * toggle and the shortcut sheet are here too (section 7.2).
 */

import { useEffect, useRef, useState } from 'react';
import styles from './components.module.css';
import { WorkerStatusChip } from './WorkerStatusChip';
import { ExportMenu } from './ExportMenu';
import { RemoteOpenDialog, type RemoteOpenMode } from './RemoteOpenDialog';
import { useWorkbench, type Theme } from '../state/store';

interface TopBarProps {
  galleryOpen: boolean;
  onToggleExamples: () => void;
  onOpenFileClick: () => void;
  onOpenShortcuts: () => void;
  /** Opens the share-link dialog (task C10.1.2, spec section 8 F-SHARE, P2). */
  onShareLink: () => void;
}

const THEME_ORDER: Theme[] = ['system', 'light', 'dark'];

export function TopBar({
  galleryOpen,
  onToggleExamples,
  onOpenFileClick,
  onOpenShortcuts,
  onShareLink,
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
  const navigate = useWorkbench((state) => state.navigate);
  const saving = useWorkbench((state) => state.saving);
  const requestSave = useWorkbench((state) => state.requestSave);
  // The recent-files list and the settings entry (task C9; spec section 8 F-PERSIST/F-SETTINGS).
  const recentFiles = useWorkbench((state) => state.recentFiles);
  const refreshRecentFiles = useWorkbench((state) => state.refreshRecentFiles);
  const openRecentFile = useWorkbench((state) => state.openRecentFile);
  const clearRecentFilesList = useWorkbench((state) => state.clearRecentFilesList);
  const setSettingsOpen = useWorkbench((state) => state.setSettingsOpen);

  const [menuOpen, setMenuOpen] = useState(false);
  // The remote-open dialog (task C9 part 2, spec section 8 F-OPEN P1): "Open URL…" and "Open
  // from BioModels…" — the app's two explicit network actions (section 10.3). The dialog state is
  // local to the top bar: it owns the menu items that open it.
  const [remoteMode, setRemoteMode] = useState<RemoteOpenMode | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // The file menu closes on Escape and on a click outside (ARIA menu practice); opening it
  // refreshes the recent-files list (task C9 — another tab may have cleared or added entries).
  useEffect(() => {
    if (!menuOpen) {
      return;
    }
    void refreshRecentFiles();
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
  }, [menuOpen, refreshRecentFiles]);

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
              disabled={busy}
              data-testid="open-url-item"
              title="Fetch a document from an http/https URL (the browser's CORS rules apply — the app has no proxy)"
              onClick={() => {
                setMenuOpen(false);
                setRemoteMode('url');
              }}
            >
              Open URL…
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={busy}
              data-testid="open-biomodels-item"
              title="Download a model from the BioModels REST API by identifier (CORS-verified, decision D50)"
              onClick={() => {
                setMenuOpen(false);
                setRemoteMode('biomodels');
              }}
            >
              Open from BioModels…
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={!hasDocument}
              data-testid="compare-document-item"
              title={
                hasDocument
                  ? 'Compare the open document with a second one (spec section 8, F-DIFF) — the second document is parsed in a temporary copy; the open document is not changed'
                  : 'Open a document to compare it with another one'
              }
              onClick={() => {
                setMenuOpen(false);
                navigate({ view: 'diff' });
              }}
            >
              Compare with… <span className={styles.menuHint}>a second document, side by side</span>
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={!hasDocument}
              data-testid="share-link-item"
              title={
                hasDocument
                  ? 'Copy a link that carries this document in the URL fragment (spec section 8, F-SHARE) — the document must compress under 200 KB; the link is never sent to a server, but anyone with it can read the model'
                  : 'Open a document to share it by link'
              }
              onClick={() => {
                setMenuOpen(false);
                onShareLink();
              }}
            >
              Copy share link…{' '}
              <span className={styles.menuHint}>the document rides in the URL fragment</span>
            </button>
            <hr className={styles.menuSeparator} />
            {/* The recent-files list (task C9, F-PERSIST: up to 10 entries — name, size, date,
                snapshot — that the user can clear). An entry without a stored snapshot (a file
                over the snapshot cap, decision D45) is shown disabled with the honest reason. */}
            <div className={styles.recentHeading} role="presentation">
              Recent files
            </div>
            {recentFiles.length === 0 ? (
              <div role="presentation" className={styles.menuHint} style={{ padding: '2px 10px' }}>
                Nothing opened yet in this browser.
              </div>
            ) : (
              recentFiles.map((record, position) => (
                <button
                  key={record.name}
                  type="button"
                  role="menuitem"
                  disabled={record.snapshot === null || busy}
                  data-testid={`recent-file-${position}`}
                  title={
                    record.snapshot === null
                      ? (record.snapshotNote ?? 'The snapshot is not stored.')
                      : `Reopen ${record.name} from its stored snapshot`
                  }
                  onClick={() => {
                    setMenuOpen(false);
                    void openRecentFile(record);
                  }}
                >
                  {record.name}
                  <span className={styles.recentMeta}>
                    {(record.size / 1024).toFixed(1)} KB ·{' '}
                    {new Date(record.openedAt).toLocaleDateString()}{' '}
                    {new Date(record.openedAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                    {record.snapshot === null ? ' · snapshot not stored' : ''}
                  </span>
                </button>
              ))
            )}
            <button
              type="button"
              role="menuitem"
              disabled={recentFiles.length === 0}
              data-testid="clear-recent-files"
              onClick={() => {
                void clearRecentFilesList();
              }}
            >
              Clear recent files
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
        aria-label="Settings"
        data-testid="settings-button"
        title="Settings — theme, labels, validation, currency metabolites, local data (spec section 8, F-SETTINGS)"
        onClick={() => setSettingsOpen(true)}
      >
        ⚙
      </button>
      <button
        type="button"
        data-testid="about-button"
        title="About this library — what biodivine-lib-sbml is, the version compiled into this app, the rule coverage and how the app uses the library (spec section 8, F-SHOWCASE)"
        onClick={() => navigate({ view: 'about' })}
      >
        About
      </button>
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
      {remoteMode !== null ? (
        <RemoteOpenDialog mode={remoteMode} onClose={() => setRemoteMode(null)} />
      ) : null}
    </header>
  );
}
