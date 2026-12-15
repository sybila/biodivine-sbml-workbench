/**
 * The qual package view (task C8; workbench spec section 8 F-PKG, qual item): the regulatory
 * graph, the transition table with the function terms rendered as math, and the qualitative
 * species with their initial and maximum levels.
 *
 * The data is the `read.qual` structural walk (decision D39; `lib/qualWalk.ts`): every value
 * crosses as the STORED text, so a malformed level or sign renders raw with a marker instead of
 * breaking the view (the C1B pattern, spec §1's "read a broken document"). The graph itself is
 * plain SVG built from the pure `lib/qualGraph.ts` — no Cytoscape (D39: the qual graph is small
 * and needs no canvas interaction; the D37 layout-drawing precedent; Cytoscape stays out of the
 * initial-JS budget, D34).
 *
 * The graph's heads carry the `sign`: `positive` → arrowhead, `negative` → bar (T-head),
 * `dual`/`unknown`/absent → a dashed edge with a `?` label (the package's enum is open; an
 * unknown sign degrades honestly). Colour is never the only carrier: every edge also carries a
 * `<title>` naming the transition and the sign, and the legend spells the heads out.
 *
 * The function terms render through the C3 pipeline: a `functionTerm` row fetches its formula
 * with `read.math` at the term's structural path and the field `math` (`MathFieldView` — typeset,
 * raw XML and, when the formula is losslessly editable, the infix editor).
 */

import { useEffect, useState } from 'react';
import styles from './packageViews.module.css';
import { useWorkbench } from '../state/store';
import { MathFieldView } from '../math/MathFieldView';
import {
  buildQualGraph,
  signMarker,
  QUAL_GRAPH_WIDTH,
  QUAL_GRAPH_HEIGHT,
  QUAL_NODE_RADIUS,
} from '../lib/qualGraph';
import type { QualResult, QualSpeciesData, QualTransitionData } from '../protocol/messages';

