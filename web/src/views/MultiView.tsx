/**
 * The multi package view (task C10.2.2; workbench spec section 8 F-PKG, multi item: "species
 * types, their features and possible values, and the binding sites").
 *
 * The data is the `read.multi` structural walk (decision D39 extended by D63; `lib/multiWalk.ts`):
 * every value crosses as the STORED text, and the view parses what it can display and shows what it
 * cannot raw with a marker (the C1B pattern), so a single broken attribute never breaks the view.
 *
 * The four sections the spec names — species types, features, possible values, binding sites — are
 * four `<section>` blocks with their own honest empty states: a document that declares the package
 * but carries no content of one kind says so plainly ("No species types are declared.") instead of
 * inventing claims. A document that declares the package but carries NO multi content at all
 * answers `present: false` — the honest absent state (the self-authored
 * `multi_empty_selfauthored.xml` fixture pins it; the library's own rules on that document are
 * pinned in `tests/multiViews.test.ts`).
 *
 * The two package extensions ride along as their own sections, shown only when they carry content:
 *
 *  - **compartment annotations** — `multi:isType` / `multi:compartmentType` and the
 *    `listOfCompartmentReferences` content;
 *  - **ci annotations** — the package's MathML extension (`multi:speciesReference`,
 *    `multi:representationType` on `ci` elements, rules multi-10201..10203). These are read off
 *    the RAW elements by the walk and degraded HONESTLY here: the library's text verdict flags any
 *    formula whose `ci` carries attributes as NOT losslessly editable (the text form drops the
 *    attributes — `src/math/infix/printer.rs`), so this view never claims an infix rendering for
 *    them; it links to the reaction, where the workbench's raw-XML view is the sanctioned
 *    fallback (spec section 8 F-MATH; the C5 pipeline).
 *
 * Links go into the generic inspector for the related objects (the task brief: "links into the
 * generic inspector for related objects where sensible"): a resolved `multi:speciesType` reference
 * opens the species type (its real local name — `speciesType` or `bindingSiteSpeciesType`, so the
 * inspector shows the right manifest class), a species reference opens the species, a compartment
 * annotation opens the compartment, and a ci annotation opens its reaction. A reference the walk
 * could NOT resolve shows the stored text with the honest unresolved marker — never a wrong link
 * (the partial-model fixtures name species types they do not declare; the library README records
 * them as the negative case of the reference checks).
 */

import { useEffect, useState } from 'react';
import styles from './packageViews.module.css';
import { useWorkbench } from '../state/store';
import type {
  MultiBondData,
  MultiCiAnnotationData,
  MultiCompartmentAnnotationData,
  MultiFeatureNodeData,
  MultiInstanceData,
  MultiOutwardSiteData,
  MultiResult,
  MultiSpeciesMultiData,
  MultiSpeciesTypeData,
} from '../protocol/messages';
import type { HashRoute } from '../lib/hashRoute';

/** Navigates to one object route: the D8 sid form when the target carries an id, the D15 `@path`
 *  form otherwise (the store's `navigate` is the only hash writer, decision D8). */
function useTargetNavigate(): (target: {
  kind: string;
  id?: string | null;
  path?: string;
}) => void {
  const navigate = useWorkbench((state) => state.navigate);
  return (target) => {
    const route: HashRoute =
      target.id !== undefined && target.id !== null
        ? { view: 'object', kind: target.kind, id: target.id }
        : { view: 'objectByPath', kind: target.kind, path: target.path ?? '' };
    navigate(route);
  };
}

/** The id → local name map of the declared species types, so a resolved `multi:speciesType`
 *  reference opens the target under its REAL kind (`speciesType` or `bindingSiteSpeciesType`). */
function speciesTypeKinds(result: MultiResult): Map<string, string> {
  const kinds = new Map<string, string>();
  for (const speciesType of result.speciesTypes) {
    if (speciesType.id !== null) {
      kinds.set(speciesType.id, speciesType.kind);
    }
  }
  return kinds;
}

