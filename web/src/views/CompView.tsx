/**
 * The comp package view (task C8 part 2; workbench spec section 8 F-PKG, comp item: "a tree of
 * model definitions, external model definitions and submodels; ports with what they expose;
 * replacements (`replacedElement` and `replacedBy`) shown as links between objects; an explanation
 * that the composed model is not flattened").
 *
 * The data is the `read.comp` structural walk (decision D39; `lib/compWalk.ts`): every value
 * crosses as the STORED text, and the references (`comp:idRef`, `comp:portRef`, `comp:deletion`,
 * `comp:modelRef`, `comp:submodelRef` — among the reference-table rows the manifest does not type,
 * API-FINDINGS A4) are read off the raw elements and resolved STRUCTURALLY inside the walk.
 *
 * Every resolved reference is a link between objects: the view routes it through the D15 `@path`
 * form (unambiguous across definitions — the same identifier may repeat in two definitions and in
 * the model itself) or, for a carrier with an `id`, the D8 sid form. An unresolvable reference is
 * shown raw with the honest marker, never a wrong link.
 *
 * The "not flattened" note is the spec's own honesty requirement: the workbench shows the
 * composition as stored — it does not compose (inline) the submodels' content into the model's
 * objects.
 */

import { useEffect, useState } from 'react';
import styles from './packageViews.module.css';
import { useWorkbench } from '../state/store';
import type {
  CompExternalModelDefinitionData,
  CompModelDefinitionData,
  CompReplacementData,
  CompResult,
  CompSubmodelData,
} from '../protocol/messages';

/** Navigates to one resolved target: the D15 `@path` form when the target carries only a path
 *  (every definition-scoped object does — an identifier may repeat across definitions), the D8
 *  sid form when it carries an id. The store's `navigate` is the only hash writer (decision D8). */
function useTargetNavigate(): (target: {
  kind: string | null;
  path: string | null;
  id?: string | null;
}) => void {
  const navigate = useWorkbench((state) => state.navigate);
  return (target) => {
    if (target.path === null) {
      return;
    }
    if (target.id !== undefined && target.id !== null && target.kind !== null) {
      navigate({ view: 'object', kind: target.kind, id: target.id });
      return;
    }
    navigate({ view: 'objectByPath', kind: target.kind ?? '', path: target.path });
  };
}

/** One reference cell: the stored text, linked when it resolved. */
function ReferenceCell({
  label,
  value,
  kind,
  path,
}: {
  label: string;
  value: string | null;
  kind: string | null;
  path: string | null;
}): React.ReactElement {
  const go = useTargetNavigate();
  if (value === null) {
    return <span className={styles.empty}>—</span>;
  }
  if (path === null) {
    return (
      <span
        data-testid="comp-ref-unresolved"
        title="the reference resolves to no object in this document"
      >
        <span className={styles.mono}>
          {label} {value}
        </span>{' '}
        <span className={styles.malformed}>⚠ unresolved</span>
      </span>
    );
  }
  return (
    <button
      type="button"
      className={`${styles.link} ${styles.linkButton}`}
      data-testid="comp-ref-link"
      onClick={() => go({ kind, path })}
      title={`open the ${value} object this reference names`}
    >
      <span className={styles.mono}>
        {label} {value}
      </span>{' '}
      <span className={styles.mono}>→ {kind ?? 'object'}</span>
    </button>
  );
}

