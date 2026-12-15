/**
 * The inspector pane (workbench spec, section 7.1, pane 3) — the C1 placeholder.
 *
 * The typed form, the formulae, the notes, the references and the issues of the selected object
 * are task C1B's (spec section 8 F-INSPECT). What C1 owes the pane is the *selection contract*:
 * the URL hash names what is selected (decision D8: `#/object/<kind>/<id>`, `#/group/<js>`,
 * `#/overview`), and the pane renders that selection honestly — including when the document does
 * not have the object the hash names, which happens after a reload into a stale URL or a
 * document switch.
 */

import styles from './views.module.css';
import { useWorkbench } from '../state/store';
import type { HashRoute } from '../lib/hashRoute';

export function InspectorPane({ route }: { route: HashRoute }) {
  const outline = useWorkbench((state) => state.outline);

  if (route.view === 'welcome') {
    return (
      <div className={styles.inspectorEmpty} data-testid="inspector">
        <p className={styles.inspectorHint}>
          The inspector shows the selected object&apos;s typed form, formulae, notes, references and
          issues. Open a document and select something in the navigator.
        </p>
      </div>
    );
  }

  if (route.view === 'overview') {
    return (
      <div className={styles.inspectorEmpty} data-testid="inspector">
        <p className={styles.inspectorHint}>
          Nothing selected. Choose a component group in the navigator, or search for an object by
          id, name or metaid.
        </p>
      </div>
    );
  }

  if (route.view === 'group') {
    const group = outline?.groups.find((candidate) => candidate.js === route.js);
    return (
      <div className={styles.inspectorEmpty} data-testid="inspector">
        <h2 className={styles.inspectorTitle}>
          Group: <span className={styles.mono}>{route.js}</span>
        </h2>
        {group !== undefined ? (
          <p>
            {group.count} {group.itemKind}
            {group.count === 1 ? '' : 's'} ({group.listName}, {group.packageName} package).
          </p>
        ) : (
          <p>This document has no component group named “{route.js}”.</p>
        )}
        <p className={styles.inspectorHint}>
          The group&apos;s table lands with task C1B (F-TABLES).
        </p>
      </div>
    );
  }

  // route.view === 'object' or 'objectByPath' (the path form addresses the id-less rules; the
  // full inspector lands with the GC1B rewrite of this pane).
  const isModel = route.kind === 'model';
  const modelName = isModel ? outline?.model?.name : undefined;
  const label = route.view === 'object' ? route.id : route.path;
  return (
    <div className={styles.inspectorEmpty} data-testid="inspector">
      <h2 className={styles.inspectorTitle}>
        Selected: <span className={styles.mono}>{label}</span>
      </h2>
      <p>
        kind <span className={styles.mono}>{route.kind}</span>
        {modelName !== null && modelName !== undefined ? ` — ${modelName}` : ''}
      </p>
      <p className={styles.inspectorHint}>
        The typed form, formulae, notes, references and issues land with task C1B (F-INSPECT). The
        search box finds an object&apos;s real entry when this URL names one the document does not
        have.
      </p>
    </div>
  );
}