/** One reference cell: the stored text, linked when the walk resolved it, marked honestly when it
 *  did not (the groups/comp pattern — never a wrong link). `resolved === null` means the attribute
 *  is absent (shown as "—"); `false` means present but unresolvable in this document. */
function TypeRefCell({
  value,
  resolved,
  kind,
  label,
}: {
  value: string | null;
  resolved: boolean | null;
  kind: string;
  label: string;
}): React.ReactElement {
  const go = useTargetNavigate();
  if (value === null) {
    return <span className={styles.empty}>—</span>;
  }
  if (resolved !== true) {
    return (
      <span
        data-testid="multi-species-type-unresolved"
        title={`${label} "${value}" names no species type declared in this document`}
      >
        <span className={styles.mono}>{value}</span>{' '}
        <span className={styles.malformed}>⚠ unresolved</span>
      </span>
    );
  }
  return (
    <button
      type="button"
      className={`${styles.link} ${styles.linkButton}`}
      data-testid="multi-species-type-link"
      onClick={() => go({ kind, id: value })}
      title={`open the ${kind} "${value}" this reference names`}
    >
      <span className={styles.mono}>{value}</span> <span className={styles.mono}>→ {kind}</span>
    </button>
  );
}

/** One `<multi:speciesTypeInstance>` row: a component of the species type. */
function InstanceRow({
  instance,
  kinds,
}: {
  instance: MultiInstanceData;
  kinds: Map<string, string>;
}): React.ReactElement {
  return (
    <tr data-testid="multi-instance-row" data-id={instance.id ?? ''}>
      <td className={styles.mono}>{instance.id ?? instance.name ?? '(no id)'}</td>
      <td>
        <TypeRefCell
          value={instance.speciesType}
          resolved={instance.speciesTypeResolved}
          kind={
            instance.speciesType !== null && kinds.has(instance.speciesType)
              ? (kinds.get(instance.speciesType) as string)
              : 'speciesType'
          }
          label="speciesType"
        />
      </td>
      <td className={styles.mono}>
        {instance.compartmentReference ?? <span className={styles.empty}>—</span>}
      </td>
    </tr>
  );
}

/** One feature-type row of a species type: the states its components can be in. The possible
 *  values are aggregated in their own section (with their owners); the row carries the count. */
function FeatureTypeRow({
  featureType,
}: {
  featureType: MultiSpeciesTypeData['featureTypes'][number];
}): React.ReactElement {
  return (
    <tr data-testid="multi-feature-type-row" data-id={featureType.id ?? ''}>
      <td className={styles.mono}>{featureType.id ?? '(no id)'}</td>
      <td>{featureType.name ?? <span className={styles.empty}>—</span>}</td>
      <td className={styles.mono}>
        {featureType.occur ?? <span className={styles.empty}>—</span>}
      </td>
      <td>
        {featureType.possibleValues.length} possible{' '}
        {featureType.possibleValues.length === 1 ? 'value' : 'values'}
      </td>
    </tr>
  );
}

/** One species-type card: the type, its components (instances), the names for repeated components
 *  (component indexes) and the states its components can be in (feature types). */
