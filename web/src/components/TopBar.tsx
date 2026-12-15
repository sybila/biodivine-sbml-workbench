/**
 * The top bar (workbench spec, section 7.1: file menu, undo/redo, validate, settings — the ones
 * that exist at C0 are New and the example gallery; undo/redo and settings land with C4/C9).
 */

import styles from './components.module.css';
import { WorkerStatusChip } from './WorkerStatusChip';
import { useWorkbench } from '../state/store';

interface TopBarProps {
  galleryOpen: boolean;
  onToggleExamples: () => void;
}

export function TopBar({ galleryOpen, onToggleExamples }: TopBarProps) {
  const busy = useWorkbench((state) => state.busy);
  const newDocument = useWorkbench((state) => state.newDocument);

  return (
    <header className={styles.topBar}>
      <span className={styles.title}>SBML Workbench</span>
      <button
        type="button"
        onClick={() => void newDocument()}
        disabled={busy}
        data-testid="new-document"
      >
        New
      </button>
      <button
        type="button"
        onClick={onToggleExamples}
        aria-expanded={galleryOpen}
        data-testid="examples-toggle"
      >
        Examples
      </button>
      <span className={styles.spacer} />
      <WorkerStatusChip />
    </header>
  );
}
