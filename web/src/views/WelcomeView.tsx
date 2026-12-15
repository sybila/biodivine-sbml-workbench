/**
 * The welcome view: what the app is, and where to start (workbench spec, section 1). The example
 * gallery itself lives in the top bar so there is exactly one instance of it on the page.
 */

import styles from './views.module.css';

export function WelcomeView() {
  return (
    <div className={styles.hero}>
      <h1 className={styles.heroTitle}>SBML Workbench</h1>
      <p className={styles.heroText}>
        Open, inspect, validate, edit and save SBML models entirely in your browser, powered by{' '}
        <code>biodivine-lib-sbml</code> compiled to WebAssembly. A model never leaves your machine
        unless you explicitly share it.
      </p>
      <p className={styles.heroText}>
        Start with a bundled example from the <strong>Examples</strong> button above, or create a
        blank Level 3 Version 2 document with <strong>New</strong>. Reading a document, validating
        it and browsing its summary is task C0 of the build plan; editing, the network view and the
        package views follow in C1–C9 (see <code>docs/PROGRESS.md</code>).
      </p>
    </div>
  );
}
