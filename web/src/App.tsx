/**
 * The application shell (workbench spec, section 7.1): the three-pane layout — navigator, main
 * view, inspector — with single-column tab switching below 900 px, plus the window-level open
 * paths of section 8 F-OPEN (drag-and-drop, paste), the parser-error dialog, the progress state
 * for operations over 300 ms (section 7.2), the keyboard shortcuts and the theme.
 */

import { useCallback, lazy, Suspense, useEffect, useRef, useState } from 'react';
import styles from './App.module.css';
import { TopBar } from './components/TopBar';
import { ExamplesGallery } from './components/ExamplesGallery';
import { ErrorBanner } from './components/ErrorBanner';
import { ErrorDialog } from './components/ErrorDialog';
import { SaveNoticeDialog } from './components/SaveNoticeDialog';
import { ShortcutsDialog } from './components/ShortcutsDialog';
import { RestorePromptDialog } from './components/RestorePromptDialog';
import { SettingsDialog } from './components/SettingsDialog';
import {
  WalkthroughChip,
  WalkthroughPanel,
  walkthroughActive,
} from './components/WalkthroughPanel';
import { Navigator } from './components/Navigator';
import { StatusBar } from './components/StatusBar';
import { IssuesPanel } from './components/IssuesPanel';
import { OverviewView } from './views/OverviewView';
import { GroupView } from './views/GroupView';
import { WelcomeView } from './views/WelcomeView';
import { InspectorPane } from './views/InspectorPane';
import { componentGroupForRoute } from './lib/issues';
import { isShareFragment } from './lib/shareLink';
import { supervisor, useWorkbench } from './state/store';
import type { HashRoute } from './lib/hashRoute';

/** The two view routes of task C7 (F-NET and the F-PKG layout drawing) are lazy boundaries: the
 *  network view pulls Cytoscape + fcose (a heavy chunk that must stay out of the initial bundle —
 *  decisions D30/D34), and the layout-drawing view stays out of it too for symmetry (the pattern
 *  is the FormulaEditor lazy chunk). */
const NetworkView = lazy(() =>
  import('./views/NetworkView').then((module) => ({ default: module.NetworkView })),
);
const LayoutDrawingView = lazy(() =>
  import('./views/LayoutDrawingView').then((module) => ({
    default: module.LayoutDrawingView,
  })),
);
// The dedicated package views of task C8 (F-PKG qual/fbc/groups) are one lazy boundary too:
// they stay out of the initial bundle (the D34 accounting; the initial-JS headroom belongs to
// C9). The route always parses; the view gates on the declaration scan (decision D40).
const PackageView = lazy(() =>
  import('./views/PackageView').then((module) => ({ default: module.PackageView })),
);
// The raw-XML sections of the two untyped packages (task C8 part 2, F-PKG render/spatial) are
// their own lazy boundary (the D34 accounting; they stay out of the initial bundle like every
// view that is not the shell).
const RawPackageView = lazy(() =>
  import('./views/RawPackageView').then((module) => ({ default: module.RawPackageView })),
);
// The "About this library" page (task C9 part 2, F-SHOWCASE) is a lazy boundary too: it is one
// click from the top bar, not the shell, and keeping it out of the entry chunk protects the
// initial-JS budget (the D30/D34 escape valve; ~37 KB of headroom at the time of writing).
const AboutView = lazy(() =>
  import('./views/AboutView').then((module) => ({ default: module.AboutView })),
);
// The document comparison view (task C10.1.1, spec section 8 F-DIFF, P2) is a lazy boundary
// too: one File-menu entry from the top bar, and its table code stays out of the initial bundle
// (the D30/D34 accounting; the diff LOGIC lives worker-side in the pure `lib/docDiff.ts`, so the
// lazy chunk carries the presentation only).
const DiffView = lazy(() =>
  import('./views/DiffView').then((module) => ({ default: module.DiffView })),
);
// The share-link dialog (task C10.1.2, spec section 8 F-SHARE, P2) is a lazy boundary too: one
// File-menu entry from the top bar, and the dialog (with its clipboard and size copy) stays out
// of the initial bundle (the D30/D34 accounting). The share LOGIC lives in the small pure
// `lib/shareLink.ts` (the entry chunk needs it for the initial-load bootstrap anyway).
const ShareLinkDialog = lazy(() =>
  import('./components/ShareLinkDialog').then((module) => ({ default: module.ShareLinkDialog })),
);