/** A numeric attribute as stored: parsed when it parses, raw-with-marker when it does not. */
function NumberCell({
  raw,
  fallback,
}: {
  raw: string | null;
  fallback?: string;
}): React.ReactElement {
  if (raw === null) {
    return <span className={styles.empty}>{fallback ?? '—'}</span>;
  }
  const value = Number(raw);
  if (
    raw.trim().length > 0 &&
    Number.isFinite(value) &&
    /^\s*[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?\s*$/.test(raw)
  ) {
    return <span className={styles.mono}>{raw.trim()}</span>;
  }
  return (
    <span
      className={styles.malformed}
      title={`the stored value does not parse as a number: “${raw}”`}
    >
      ⚠ <span className={styles.malformedText}>{raw}</span>
    </span>
  );
}

/** The regulatory graph as plain SVG (decision D39). JSX-built with text content only —
 *  the C3 renderer's injection-free invariant: no innerHTML with document strings. */
function RegulatoryGraph({ qual }: { qual: QualResult }): React.ReactElement {
  const graph = buildQualGraph(qual);
  const svg = (
    <svg
      className={styles.graph}
      viewBox={`0 0 ${QUAL_GRAPH_WIDTH} ${QUAL_GRAPH_HEIGHT}`}
      role="img"
      aria-label={`Regulatory graph: ${graph.nodes.length} qualitative species, ${graph.edges.length} regulatory edges`}
      data-testid="qual-graph"
    >
      <defs>
        <marker
          id="qual-arrow-positive"
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="7"
          markerHeight="7"
          orient="auto-start-reverse"
        >
          <path d="M 0 0 L 10 5 L 0 10 z" fill="currentColor" />
        </marker>
        <marker
          id="qual-bar-negative"
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="7"
          markerHeight="7"
          orient="auto-start-reverse"
        >
          <path d="M 8 0 L 8 10" stroke="currentColor" strokeWidth="2.5" fill="none" />
        </marker>
      </defs>
      {graph.edges.map((edge) => {
        const kind = signMarker(edge.sign);
        return (
          <path
            key={edge.key}
            className={`${styles.graphEdge} ${kind === 'unknown' ? styles.graphEdgeUnknown : ''}`}
            d={edge.path}
            data-testid="qual-edge"
            data-from={edge.from}
            data-to={edge.to}
            data-sign={edge.sign ?? ''}
            data-self-loop={edge.selfLoop ? 'true' : 'false'}
            markerEnd={
              kind === 'positive'
                ? 'url(#qual-arrow-positive)'
                : kind === 'negative'
                  ? 'url(#qual-bar-negative)'
                  : undefined
            }
          >
            <title>
              {`${edge.transitionId ?? 'transition'}: ${edge.from} ${edge.sign ?? 'unknown sign'} → ${edge.to}`}
              {kind === 'unknown' ? ' (dashed: the sign is not positive or negative)' : ''}
            </title>
          </path>
        );
      })}
      {graph.nodes.map((node) => (
        <g
          key={node.id}
          className={styles.graphNode}
          data-testid="qual-node"
          data-species={node.id}
        >
          <circle cx={node.x} cy={node.y} r={QUAL_NODE_RADIUS} />
          <text x={node.x} y={node.y + QUAL_NODE_RADIUS + 14} textAnchor="middle">
            {node.label}
          </text>
        </g>
      ))}
    </svg>
  );
  return (
    <div>
      {svg}
      <div className={styles.graphLegend}>
        <span>
          <svg width="34" height="12" aria-hidden="true">
            <line x1="0" y1="6" x2="24" y2="6" stroke="currentColor" strokeWidth="1.5" />
            <path d="M 24 2 L 32 6 L 24 10 z" fill="currentColor" />
          </svg>{' '}
          positive (arrow)
        </span>
        <span>
          <svg width="34" height="12" aria-hidden="true">
            <line x1="0" y1="6" x2="26" y2="6" stroke="currentColor" strokeWidth="1.5" />
            <line x1="28" y1="1" x2="28" y2="11" stroke="currentColor" strokeWidth="2.5" />
          </svg>{' '}
          negative (bar)
        </span>
        <span>
          <svg width="34" height="12" aria-hidden="true">
            <line
              x1="0"
              y1="6"
              x2="32"
              y2="6"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeDasharray="5 4"
            />
          </svg>{' '}
          dual / unknown sign (dashed)
        </span>
      </div>
      {graph.unresolved > 0 ? (
        <p className={styles.countLine} data-testid="qual-graph-unresolved">
          {graph.unresolved} input/output {graph.unresolved === 1 ? 'pair' : 'pairs'} reference
          {graph.unresolved === 1 ? 's' : ''} that are not qualitative species of this document —
          counted, not drawn.
        </p>
      ) : null}
    </div>
  );
}

/** One species row: the level bounds with the package's defaults stated (initialLevel absent =
 *  0, rule qual-20501's default). */
function SpeciesRow({ species }: { species: QualSpeciesData }): React.ReactElement {
  return (
    <tr data-testid="qual-species-row" data-species={species.id ?? ''}>
      <td className={styles.mono}>{species.id ?? '—'}</td>
      <td>{species.name ?? '—'}</td>
      <td className={styles.mono}>{species.compartment ?? '—'}</td>
      <td>
        <NumberCell raw={species.initialLevel} fallback="0 (default)" />
      </td>
      <td>
        <NumberCell raw={species.maxLevel} />
      </td>
      <td>
        {species.constant === null ? (
          '—'
        ) : species.constant === 'true' ? (
          'true'
        ) : species.constant === 'false' ? (
          'false'
        ) : (
          <span
            className={styles.malformed}
            title={`the stored value is not a boolean: “${species.constant}”`}
          >
            ⚠ <span className={styles.malformedText}>{species.constant}</span>
          </span>
        )}
      </td>
    </tr>
  );
}

/** The sign as text with its marker word (never colour-only). */
function SignText({ sign }: { sign: string | null }): React.ReactElement {
  if (sign === null) {
    return <span className={styles.empty}>no sign</span>;
  }
  const word =
    sign === 'positive' ? 'positive (→)' : sign === 'negative' ? 'negative (⊣)' : `${sign} (?)`;
  return <span>{word}</span>;
}

function TransitionBlock({ transition }: { transition: QualTransitionData }): React.ReactElement {
  const terms = transition.terms;
  return (
    <div
      className={styles.section}
      data-testid="qual-transition"
      data-transition={transition.id ?? ''}
    >
      <h4 className={styles.sectionTitle}>
        <span className={styles.mono}>{transition.id ?? '(no id)'}</span>
        {transition.name !== null ? ` — ${transition.name}` : ''}
      </h4>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>Inputs (species · sign · effect)</th>
            <th>Outputs (species · effect)</th>
          </tr>
        </thead>
        <tbody>
          <tr data-testid="qual-io-row">
            <td>
              {transition.inputs.length === 0 ? (
                <span className={styles.empty}>no inputs</span>
              ) : (
                <ul className={styles.plainList}>
                  {transition.inputs.map((input) => (
                    <li key={input.path} data-testid="qual-input-row">
                      <span className={styles.mono}>{input.qualitativeSpecies ?? '—'}</span>
                      {' · '}
                      <SignText sign={input.sign} />
                      {input.thresholdLevel !== null ? (
                        <>
                          {' · threshold '}
                          <span className={styles.mono}>{input.thresholdLevel}</span>
                        </>
                      ) : null}
                      {input.transitionEffect !== null && input.transitionEffect !== 'none' ? (
                        <>
                          {' · '}
                          {input.transitionEffect}
                        </>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </td>
            <td>
              {transition.outputs.length === 0 ? (
                <span className={styles.empty}>no outputs</span>
              ) : (
                <ul className={styles.plainList}>
                  {transition.outputs.map((output) => (
                    <li key={output.path} data-testid="qual-output-row">
                      <span className={styles.mono}>{output.qualitativeSpecies ?? '—'}</span>
                      {' · '}
                      {output.transitionEffect ?? '—'}
                      {output.outputLevel !== null ? (
                        <>
                          {' · level '}
                          <span className={styles.mono}>{output.outputLevel}</span>
                        </>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </td>
          </tr>
        </tbody>
      </table>
      <table className={styles.table} data-testid="qual-terms-table">
        <thead>
          <tr>
            <th>Term</th>
            <th>Result level</th>
            <th>Condition</th>
          </tr>
        </thead>
        <tbody>
          {terms.map((term) => (
            <tr key={term.path} data-testid="qual-term-row" data-term-kind={term.kind}>
              <td>
                {term.kind === 'defaultTerm'
                  ? 'default'
                  : term.kind === 'functionTerm'
                    ? 'function term'
                    : term.kind}
              </td>
              <td>
                <NumberCell raw={term.resultLevel} />
              </td>
              <td>
                {term.kind === 'defaultTerm' ? (
                  <span className={styles.empty}>
                    applies when no function term&apos;s formula holds
                  </span>
                ) : term.kind === 'functionTerm' ? (
                  <MathFieldView field="math" path={term.path} fallbackXml="" />
                ) : (
                  <span className={styles.empty}>
                    an unknown term element — shown by its name; the raw XML view of the object
                    carries its content
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function QualView(): React.ReactElement {
  const revision = useWorkbench((state) => state.document?.revision ?? null);
  const fetchQual = useWorkbench((state) => state.fetchQual);
  const [result, setResult] = useState<QualResult | null>(null);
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
        const response = await fetchQual();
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
          setError('the qual content could not be read (worker incident)');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [revision, fetchQual]);

  if (revision === null) {
    return (
      <div className={styles.view} data-testid="qual-view-empty">
        <p>Open a document to see its qualitative-model content.</p>
      </div>
    );
  }
  if (error !== null) {
    return (
      <div className={styles.view} data-testid="qual-view-error">
        <p>The qual content could not be read: {error}</p>
      </div>
    );
  }
  if (result === null) {
    return (
      <div className={styles.view} data-testid="qual-view-loading">
        <p>Reading the qualitative-model content…</p>
      </div>
    );
  }
  if (!result.present) {
    return (
      <div className={styles.view} data-testid="qual-view-absent">
        <h2 className={styles.title}>Qualitative Models (qual)</h2>
        <p className={styles.empty}>
          The document declares the qual package but its model carries no{' '}
          <span className={styles.mono}>listOfQualitativeSpecies</span> and no{' '}
          <span className={styles.mono}>listOfTransitions</span> — there is no qualitative-model
          content to show.
        </p>
      </div>
    );
  }

  const functionTermCount = result.transitions.reduce(
    (sum, transition) =>
      sum + transition.terms.filter((term) => term.kind === 'functionTerm').length,
    0,
  );

  return (
    <div className={styles.view} data-testid="qual-view">
      <div className={styles.header}>
        <h2 className={styles.title}>Qualitative Models (qual)</h2>
        <p className={styles.countLine} data-testid="qual-counts">
          {result.species.length} qualitative species · {result.transitions.length} transitions ·{' '}
          {functionTermCount} function terms
        </p>
      </div>

      <section className={styles.section} aria-label="Regulatory graph">
        <h3 className={styles.sectionTitle}>Regulatory graph</h3>
        <RegulatoryGraph qual={result} />
      </section>

      <section className={styles.section} aria-label="Qualitative species">
        <h3 className={styles.sectionTitle}>Qualitative species — initial and maximum levels</h3>
        <table className={styles.table} data-testid="qual-species-table">
          <thead>
            <tr>
              <th>id</th>
              <th>name</th>
              <th>compartment</th>
              <th>initial level</th>
              <th>maximum level</th>
              <th>constant</th>
            </tr>
          </thead>
          <tbody>
            {result.species.map((species) => (
              <SpeciesRow key={species.path} species={species} />
            ))}
          </tbody>
        </table>
      </section>

      <section aria-label="Transitions">
        <h3 className={styles.sectionTitle}>Transitions and their function terms</h3>
        {result.transitions.map((transition) => (
          <TransitionBlock key={transition.path} transition={transition} />
        ))}
      </section>
    </div>
  );
}
