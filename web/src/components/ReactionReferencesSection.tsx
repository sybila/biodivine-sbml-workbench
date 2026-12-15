/**
 * The reaction reference editor (task GHGAPS, gap GAP-3; workbench spec section 8 F-EDIT:
 * "Reaction editor (P1): add and remove reactants, products and modifiers with species pickers
 * and stoichiometry").
 *
 * The inspector's section for an EXISTING reaction's reference sides. It reads the sides from
 * `read.object`'s `reactionSides` (the stored text of every `speciesReference` /
 * `modifierSpeciesReference`, each addressed by its structural path — a reference carries no id
 * and appears in no component table) and performs every change through the generic edit surface:
 *
 *  - **add** — `edit.create` with the reaction as parent, the side's `listOf*` container as
 *    `listName` and a `speciesReference` / `modifierSpeciesReference` item. ONE transaction, ONE
 *    history entry (spec section 4.6). The new reference carries `constant="false"`: Level 3
 *    Version 2 requires the attribute (rule 21116) and the library's typed constructors do not
 *    set it (API-FINDINGS C4-2) — the same spelling the create-reaction dialog uses;
 *  - **remove** — `edit.remove` by the reference's path. ONE transaction;
 *  - **stoichiometry** — `edit.setAttribute` by the reference's path through the inspector's own
 *    `EditableAttribute` (the manifest's `double` widget; decision D23's commit policy).
 *
 * The species picker is the C6 manifest-driven one (`lib/referencePickers.ts`): the target class
 * comes from the A4 manifest's `refTargets` for `SpeciesReference.species`, never from a
 * hardcoded list; free text stays available with the C6 warning when the value matches no
 * candidate.
 *
 * Every transaction moves the revision, which re-reads the object — the sides, the equation
 * column of the reaction table and the issue badges all refresh through the store's
 * revision-tagged discipline. No dialog here moves the route (the D31 lesson does not bite: the
 * section lives inside `ObjectDetails` and the object's key does not change).
 */

import { useEffect, useMemo, useState } from 'react';
import styles from './components.module.css';
import { useWorkbench } from '../state/store';
import {
  buildClassIndex,
  classesForElement,
  unifiedAttributes,
  type ManifestClass,
  type UnifiedAttribute,
} from '../lib/manifest';
import {
  buildItemClassIndex,
  candidateWarning,
  pickerPlanFor,
  targetLabelOf,
} from '../lib/referencePickers';
import { isValidSId, isValidSbmlNumber } from '../lib/identifiers';
import { EditableAttribute } from './EditableAttribute';
import type { ObjectResult, ReactionRefInfo, ReactionSidesData } from '../protocol/messages';

/** The three reference sides and their `listOf*` containers (the `edit.create` `listName`). */
const SIDE_FIELDS = ['reactants', 'products', 'modifiers'] as const;
type SideField = (typeof SIDE_FIELDS)[number];

const SIDE_LISTS: Record<SideField, string> = {
  reactants: 'listOfReactants',
  products: 'listOfProducts',
  modifiers: 'listOfModifiers',
};

const SIDE_LABELS: Record<SideField, string> = {
  reactants: 'Reactants',
  products: 'Products',
  modifiers: 'Modifiers',
};

/** The candidate cap of the species picker (the C6 picker's cap, decision D32). */
const PICKER_ROW_CAP = 1000;

/** The manifest attribute records of the two reference classes (the section degrades to plain
 *  text when the manifest has not loaded or names no class — the core classes are always there). */
function referenceFields(manifest: ManifestClass[] | null): {
  species: UnifiedAttribute | null;
  stoichiometry: UnifiedAttribute | null;
} {
  if (manifest === null) {
    return { species: null, stoichiometry: null };
  }
  const index = buildClassIndex(manifest);
  const find = (className: string, name: string): UnifiedAttribute | null => {
    const attributes = unifiedAttributes(classesForElement(index, className));
    return attributes.find((attribute) => attribute.name === name) ?? null;
  };
  // The reactant/product side holds `speciesReference`; the modifier side holds
  // `modifierSpeciesReference`. Both carry `species` and `stoichiometry`; the picker plan is
  // derived from whichever class the row belongs to (the two resolve to the same targets).
  // NOTE: `classesForElement` is keyed by the element's LOCAL NAME (the manifest index's key),
  // not by the manifest CLASS name.
  const species =
    find('speciesReference', 'species') ?? find('modifierSpeciesReference', 'species');
  const stoichiometry =
    find('speciesReference', 'stoichiometry') ?? find('modifierSpeciesReference', 'stoichiometry');
  return { species, stoichiometry };
}

