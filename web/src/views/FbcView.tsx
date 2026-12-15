/**
 * The fbc package view (task C8; workbench spec section 8 F-PKG, fbc item): the flux bounds
 * table with the bound parameters RESOLVED to values, the objectives with their coefficients,
 * the gene products, and the gene-product associations rendered as readable boolean expressions
 * (`b3916 or (b1723 and b0001)` — the spec's own example shape; the parser/printer is the pure
 * `lib/geneAssociations.ts`).
 *
 * The data is the `read.fbc` structural walk (decision D39; `lib/fbcWalk.ts`): every value
 * crosses as the STORED text. The view parses what it can display (numbers, booleans) and shows
 * what it cannot raw with a red ⚠ marker and the parse complaint (the C1B malformed-value
 * pattern). This is the "read a broken document" showcase the library's own
 * `unreadable_attributes` fixture motivates: a malformed coefficient, charge or bound value
 * renders as raw text in its cell — the view stays usable and the console stays clean.
 *
 * The species charge / chemical-formula columns live in the COMPONENT SPECIES TABLE (the
 * manifest-driven columns, extended per class when fbc is declared — `lib/tableColumns.ts`);
 * this view repeats them in its own compact table so the fbc story is told in one place.
 */

import { useEffect, useState } from 'react';
import styles from './packageViews.module.css';
import { useWorkbench } from '../state/store';
import { formatGeneAssociation } from '../lib/geneAssociations';
import type { FbcResult, FluxBoundData, FbcReactionData } from '../protocol/messages';

