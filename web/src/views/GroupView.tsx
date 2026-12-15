/**
 * The group route's main view (task C1B): the component table of the selected group
 * (spec section 8 F-TABLES), with the honest fallbacks — the outline still reading, or the
 * document not having the group the hash names (a stale URL after a document switch).
 *
 * An object route may also land here (task C2): the App resolves which group contains the
 * selected element and passes it with a `focus` row, so that clicking an issue "selects the
 * element in the inspector and scrolls the table" (spec section 8 F-VALIDATE).
 */

import { GroupTableView } from '../components/GroupTableView';
import styles from './views.module.css';
import { useWorkbench } from '../state/store';
import type { HashRoute } from '../lib/hashRoute';

export function GroupView({
  route,
  focus,
}: {
  route: HashRoute;
  /** The row to scroll to and highlight when this view is reached through an object selection. */
  focus?: { rowPath?: string; rowId?: string } | null;
}) {
  const outline = useWorkbench((state) => state.outline);
  if (route.view !== 'group') {
    return null;
  }
  if (outline === null) {
    return (
      <div className={styles.views} data-testid="group-view-loading">
        <p>Reading the document structure…</p>
      </div>
    );
  }
  const group = outline.groups.find((candidate) => candidate.js === route.js);
  if (group === undefined) {
    return (
      <div className={styles.views} data-testid="group-view-missing">
        <p>
          This document has no component group named <span className={styles.mono}>{route.js}</span>
          . Choose a group in the navigator.
        </p>
      </div>
    );
  }
  return (
    <div className={styles.views}>
      {/* The key re-mounts the table on a group switch: the previous group's rows must not be
          readable under the new group's route (the sweep and the user both benefit). */}
      <GroupTableView key={group.listName} group={group} focus={focus ?? null} />
    </div>
  );
}