function SpeciesTypeCard({
  speciesType,
  kinds,
}: {
  speciesType: MultiSpeciesTypeData;
  kinds: Map<string, string>;
}): React.ReactElement {
  const go = useTargetNavigate();
  const compartment =
    speciesType.compartment === null ? (
      <span className={styles.empty}>—</span>
    ) : speciesType.compartmentResolved === true ? (
      <button
        type="button"
        className={`${styles.link} ${styles.linkButton}`}
        data-testid="multi-compartment-link"
        onClick={() => go({ kind: 'compartment', id: speciesType.compartment as string })}
        title={`open the compartment "${speciesType.compartment}"`}
      >
        <span className={styles.mono}>{speciesType.compartment}</span>{' '}
        <span className={styles.mono}>→ compartment</span>
      </button>
    ) : (
      <span
        data-testid="multi-compartment-unresolved"
        title={`the multi:compartment attribute "${speciesType.compartment}" names no compartment of this model`}
      >
        <span className={styles.mono}>{speciesType.compartment}</span>{' '}
        <span className={styles.malformed}>⚠ unresolved</span>
      </span>
    );
  const empty =
    speciesType.instances.length === 0 &&
    speciesType.componentIndexes.length === 0 &&
    speciesType.featureTypes.length === 0;
  return (
    <div
      className={styles.section}
      data-testid="multi-species-type-row"
      data-id={speciesType.id ?? ''}
      data-kind={speciesType.kind}
    >
      <h4 className={styles.sectionTitle}>
        <span className={styles.mono}>{speciesType.id ?? '(no id)'}</span>{' '}
        <span
          className={styles.badge}
          data-testid="multi-species-type-kind"
          title="the element's local name, verbatim: multi:speciesType or multi:bindingSiteSpeciesType"
        >
          {speciesType.kind}
        </span>
        {speciesType.name !== null ? ` — ${speciesType.name}` : ''}
      </h4>
      <p className={styles.countLine} data-testid="multi-species-type-compartment">
        compartment: {compartment}
      </p>
      {empty ? (
        <p className={styles.empty}>
          This species type declares no components, no component indexes and no feature types.
        </p>
      ) : (
        <>
          {speciesType.instances.length > 0 ? (
            <>
              <h5 className={styles.sectionTitle}>Components ({speciesType.instances.length})</h5>
              <table className={styles.table} data-testid="multi-instances-table">
                <thead>
                  <tr>
                    <th>component</th>
                    <th>speciesType</th>
                    <th>compartmentReference</th>
                  </tr>
                </thead>
                <tbody>
                  {speciesType.instances.map((instance) => (
                    <InstanceRow key={instance.path} instance={instance} kinds={kinds} />
                  ))}
                </tbody>
              </table>
            </>
          ) : null}
          {speciesType.componentIndexes.length > 0 ? (
            <>
              <h5 className={styles.sectionTitle}>
                Component indexes ({speciesType.componentIndexes.length})
              </h5>
              <table className={styles.table} data-testid="multi-component-index-table">
                <thead>
                  <tr>
                    <th>index</th>
                    <th>component</th>
                    <th>identifyingParent</th>
                  </tr>
                </thead>
                <tbody>
                  {speciesType.componentIndexes.map((index) => (
                    <tr
                      key={index.path}
                      data-testid="multi-component-index-row"
                      data-id={index.id ?? ''}
                    >
                      <td className={styles.mono}>{index.id ?? '(no id)'}</td>
                      <td className={styles.mono}>{index.component ?? '—'}</td>
                      <td className={styles.mono}>
                        {index.identifyingParent ?? <span className={styles.empty}>—</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : null}
          {speciesType.featureTypes.length > 0 ? (
            <>
              <h5 className={styles.sectionTitle}>
                Feature types ({speciesType.featureTypes.length})
              </h5>
              <table className={styles.table} data-testid="multi-feature-types-table">
                <thead>
                  <tr>
                    <th>feature type</th>
                    <th>name</th>
                    <th>occur</th>
                    <th>possible values</th>
                  </tr>
                </thead>
                <tbody>
                  {speciesType.featureTypes.map((featureType) => (
                    <FeatureTypeRow key={featureType.path} featureType={featureType} />
                  ))}
                </tbody>
              </table>
            </>
          ) : null}
        </>
      )}
    </div>
  );
}

/** One node of a species' feature tree, recursive: a `multi:speciesFeature` (with its values) or a
 *  `multi:subListOfSpeciesFeatures` (with its relation and nested features). An unexpected child
 *  crosses verbatim with its local name — counted, never dropped. */
function FeatureNode({
  node,
  depth,
}: {
  node: MultiFeatureNodeData;
  depth: number;
}): React.ReactElement {
  const indent = { marginLeft: `${depth * 1.1}rem` } as const;
  if (node.kind === 'speciesFeature') {
    return (
      <li data-testid="multi-feature-row" data-id={node.id ?? ''} style={indent}>
        <span className={styles.mono}>{node.id ?? node.name ?? '(no id)'}</span> — feature type{' '}
        <span className={styles.mono} data-testid="multi-feature-type">
          {node.speciesFeatureType ?? '(none)'}
        </span>
        {node.occur !== null ? (
          <>
            {' '}
            occur <span className={styles.mono}>{node.occur}</span>
          </>
        ) : null}
        {node.component !== null ? (
          <>
            {' '}
            component <span className={styles.mono}>{node.component}</span>
          </>
        ) : null}
        {node.values.length > 0 ? (
          <>
            {' '}
            ={' '}
            {node.values.map((value, position) => (
              <span key={value.path}>
                {position > 0 ? ', ' : ''}
                <span className={styles.badge} data-testid="multi-feature-value">
                  {value.value ?? '(no value)'}
                </span>
              </span>
            ))}
          </>
        ) : (
          <span className={styles.empty}> (no values stated)</span>
        )}
      </li>
    );
  }
  if (node.kind === 'subListOfSpeciesFeatures') {
    return (
      <li data-testid="multi-sublist-row" data-id={node.id ?? ''} style={indent}>
        <span
          className={styles.badge}
          data-testid="multi-sublist-relation"
          title="the group's multi:relation: how the grouped features combine"
        >
          {node.relation ?? 'no relation'}
        </span>{' '}
        grouped features
        {node.component !== null ? (
          <>
            {' '}
            of component <span className={styles.mono}>{node.component}</span>
          </>
        ) : null}
        <ul className={styles.plainList} style={{ paddingLeft: 0 }}>
          {node.children.map((child) => (
            <FeatureNode key={child.path} node={child} depth={depth + 1} />
          ))}
        </ul>
      </li>
    );
  }
  return (
    <li data-testid="multi-feature-row" data-kind={node.kind} style={indent}>
      <span className={styles.empty}>
        unexpected element <span className={styles.mono}>{node.kind}</span> — crossed verbatim
      </span>
    </li>
  );
}

/** One species card in the features section: the species' type assignment and its feature tree. */
function SpeciesFeaturesCard({
  entry,
  kinds,
}: {
  entry: MultiSpeciesMultiData;
  kinds: Map<string, string>;
}): React.ReactElement {
  const go = useTargetNavigate();
  const featureCount = countFeatureLeaves(entry.features);
  return (
    <div
      className={styles.section}
      data-testid="multi-species-features-row"
      data-id={entry.speciesId ?? ''}
    >
      <h4 className={styles.sectionTitle}>
        {entry.speciesId !== null ? (
          <button
            type="button"
            className={`${styles.link} ${styles.linkButton}`}
            data-testid="multi-species-link"
            onClick={() => go({ kind: 'species', id: entry.speciesId as string })}
            title={`open the species "${entry.speciesId}"`}
          >
            <span className={styles.mono}>{entry.speciesId}</span>{' '}
            <span className={styles.mono}>→ species</span>
          </button>
        ) : (
          <span className={styles.mono}>(no id)</span>
        )}
        {entry.speciesName !== null ? ` — ${entry.speciesName}` : ''}{' '}
        <span className={styles.empty}>type:</span>{' '}
        <TypeRefCell
          value={entry.speciesType}
          resolved={entry.speciesTypeResolved}
          kind={
            entry.speciesType !== null && kinds.has(entry.speciesType)
              ? (kinds.get(entry.speciesType) as string)
              : 'speciesType'
          }
          label="multi:speciesType"
        />{' '}
        <span className={styles.badge}>
          {featureCount} feature{featureCount === 1 ? '' : 's'}
        </span>
      </h4>
      {entry.features.length === 0 ? (
        <p className={styles.empty}>
          This species states no features — its multi content is the type assignment above.
        </p>
      ) : (
        <ul
          className={styles.plainList}
          data-testid="multi-feature-tree"
          style={{ paddingLeft: 0 }}
        >
          {entry.features.map((node) => (
            <FeatureNode key={node.path} node={node} depth={0} />
          ))}
        </ul>
      )}
    </div>
  );
}

/** The feature-leaf count of a feature tree (the `multi:speciesFeature` elements, recursively —
 *  the subLists are groupings, not features). */
function countFeatureLeaves(nodes: MultiFeatureNodeData[]): number {
  let count = 0;
  for (const node of nodes) {
    if (node.kind === 'speciesFeature') {
      count += 1;
    }
    count += countFeatureLeaves(node.children);
  }
  return count;
}

/** One outward binding site row. */
function OutwardSiteRow({
  site,
  speciesId,
}: {
  site: MultiOutwardSiteData;
  speciesId: string | null;
}): React.ReactElement {
  const go = useTargetNavigate();
  return (
    <tr data-testid="multi-outward-site-row" data-id={site.id ?? ''}>
      <td>
        {speciesId !== null ? (
          <button
            type="button"
            className={`${styles.link} ${styles.linkButton}`}
            data-testid="multi-species-link"
            onClick={() => go({ kind: 'species', id: speciesId })}
            title={`open the species "${speciesId}"`}
          >
            <span className={styles.mono}>{speciesId}</span>{' '}
            <span className={styles.mono}>→ species</span>
          </button>
        ) : (
          <span className={styles.mono}>(no id)</span>
        )}
      </td>
      <td className={styles.mono}>{site.component ?? '—'}</td>
      <td>
        {site.bindingStatus === null ? (
          <span className={styles.empty}>not stated</span>
        ) : (
          <span
            className={styles.badge}
            data-testid="multi-binding-status"
            title="the multi:bindingStatus enum, verbatim (bound / unbound / either — an unknown value is shown raw)"
          >
            {site.bindingStatus}
          </span>
        )}
      </td>
    </tr>
  );
}

/** One in-species-type bond row. */
function BondRow({
  bond,
  speciesTypeId,
}: {
  bond: MultiBondData;
  speciesTypeId: string | null;
}): React.ReactElement {
  return (
    <tr data-testid="multi-bond-row" data-id={bond.id ?? ''}>
      <td className={styles.mono}>{speciesTypeId ?? '(no id)'}</td>
      <td className={styles.mono}>{bond.bindingSite1 ?? '—'}</td>
      <td className={styles.mono}>{bond.bindingSite2 ?? '—'}</td>
    </tr>
  );
}

/** One compartment-annotation card. */
function CompartmentCard({
  annotation,
}: {
  annotation: MultiCompartmentAnnotationData;
}): React.ReactElement {
  const go = useTargetNavigate();
  return (
    <div
      className={styles.section}
      data-testid="multi-compartment-row"
      data-id={annotation.compartmentId ?? ''}
    >
      <h4 className={styles.sectionTitle}>
        {annotation.compartmentId !== null ? (
          <button
            type="button"
            className={`${styles.link} ${styles.linkButton}`}
            data-testid="multi-compartment-link"
            onClick={() => go({ kind: 'compartment', id: annotation.compartmentId as string })}
            title={`open the compartment "${annotation.compartmentId}"`}
          >
            <span className={styles.mono}>{annotation.compartmentId}</span>{' '}
            <span className={styles.mono}>→ compartment</span>
          </button>
        ) : (
          <span className={styles.mono}>(no id)</span>
        )}
        {annotation.compartmentName !== null ? ` — ${annotation.compartmentName}` : ''}{' '}
        {annotation.isType !== null ? (
          <span
            className={styles.badge}
            data-testid="multi-is-type"
            title="the multi:isType attribute, verbatim"
          >
            isType {annotation.isType}
          </span>
        ) : null}
        {annotation.compartmentType !== null ? (
          <span className={styles.badge} title="the multi:compartmentType attribute, verbatim">
            compartmentType <span className={styles.mono}>{annotation.compartmentType}</span>
          </span>
        ) : null}
      </h4>
      {annotation.references.length > 0 ? (
        <ul className={styles.plainList} data-testid="multi-compartment-reference-list">
          {annotation.references.map((reference) => (
            <li
              key={reference.path}
              data-testid="multi-compartment-reference-row"
              data-id={reference.id ?? ''}
            >
              <span className={styles.mono}>{reference.id ?? '(no id)'}</span> → compartment{' '}
              <span className={styles.mono}>{reference.compartment ?? '(none)'}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.empty}>This compartment declares no compartment references.</p>
      )}
    </div>
  );
}

/** One ci-annotation row: the package's MathML extension, read off the raw element. The formula
 *  carrying it is degraded honestly — the link opens the reaction, where the workbench's raw-XML
 *  view is the sanctioned fallback (the library's text verdict flags these formulas). */
function CiAnnotationRow({
  annotation,
}: {
  annotation: MultiCiAnnotationData;
}): React.ReactElement {
  const go = useTargetNavigate();
  return (
    <tr data-testid="multi-ci-row" data-id={annotation.reactionId ?? ''}>
      <td>
        {annotation.reactionId !== null ? (
          <button
            type="button"
            className={`${styles.link} ${styles.linkButton}`}
            data-testid="multi-reaction-link"
            onClick={() => go({ kind: 'reaction', id: annotation.reactionId as string })}
            title={`open the reaction "${annotation.reactionId}" — its kinetic law's formula is flagged not losslessly editable, so the workbench offers the raw-XML view for it`}
          >
            <span className={styles.mono}>{annotation.reactionId}</span>{' '}
            <span className={styles.mono}>→ reaction</span>
          </button>
        ) : (
          <span
            className={styles.empty}
            title="the ci element sits outside any reaction in this document"
          >
            no enclosing reaction
          </span>
        )}
      </td>
      <td className={styles.mono}>{annotation.symbol ?? '—'}</td>
      <td className={styles.mono}>
        {annotation.speciesReference ?? <span className={styles.empty}>—</span>}
      </td>
      <td className={styles.mono}>
        {annotation.representationType ?? <span className={styles.empty}>—</span>}
      </td>
    </tr>
  );
}

export function MultiView(): React.ReactElement {
  const revision = useWorkbench((state) => state.document?.revision ?? null);
  const fetchMulti = useWorkbench((state) => state.fetchMulti);
  const [result, setResult] = useState<MultiResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (revision === null) {
      setResult(null);
      setError(null);
      return;
    }
    let cancelled = false;
    setResult(null);
    setError(null);
    void (async () => {
      try {
        const response = await fetchMulti();
        if (cancelled) {
          return;
        }
        if (!response.ok) {
          setError(response.error.message);
          return;
        }
        setResult(response.result);
      } catch {
        if (!cancelled) {
          setError('the multi content could not be read (worker incident)');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [revision, fetchMulti]);

  if (revision === null) {
    return (
      <div className={styles.view} data-testid="multi-view-empty">
        <p>Open a document to see its multistate species content.</p>
      </div>
    );
  }
  if (error !== null) {
    return (
      <div className={styles.view} data-testid="multi-view-error">
        <p>The multi content could not be read: {error}</p>
      </div>
    );
  }
  if (result === null) {
    return (
      <div className={styles.view} data-testid="multi-view-loading">
        <p>Reading the multi content…</p>
      </div>
    );
  }
  if (!result.present) {
    return (
      <div className={styles.view} data-testid="multi-view-absent">
        <h2 className={styles.title}>Multistate Species (multi)</h2>
        <p className={styles.empty}>
          This document declares the multi package, but its model carries no multi content: no
          species types, no species features, no possible values, no binding sites, no compartment
          annotations and no ci annotations. Nothing is invented here — the package is declared, and
          the content is simply absent.
        </p>
      </div>
    );
  }

  const kinds = speciesTypeKinds(result);
  const speciesWithSites = result.species.filter((entry) => entry.outwardSites.length > 0);
  const featureLeaves = result.species.reduce(
    (sum, entry) => sum + countFeatureLeaves(entry.features),
    0,
  );
  const possibleValueRows = result.speciesTypes.flatMap((speciesType) =>
    speciesType.featureTypes.flatMap((featureType) =>
      featureType.possibleValues.map((possibleValue) => ({
        possibleValue,
        featureTypeId: featureType.id,
        speciesTypeId: speciesType.id,
      })),
    ),
  );
  const bondRows = result.speciesTypes.flatMap((speciesType) =>
    speciesType.bonds.map((bond) => ({ bond, speciesTypeId: speciesType.id })),
  );

  return (
    <div className={styles.view} data-testid="multi-view">
      <div className={styles.header}>
        <h2 className={styles.title}>Multistate Species (multi)</h2>
        <p className={styles.subtitle}>
          The multi package gives a species a structure: the species types declare the components
          they are made of and the states those components can be in, and each species states the
          type it is and the states it is in. Every value below crosses as the STORED text — the
          view shows what it can parse and marks what it cannot.
        </p>
        <p className={styles.countLine} data-testid="multi-counts">
          {result.speciesTypes.length} species type{result.speciesTypes.length === 1 ? '' : 's'} ·{' '}
          {result.species.length} species with multi content · {featureLeaves} feature
          {featureLeaves === 1 ? '' : 's'} · {possibleValueRows.length} possible value
          {possibleValueRows.length === 1 ? '' : 's'} ·{' '}
          {speciesWithSites.reduce((sum, entry) => sum + entry.outwardSites.length, 0)} outward
          binding site
          {speciesWithSites.reduce((sum, entry) => sum + entry.outwardSites.length, 0) === 1
            ? ''
            : 's'}{' '}
          · {bondRows.length} in-type bond{bondRows.length === 1 ? '' : 's'}
          {result.compartmentAnnotations.length > 0
            ? ` · ${result.compartmentAnnotations.length} compartment annotation${result.compartmentAnnotations.length === 1 ? '' : 's'}`
            : ''}
          {result.ciAnnotations.length > 0
            ? ` · ${result.ciAnnotations.length} ci annotation${result.ciAnnotations.length === 1 ? '' : 's'}`
            : ''}
        </p>
      </div>

      <section aria-label="Species types" data-testid="multi-species-types-section">
        <h3 className={styles.sectionTitle}>Species types ({result.speciesTypes.length})</h3>
        {result.speciesTypes.length === 0 ? (
          <p className={styles.empty} data-testid="multi-species-types-empty">
            No species types are declared in this document (the model carries no
            <span className={styles.mono}> multi:listOfSpeciesTypes </span>
            content).
          </p>
        ) : (
          result.speciesTypes.map((speciesType) => (
            <SpeciesTypeCard key={speciesType.path} speciesType={speciesType} kinds={kinds} />
          ))
        )}
      </section>

      <section aria-label="Species features" data-testid="multi-features-section">
        <h3 className={styles.sectionTitle}>
          Species features &amp; type assignments ({result.species.length} species with multi
          content)
        </h3>
        {result.species.length === 0 ? (
          <p className={styles.empty} data-testid="multi-features-empty">
            No species in this document carry multi content, so none states features.
          </p>
        ) : (
          result.species.map((entry) => (
            <SpeciesFeaturesCard key={entry.path} entry={entry} kinds={kinds} />
          ))
        )}
      </section>

      <section aria-label="Possible values" data-testid="multi-possible-values-section">
        <h3 className={styles.sectionTitle}>Possible values ({possibleValueRows.length})</h3>
        {possibleValueRows.length === 0 ? (
          <p className={styles.empty} data-testid="multi-possible-values-empty">
            No possible values are declared — no feature type in this document carries a
            <span className={styles.mono}> multi:listOfPossibleSpeciesFeatureValues </span>
            content.
          </p>
        ) : (
          <table className={styles.table} data-testid="multi-possible-values-table">
            <thead>
              <tr>
                <th>value</th>
                <th>name</th>
                <th>numericValue</th>
                <th>feature type</th>
                <th>species type</th>
              </tr>
            </thead>
            <tbody>
              {possibleValueRows.map(({ possibleValue, featureTypeId, speciesTypeId }) => (
                <tr
                  key={possibleValue.path}
                  data-testid="multi-possible-value-row"
                  data-id={possibleValue.id ?? ''}
                >
                  <td className={styles.mono}>{possibleValue.id ?? '(no id)'}</td>
                  <td>{possibleValue.name ?? <span className={styles.empty}>—</span>}</td>
                  <td className={styles.mono}>
                    {possibleValue.numericValue ?? <span className={styles.empty}>—</span>}
                  </td>
                  <td className={styles.mono}>{featureTypeId ?? '(no id)'}</td>
                  <td className={styles.mono}>{speciesTypeId ?? '(no id)'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section aria-label="Binding sites" data-testid="multi-binding-sites-section">
        <h3 className={styles.sectionTitle}>Binding sites</h3>
        {speciesWithSites.length === 0 ? (
          <p className={styles.empty} data-testid="multi-outward-sites-empty">
            No outward binding sites are stored in this document
            <span className={styles.mono}> (multi:listOfOutwardBindingSites)</span>.
          </p>
        ) : (
          speciesWithSites.map((entry) => (
            <div key={entry.path} data-testid="multi-species-sites" data-id={entry.speciesId ?? ''}>
              <h4 className={styles.sectionTitle}>
                Species <span className={styles.mono}>{entry.speciesId ?? '(no id)'}</span> —{' '}
                {entry.outwardSites.length} outward binding site
                {entry.outwardSites.length === 1 ? '' : 's'}
              </h4>
              <table className={styles.table} data-testid="multi-outward-sites-table">
                <thead>
                  <tr>
                    <th>species</th>
                    <th>component</th>
                    <th>bindingStatus</th>
                  </tr>
                </thead>
                <tbody>
                  {entry.outwardSites.map((site) => (
                    <OutwardSiteRow key={site.path} site={site} speciesId={entry.speciesId} />
                  ))}
                </tbody>
              </table>
            </div>
          ))
        )}
        {bondRows.length > 0 ? (
          <>
            <h4 className={styles.sectionTitle}>Bonds within species types ({bondRows.length})</h4>
            <table className={styles.table} data-testid="multi-bonds-table">
              <thead>
                <tr>
                  <th>species type</th>
                  <th>bindingSite1</th>
                  <th>bindingSite2</th>
                </tr>
              </thead>
              <tbody>
                {bondRows.map(({ bond, speciesTypeId }) => (
                  <BondRow key={bond.path} bond={bond} speciesTypeId={speciesTypeId} />
                ))}
              </tbody>
            </table>
          </>
        ) : null}
      </section>

      {result.compartmentAnnotations.length > 0 ? (
        <section aria-label="Compartment annotations" data-testid="multi-compartment-section">
          <h3 className={styles.sectionTitle}>
            Compartment annotations ({result.compartmentAnnotations.length})
          </h3>
          {result.compartmentAnnotations.map((annotation) => (
            <CompartmentCard key={annotation.path} annotation={annotation} />
          ))}
        </section>
      ) : null}

      {result.ciAnnotations.length > 0 ? (
        <section aria-label="Formula annotations" data-testid="multi-ci-section">
          <h3 className={styles.sectionTitle}>
            Formula annotations — multi: on ci ({result.ciAnnotations.length})
          </h3>
          <p className={styles.subtitle} data-testid="multi-ci-note">
            The multi package extends the MathML <span className={styles.mono}>ci</span> element
            with <span className={styles.mono}>multi:speciesReference</span> and{' '}
            <span className={styles.mono}>multi:representationType</span> (rules multi-10201 to
            multi-10203). The library's text form DROPS these attributes, so a formula carrying one
            is flagged <strong>not losslessly editable</strong> — this view never claims an infix
            rendering for it. Open the reaction to inspect the stored formula: the workbench's
            raw-XML view is the sanctioned fallback for such formulas (spec section 8 F-MATH).
          </p>
          <table className={styles.table} data-testid="multi-ci-table">
            <thead>
              <tr>
                <th>reaction</th>
                <th>ci symbol</th>
                <th>multi:speciesReference</th>
                <th>multi:representationType</th>
              </tr>
            </thead>
            <tbody>
              {result.ciAnnotations.map((annotation) => (
                <CiAnnotationRow key={annotation.path} annotation={annotation} />
              ))}
            </tbody>
          </table>
        </section>
      ) : null}
    </div>
  );
}
