/**
 * The application shell (workbench spec, section 7.1 — the three-pane layout is task C1's; this
 * is the scaffold's top bar, banner and main region).
 */

import { useEffect, useState } from 'react';
import styles from './App.module.css';
import { TopBar } from './components/TopBar';
import { ExamplesGallery } from './components/ExamplesGallery';
import { ErrorBanner } from './components/ErrorBanner';
import { OverviewView } from './views/OverviewView';
import { WelcomeView } from './views/WelcomeView';
import { supervisor, useWorkbench } from './state/store';

export function App() {
  const document = useWorkbench((state) => state.document);
  const [galleryOpen, setGalleryOpen] = useState(false);

  // Spawn the worker on mount so the status chip is honest from page load (the supervisor's
  // first request would otherwise spawn it lazily).
  useEffect(() => {
    supervisor.warmUp();
  }, []);

  return (
    <div className={styles.app}>
      <TopBar galleryOpen={galleryOpen} onToggleExamples={() => setGalleryOpen((open) => !open)} />
      <ErrorBanner />
      {galleryOpen ? <ExamplesGallery onPicked={() => setGalleryOpen(false)} /> : null}
      <main className={styles.main} id="main">
        {document === null ? <WelcomeView /> : <OverviewView />}
      </main>
      <footer className={styles.footer}>
        SBML Workbench — powered by <code>biodivine-lib-sbml</code> compiled to WebAssembly. The app
        makes no network requests beyond opening the files you choose.
      </footer>
    </div>
  );
}
