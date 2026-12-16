/**
 * The worker status chip: the supervisor's lifecycle state, with an icon and a label (color is
 * never the only carrier of meaning).
 */

import styles from './components.module.css';
import { useWorkbench } from '../state/store';

const LABELS: Record<string, string> = {
  starting: 'worker starting',
  ready: 'worker ready',
  restarting: 'worker restarting',
  failed: 'worker failed',
};

export function WorkerStatusChip() {
  const status = useWorkbench((state) => state.status);
  return (
    <span
      className={styles.statusChip}
      role="status"
      aria-live="polite"
      data-testid="worker-status"
    >
      <span
        className={`${styles.statusDot} ${
          status === 'ready'
            ? styles.statusDotReady
            : status === 'failed'
              ? styles.statusDotFailed
              : status === 'starting'
                ? styles.statusDotStarting
                : styles.statusDotRestarting
        }`}
        aria-hidden="true"
      />
      {LABELS[status] ?? status}
    </span>
  );
}
