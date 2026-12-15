/**
 * The example gallery (workbench spec, section 8 F-OPEN: the bundled example gallery; the
 * provenance and licence of every bundled model are in `web/public/examples/README.md`).
 */

import styles from './components.module.css';
import { EXAMPLES } from '../lib/examples';
import { useWorkbench } from '../state/store';

interface ExamplesGalleryProps {
  /** Called after an example was picked, so the shell can close the gallery. */
  onPicked: () => void;
}

export function ExamplesGallery({ onPicked }: ExamplesGalleryProps) {
  const busy = useWorkbench((state) => state.busy);
  const openExample = useWorkbench((state) => state.openExample);

  return (
    <section className={styles.gallery} aria-label="Example models">
      <strong>Bundled examples</strong>
      <p className={styles.exampleDescription}>
        Models that may be redistributed; each one&apos;s source and licence is recorded in{' '}
        <code>web/public/examples/README.md</code>.
      </p>
      <ul className={styles.galleryList}>
        {EXAMPLES.map((example) => (
          <li key={example.file} className={styles.exampleCard}>
            <span className={styles.exampleTitle}>{example.title}</span>
            <span className={styles.exampleDescription}>{example.description}</span>
            <button
              type="button"
              disabled={busy}
              data-testid={`example-${example.file.replace(/\.xml$/, '')}`}
              onClick={() => {
                void openExample(example.file);
                onPicked();
              }}
            >
              Open
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