const NUMBER_PATTERN = /^\s*[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?\s*$/;

/** A numeric value as stored: parsed when it parses (including the package's INF keywords), raw
 *  with a ⚠ marker when it does not. */
function NumberCell({ raw }: { raw: string | null }): React.ReactElement {
  if (raw === null) {
    return <span className={styles.empty}>—</span>;
  }
  if (raw === 'INF' || raw === '-INF') {
    return <span className={styles.mono}>{raw}</span>;
  }
  if (NUMBER_PATTERN.test(raw)) {
    return <span className={styles.mono}>{raw.trim()}</span>;
  }
  return (
    <span
      className={styles.malformed}
      title={`the stored value does not parse as a number: “${raw}”`}
      data-testid="fbc-malformed-value"
    >
      ⚠ <span className={styles.malformedText}>{raw}</span>
    </span>
  );
}

/** One flux bound cell: the resolved VALUE first (the spec's "resolved to values"), the parameter
 *  sid as secondary text; an unresolved sid is shown as stored with an honest marker. */
function BoundCell({ bound }: { bound: FluxBoundData }): React.ReactElement {
  if (bound.sid === null) {
    return <span className={styles.empty}>no bound stated</span>;
  }
  if (!bound.resolved) {
    return (
      <span
        data-testid="fbc-bound-unresolved"
        title={`no parameter named “${bound.sid}” in this model`}
      >
        <span className={styles.mono}>{bound.sid}</span>{' '}
        <span className={styles.malformed}>⚠ unresolved</span>
      </span>
    );
  }
  return (
    <span data-testid="fbc-bound">
      <NumberCell raw={bound.value} />{' '}
      <span className={styles.mono} title="the bound parameter's sid">
        ({bound.sid})
      </span>
    </span>
  );
}

/** Renders the association AST with gene LABELS (falling back to ids), as a readable boolean
 *  expression; the raw XML when the parser refused the tree (never a wrong expression). */
function AssociationView({
  reaction,
  geneLabels,
}: {
  reaction: FbcReactionData;
  geneLabels: Map<string, string>;
}): React.ReactElement {
  const display = (geneProduct: string): string => geneLabels.get(geneProduct) ?? geneProduct;
  if (reaction.association === null) {
    return (
      <span data-testid="fbc-association-raw">
        <span className={styles.empty}>
          {reaction.associationXml === null
            ? 'no gene-product association'
            : 'the stored association is outside the grammar the printer reads — shown raw:'}
        </span>
        {reaction.associationXml !== null ? (
          <pre className={styles.rawXml}>{reaction.associationXml}</pre>
        ) : null}
      </span>
    );
  }
  return (
    <span className={styles.mono} data-testid="fbc-association" data-reaction={reaction.id ?? ''}>
      {formatGeneAssociation(reaction.association, display)}
    </span>
  );
}

export function FbcView(): React.ReactElement {
  const revision = useWorkbench((state) => state.document?.revision ?? null);
  const fetchFbc = useWorkbench((state) => state.fetchFbc);
  const [result, setResult] = useState<FbcResult | null>(null);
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
        const response = await fetchFbc();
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
          setError('the fbc content could not be read (worker incident)');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [revision, fetchFbc]);

  if (revision === null) {
    return (
      <div className={styles.view} data-testid="fbc-view-empty">
        <p>Open a document to see its constraint-based content.</p>
      </div>
    );
  }
  if (error !== null) {
    return (
      <div className={styles.view} data-testid="fbc-view-error">
        <p>The fbc content could not be read: {error}</p>
      </div>
    );
  }
  if (result === null) {
    return (
      <div className={styles.view} data-testid="fbc-view-loading">
        <p>Reading the constraint-based content…</p>
      </div>
    );
  }
  if (!result.present) {
    return (
      <div className={styles.view} data-testid="fbc-view-absent">
        <h2 className={styles.title}>Flux Balance Constraints (fbc)</h2>
        <p className={styles.empty}>
          The document declares the fbc package but its model carries no fbc content — no{' '}
          <span className={styles.mono}>fbc:strict</span> flag, objectives, gene products or flux
          bounds — to show.
        </p>
      </div>
    );
  }

  const geneLabels = new Map<string, string>();
  for (const gene of result.geneProducts) {
    if (gene.id !== null) {
      geneLabels.set(gene.id, gene.label ?? gene.id);
    }
  }
  const reactionsWithAssociation = result.reactions.filter(
    (reaction) => reaction.association !== null || reaction.associationXml !== null,
  );
  const speciesWithFbc = result.species.filter(
    (species) => species.charge !== null || species.formula !== null,
  );

  return (
    <div className={styles.view} data-testid="fbc-view">
      <div className={styles.header}>
        <h2 className={styles.title}>Flux Balance Constraints (fbc)</h2>
        <p className={styles.countLine} data-testid="fbc-counts">
          {result.reactions.length} reactions with fbc attributes · {result.objectives.length}{' '}
          {result.objectives.length === 1 ? 'objective' : 'objectives'} ·{' '}
          {result.geneProducts.length} gene products
          {result.strict !== null ? (
            <>
              {' '}
              · <span className={styles.mono}>fbc:strict</span> ={' '}
              {result.strict === 'true' || result.strict === 'false' ? (
                result.strict
              ) : (
                <span
                  className={styles.malformed}
                  title={`the stored value is not a boolean: “${result.strict}”`}
                >
                  ⚠ <span className={styles.malformedText}>{result.strict}</span>
                </span>
              )}
            </>
          ) : null}
        </p>
      </div>

      <section className={styles.section} aria-label="Flux bounds">
        <h3 className={styles.sectionTitle}>Flux bounds — parameters resolved to values</h3>
        <table className={styles.table} data-testid="fbc-flux-table">
          <thead>
            <tr>
              <th>reaction</th>
              <th>name</th>
              <th>lower bound</th>
              <th>upper bound</th>
            </tr>
          </thead>
          <tbody>
            {result.reactions.map((reaction) => (
              <tr
                key={reaction.path}
                data-testid="fbc-reaction-row"
                data-reaction={reaction.id ?? ''}
              >
                <td className={styles.mono}>{reaction.id ?? '—'}</td>
                <td>{reaction.name ?? '—'}</td>
                <td>
                  <BoundCell bound={reaction.lower} />
                </td>
                <td>
                  <BoundCell bound={reaction.upper} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {result.objectives.length > 0 ? (
        <section className={styles.section} aria-label="Objectives">
          <h3 className={styles.sectionTitle}>Objectives</h3>
          <table className={styles.table} data-testid="fbc-objectives-table">
            <thead>
              <tr>
                <th>id</th>
                <th>type</th>
                <th>flux objectives (reaction × coefficient)</th>
              </tr>
            </thead>
            <tbody>
              {result.objectives.map((objective) => (
                <tr
                  key={objective.path}
                  data-testid="fbc-objective-row"
                  data-objective={objective.id ?? ''}
                >
                  <td className={styles.mono}>
                    {objective.id ?? '—'}
                    {objective.active ? (
                      <span
                        className={`${styles.badge} ${styles.badgeActive}`}
                        title="the model's activeObjective"
                      >
                        active
                      </span>
                    ) : null}
                  </td>
                  <td>{objective.boundType ?? '—'}</td>
                  <td>
                    {objective.fluxObjectives.length === 0 ? (
                      <span className={styles.empty}>no flux objectives</span>
                    ) : (
                      <ul className={styles.plainList}>
                        {objective.fluxObjectives.map((flux) => (
                          <li key={flux.path} data-testid="fbc-flux-objective">
                            <span className={styles.mono}>{flux.reaction ?? '—'}</span>
                            {' × '}
                            <NumberCell raw={flux.coefficient} />
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}

      {result.geneProducts.length > 0 || reactionsWithAssociation.length > 0 ? (
        <section className={styles.section} aria-label="Gene products and associations">
          <h3 className={styles.sectionTitle}>Gene products</h3>
          {result.geneProducts.length === 0 ? (
            <p className={styles.empty}>The model declares no gene products.</p>
          ) : (
            <table className={styles.table} data-testid="fbc-gene-products-table">
              <thead>
                <tr>
                  <th>id</th>
                  <th>label</th>
                  <th>name</th>
                  <th>associated species</th>
                </tr>
              </thead>
              <tbody>
                {result.geneProducts.map((gene) => (
                  <tr key={gene.path} data-testid="fbc-gene-product-row" data-gene={gene.id ?? ''}>
                    <td className={styles.mono}>{gene.id ?? '—'}</td>
                    <td className={styles.mono}>{gene.label ?? '—'}</td>
                    <td>{gene.name ?? '—'}</td>
                    <td className={styles.mono}>{gene.associatedSpecies ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <h3 className={styles.sectionTitle} style={{ marginTop: '0.75rem' }}>
            Gene-product associations (readable boolean expressions)
          </h3>
          {reactionsWithAssociation.length === 0 ? (
            <p className={styles.empty}>No reaction carries a gene-product association.</p>
          ) : (
            <table className={styles.table} data-testid="fbc-associations-table">
              <thead>
                <tr>
                  <th>reaction</th>
                  <th>association</th>
                </tr>
              </thead>
              <tbody>
                {reactionsWithAssociation.map((reaction) => (
                  <tr key={reaction.path} data-testid="fbc-association-row">
                    <td className={styles.mono}>{reaction.id ?? '—'}</td>
                    <td>
                      <AssociationView reaction={reaction} geneLabels={geneLabels} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      ) : null}

      {speciesWithFbc.length > 0 ? (
        <section className={styles.section} aria-label="Species charge and formula">
          <h3 className={styles.sectionTitle}>Species charge and chemical formula</h3>
          <p className={styles.countLine}>
            The species component table carries the same columns when fbc is declared; they are
            repeated here so the package's story is told in one place.
          </p>
          <table className={styles.table} data-testid="fbc-species-table">
            <thead>
              <tr>
                <th>species</th>
                <th>charge</th>
                <th>chemical formula</th>
              </tr>
            </thead>
            <tbody>
              {speciesWithFbc.map((species) => (
                <tr key={species.id ?? ''} data-testid="fbc-species-row">
                  <td className={styles.mono}>{species.id ?? '—'}</td>
                  <td>
                    <NumberCell raw={species.charge} />
                  </td>
                  <td className={styles.mono}>{species.formula ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}
    </div>
  );
}