function PortList({ definition }: { definition: CompModelDefinitionData }): React.ReactElement {
  const go = useTargetNavigate();
  if (definition.ports.length === 0) {
    return <p className={styles.empty}>This definition exposes no ports.</p>;
  }
  return (
    <ul className={styles.plainList} data-testid="comp-port-list">
      {definition.ports.map((port) => (
        <li key={port.path} data-testid="comp-port-row">
          <span className={styles.mono}>{port.id ?? '(no id)'}</span>
          {port.idRef === null ? (
            <span className={styles.empty}> — exposes nothing (no idRef)</span>
          ) : port.exposedPath === null ? (
            <span
              data-testid="comp-port-unresolved"
              title="the port's idRef names no object inside this definition"
            >
              {' '}
              — exposes <span className={styles.mono}>{port.idRef}</span>{' '}
              <span className={styles.malformed}>⚠ unresolved</span>
            </span>
          ) : (
            <button
              type="button"
              className={`${styles.link} ${styles.linkButton}`}
              data-testid="comp-port-link"
              onClick={() => go({ kind: port.exposedKind, path: port.exposedPath })}
              title={`open the object this port exposes (${port.idRef})`}
            >
              {' '}
              — exposes <span className={styles.mono}>{port.idRef}</span>{' '}
              <span className={styles.mono}>→ {port.exposedKind}</span>
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

function DefinitionCard({
  definition,
}: {
  definition: CompModelDefinitionData;
}): React.ReactElement {
  return (
    <div
      className={styles.section}
      data-testid="comp-model-definition"
      data-id={definition.id ?? ''}
    >
      <h4 className={styles.sectionTitle}>
        <span className={styles.mono}>{definition.id ?? '(no id)'}</span>
        {definition.name !== null ? ` — ${definition.name}` : ''}{' '}
        <span
          className={styles.badge}
          title="the objects the definition declares (items of its listOf* containers)"
        >
          {definition.objectCount} object{definition.objectCount === 1 ? '' : 's'}
        </span>{' '}
        <span className={styles.badge} title="the ports the definition exposes (comp:listOfPorts)">
          {definition.ports.length} port{definition.ports.length === 1 ? '' : 's'}
        </span>
      </h4>
      <PortList definition={definition} />
    </div>
  );
}

function ExternalCard({
  external,
}: {
  external: CompExternalModelDefinitionData;
}): React.ReactElement {
  return (
    <div
      className={styles.section}
      data-testid="comp-external-definition"
      data-id={external.id ?? ''}
    >
      <h4 className={styles.sectionTitle}>
        <span className={styles.mono}>{external.id ?? '(no id)'}</span>
        {external.source !== null ? (
          <span title="the comp:source attribute: the external file the definition names">
            {' '}
            — <span className={styles.mono}>{external.source}</span>
          </span>
        ) : null}{' '}
        {external.modelRef !== null ? (
          <span
            className={styles.badge}
            title="the comp:modelRef attribute: the model this external definition refers to"
          >
            modelRef {external.modelRef}
          </span>
        ) : null}
      </h4>
      <p className={styles.empty}>
        An external model definition: its content lives in another file; the workbench shows the
        reference as stored (the file is not fetched — spec section 10.3: no network requests beyond
        the explicit open actions).
      </p>
    </div>
  );
}

function SubmodelCard({ submodel }: { submodel: CompSubmodelData }): React.ReactElement {
  const go = useTargetNavigate();
  return (
    <div className={styles.section} data-testid="comp-submodel" data-id={submodel.id ?? ''}>
      <h4 className={styles.sectionTitle}>
        <span className={styles.mono}>{submodel.id ?? '(no id)'}</span>
        {submodel.modelRef !== null ? (
          <>
            {' '}
            — <span className={styles.empty}>modelRef</span>{' '}
            {submodel.resolvedPath === null ? (
              <span
                data-testid="comp-submodel-unresolved"
                title="the modelRef names no model definition or external model definition in this document"
              >
                <span className={styles.mono}>{submodel.modelRef}</span>{' '}
                <span className={styles.malformed}>⚠ unresolved</span>
              </span>
            ) : (
              <button
                type="button"
                className={`${styles.link} ${styles.linkButton}`}
                data-testid="comp-submodel-link"
                onClick={() => go({ kind: submodel.resolvedKind, path: submodel.resolvedPath })}
                title={`open the ${submodel.resolvedKind} this submodel instantiates`}
              >
                <span className={styles.mono}>{submodel.modelRef}</span> →{' '}
                {submodel.resolvedKind === 'externalModelDefinition'
                  ? 'external model definition'
                  : 'model definition'}
              </button>
            )}
          </>
        ) : (
          <span className={styles.empty}> — no modelRef</span>
        )}
        {submodel.timeConversionFactor !== null ? (
          <span className={styles.badge} title="the submodel's comp:timeConversionFactor attribute">
            time × <span className={styles.mono}>{submodel.timeConversionFactor}</span>
          </span>
        ) : null}
      </h4>
      {submodel.deletions.length > 0 ? (
        <ul className={styles.plainList} data-testid="comp-deletion-list">
          {submodel.deletions.map((deletion) => (
            <li key={deletion.path} data-testid="comp-deletion-row">
              <span className={styles.mono}>deletion {deletion.id ?? '(no id)'}</span>
              {deletion.portRef !== null ? (
                <span>
                  {' '}
                  — portRef <span className={styles.mono}>{deletion.portRef}</span>
                </span>
              ) : null}
              {deletion.metaIdRef !== null ? (
                <span>
                  {' '}
                  — metaIdRef <span className={styles.mono}>{deletion.metaIdRef}</span>
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function ReplacementRow({ replacement }: { replacement: CompReplacementData }): React.ReactElement {
  const go = useTargetNavigate();
  const carrierLabel = replacement.carrierId ?? replacement.carrierPath;
  const reference =
    replacement.idRef !== null
      ? { label: 'idRef', value: replacement.idRef }
      : replacement.portRef !== null
        ? { label: 'portRef', value: replacement.portRef }
        : replacement.deletion !== null
          ? { label: 'deletion', value: replacement.deletion }
          : null;
  return (
    <tr data-testid="comp-replacement-row">
      <td>
        <button
          type="button"
          className={`${styles.link} ${styles.linkButton}`}
          data-testid="comp-carrier-link"
          onClick={() =>
            replacement.carrierId !== null && replacement.carrierKind !== null
              ? go({
                  kind: replacement.carrierKind,
                  path: replacement.carrierPath,
                  id: replacement.carrierId,
                })
              : go({ kind: replacement.carrierKind, path: replacement.carrierPath })
          }
          title={`open the ${replacement.carrierKind} this replacement rides on`}
        >
          <span className={styles.mono}>{carrierLabel}</span>{' '}
          <span className={styles.mono}>→ {replacement.carrierKind}</span>
        </button>
      </td>
      <td>
        <span className={styles.badge} data-testid="comp-replacement-kind">
          {replacement.kind}
        </span>
      </td>
      <td>
        {reference === null ? (
          <span className={styles.empty}>no reference</span>
        ) : (
          <ReferenceCell
            label={reference.label}
            value={reference.value}
            kind={replacement.targetName}
            path={replacement.targetKind !== null ? replacement.targetPath : null}
          />
        )}
      </td>
      <td>
        {replacement.submodelRef === null ? (
          <span className={styles.empty}>—</span>
        ) : (
          <span className={styles.mono} data-testid="comp-replacement-submodel">
            {replacement.submodelRef}
            {replacement.submodelPath === null ? ' ⚠' : ''}
          </span>
        )}
      </td>
    </tr>
  );
}

export function CompView(): React.ReactElement {
  const revision = useWorkbench((state) => state.document?.revision ?? null);
  const fetchComp = useWorkbench((state) => state.fetchComp);
  const [result, setResult] = useState<CompResult | null>(null);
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
        const response = await fetchComp();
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
          setError('the comp content could not be read (worker incident)');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [revision, fetchComp]);

  if (revision === null) {
    return (
      <div className={styles.view} data-testid="comp-view-empty">
        <p>Open a document to see its composed models.</p>
      </div>
    );
  }
  if (error !== null) {
    return (
      <div className={styles.view} data-testid="comp-view-error">
        <p>The comp content could not be read: {error}</p>
      </div>
    );
  }
  if (result === null) {
    return (
      <div className={styles.view} data-testid="comp-view-loading">
        <p>Reading the comp content…</p>
      </div>
    );
  }
  if (!result.present) {
    return (
      <div className={styles.view} data-testid="comp-view-absent">
        <h2 className={styles.title}>Composed Models (comp)</h2>
        <p className={styles.empty}>
          This document declares the comp package but carries no model definitions, external model
          definitions, submodels or replacements.
        </p>
      </div>
    );
  }

  return (
    <div className={styles.view} data-testid="comp-view">
      <h2 className={styles.title}>Composed Models (comp)</h2>
      <p className={styles.subtitle} data-testid="comp-not-flattened">
        The composed model is <strong>not flattened</strong>: the workbench shows the composition as
        stored — the submodels' content is not inlined into the model's objects, and the replacement
        sites are shown exactly as the document spells them.
      </p>

      <section className={styles.section} aria-label="Model definitions">
        <h3 className={styles.sectionTitle}>
          Model definitions <span className={styles.badge}>{result.modelDefinitions.length}</span>
        </h3>
        {result.modelDefinitions.length === 0 ? (
          <p className={styles.empty}>The document declares no model definitions.</p>
        ) : (
          result.modelDefinitions.map((definition) => (
            <DefinitionCard key={definition.path} definition={definition} />
          ))
        )}
      </section>

      <section className={styles.section} aria-label="External model definitions">
        <h3 className={styles.sectionTitle}>
          External model definitions{' '}
          <span className={styles.badge}>{result.externalModelDefinitions.length}</span>
        </h3>
        {result.externalModelDefinitions.length === 0 ? (
          <p className={styles.empty}>The document declares no external model definitions.</p>
        ) : (
          result.externalModelDefinitions.map((external) => (
            <ExternalCard key={external.path} external={external} />
          ))
        )}
      </section>

      <section className={styles.section} aria-label="Submodels">
        <h3 className={styles.sectionTitle}>
          Submodels <span className={styles.badge}>{result.submodels.length}</span>
        </h3>
        {result.submodels.length === 0 ? (
          <p className={styles.empty}>The model instantiates no submodels.</p>
        ) : (
          result.submodels.map((submodel) => (
            <SubmodelCard key={submodel.path} submodel={submodel} />
          ))
        )}
      </section>

      <section className={styles.section} aria-label="Replacements">
        <h3 className={styles.sectionTitle}>
          Replacements <span className={styles.badge}>{result.replacements.length}</span>
        </h3>
        {result.replacements.length === 0 ? (
          <p className={styles.empty}>
            The model carries no replacement sites (no{' '}
            <span className={styles.mono}>comp:replacedElement</span> and no{' '}
            <span className={styles.mono}>comp:replacedBy</span>).
          </p>
        ) : (
          <table className={styles.table} data-testid="comp-replacements-table">
            <thead>
              <tr>
                <th>carrier (object)</th>
                <th>site</th>
                <th>reference → target</th>
                <th>submodelRef</th>
              </tr>
            </thead>
            <tbody>
              {result.replacements.map((replacement) => (
                <ReplacementRow key={replacement.path} replacement={replacement} />
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
