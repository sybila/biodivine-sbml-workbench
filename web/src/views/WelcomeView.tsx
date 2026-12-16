/**
 * The welcome view: what the app is, and where to start. The open paths live in the top bar's File
 * menu and at the window level (drag-and-drop, paste), so this view only points at them.
 */

import styles from './views.module.css';

interface WelcomeViewProps {
  onOpenExamples: () => void;
}

export function WelcomeView({ onOpenExamples }: WelcomeViewProps) {
  return (
    <div className={styles.hero}>
      <h1 className={styles.heroTitle}>SBML Workbench</h1>
      <p className={styles.heroText}>
        Open, inspect, validate, edit and save SBML models entirely in your browser, powered by{' '}
        <code>biodivine-lib-sbml</code> compiled to WebAssembly. A model never leaves your machine
        unless you explicitly share it.
      </p>
      <p className={styles.heroText}>
        Start with a bundled example — the <strong>Examples</strong> button above, or the gallery
        you can open here — or create a blank Level 3 Version 2 document with <strong>New</strong>.
        You can also drop a file onto this window, paste XML text, or press <kbd>Ctrl/Cmd+O</kbd>.
        Press <kbd>?</kbd> for the keyboard shortcuts.
      </p>
      <button type="button" data-testid="welcome-examples" onClick={onOpenExamples}>
        Open the example gallery
      </button>
    </div>
  );
}