export function ReactionReferencesSection({
  data,
  manifest,
  readOnly,
}: {
  data: ObjectResult;
  manifest: ManifestClass[] | null;
  /** An unmodelled level opens read-only (spec section 8 F-OPEN): the sides are shown, the
   *  controls stay hidden like every other edit control. */
  readOnly: boolean;
}): React.ReactElement | null {
  const sides: ReactionSidesData | undefined = data.reactionSides;
  const createObject = useWorkbench((state) => state.createObject);
  const removeObject = useWorkbench((state) => state.removeObject);
  const fetchList = useWorkbench((state) => state.fetchList);
  const navigate = useWorkbench((state) => state.navigate);
  const revision = useWorkbench((state) => state.document?.revision ?? -1);

  const [error, setError] = useState<string | null>(null);
  /** The per-side add-row drafts: `{species, stoichiometry}` (the picker select and the free-text
   *  input share one draft; the select wins when it carries a value). */
  const [drafts, setDrafts] = useState<
    Record<SideField, { species: string; stoichiometry: string }>
  >({
    reactants: { species: '', stoichiometry: '' },
    products: { species: '', stoichiometry: '' },
    modifiers: { species: '', stoichiometry: '' },
  });

  const fields = useMemo(() => referenceFields(manifest), [manifest]);
  const itemClassIndex = useMemo(
    () => buildItemClassIndex(manifest ?? ([] as readonly ManifestClass[])),
    [manifest],
  );
  const plan = useMemo(
    () => (fields.species === null ? null : pickerPlanFor(fields.species, itemClassIndex)),
    [fields.species, itemClassIndex],
  );

  /** The species candidates: ONE bounded `read.list` per target group, per revision (the C6
   *  picker's fetch pattern). `null` while loading; a notFound group is simply no candidates. */
  const [candidates, setCandidates] = useState<{
    rows: Array<{ id: string; name: string | null }>;
    ids: Set<string>;
    truncated: boolean;
  } | null>(null);
  useEffect(() => {
    if (plan === null || plan.mode !== 'picker' || manifest === null) {
      setCandidates(null);
      return;
    }
    let live = true;
    setCandidates(null);
    void (async () => {
      const rows: Array<{ id: string; name: string | null }> = [];
      const ids = new Set<string>();
      let truncated = false;
      for (const listKind of plan.listKinds) {
        try {
          const result = await fetchList(listKind, { offset: 0, limit: PICKER_ROW_CAP });
          if (!live) {
            return;
          }
          if (!result.ok) {
            if (result.error.kind !== 'notFound') {
              // A read failure is honest feedback; the picker degrades to free text (the Add
              // control stays usable — validation reports an unknown identifier).
              setError(result.error.message);
            }
            continue;
          }
          if (result.result.total > PICKER_ROW_CAP) {
            truncated = true;
          }
          for (const row of result.result.items) {
            if (row.id !== null && !ids.has(row.id)) {
              ids.add(row.id);
              rows.push({ id: row.id, name: row.name });
            }
          }
        } catch {
          if (live) {
            setError('the request failed (worker incident)');
          }
        }
      }
      if (live) {
        setCandidates({ rows, ids, truncated });
      }
    })();
    return () => {
      live = false;
    };
    // `revision` re-fetches the candidates after every transaction (a newly created species
    // joins the picker without a reload).
  }, [plan, manifest, fetchList, revision]);

  if (sides === undefined) {
    return null; // not a reaction (the worker only answers the field for reactions)
  }

  const setDraft = (
    side: SideField,
    patch: Partial<{ species: string; stoichiometry: string }>,
  ): void => {
    setDrafts((current) => ({
      ...current,
      [side]: { ...current[side], ...patch },
    }));
  };

  const addReference = async (side: SideField): Promise<void> => {
    setError(null);
    const draft = drafts[side];
    const species = draft.species.trim();
    if (species.length === 0) {
      setError(`Pick or type the species for the new ${side.slice(0, -1)}.`);
      return;
    }
    const speciesMessage = isValidSId(species)
      ? null
      : `"${species}" is not a valid SId: it starts with a letter or "_" and continues with letters, digits or "_" (no dots, dashes or colons).`;
    if (speciesMessage !== null) {
      setError(speciesMessage);
      return;
    }
    const stoichiometry = draft.stoichiometry.trim();
    if (stoichiometry.length > 0 && !isValidSbmlNumber(stoichiometry)) {
      setError(`"${stoichiometry}" is not a valid stoichiometry.`);
      return;
    }
    const initial: Record<string, string> = { species, constant: 'false' };
    if (stoichiometry.length > 0) {
      initial.stoichiometry = stoichiometry;
    }
    const outcome = await createObject({
      parentPath: data.path,
      listName: SIDE_LISTS[side],
      kind: side === 'modifiers' ? 'modifierSpeciesReference' : 'speciesReference',
      initial,
    });
    if (outcome === null) {
      setError('the request failed (a worker incident was recorded).');
      return;
    }
    if (!outcome.ok) {
      setError(outcome.message);
      return;
    }
    // The revision move re-reads the object; clear the draft so the row starts empty again.
    setDraft(side, { species: '', stoichiometry: '' });
  };

  const removeReference = async (ref: ReactionRefInfo): Promise<void> => {
    setError(null);
    const outcome = await removeObject({ path: ref.path });
    if (outcome === null) {
      setError('the request failed (a worker incident was recorded).');
      return;
    }
    if (!outcome.ok) {
      setError(outcome.message);
    }
  };

  return (
    <section aria-label="Reaction references" data-testid="reaction-references">
      <div className={styles.sectionHeader}>
        <h3 className={styles.sectionTitle}>Reaction references</h3>
      </div>
      <p className={styles.inspectorHint} data-testid="reaction-references-hint">
        The reaction&apos;s reactant, product and modifier references. Every add, remove or
        stoichiometry change is ONE undoable transaction (Ctrl/Cmd+Z); new references carry{' '}
        <span className={styles.mono}>constant=&quot;false&quot;</span> (required by Level 3 Version
        2, rule 21116).
      </p>
      {error !== null ? (
        <p className={styles.objectActionError} role="alert" data-testid="reaction-ref-error">
          {error}
        </p>
      ) : null}
      {SIDE_FIELDS.map((side) => {
        const refs = sides[side];
        const speciesField = fields.species;
        const stoichField = fields.stoichiometry;
        const draft = drafts[side];
        const draftWarning =
          candidates !== null && draft.species.trim().length > 0
            ? candidateWarning(draft.species.trim(), candidates.ids, 'species')
            : null;
        return (
          <div key={side} className={styles.referenceSide} data-testid={`reaction-side-${side}`}>
            <h4 className={styles.referenceSideTitle}>
              {SIDE_LABELS[side]}{' '}
              <span className={styles.inspectorHint}>
                ({refs.length}) — {SIDE_LISTS[side]}
              </span>
            </h4>
            {refs.length === 0 ? (
              <p className={styles.inspectorHint} data-testid={`reaction-side-${side}-empty`}>
                None.
              </p>
            ) : (
              <ul className={styles.referenceList} data-testid={`reaction-side-${side}-list`}>
                {refs.map((ref) => {
                  const species = ref.species;
                  return (
                    <li
                      key={ref.path}
                      className={styles.referenceRow}
                      data-testid="reaction-ref-row"
                    >
                      <span className={styles.referenceSpecies}>
                        {species === null ? (
                          <span
                            className={styles.malformedValue}
                            title="the reference carries no species attribute"
                          >
                            <span aria-hidden="true">⛔ </span>no species
                          </span>
                        ) : candidates !== null && candidates.ids.has(species) ? (
                          <button
                            type="button"
                            className={styles.usedByOwner}
                            data-testid="reaction-ref-species-link"
                            title={`Select the species ${species}`}
                            onClick={() =>
                              navigate({ view: 'object', kind: 'species', id: species })
                            }
                          >
                            <span className={styles.mono}>{species}</span>
                          </button>
                        ) : (
                          <>
                            <span className={styles.mono}>{species}</span>
                            {candidates !== null ? (
                              <span
                                className={styles.pickerWarning}
                                role="status"
                                title="matches no existing species — validation may report it as an unknown identifier"
                              >
                                {' '}
                                ⚠ no such species
                              </span>
                            ) : null}
                          </>
                        )}
                      </span>
                      <span className={styles.referenceStoich}>
                        <span className={styles.formLabel}>stoichiometry</span>
                        {stoichField !== null ? (
                          <EditableAttribute
                            path={ref.path}
                            field={stoichField}
                            read={
                              ref.stoichiometry === null
                                ? { state: 'absent' }
                                : { state: 'untyped', raw: ref.stoichiometry }
                            }
                            rawValue={ref.stoichiometry}
                            readOnly={readOnly}
                          />
                        ) : (
                          <span className={styles.mono}>{ref.stoichiometry ?? '—'}</span>
                        )}
                      </span>
                      {readOnly ? null : (
                        <button
                          type="button"
                          className={styles.fieldClear}
                          data-testid="reaction-ref-remove"
                          title="Remove this reference (one undoable transaction)"
                          aria-label={`Remove the ${side.slice(0, -1)} reference to ${species ?? 'an unknown species'}`}
                          onClick={() => void removeReference(ref)}
                        >
                          Remove
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {readOnly || speciesField === null ? null : (
              <span className={styles.referenceAdd} data-testid={`reaction-add-${side}`}>
                {plan !== null && plan.mode === 'picker' ? (
                  <select
                    className={styles.fieldInput}
                    aria-label={`Pick an existing species to add as ${side.slice(0, -1)}`}
                    data-testid={`reaction-add-picker-${side}`}
                    value=""
                    disabled={candidates === null}
                    onChange={(event) => {
                      if (event.target.value.length > 0) {
                        setDraft(side, { species: event.target.value });
                      }
                    }}
                  >
                    <option value="">
                      {candidates === null
                        ? 'loading species…'
                        : `choose an existing ${targetLabelOf(plan)}…`}
                    </option>
                    {candidates?.rows.map((row) => (
                      <option key={row.id} value={row.id}>
                        {row.name !== null ? `${row.id} — ${row.name}` : row.id}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className={styles.pickerNote}>
                    The manifest gives no enumerable species list for this reference — type the
                    identifier freely.
                  </span>
                )}
                <input
                  type="text"
                  className={styles.fieldInput}
                  aria-label={`Species identifier of the new ${side.slice(0, -1)} reference`}
                  data-testid={`reaction-add-species-${side}`}
                  placeholder="species id"
                  value={draft.species}
                  spellCheck={false}
                  onChange={(event) => setDraft(side, { species: event.target.value })}
                />
                <input
                  type="text"
                  className={styles.fieldInput}
                  aria-label={`Stoichiometry of the new ${side.slice(0, -1)} reference (optional)`}
                  data-testid={`reaction-add-stoich-${side}`}
                  placeholder="stoichiometry"
                  value={draft.stoichiometry}
                  spellCheck={false}
                  onChange={(event) => setDraft(side, { stoichiometry: event.target.value })}
                />
                <button
                  type="button"
                  data-testid={`reaction-add-submit-${side}`}
                  onClick={() => void addReference(side)}
                >
                  Add {side.slice(0, -1)}
                </button>
                {candidates !== null && candidates.truncated ? (
                  <span className={styles.pickerNote}>
                    showing the first {PICKER_ROW_CAP} species — type the identifier freely for the
                    rest
                  </span>
                ) : null}
                {draftWarning !== null ? (
                  <span
                    className={styles.pickerWarning}
                    role="status"
                    data-testid={`reaction-add-warning-${side}`}
                  >
                    ⚠ {draftWarning}
                  </span>
                ) : null}
              </span>
            )}
          </div>
        );
      })}
    </section>
  );
}