/** The panes of the desktop layout; below 900 px the user picks one at a time (tab bar). The
 *  walkthrough pane (task C9 part 2, spec section 8 F-SHOWCASE) joins while the "Fix a broken
 *  model" example is open — a fourth column on desktop, a fourth tab on narrow screens. */
type PaneTab = 'navigator' | 'main' | 'inspector' | 'walkthrough';

/** The share-link bootstrap runs at most once per page load (the GM2 reopen-race lesson: the
 *  fragment is consumed by the FIRST bootstrap; a StrictMode double effect must not re-open the
 *  document). Module state, not component state: it outlives the double mount. */
let shareBootstrapStarted = false;

export function App() {
  const openDoc = useWorkbench((state) => state.document);
  const busy = useWorkbench((state) => state.busy);
  const theme = useWorkbench((state) => state.theme);
  const openFile = useWorkbench((state) => state.openFile);
  const openText = useWorkbench((state) => state.openText);
  const route = useWorkbench((state) => state.route);
  const navigate = useWorkbench((state) => state.navigate);
  const outline = useWorkbench((state) => state.outline);
  const issuesPanelOpen = useWorkbench((state) => state.issuesPanelOpen);
  const toggleIssuesPanel = useWorkbench((state) => state.toggleIssuesPanel);
  const nextIssue = useWorkbench((state) => state.nextIssue);
  const dirty = useWorkbench((state) => state.dirty);
  const fileName = useWorkbench((state) => state.document?.fileName ?? null);
  const undo = useWorkbench((state) => state.undo);
  const redo = useWorkbench((state) => state.redo);
  const requestSave = useWorkbench((state) => state.requestSave);
  const saveNoticeOpen = useWorkbench((state) => state.saveNoticeOpen);
  const confirmSaveNotice = useWorkbench((state) => state.confirmSaveNotice);
  const cancelSaveNotice = useWorkbench((state) => state.cancelSaveNotice);
  // Persistence and settings (task C9; spec sections 4.6, 8 F-PERSIST and F-SETTINGS).
  const checkForRestore = useWorkbench((state) => state.checkForRestore);
  const restoreCandidate = useWorkbench((state) => state.restoreCandidate);
  const restoreAutosave = useWorkbench((state) => state.restoreAutosave);
  const discardRestore = useWorkbench((state) => state.discardRestore);
  const dismissRestore = useWorkbench((state) => state.dismissRestore);
  const settingsOpen = useWorkbench((state) => state.settingsOpen);
  const setSettingsOpen = useWorkbench((state) => state.setSettingsOpen);
  // The repair walkthrough (task C9 part 2, spec section 8 F-SHOWCASE): its side panel opens
  // with the "Fix a broken model" example and the chip re-opens it while that example is open.
  const walkthroughOpen = useWorkbench((state) => state.walkthroughOpen);
  const setWalkthroughOpen = useWorkbench((state) => state.setWalkthroughOpen);

  const [galleryOpen, setGalleryOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  // The share-link dialog (task C10.1.2, spec section 8 F-SHARE): opened from the File menu's
  // "Copy share link…" entry; its component is a lazy boundary (the D34 accounting).
  const [shareDialogOpen, setShareDialogOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [tab, setTab] = useState<PaneTab>('main');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Spawn the worker on mount so the status chip is honest from page load (the supervisor's
  // first request would otherwise spawn it lazily), and load the manifest the tables and the
  // inspector generate their columns and forms from (task C1B; it is static for the worker's
  // lifetime, so it loads once).
  const loadManifest = useWorkbench((state) => state.loadManifest);
  // The share-link bootstrap (task C10.1.2, decision D59 — the GM2 reopen-race lesson): a
  // `#share-` fragment is an INITIAL-LOAD path, not a navigation — the router never parses it
  // and `navigate()` never writes it. The module-level guard makes the bootstrap run once even
  // where effects double-run (React StrictMode in development).
  const bootstrapShareLink = useWorkbench((state) => state.bootstrapShareLink);
  useEffect(() => {
    supervisor.warmUp();
    void loadManifest();
    if (isShareFragment(window.location.hash)) {
      // A share link replaces the restore offer for this start: the shared document IS the work
      // this session opens with (the autosave record itself is untouched — decision D59).
      if (!shareBootstrapStarted) {
        shareBootstrapStarted = true;
        void bootstrapShareLink();
      }
    } else {
      // The restore offer (spec section 4.6: "On start the app offers to restore unsaved work",
      // task C9): read the autosave record from IndexedDB; the prompt renders when one exists.
      void checkForRestore();
    }
  }, [loadManifest, checkForRestore, bootstrapShareLink]);

  // The theme (spec section 7.2: dark mode required). `system` defers to the OS preference via
  // the CSS media query; the other two pin the document element.
  useEffect(() => {
    const root = window.document.documentElement;
    if (theme === 'system') {
      root.removeAttribute('data-theme');
    } else {
      root.setAttribute('data-theme', theme);
    }
  }, [theme]);

  // The dirty marker and the close guard (task C4 part 1, spec section 8 F-EDIT: "The window
  // title and tab show a dirty marker, and closing with unsaved changes asks for confirmation").
  // The handler is ASSIGNED to `window.onbeforeunload` (not added as a listener), so the e2e can
  // verify its registration and exercise it — the method is recorded in the TASK-LOG block.
  useEffect(() => {
    const base = 'SBML Workbench';
    window.document.title = fileName === null ? base : `${fileName} — ${base}`;
    if (dirty) {
      window.document.title = `● ${window.document.title}`;
    }
  }, [dirty, fileName]);

  useEffect(() => {
    if (!dirty) {
      window.onbeforeunload = null;
      return;
    }
    const handler = (event: BeforeUnloadEvent): string => {
      // The legacy returnValue signal is what Chromium and Firefox still honour for the native
      // confirmation; `preventDefault` and the returned string are the modern spellings of the
      // same intent. (The handler must return the MESSAGE, not `event.returnValue`: reading the
      // property back answers `!defaultPrevented`, a boolean, not the string.)
      event.preventDefault();
      const message = 'The document has edits that were not saved.';
      event.returnValue = message;
      return message;
    };
    window.onbeforeunload = handler;
    return () => {
      window.onbeforeunload = null;
    };
  }, [dirty]);

  // The hidden file input of the "Open…" menu item and the Ctrl/Cmd+O shortcut.
  const pickFile = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  // Window-level drag-and-drop and paste (spec section 8 F-OPEN: the open paths that are not the
  // file picker or the gallery).
  useEffect(() => {
    let dragDepth = 0;
    const onDragEnter = (event: DragEvent) => {
      if (!event.dataTransfer?.types.includes('Files')) {
        return;
      }
      event.preventDefault();
      dragDepth += 1;
      setDragging(true);
    };
    const onDragOver = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes('Files')) {
        event.preventDefault(); // required for the drop to fire
      }
    };
    const onDragLeave = (event: DragEvent) => {
      event.preventDefault();
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) {
        setDragging(false);
      }
    };
    const onDrop = (event: DragEvent) => {
      event.preventDefault();
      dragDepth = 0;
      setDragging(false);
      const file = event.dataTransfer?.files?.[0];
      if (file !== undefined) {
        // A dropped file does not establish a save-back target (decision D27): a save suggests
        // `model.xml` for it.
        void openFile(file, 'drop');
      }
    };
    const onPaste = (event: ClipboardEvent) => {
      // Never steal text from a field the user is typing in (the search box, a future editor).
      const target = event.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        (target instanceof HTMLElement && target.isContentEditable)
      ) {
        return;
      }
      const text = event.clipboardData?.getData('text') ?? '';
      if (text.trim().length > 0) {
        event.preventDefault();
        void openText('pasted XML', text);
      }
    };
    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
      window.removeEventListener('paste', onPaste);
    };
  }, [openFile, openText]);

  // The keyboard shortcuts (spec section 7.2). F8 (next issue, spec section 8 F-VALIDATE) and
  // Esc (close panels, including the issues drawer) are wired; the sheet documents the rest and
  // where they land (S/Z: C4).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      const inField =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        (target instanceof HTMLElement && target.isContentEditable);
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'o') {
        event.preventDefault();
        pickFile();
        return;
      }
      // Save (spec section 7.2; task C4 part 2, F-SAVE). Works from a field too — the browser's
      // own save dialog is suppressed everywhere (preventDefault), and the store's requestSave()
      // shows the once-per-session formatting notice before the first save of the session.
      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 's') {
        event.preventDefault();
        requestSave();
        return;
      }
      // Undo / redo (spec section 7.2; the snapshot history of section 4.6). Inside a field the
      // browser's own undo owns Ctrl/Cmd+Z — the document undo is for the panes (decision D23's
      // counterpart: the field keeps its draft, the document keeps its history).
      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 'z') {
        if (inField) {
          return;
        }
        event.preventDefault();
        if (event.shiftKey) {
          void redo();
        } else {
          void undo();
        }
        return;
      }
      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 'y') {
        if (inField) {
          return;
        }
        event.preventDefault();
        void redo();
        return;
      }
      if (event.key === 'F8') {
        // Next issue: works even from a field (a function key never collides with typing).
        event.preventDefault();
        nextIssue();
        return;
      }
      if (event.key === 'Escape') {
        // Close the topmost layer: shortcuts, then the gallery, then the issues drawer. Dialogs and
        // the file menu handle their own Escape.
        if (shortcutsOpen) {
          setShortcutsOpen(false);
        } else if (galleryOpen) {
          setGalleryOpen(false);
        } else if (walkthroughOpen) {
          // The repair walkthrough's drawer (task C9 part 2) — below the dialogs (their
          // capture-phase handlers run first), above the issues drawer.
          setWalkthroughOpen(false);
        } else if (issuesPanelOpen) {
          toggleIssuesPanel(false);
        }
        return;
      }
      if (inField || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      if (event.key === '?') {
        event.preventDefault();
        setShortcutsOpen((open) => !open);
      } else if (event.key.toLowerCase() === 'k') {
        event.preventDefault();
        window.document.getElementById('object-search')?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    pickFile,
    shortcutsOpen,
    galleryOpen,
    issuesPanelOpen,
    toggleIssuesPanel,
    nextIssue,
    undo,
    redo,
    requestSave,
    walkthroughOpen,
    setWalkthroughOpen,
  ]);

  // A route that names a group or an object only makes sense with a document open; with none,
  // the welcome view shows (and the store's route stays as the URL says, so a reload after the
  // document is gone is honest).
  const effectiveRoute: HashRoute =
    openDoc === null && route.view !== 'welcome' && route.view !== 'about'
      ? { view: 'welcome' }
      : route;

  // An object route shows the table of the component group that contains the element (spec section
  // 8 F-VALIDATE: clicking an issue "selects the element in the inspector and scrolls the table");
  // when no group owns it — an issue on the document root, say — the overview shows instead.
  const objectGroupTarget =
    outline !== null && (effectiveRoute.view === 'object' || effectiveRoute.view === 'objectByPath')
      ? componentGroupForRoute(effectiveRoute, outline.groups)
      : null;

  return (
    <div className={styles.app} data-tab={tab} data-document-open={openDoc !== null ? 'yes' : 'no'}>
      <input
        ref={fileInputRef}
        type="file"
        accept=".xml,.sbml,text/xml,application/xml,application sbml+xml"
        data-testid="file-input"
        className={styles.hiddenFileInput}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file !== undefined) {
            // The file picker establishes the save-back target (decision D27).
            void openFile(file, 'picker');
          }
          event.target.value = ''; // the same file twice in a row must fire change again
        }}
      />
      <TopBar
        galleryOpen={galleryOpen}
        onToggleExamples={() => setGalleryOpen((open) => !open)}
        onOpenFileClick={pickFile}
        onOpenShortcuts={() => setShortcutsOpen(true)}
        onShareLink={() => setShareDialogOpen(true)}
      />
      <nav className={styles.tabBar} aria-label="Panes (narrow window)">
        {(
          [
            ['navigator', 'Navigator'],
            ['main', 'View'],
            ['inspector', 'Inspector'],
            // The walkthrough's tab exists only while its example is open (task C9 part 2).
            ...(walkthroughActive(fileName)
              ? ([['walkthrough', 'Walkthrough']] as Array<[PaneTab, string]>)
              : []),
          ] as Array<[PaneTab, string]>
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={tab === value}
            data-testid={`tab-${value}`}
            onClick={() => setTab(value)}
          >
            {label}
          </button>
        ))}
      </nav>
      <ErrorBanner />
      {galleryOpen ? <ExamplesGallery onPicked={() => setGalleryOpen(false)} /> : null}
      <div
        className={styles.panes}
        data-walkthrough={walkthroughActive(fileName) && walkthroughOpen ? 'on' : 'off'}
      >
        <aside
          className={`${styles.pane} ${styles.paneNavigator} pane-navigator`}
          aria-label="Navigator"
        >
          <Navigator onNavigate={(next) => navigate(next)} />
        </aside>
        <main className={`${styles.pane} ${styles.paneMain} pane-main`} id="main">
          {effectiveRoute.view === 'about' ? (
            // The "About this library" page (task C9 part 2, F-SHOWCASE): needs NO document —
            // the compiled version and the rule table come from the wasm module itself — so the
            // branch comes FIRST and the route survives a document-less session.
            <Suspense fallback={<p>Loading the About page…</p>}>
              <AboutView />
            </Suspense>
          ) : openDoc === null || effectiveRoute.view === 'welcome' ? (
            <WelcomeView onOpenExamples={() => setGalleryOpen(true)} />
          ) : effectiveRoute.view === 'network' ? (
            // The reaction network (task C7, F-NET): a lazy boundary — Cytoscape + fcose load
            // with the view, never with the app shell (decisions D30/D34).
            <Suspense fallback={<p>Loading the reaction network…</p>}>
              <NetworkView />
            </Suspense>
          ) : effectiveRoute.view === 'layout' ? (
            // The stored-layout drawing (task C7, F-PKG layout item): faithful SVG, read-only.
            <Suspense fallback={<p>Loading the stored layout…</p>}>
              <LayoutDrawingView />
            </Suspense>
          ) : effectiveRoute.view === 'package' ? (
            // The dedicated package views (task C8, F-PKG): qual, fbc, groups, comp. Lazy for
            // the budget (D34); the view itself answers the not-declared case honestly.
            <Suspense fallback={<p>Loading the package view…</p>}>
              <PackageView name={effectiveRoute.name} />
            </Suspense>
          ) : effectiveRoute.view === 'untypedPackage' ? (
            // The raw-XML sections of the untyped packages (task C8 part 2, F-PKG render/spatial,
            // section 1.2): the library types none of their content, so the section shows it raw
            // with the library's unmodelled-package explanation.
            <Suspense fallback={<p>Loading the raw XML…</p>}>
              <RawPackageView name={effectiveRoute.name} />
            </Suspense>
          ) : effectiveRoute.view === 'diff' ? (
            // The document comparison (task C10.1.1, F-DIFF P2): a lazy boundary; the comparison
            // runs in the worker against a temporary parse and never touches the open document
            // (decision D56).
            <Suspense fallback={<p>Loading the comparison view…</p>}>
              <DiffView />
            </Suspense>
          ) : effectiveRoute.view === 'group' ? (
            // The group route renders the component table (task C1B, F-TABLES); the overview
            // keeps the count cells that navigate here.
            <GroupView route={effectiveRoute} />
          ) : objectGroupTarget !== null ? (
            // An object route whose element sits in a component group shows that group's table,
            // scrolled to the row (task C2, spec section 8 F-VALIDATE: clicking an issue
            // "selects the element in the inspector and scrolls the table").
            <GroupView
              route={{ view: 'group', js: objectGroupTarget.js }}
              focus={objectGroupTarget.focus}
            />
          ) : (
            <OverviewView route={effectiveRoute} />
          )}
        </main>
        <aside
          className={`${styles.pane} ${styles.paneInspector} pane-inspector`}
          aria-label="Inspector"
        >
          <InspectorPane route={effectiveRoute} />
        </aside>
        {walkthroughActive(fileName) && walkthroughOpen ? (
          // The repair walkthrough's side panel (task C9 part 2, spec section 8 F-SHOWCASE): a
          // fourth column of the grid while it is open (the chip re-opens it); its tab joins the
          // narrow layout's tab bar (the media query hides the column with the other panes).
          <aside
            className={`${styles.pane} ${styles.paneWalkthrough} pane-walkthrough`}
            aria-label="Repair walkthrough"
          >
            <WalkthroughPanel />
          </aside>
        ) : null}
      </div>
      {issuesPanelOpen ? <IssuesPanel /> : null}
      {walkthroughActive(fileName) && !walkthroughOpen ? <WalkthroughChip /> : null}
      <StatusBar />
      <footer className={styles.footer}>
        SBML Workbench — powered by <code>biodivine-lib-sbml</code> compiled to WebAssembly. The app
        makes no network requests beyond opening the files you choose.
      </footer>
      {dragging ? (
        <div className={styles.dropOverlay} data-testid="drop-overlay" aria-hidden="true">
          <div className={styles.dropMessage}>Drop an SBML file to open it</div>
        </div>
      ) : null}
      <ErrorDialog />
      {saveNoticeOpen ? (
        <SaveNoticeDialog onConfirm={confirmSaveNotice} onCancel={cancelSaveNotice} />
      ) : null}
      {shortcutsOpen ? <ShortcutsDialog onClose={() => setShortcutsOpen(false)} /> : null}
      {restoreCandidate !== null ? (
        <RestorePromptDialog
          record={restoreCandidate}
          onRestore={() => void restoreAutosave()}
          onDiscard={() => void discardRestore()}
          onDismiss={dismissRestore}
        />
      ) : null}
      {settingsOpen ? <SettingsDialog onClose={() => setSettingsOpen(false)} /> : null}
      {shareDialogOpen ? (
        <Suspense fallback={null}>
          <ShareLinkDialog onClose={() => setShareDialogOpen(false)} />
        </Suspense>
      ) : null}
      <ProgressOverlay busy={busy} />
    </div>
  );
}

/** The progress state for operations over 300 ms (spec section 7.2: "Never block the UI. Show
 *  progress for operations over 300 ms"). The overlay appears only once an operation has been
 *  running that long, so quick actions never flash it. */
function ProgressOverlay({ busy }: { busy: boolean }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!busy) {
      setVisible(false);
      return;
    }
    const timer = setTimeout(() => setVisible(true), 300);
    return () => clearTimeout(timer);
  }, [busy]);
  if (!visible) {
    return null;
  }
  return (
    <div className={styles.progressOverlay} role="status" data-testid="progress-overlay">
      <div className={styles.progressCard}>
        <span className={styles.progressSpinner} aria-hidden="true" />
        Working…
      </div>
    </div>
  );
}
