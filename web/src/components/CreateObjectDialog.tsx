/**
 * The "Add …" dialog of a component group (task C4 part 1; workbench spec section 8 F-EDIT:
 * "Create objects: 'Add species/reaction/…' with a small dialog asking for the required
 * attributes, and sensible default suggestions (unique ids `s1`, `s2`, …)").
 *
 * The dialog is manifest-driven: the required attributes of the group's item class come from the
 * section 5.5 manifest, each with a type-appropriate widget (the same families as the inspector
 * form); the optional attributes live behind a "more attributes" disclosure so a class-specific
 * requirement the manifest does not mark (a species' "exactly one of initialConcentration /
 * initialAmount / initialCount") stays reachable without the dialog knowing any class by name.
 *
 * The id suggestion is the first free `<prefix><n>` (`s1`, `s2`, …) over the ids the group
 * already holds (one `read.list` request when the dialog opens).
 *
 * A reaction gets its reference rows here — reactants, products and modifiers, each a species
 * input (with the document's species ids as suggestions) and a stoichiometry — and they travel
 * in the create request's `items` tree, so "create a reaction with two reactants" is ONE
 * transaction and ONE history entry (spec section 4.6). Each `speciesReference` carries
 * `constant="false"`: Level 3 Version 2 requires the attribute (rule 21116) and `false` is the
 * documented default reading; the attribute stays editable in the inspector afterwards.
 *
 * The kinetic law is NOT part of this dialog: editing a law as infix text is task C5 (F-MATH),
 * and a reaction without a kinetic law validates cleanly — the raw XML and the kinetic-law
 * plumbing are reachable from the inspector.
 */

import { useEffect, useMemo, useState } from 'react';
import styles from './components.module.css';
import { useWorkbench } from '../state/store';
import {
  buildClassIndex,
  classesForElement,
  unifiedAttributes,
  type UnifiedAttribute,
} from '../lib/manifest';
import {
  idPrefixFor,
  isValidSId,
  isValidSboTerm,
  isValidSbmlNumber,
  suggestId,
} from '../lib/identifiers';
import type { EditCreateItem, OutlineGroup } from '../protocol/messages';

const NUMERIC_TYPES = new Set(['f64', 'double', 'float', 'u32', 'i32', 'integer', 'long', 'int']);

/** One reference row of the reaction editor (a reactant, product or modifier). */
interface ReferenceRow {
  species: string;
  stoichiometry: string;
}

type ReferenceSlot = 'reactants' | 'products' | 'modifiers';

const SLOT_LISTS: Record<ReferenceSlot, string> = {
  reactants: 'listOfReactants',
  products: 'listOfProducts',
  modifiers: 'listOfModifiers',
};

