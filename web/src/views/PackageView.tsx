/**
 * The dedicated package views' gate and router.
 *
 * The route `#/package/<qual|fbc|groups|comp|multi>` always parses (the hash router stays total),
 * but the view OFFERS itself only when the document DECLARES the package: the declaration scan of
 * the outline (`read.outline`'s `declarations` — NOT `packages()`, which lists only typed packages
 * at known URLs, so a declared package can vanish from it), the same source the navigator's package
 * sections and the tables' column gating use. An undeclared package reached by a typed URL gets an
 * explicit not-declared state.
 *
 * The views are one lazy boundary (App.tsx), so they stay out of the initial JS bundle.
 */

import styles from './packageViews.module.css';
import { useWorkbench } from '../state/store';
import { declaredPackagesOf } from '../lib/packages';
import type { PackageViewName } from '../lib/hashRoute';
import { QualView } from './QualView';
import { FbcView } from './FbcView';
import { GroupsView } from './GroupsView';
import { CompView } from './CompView';
import { MultiView } from './MultiView';

const TITLES: Record<PackageViewName, string> = {
  qual: 'Qualitative Models (qual)',
  fbc: 'Flux Balance Constraints (fbc)',
  groups: 'Groups',
  comp: 'Composed Models (comp)',
  multi: 'Multistate Species (multi)',
};

export function PackageView({ name }: { name: PackageViewName }): React.ReactElement {
  const outline = useWorkbench((state) => state.outline);
  const declared = declaredPackagesOf(outline?.declarations ?? []);

  if (!declared.has(name)) {
    return (
      <div className={styles.view} data-testid={`package-view-undeclared-${name}`}>
        <h2 className={styles.title}>{TITLES[name]}</h2>
        <p className={styles.empty} data-testid="package-view-undeclared">
          This document does not declare the <span className={styles.mono}>{name}</span> package
          (the outline's namespace-declaration scan finds no declaration the library types). There
          is no {name} content to show.
        </p>
      </div>
    );
  }

  switch (name) {
    case 'qual':
      return <QualView />;
    case 'fbc':
      return <FbcView />;
    case 'groups':
      return <GroupsView />;
    case 'comp':
      return <CompView />;
    case 'multi':
      return <MultiView />;
  }
}