export function CreateObjectDialog({
  group,
  onClose,
}: {
  group: OutlineGroup;
  onClose: () => void;
}): React.ReactElement {
  const manifest = useWorkbench((state) => state.manifest);
  const outline = useWorkbench((state) => state.outline);
  const createObject = useWorkbench((state) => state.createObject);
  const fetchList = useWorkbench((state) => state.fetchList);
  const navigate = useWorkbench((state) => state.navigate);

  const [suggestedId, setSuggestedId] = useState<string | null>(null);
  const [speciesIds, setSpeciesIds] = useState<string[]>([]);
  const [idValue, setIdValue] = useState('');
  const [attrValues, setAttrValues] = useState<Record<string, string>>({});
  const [rows, setRows] = useState<Record<ReferenceSlot, ReferenceRow[]>>({
    reactants: [],
    products: [],
    modifiers: [],
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const isReaction = group.itemKind === 'reaction';

  // The id suggestion and the species suggestions: one list request each when the dialog opens.
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const result = await fetchList(group.listName, { offset: 0, limit: 100000 });
        if (!live) {
          return;
        }
        // A group the document does not have yet (the blank document's `listOfSpecies`) answers
        // notFound: the suggestion then starts from the empty set — `s1` is free by definition.
        const taken = new Set(
          result.ok ? result.result.items.flatMap((row) => (row.id === null ? [] : [row.id])) : [],
        );
        const suggestion = suggestId(idPrefixFor(group.itemKind), taken);
        setSuggestedId(suggestion);
        setIdValue((current) => (current.length === 0 ? suggestion : current));
      } catch {
        // The suggestion stays empty; the user types the id.
      }
      if (isReaction) {
        try {
          const speciesResult = await fetchList('species', { offset: 0, limit: 100000 });
          if (live && speciesResult.ok) {
            setSpeciesIds(
              speciesResult.result.items.flatMap((row) => (row.id === null ? [] : [row.id])),
            );
          }
        } catch {
          // The species suggestions stay empty.
        }
      }
    })();
    return () => {
      live = false;
    };
  }, [group.listName, group.itemKind, isReaction, fetchList]);

  // Escape closes (the dialog is modal; the app-level Escape handler must not also fire).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        if (!busy) {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose, busy]);

  const classIndex = useMemo(
    () => (manifest === null ? null : buildClassIndex(manifest)),
    [manifest],
  );
  const attributes = useMemo(() => {
    if (classIndex === null) {
      return [] as UnifiedAttribute[];
    }
    return unifiedAttributes(classesForElement(classIndex, group.itemKind));
  }, [classIndex, group.itemKind]);

  /** The declared namespace of one package (task C8 part 2): `null` for core (the unqualified
   *  spelling), the document's binding prefix for a declared package, `undefined` when the
   *  package is not declared (the commit refuses with an honest error then). The rule behind the
   *  qualification: a manifest member whose `package` is not core is written NAMESPACED by the
   *  library itself (the fixtures confirm it: `qual:id`, `qual:compartment`, `multi:id`,
   *  `fbc:charge`, ...) — recorded in `docs/API-FINDINGS.md`. */
  const declaredPrefixOf = (packageName: string): string | null | undefined => {
    if (packageName === 'core') {
      return null;
    }
    const decl = (outline?.declarations ?? []).find(
      (candidate) =>
        candidate.classification.kind === 'typed' &&
        candidate.classification.packageName === packageName,
    );
    return decl?.prefix;
  };

  const hasIdAttribute = attributes.some((attribute) => attribute.name === 'id');
  const requiredAttributes = attributes.filter(
    (attribute) => attribute.required && attribute.name !== 'id',
  );
  const optionalAttributes = attributes.filter(
    (attribute) => !attribute.required && attribute.name !== 'id',
  );

  /** The default value a required attribute starts from: the SBML-sensible reading of the
   *  booleans the core classes require (`reversible` defaults to true — SBML's own default and
   *  what `Reaction::new` writes; the flags default to false), the first value of an enumeration,
   *  empty for the rest (the user fills them). */
  const defaultValueFor = (attribute: UnifiedAttribute): string => {
    if (attribute.name === 'reversible') {
      return 'true';
    }
    if (typeof attribute.type === 'object') {
      return attribute.type.values[0] ?? '';
    }
    if (attribute.type === 'bool') {
      return 'false';
    }
    return '';
  };

  useEffect(() => {
    // Seed the required attributes' defaults once the manifest is there.
    setAttrValues((current) => {
      const seeded: Record<string, string> = { ...current };
      let changed = false;
      for (const attribute of requiredAttributes) {
        if (seeded[attribute.name] === undefined) {
          seeded[attribute.name] = defaultValueFor(attribute);
          changed = true;
        }
      }
      return changed ? seeded : current;
    });
  }, [attributes]);

  const submit = async (): Promise<void> => {
    if (busy) {
      return;
    }
    setError(null);
    // The element's namespace (task C8 part 2): a package group creates its object (and its
    // listOf* container) in the package's namespace — the declaration supplies the URL; an
    // undeclared package group refuses here with the honest fix-the-document message.
    let namespaceUri: string | null = null;
    if (group.packageName !== 'core') {
      const prefix = declaredPrefixOf(group.packageName);
      if (prefix === undefined) {
        setError(
          `the ${group.packageName} package is not declared in this document; enable it first (Overview → "Enable package…").`,
        );
        return;
      }
      const decl = (outline?.declarations ?? []).find(
        (candidate) =>
          candidate.classification.kind === 'typed' &&
          candidate.classification.packageName === group.packageName,
      );
      namespaceUri = decl?.url ?? null;
    }
    const initial: Record<string, string> = {};
    let idAssigned = false;
    if (hasIdAttribute) {
      const id = idValue.trim();
      if (id.length === 0) {
        setError('the new object needs an id.');
        return;
      }
      if (!isValidSId(id)) {
        setError(`"${id}" is not a valid SId (a letter or "_" first, then letters, digits, "_").`);
        return;
      }
      // A package object's identifier is namespaced too (`qual:id`, `multi:id`, ...): the key
      // carries the document's binding prefix for the attribute's package; the helper resolves
      // it in scope (wasm/src/edit.rs).
      const idAttribute = attributes.find((attribute) => attribute.name === 'id');
      const idPrefixBinding = declaredPrefixOf(idAttribute?.packageName ?? group.packageName);
      const idKey =
        idPrefixBinding === null || idPrefixBinding === undefined || idPrefixBinding.length === 0
          ? 'id'
          : `${idPrefixBinding}:id`;
      initial[idKey] = id;
      idAssigned = true;
    }
    for (const attribute of attributes) {
      const value = (attrValues[attribute.name] ?? '').trim();
      if (value.length === 0) {
        continue;
      }
      if (attribute.required) {
        // The same syntax checks the inspector's fields run (lib/identifiers.ts).
        const type = attribute.type;
        if ((type === 'SId' || type === 'SIdRef' || type === 'MetaId') && !isValidSId(value)) {
          setError(`"${value}" is not a valid ${attribute.name} value.`);
          return;
        }
        if (type === 'SboTerm' && !isValidSboTerm(value)) {
          setError(`"${value}" is not a valid SBO term ("SBO:" plus seven digits).`);
          return;
        }
        if (typeof type === 'string' && NUMERIC_TYPES.has(type) && !isValidSbmlNumber(value)) {
          setError(`"${value}" is not a number for ${attribute.name}.`);
          return;
        }
      }
      // The attribute key carries the package prefix for a namespaced attribute (task C8 part 2:
      // the manifest member's `package` is the namespace the library writes it in).
      const attrPrefix = declaredPrefixOf(attribute.packageName);
      const key =
        attrPrefix === null || attrPrefix === undefined || attrPrefix.length === 0
          ? attribute.name
          : `${attrPrefix}:${attribute.name}`;
      initial[key] = value;
    }
    if (hasIdAttribute && !idAssigned) {
      setError('the new object needs an id.');
      return;
    }

    const items: EditCreateItem[] = [];
    if (isReaction) {
      for (const slot of ['reactants', 'products', 'modifiers'] as const) {
        for (const row of rows[slot]) {
          const species = row.species.trim();
          if (species.length === 0) {
            continue;
          }
          if (!isValidSId(species)) {
            setError(`"${species}" is not a valid species id.`);
            return;
          }
          const referenceInitial: Record<string, string> = { species, constant: 'false' };
          const stoichiometry = row.stoichiometry.trim();
          if (stoichiometry.length > 0) {
            if (!isValidSbmlNumber(stoichiometry)) {
              setError(`"${stoichiometry}" is not a valid stoichiometry.`);
              return;
            }
            referenceInitial.stoichiometry = stoichiometry;
          }
          items.push({
            listName: SLOT_LISTS[slot],
            kind: 'speciesReference',
            initial: referenceInitial,
          });
        }
      }
    }

    setBusy(true);
    try {
      const outcome = await createObject({
        listName: group.listName,
        kind: group.itemKind,
        namespaceUri,
        initial,
        items,
      });
      if (outcome === null) {
        // A crash or timeout: the supervisor recorded the incident; the dialog stays for retry.
        setError('the request failed (a worker incident was recorded); nothing was created.');
        return;
      }
      if (!outcome.ok) {
        setError(outcome.message);
        return;
      }
      const createdPath = outcome.result.path;
      onClose();
      if (createdPath !== null) {
        // Land on the new object (the path form: the id may be a package-qualified one).
        navigate({ view: 'objectByPath', kind: group.itemKind, path: createdPath });
      }
    } finally {
      setBusy(false);
    }
  };

  const addRow = (slot: ReferenceSlot): void => {
    setRows((current) => ({
      ...current,
      [slot]: [...current[slot], { species: '', stoichiometry: '' }],
    }));
  };

  const removeRow = (slot: ReferenceSlot, index: number): void => {
    setRows((current) => ({
      ...current,
      [slot]: current[slot].filter((_, position) => position !== index),
    }));
  };

  const updateRow = (
    slot: ReferenceSlot,
    index: number,
    field: keyof ReferenceRow,
    value: string,
  ): void => {
    setRows((current) => ({
      ...current,
      [slot]: current[slot].map((row, position) =>
        position === index ? { ...row, [field]: value } : row,
      ),
    }));
  };

  return (
    <div className={styles.dialogBackdrop} data-testid="create-dialog-backdrop">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-dialog-title"
        className={styles.dialog + ` ${styles.createDialog}`}
        data-testid="create-dialog"
      >
        <h2 id="create-dialog-title" className={styles.dialogTitle}>
          Add {group.itemKind}
        </h2>
        <p className={styles.dialogHint}>
          Created in <span className={styles.mono}>{group.listName}</span> as one transaction — undo
          (Ctrl/Cmd+Z) removes it in one step.
        </p>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          {hasIdAttribute ? (
            <label className={styles.createField}>
              <span>
                id{' '}
                {suggestedId !== null ? (
                  <span className={styles.dialogHint}>(suggested: {suggestedId})</span>
                ) : null}
              </span>
              <input
                type="text"
                className={styles.fieldInput}
                value={idValue}
                data-testid="create-id"
                autoFocus
                spellCheck={false}
                disabled={busy}
                onChange={(event) => setIdValue(event.target.value)}
              />
            </label>
          ) : null}

          {requiredAttributes.map((attribute) => (
            <label key={attribute.name} className={styles.createField}>
              <span>
                <span className={styles.mono}>{attribute.name}</span> (required)
                {attribute.packageName !== 'core' ? (
                  <span className={styles.packageTag}>{attribute.packageName}</span>
                ) : null}
              </span>
              {typeof attribute.type === 'object' ? (
                <select
                  className={styles.fieldInput}
                  data-testid={`create-attr-${attribute.name}`}
                  disabled={busy}
                  value={attrValues[attribute.name] ?? ''}
                  onChange={(event) =>
                    setAttrValues((current) => ({
                      ...current,
                      [attribute.name]: event.target.value,
                    }))
                  }
                >
                  {attribute.type.values.map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              ) : attribute.type === 'bool' ? (
                <input
                  type="checkbox"
                  data-testid={`create-attr-${attribute.name}`}
                  disabled={busy}
                  checked={(attrValues[attribute.name] ?? 'false') === 'true'}
                  onChange={(event) =>
                    setAttrValues((current) => ({
                      ...current,
                      [attribute.name]: String(event.target.checked),
                    }))
                  }
                />
              ) : (
                <input
                  type="text"
                  className={styles.fieldInput}
                  data-testid={`create-attr-${attribute.name}`}
                  disabled={busy}
                  spellCheck={false}
                  value={attrValues[attribute.name] ?? ''}
                  onChange={(event) =>
                    setAttrValues((current) => ({
                      ...current,
                      [attribute.name]: event.target.value,
                    }))
                  }
                />
              )}
            </label>
          ))}

          {isReaction ? (
            <>
              {(['reactants', 'products', 'modifiers'] as const).map((slot) => (
                <fieldset
                  key={slot}
                  className={styles.referenceFieldset}
                  data-testid={`create-${slot}`}
                >
                  <legend>
                    {slot}
                    <span className={styles.dialogHint}>
                      {' '}
                      (each reference carries constant=&quot;false&quot;, required in Level 3
                      Version 2)
                    </span>
                  </legend>
                  {rows[slot].map((row, index) => (
                    <div key={index} className={styles.referenceRow}>
                      <input
                        type="text"
                        className={styles.fieldInput}
                        list="create-species-ids"
                        placeholder="species id"
                        aria-label={`${slot} ${index + 1} species id`}
                        data-testid={`create-${slot}-species-${index}`}
                        disabled={busy}
                        spellCheck={false}
                        value={row.species}
                        onChange={(event) => updateRow(slot, index, 'species', event.target.value)}
                      />
                      <input
                        type="text"
                        className={styles.fieldInput + ` ${styles.stoichInput}`}
                        placeholder="stoichiometry"
                        aria-label={`${slot} ${index + 1} stoichiometry`}
                        data-testid={`create-${slot}-stoich-${index}`}
                        disabled={busy}
                        spellCheck={false}
                        value={row.stoichiometry}
                        onChange={(event) =>
                          updateRow(slot, index, 'stoichiometry', event.target.value)
                        }
                      />
                      <button
                        type="button"
                        className={styles.fieldClear}
                        aria-label={`Remove ${slot} ${index + 1}`}
                        disabled={busy}
                        onClick={() => removeRow(slot, index)}
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    data-testid={`create-add-${slot}`}
                    disabled={busy}
                    onClick={() => addRow(slot)}
                  >
                    + add {slot === 'modifiers' ? 'modifier' : slot.slice(0, -1)}
                  </button>
                </fieldset>
              ))}
            </>
          ) : null}

          <details className={styles.createOptional} data-testid="create-optional">
            <summary>Optional attributes</summary>
            <p className={styles.dialogHint}>
              Empty values are not written. A species needs exactly one of initialConcentration,
              initialAmount or initialCount — the validator reports the rest.
            </p>
            {optionalAttributes.map((attribute) => (
              <label key={attribute.name} className={styles.createField}>
                <span>
                  <span className={styles.mono}>{attribute.name}</span>
                  {attribute.packageName !== 'core' ? (
                    <span className={styles.packageTag}>{attribute.packageName}</span>
                  ) : null}
                </span>
                <input
                  type="text"
                  className={styles.fieldInput}
                  data-testid={`create-optional-${attribute.name}`}
                  disabled={busy}
                  spellCheck={false}
                  value={attrValues[attribute.name] ?? ''}
                  onChange={(event) =>
                    setAttrValues((current) => ({
                      ...current,
                      [attribute.name]: event.target.value,
                    }))
                  }
                />
              </label>
            ))}
          </details>

          {error !== null ? (
            <p className={styles.fieldError} role="alert" data-testid="create-error">
              {error}
            </p>
          ) : null}

          <div className={styles.confirmActions}>
            <button type="button" data-testid="create-cancel" disabled={busy} onClick={onClose}>
              Cancel
            </button>
            <button
              type="submit"
              className={styles.dangerButton}
              data-testid="create-submit"
              disabled={busy || manifest === null}
            >
              {busy ? 'Creating…' : `Create ${group.itemKind}`}
            </button>
          </div>
        </form>
        <datalist id="create-species-ids">
          {speciesIds.map((id) => (
            <option key={id} value={id} />
          ))}
        </datalist>
      </div>
    </div>
  );
}
