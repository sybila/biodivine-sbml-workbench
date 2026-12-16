/**
 * The inspector pane (workbench spec, section 7.1 pane 3, section 8 F-INSPECT — the read-only
 * part; task C1B, extended by task C6).
 *
 * For the selected object: a manifest-driven typed form (attributes of the declared packages
 * only, "Show all attributes" revealing the rest plus the unknown raw attributes), malformed
 * values shown raw with a red marker and the parse error, the MathML fields rendered typeset
 * from the `read.math` formula tree with the raw-XML view, the not-representable fallback and
 * the infix formula editor (tasks C3 and C5, spec section 8 F-MATH; a reaction without a
 * kinetic law gets the editor directly — Apply creates the `<kineticLaw>` in one transaction),
 * the notes sanitised with DOMPurify and editable through the textarea-with-live-preview editor
 * (spec section 10.3, section 8 F-EDIT "Edit notes"; task C9),
 * the RDF annotations (`bqbiol:*`, `bqmodel:*`) as qualifier → URI lists with readable namespace
 * names and identifiers.org links (`rel="noopener noreferrer"`), the SBO term with its bundled
 * label, the "Used by" reference list (task C6: every site of the library's reference scan that
 * spells the object's identifier — the reference attributes AND the MathML `<ci>` texts — each
 * linking to the nearest indexed object above it), the issues on this element (the basic list of
 * F-INSPECT; the full issues panel is C2), and the collapsible raw XML view.
 *
 * For a REACTION, the inspector also carries the reference editor of task GHGAPS (gap GAP-3;
 * spec section 8 F-EDIT "Reaction editor"): the reactant/product/modifier sides from
 * `read.object`'s `reactionSides`, with the manifest-driven species pickers, stoichiometry
 * editing and add/remove through the generic edit surface — every change ONE undoable
 * transaction (`components/ReactionReferencesSection.tsx`).
 *
 * The object actions (task C4 part 1 + C6) are Duplicate, Rename… (the rename refactoring — the
 * dialog lives in `InspectorPane`, outside the route branching: a successful rename remounts the
 * object inspector, and the dialog must survive it — decision D31) and Delete… (the safe delete:
 * the confirmation lists the references that would be left dangling, from the same scan the
 * "Used by" section ran).
 *
 * Everything comes from ONE `read.object` request (plus the raw XML, fetched when the raw view
 * is opened); the form's field list is generated from the section 5.5 manifest, so a new library
 * class needs no UI change. The selection contract is the URL hash (decision D8), including the
 * `@path` form for the objects that carry no `id` — the rules (API-FINDINGS C1-4) — and, since
 * task C6, package objects' structural paths (API-FINDINGS C4-4).
 */

import { useEffect, useMemo, useState } from 'react';
import styles from './views.module.css';
import { useWorkbench } from '../state/store';
import { buildClassIndex, classesForElement, unifiedAttributes } from '../lib/manifest';
import { sanitizeNotes } from '../lib/sanitize';
import { sboLabel } from '../lib/sbo';
import { markIssueLines, type IssueLineMark } from '../lib/issueLines';
import { severityIcon } from '../lib/issues';
import { MathFieldView } from '../math/MathFieldView';
import { FormulaEditor } from '../math/FormulaEditor';
import { EditableAttribute } from '../components/EditableAttribute';
import { ReactionReferencesSection } from '../components/ReactionReferencesSection';
import { ApiPeekPanel } from '../components/ApiPeekPanel';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { NotesEditor } from '../components/NotesEditor';
import { AnnotationSection } from '../components/AnnotationSection';
import { RenameDialog, siteLabel } from '../components/RenameDialog';
import type { HashRoute } from '../lib/hashRoute';
import type { ManifestClass } from '../lib/manifest';
import type {
  Issue,
  ObjectAttribute,
  ObjectResult,
  OutlineResult,
  ReferenceSite,
} from '../protocol/messages';

/** The route a "Used by" row (or the delete confirmation's listing) links to: the owner object
 *  by its identifier when it has one, by its structural path otherwise (the rules and the
 *  id-less package objects — decision D15's `@path` form, which since task C6 also accepts the
 *  qualified segments of package elements, API-FINDINGS C4-4). */
function ownerRoute(owner: { path: string; id: string | null; kind: string }): HashRoute {
  return owner.id !== null
    ? { view: 'object', kind: owner.kind, id: owner.id }
    : { view: 'objectByPath', kind: owner.kind, path: owner.path };
}

export function InspectorPane({ route }: { route: HashRoute }) {
  // The rename refactoring dialog (task C6) lives HERE, outside the route branching and outside
  // `ObjectInspector`: a successful rename moves the route (to the renamed object, and the
  // store's stale-selection guard may briefly land the route on the overview), which remounts
  // the object inspector — a dialog rendered inside it would unmount before its outcome view
  // could render. This component stays mounted across route changes, and the dialog renders
  // whatever route the document facts put it behind.
  const [renameTarget, setRenameTarget] = useState<{
    kind: string;
    id: string;
    path: string;
  } | null>(null);

  return (
    <>
      <InspectorBody
        route={route}
        onRename={(kind, id, path) => setRenameTarget({ kind, id, path })}
      />
      {renameTarget !== null ? (
        <RenameDialog
          kind={renameTarget.kind}
          old={renameTarget.id}
          scope={renameTarget.path}
          onClose={() => setRenameTarget(null)}
        />
      ) : null}
    </>
  );
}

/** The route-shaped inspector content (the branching that {@link InspectorPane} wraps). */
function InspectorBody({
  route,
  onRename,
}: {
  route: HashRoute;
  onRename: (kind: string, id: string, path: string) => void;
}) {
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

  // The overview and the view routes (task C7's F-NET and layout drawing, task C8's dedicated
  // package views) select no object: the inspector says so (the views carry their own selection
  // surfaces).
  if (
    route.view === 'overview' ||
    route.view === 'about' ||
    route.view === 'network' ||
    route.view === 'layout' ||
    route.view === 'package' ||
    route.view === 'untypedPackage' ||
    route.view === 'diff'
  ) {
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
    return <GroupSummary route={route} />;
  }

  // The object routes: `#/object/<kind>/<id>` and the `@path` form of the id-less objects.
  return (
    <ObjectInspector
      key={`${route.kind}/${route.view === 'object' ? route.id : route.path}`}
      route={route}
      onRename={onRename}
    />
  );
}

/** The group selection: the summary of the group (its table lives in the main pane). */
function GroupSummary({ route }: { route: Extract<HashRoute, { view: 'group' }> }) {
  const outline = useWorkbench((state) => state.outline);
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
        The group&apos;s table is in the main pane — select a row to inspect the object here.
      </p>
    </div>
  );
}

/** The inspector of one object: everything from `read.object`, rendered. */
function ObjectInspector({
  route,
  onRename,
}: {
  route: Extract<HashRoute, { view: 'object' | 'objectByPath' }>;
  /** Opens the rename refactoring dialog for this object's identifier (task C6). The dialog
   *  itself is rendered by `InspectorPane` — a successful rename remounts this component (its
   *  key names the object), and the dialog must survive that. */
  onRename: (kind: string, id: string, path: string) => void;
}) {
  const manifest = useWorkbench((state) => state.manifest);
  const outline = useWorkbench((state) => state.outline);
  const revision = useWorkbench((state) => state.document?.revision ?? -1);
  const fetchObject = useWorkbench((state) => state.fetchObject);
  const fetchRawXml = useWorkbench((state) => state.fetchRawXml);

  const [data, setData] = useState<ObjectResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [rawXml, setRawXml] = useState<string | null>(null);
  const [rawXmlLoading, setRawXmlLoading] = useState(false);

  useEffect(() => {
    let live = true;
    setData(null);
    setError(null);
    setRawXml(null);
    const target = route.view === 'object' ? { sid: route.id } : { path: route.path };
    void (async () => {
      try {
        const result = await fetchObject(target);
        if (!live) {
          return;
        }
        if (!result.ok) {
          setError(result.error.message);
          return;
        }
        setData(result.result);
      } catch {
        if (live) {
          setError('the request failed (worker incident)');
        }
      }
    })();
    return () => {
      live = false;
    };
  }, [route, revision, fetchObject]);

  const loadRawXml = async (): Promise<void> => {
    if (rawXml !== null || rawXmlLoading || data === null) {
      return;
    }
    setRawXmlLoading(true);
    try {
      const result = await fetchRawXml({ path: data.path });
      if (result.ok) {
        setRawXml(result.result.xml);
      }
    } catch {
      // the supervisor recorded the incident; the raw view stays empty
    } finally {
      setRawXmlLoading(false);
    }
  };

  if (error !== null) {
    return (
      <div className={styles.inspectorEmpty} data-testid="inspector" role="alert">
        <h2 className={styles.inspectorTitle}>
          Selected:{' '}
          <span className={styles.mono}>{route.view === 'object' ? route.id : route.path}</span>
        </h2>
        <p>The object could not be read: {error}</p>
        <p className={styles.inspectorHint}>
          A stale URL after a document switch lands here honestly: the document does not have the
          object this hash names.
        </p>
      </div>
    );
  }
  if (data === null) {
    return (
      <div className={styles.inspectorEmpty} data-testid="inspector">
        <p data-testid="inspector-loading">Reading the object…</p>
      </div>
    );
  }
  return (
    <ObjectDetails
      data={data}
      manifest={manifest}
      outline={outline}
      showAll={showAll}
      onToggleShowAll={() => setShowAll((value) => !value)}
      rawXml={rawXml}
      rawXmlLoading={rawXmlLoading}
      onLoadRawXml={() => void loadRawXml()}
      onRename={onRename}
    />
  );
}

/** The rendered object: the form, the math fields, the notes, the annotation, the issues and
 *  the raw XML. */
function ObjectDetails({
  data,
  manifest,
  outline,
  showAll,
  onToggleShowAll,
  rawXml,
  rawXmlLoading,
  onLoadRawXml,
  onRename,
}: {
  data: ObjectResult;
  manifest: ManifestClass[] | null;
  outline: OutlineResult | null;
  showAll: boolean;
  onToggleShowAll: () => void;
  rawXml: string | null;
  rawXmlLoading: boolean;
  onLoadRawXml: () => void;
  onRename: (kind: string, id: string, path: string) => void;
}) {
  const issues = useWorkbench((state) => state.issues);
  const issuesRevision = useWorkbench((state) => state.issuesRevision);
  // The unmodelled-level gate (spec section 8 F-OPEN): a Level 1/2 document resolves no model,
  // so the workbench shows it with the library's notice and READ-ONLY generic views — the edit
  // controls stay hidden (the library's object model describes Level 3).
  const readOnly = useWorkbench((state) => state.document?.summary.hasModel === false);
  const revision = useWorkbench((state) => state.document?.revision ?? -1);
  const removeObject = useWorkbench((state) => state.removeObject);
  const duplicateObject = useWorkbench((state) => state.duplicateObject);
  const moveObject = useWorkbench((state) => state.moveObject);
  const navigate = useWorkbench((state) => state.navigate);
  const fetchReferences = useWorkbench((state) => state.fetchReferences);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [duplicatedNote, setDuplicatedNote] = useState<string | null>(null);
  // The notes editor's open flag (task C9, F-EDIT "Edit notes"): a successful apply moves the
  // revision, which remounts this component with the new notes — the flag resets with it.
  const [notesEditing, setNotesEditing] = useState(false);
  // The API peek's open flag (task C9 part 2, F-SHOWCASE): the "</>" toggle generates the
  // library-access snippets from the manifest and this object's path (lib/apiPeek.ts).
  const [peekOpen, setPeekOpen] = useState(false);

  /** The reference scan of the selected object's identifier (task C6; spec section 8 F-INSPECT
   *  "Used by", F-EDIT's rename preview and the safe delete's dangling listing all read it):
   *  one `read.references` scan per revision — a USER-ACTION read (the bridge's cost note: one
   *  model walk per call). `null` when the object carries no identifier (the scan addresses
   *  objects by identifier). */
  const [references, setReferences] = useState<{
    loading: boolean;
    sites: ReferenceSite[] | null;
    error: string | null;
  } | null>(null);
  useEffect(() => {
    const sid = data.id;
    if (sid === null) {
      setReferences(null);
      return;
    }
    let live = true;
    setReferences({ loading: true, sites: null, error: null });
    void (async () => {
      try {
        const result = await fetchReferences(sid, data.path);
        if (!live) {
          return;
        }
        setReferences(
          result.ok
            ? { loading: false, sites: result.result.sites, error: null }
            : { loading: false, sites: null, error: result.error.message },
        );
      } catch {
        if (live) {
          setReferences({
            loading: false,
            sites: null,
            error: 'the request failed (worker incident)',
          });
        }
      }
    })();
    return () => {
      live = false;
    };
  }, [data.id, data.path, revision, fetchReferences]);

  /** The declared packages (the outline's declaration scan — API-FINDINGS C1-2). */
  const declaredPackages = useMemo(() => {
    const declared = new Set<string>();
    for (const decl of outline?.declarations ?? []) {
      if (decl.classification.kind === 'typed' && decl.classification.packageName !== null) {
        declared.add(decl.classification.packageName);
      }
    }
    return declared;
  }, [outline]);

  const classIndex = useMemo(
    () => (manifest === null ? null : buildClassIndex(manifest)),
    [manifest],
  );
  const fields = useMemo(() => {
    if (classIndex === null) {
      return [];
    }
    return unifiedAttributes(classesForElement(classIndex, data.kind));
  }, [classIndex, data.kind]);

  const rawByName = useMemo(() => {
    const byName = new Map<string, ObjectAttribute>();
    for (const attribute of data.attributes) {
      if (!byName.has(attribute.name)) {
        byName.set(attribute.name, attribute);
      }
    }
    return byName;
  }, [data.attributes]);

  const knownNames = useMemo(() => new Set(fields.map((field) => field.name)), [fields]);
  const visibleFields = fields.filter(
    (field) => showAll || field.packageName === 'core' || declaredPackages.has(field.packageName),
  );
  const unknownRawAttributes = showAll
    ? data.attributes.filter((attribute) => !knownNames.has(attribute.name))
    : [];

  const myIssues =
    issues !== null && issuesRevision !== null
      ? issues.filter((issue) => issue.element.path === data.path)
      : null;

  const sbo = data.sboTerm;
  const sboText = sbo === null ? null : sboLabel(sbo);

  return (
    <div className={styles.inspectorObject} data-testid="inspector">
      <h2 className={styles.inspectorTitle}>
        <span className={styles.mono}>{data.id ?? data.path}</span>
      </h2>
      {/* The object actions (task C4 part 1 + task C6, spec section 8 F-EDIT: delete with a
          confirmation listing the dangling references, duplicate as a deep clone with fresh ids,
          and the rename refactoring with its preview). Hidden for an unmodelled level (F-OPEN:
          read-only generic views). */}
      <div className={styles.objectActions} data-testid="object-actions" hidden={readOnly}>
        {/* The reordering controls (task C10.3.1; spec section 8 F-EDIT P2 "Reorder within a
            list"): up/down move the object within its parent list, ONE undoable transaction per
            move. The structural path carries the list index, so a successful move re-routes the
            selection to the object's NEW path — the route stays on the moved object, and the
            issue badges follow it through the revalidation (the worker-level pins are
            `tests/listReorder.test.ts`). The scope of the reorderable lists is decision D65. */}
        {!readOnly && data.siblingCount > 1 ? (
          <>
            <button
              type="button"
              data-testid="move-object-up"
              disabled={data.indexInParent === 0}
              title="Move this object one position earlier in its list — one undoable edit transaction"
              onClick={() => {
                setActionError(null);
                void (async () => {
                  const outcome = await moveObject({ path: data.path }, data.indexInParent - 1);
                  if (outcome === null) {
                    setActionError('the request failed (a worker incident was recorded).');
                    return;
                  }
                  if (!outcome.ok) {
                    setActionError(outcome.message);
                    return;
                  }
                  if (outcome.result.path !== null) {
                    navigate({ view: 'objectByPath', kind: data.kind, path: outcome.result.path });
                  }
                })();
              }}
            >
              Move up
            </button>
            <button
              type="button"
              data-testid="move-object-down"
              disabled={data.indexInParent >= data.siblingCount - 1}
              title="Move this object one position later in its list — one undoable edit transaction"
              onClick={() => {
                setActionError(null);
                void (async () => {
                  const outcome = await moveObject({ path: data.path }, data.indexInParent + 1);
                  if (outcome === null) {
                    setActionError('the request failed (a worker incident was recorded).');
                    return;
                  }
                  if (!outcome.ok) {
                    setActionError(outcome.message);
                    return;
                  }
                  if (outcome.result.path !== null) {
                    navigate({ view: 'objectByPath', kind: data.kind, path: outcome.result.path });
                  }
                })();
              }}
            >
              Move down
            </button>
          </>
        ) : null}
        <button
          type="button"
          data-testid="duplicate-object"
          title="Deep clone with fresh ids, right after the original. The references inside the clone still point at the ORIGINAL objects — use Rename… to rewire an identifier everywhere, in one transaction."
          onClick={() => {
            setActionError(null);
            setDuplicatedNote(null);
            void (async () => {
              const outcome = await duplicateObject({ path: data.path });
              if (outcome === null) {
                setActionError('the request failed (a worker incident was recorded).');
                return;
              }
              if (!outcome.ok) {
                setActionError(outcome.message);
                return;
              }
              const renamed = outcome.result.renamed ?? [];
              setDuplicatedNote(
                renamed.length > 0
                  ? `Duplicated with fresh ids: ${renamed.map((entry) => `${entry.old} → ${entry.new}`).join(', ')}. The references inside the clone still point at the original objects — "Rename…" rewrites an identifier everywhere in one transaction.`
                  : 'Duplicated. The references inside the clone still point at the original objects — "Rename…" rewrites an identifier everywhere in one transaction.',
              );
              if (outcome.result.path !== null) {
                navigate({ view: 'objectByPath', kind: data.kind, path: outcome.result.path });
              }
            })();
          }}
        >
          Duplicate
        </button>
        {data.id !== null ? (
          <button
            type="button"
            data-testid="rename-object"
            title="Rename this identifier everywhere — the declaration and every reference, the formula <ci> texts included — as ONE transaction, after previewing the changed sites."
            onClick={() => {
              // The re-check inside the closure: TypeScript does not carry the JSX ternary's
              // narrowing of `data.id` into a callback.
              if (data.id !== null) {
                setActionError(null);
                onRename(data.kind, data.id, data.path);
              }
            }}
          >
            Rename…
          </button>
        ) : null}
        <button
          type="button"
          data-testid="delete-object"
          title="Delete this object (the confirmation lists the references that would be left dangling)"
          onClick={() => {
            setActionError(null);
            setConfirmDelete(true);
          }}
        >
          Delete…
        </button>
      </div>
      {actionError !== null ? (
        <p className={styles.objectActionError} role="alert" data-testid="object-action-error">
          {actionError}
        </p>
      ) : null}
      {duplicatedNote !== null ? (
        <p className={styles.objectActionNote} data-testid="object-action-note">
          {duplicatedNote}
        </p>
      ) : null}
      <dl className={styles.identityList}>
        <dt>kind</dt>
        <dd className={styles.mono} data-testid="inspector-kind">
          {data.kind}
        </dd>
        {data.name !== null ? (
          <>
            <dt>name</dt>
            <dd data-testid="inspector-name">{data.name}</dd>
          </>
        ) : null}
        {data.metaid !== null ? (
          <>
            <dt>metaid</dt>
            <dd className={styles.mono}>{data.metaid}</dd>
          </>
        ) : null}
        {data.listName !== null ? (
          <>
            <dt>in list</dt>
            <dd className={styles.mono}>{data.listName}</dd>
          </>
        ) : null}
        {sbo !== null ? (
          <>
            <dt>SBO term</dt>
            <dd data-testid="inspector-sbo">
              <span className={styles.mono}>{sbo}</span>
              {sboText !== null ? ` — ${sboText}` : ' (no bundled label)'}
            </dd>
          </>
        ) : null}
      </dl>

      <section aria-label="Attributes">
        <div className={styles.sectionHeader}>
          <h3 className={styles.sectionTitle}>Attributes</h3>
          <button
            type="button"
            className={styles.showAllButton}
            aria-pressed={peekOpen}
            data-testid="api-peek-toggle"
            title="API peek (spec section 8, F-SHOWCASE): how to obtain this object and the selected value with the library — generated from the manifest and the object's structural path, never hand-written"
            onClick={() => setPeekOpen((open) => !open)}
          >
            {'</>'}
          </button>
          <button
            type="button"
            className={styles.showAllButton}
            aria-pressed={showAll}
            data-testid="show-all-attributes"
            onClick={onToggleShowAll}
          >
            {showAll ? 'Show package attributes of declared packages only' : 'Show all attributes'}
          </button>
        </div>
        {classIndex === null ? (
          <p>Reading the manifest…</p>
        ) : fields.length === 0 ? (
          <p className={styles.inspectorHint}>
            The manifest declares no class for <span className={styles.mono}>{data.kind}</span>; the
            raw attributes below are all there is.
          </p>
        ) : (
          <dl className={styles.formGrid} data-testid="inspector-form">
            {visibleFields.map((field) => {
              const raw = rawByName.get(field.name);
              const read = raw?.typed ?? { state: 'absent' as const };
              const gated =
                field.packageName !== 'core' && !declaredPackages.has(field.packageName);
              return (
                <div key={field.name} className={styles.formRow}>
                  <dt className={styles.formLabel}>
                    <span className={styles.mono}>{field.name}</span>
                    {field.packageName !== 'core' ? (
                      <span className={styles.packageTag}>
                        {field.packageName}
                        {gated ? ' — not declared' : ''}
                      </span>
                    ) : null}
                  </dt>
                  <dd className={styles.formValue} data-testid={`inspector-field-${field.name}`}>
                    {/* Task C4 part 1 (spec section 8 F-EDIT): the manifest-driven form is
                        EDITABLE — the widget follows the manifest type, the commit policy is
                        blur/Enter/toggle (decision D23), and the malformed-value repair path is
                        here too. The reference picker for SIdRef attributes is task C6's. */}
                    <EditableAttribute
                      path={data.path}
                      field={field}
                      read={read}
                      rawValue={raw?.value ?? null}
                      namespaceUri={raw?.namespaceUri ?? ''}
                      readOnly={readOnly}
                    />
                  </dd>
                </div>
              );
            })}
            {unknownRawAttributes.map((attribute) => (
              <div
                key={`raw-${attribute.name}-${attribute.namespaceUri}`}
                className={styles.formRow}
              >
                <dt className={styles.formLabel}>
                  <span className={styles.mono}>{attribute.name}</span>
                  {attribute.namespaceUri !== '' ? (
                    <span className={styles.packageTag} title={attribute.namespaceUri}>
                      unknown
                    </span>
                  ) : (
                    <span className={styles.packageTag}>unknown</span>
                  )}
                </dt>
                <dd className={styles.formValue} data-testid={`inspector-field-${attribute.name}`}>
                  <span className={styles.mono}>{attribute.value}</span>
                </dd>
              </div>
            ))}
          </dl>
        )}
        {/* The API peek (task C9 part 2, F-SHOWCASE): the "</>" toggle above opens it. The
            snippets are generated from the manifest and this object's path — nothing hand-written
            per object (lib/apiPeek.ts is the generator; its golden tests pin the contract). */}
        {peekOpen && manifest !== null ? (
          <ApiPeekPanel
            manifest={manifest}
            kind={data.kind}
            path={data.path}
            fields={visibleFields}
          />
        ) : null}
      </section>

      {data.childLists.length > 0 ? (
        <section aria-label="Structure">
          <h3 className={styles.sectionTitle}>Structure</h3>
          <ul className={styles.childList}>
            {data.childLists.map((list) => (
              <li key={list.listName}>
                <span className={styles.mono}>{list.listName}</span> — {list.count} {list.itemKind}
                {list.count === 1 ? '' : 's'}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* The reaction reference editor (task GHGAPS, gap GAP-3; spec section 8 F-EDIT "Reaction
          editor"): the reactant/product/modifier sides of an EXISTING reaction, with the species
          pickers, stoichiometry editing and add/remove — every change one undoable transaction
          through the generic edit surface. The section answers `null` for every non-reaction
          (`reactionSides` is a reaction-only field of `read.object`). No dialog here moves the
          route, so the D31 lesson does not force it above the route branching. */}
      <ReactionReferencesSection data={data} manifest={manifest} readOnly={readOnly} />

      {data.mathFields.length > 0 ? (
        <section aria-label="Mathematical fields">
          <div className={styles.sectionHeader}>
            <h3 className={styles.sectionTitle}>Mathematical fields</h3>
            <LabelModeToggle />
          </div>
          {data.mathFields.map((field) => (
            <details
              key={field.field}
              className={styles.mathField}
              data-testid={`inspector-math-${field.field}`}
            >
              <summary>
                <span className={styles.mono}>{field.field}</span>
              </summary>
              {/* Tasks C3 + C5 (spec section 8 F-MATH): the field renders typeset from the
                  `read.math` formula tree, with the raw-XML view, the not-representable fallback
                  and the infix editor (which the A3 verdict gates). A failure here breaks only
                  this field — the form above comes from `read.object`. */}
              <MathFieldView field={field.field} path={data.path} fallbackXml={field.xml} />
            </details>
          ))}
        </section>
      ) : null}

      {/* A reaction WITHOUT a kinetic law (task C5, spec section 8 F-EDIT/F-MATH): the formula
          editor still applies — `edit.setMath` with the field `kineticLaw.math` creates the
          `<kineticLaw>` container in the same transaction as the formula. Once applied, the
          revision moves, this section disappears and the regular math field above takes over. */}
      {data.kind === 'reaction' &&
      !data.mathFields.some((field) => field.field.startsWith('kineticLaw')) ? (
        <section aria-label="Kinetic law">
          <div className={styles.sectionHeader}>
            <h3 className={styles.sectionTitle}>Kinetic law</h3>
          </div>
          <details className={styles.mathField} data-testid="inspector-math-kineticLaw.math" open>
            <summary>
              <span className={styles.mono}>kineticLaw.math</span> — this reaction has no kinetic
              law yet
            </summary>
            <p className={styles.inspectorHint}>
              Write the rate law in the libSBML Level 3 formula syntax; Apply creates the{' '}
              <span className={styles.mono}>{'<kineticLaw>'}</span> element in one edit transaction.
              Unknown identifiers are not a syntax error — validation reports them.
            </p>
            <FormulaEditor
              path={data.path}
              field="kineticLaw.math"
              initialInfix=""
              onApplied={() => {
                /* the revision move re-fetches this object; the regular field takes over */
              }}
              onCancel={() => {
                /* closing keeps the reaction law-less; nothing to do */
              }}
            />
          </details>
        </section>
      ) : null}

      {/* The notes (task C9, F-EDIT "Edit notes (P1)"): the sanitised rendering, and the
          textarea-with-live-preview editor the spec's lighter allowed shape (decision D45). The
          editor is offered even without notes yet (an empty source creates the `<notes>`), and
          hidden on the read-only Level 1/2 documents like every other edit control. */}
      <section aria-label="Notes">
        <div className={styles.sectionHeader}>
          <h3 className={styles.sectionTitle}>Notes</h3>
          {!readOnly && !notesEditing ? (
            <button
              type="button"
              data-testid="notes-edit-toggle"
              onClick={() => setNotesEditing(true)}
            >
              {data.notesXml === null ? 'Add notes…' : 'Edit…'}
            </button>
          ) : null}
        </div>
        {notesEditing ? (
          <NotesEditor
            path={data.path}
            initialXml={data.notesXml}
            onClose={() => setNotesEditing(false)}
          />
        ) : data.notesXml !== null ? (
          /* Sanitised with DOMPurify before insertion (spec section 10.3: no scripts, no event
             handlers, no external resources). */
          <div
            className={styles.notes}
            data-testid="inspector-notes"
            dangerouslySetInnerHTML={{ __html: sanitizeNotes(data.notesXml) }}
          />
        ) : (
          <p className={styles.inspectorHint}>No notes.</p>
        )}
      </section>

      {/* The annotation section (spec section 8 F-INSPECT "Annotations" + F-EDIT "Edit
          annotations (P2)"; task C10.3.1 moved it into components/AnnotationSection.tsx and added
          the qualifier add/remove and the raw-XML editing on top of the read side — the rendering
          rails (DOMPurify-adjacent: the links carry rel="noopener noreferrer", the identifiers.org
          mapping is lib/annotations.ts) are unchanged, and the read-only e2e of task C1B
          regression-pins them. */}
      <AnnotationSection path={data.path} annotation={data.annotation} readOnly={readOnly} />

      {/* The "Used by" section (task C6; spec section 8 F-INSPECT: "reference sites from B2,
          each clickable"). Every site of the library's reference scan that spells this object's
          identifier — the reference attributes AND the MathML <ci> texts — links to the nearest
          indexed object at or above the site (a <ci> belongs to the reaction, rule or function
          definition whose formula spells it). */}
      <section aria-label="Used by" data-testid="inspector-used-by">
        <h3 className={styles.sectionTitle}>Used by</h3>
        {data.id === null ? (
          <p className={styles.inspectorHint}>
            This object carries no identifier, and the reference scan addresses objects by
            identifier — nothing can refer to it by one.
          </p>
        ) : references === null || references.loading ? (
          <p className={styles.inspectorHint} data-testid="used-by-loading">
            Scanning the document for references…
          </p>
        ) : references.error !== null || references.sites === null ? (
          <p className={styles.inspectorHint} role="alert" data-testid="used-by-error">
            The reference scan failed: {references.error}
          </p>
        ) : references.sites.length === 0 ? (
          <p className={styles.inspectorHint} data-testid="used-by-empty">
            Nothing in the document refers to this identifier.
          </p>
        ) : (
          <>
            <p className={styles.inspectorHint} data-testid="used-by-count">
              {references.sites.length} reference site
              {references.sites.length === 1 ? '' : 's'} refer
              {references.sites.length === 1 ? 's' : ''} to{' '}
              <span className={styles.mono}>{data.id}</span>:
            </p>
            <ul className={styles.usedByList} data-testid="used-by-list">
              {references.sites.map((site, index) => {
                const owner = site.owner;
                return (
                  <li key={`${site.path}-${index}`} data-testid="used-by-row">
                    <span className={styles.mono}>{siteLabel(site)}</span>
                    {owner !== null ? (
                      <button
                        type="button"
                        className={styles.usedByOwner}
                        data-testid="used-by-link"
                        title={`Select the referring element (${owner.path})`}
                        onClick={() => navigate(ownerRoute(owner))}
                      >
                        {owner.id ?? owner.kind}
                      </button>
                    ) : (
                      <span className={styles.usedByOwner}>
                        <span className={styles.mono}>{site.path}</span> (no indexed owner)
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>

      <section aria-label="Issues on this element">
        <h3 className={styles.sectionTitle}>Issues on this element</h3>
        {myIssues === null ? (
          <p className={styles.inspectorHint} data-testid="inspector-issues">
            Validation has not produced results for this revision yet.
          </p>
        ) : myIssues.length === 0 ? (
          <p className={styles.inspectorHint} data-testid="inspector-issues">
            No issues found by the checks this library implements.{' '}
            <a href="#coverage-box">See what was checked.</a>
          </p>
        ) : (
          <ul className={styles.issueList} data-testid="inspector-issues">
            {myIssues.map((issue, index) => (
              <li key={`${issue.rule}-${index}`}>
                <strong>
                  {issue.severity === 'error' ? '⛔' : issue.severity === 'warning' ? '⚠️' : 'ℹ️'}
                </strong>{' '}
                <span className={styles.mono}>{issue.rule}</span>
                {issue.kind === 'lint' ? <span className={styles.kindTag}>lint</span> : null}
                {issue.notValidated ? <span className={styles.kindTag}>not validated</span> : null}
                <div>{issue.message}</div>
                {issue.ruleSummary !== null ? (
                  <div className={styles.inspectorHint}>{issue.ruleSummary}</div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        <p className={styles.inspectorHint}>
          The full issues panel — grouping, filters, the F8 navigation and the CSV/JSON export —
          opens from the status bar.
        </p>
      </section>

      <details
        className={styles.rawDetails}
        data-testid="inspector-rawxml"
        onToggle={(event) => {
          if ((event.target as HTMLDetailsElement).open) {
            onLoadRawXml();
          }
        }}
      >
        <summary>Raw XML</summary>
        {rawXmlLoading ? <p>Reading…</p> : null}
        {rawXml !== null ? (
          <RawXmlWithGutter xml={rawXml} rootPath={data.path} issues={issues ?? []} />
        ) : null}
      </details>

      {confirmDelete ? (
        <ConfirmDialog
          title={`Delete ${data.kind}${data.id !== null ? ` "${data.id}"` : ''}?`}
          confirmLabel="Delete"
          confirmTestId="confirm-delete"
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() => {
            void (async () => {
              const outcome = await removeObject({ path: data.path });
              setConfirmDelete(false);
              if (outcome === null) {
                setActionError('the request failed (a worker incident was recorded).');
                return;
              }
              if (!outcome.ok) {
                setActionError(outcome.message);
                return;
              }
              // The route names the deleted object; the store's stale-selection guard lands the
              // UI on the overview (spec section 4.4: the selection re-resolves or clears).
            })();
          }}
        >
          <p>
            The object <span className={styles.mono}>{data.id ?? data.path}</span> and its whole
            subtree leave the document. Undo (Ctrl/Cmd+Z) brings it back — one history entry.
          </p>
          {/* The safe delete (task C6; spec section 8 F-EDIT: "Delete, with a confirmation
              listing dangling references (P1, needs B2)"): the reference scan the "Used by"
              section already ran tells the user exactly what would be left dangling. */}
          {data.id === null ? (
            <p className={styles.inspectorHint} data-testid="delete-dangling-note">
              This object carries no identifier, so the reference scan cannot address it; anything
              that refers to it by identifier will be left dangling.
            </p>
          ) : references === null || references.loading ? (
            <p className={styles.inspectorHint} data-testid="delete-dangling-note">
              Checking which references would be left dangling…
            </p>
          ) : references.error !== null || references.sites === null ? (
            <p className={styles.inspectorHint} role="alert" data-testid="delete-dangling-note">
              The reference scan failed ({references.error}); anything that refers to{' '}
              <span className={styles.mono}>{data.id}</span> by identifier may be left dangling.
            </p>
          ) : references.sites.length === 0 ? (
            <p data-testid="delete-dangling-none">
              No references to <span className={styles.mono}>{data.id}</span> were found — deleting
              it leaves nothing dangling.
            </p>
          ) : (
            <div>
              <p data-testid="delete-dangling-heading">
                {references.sites.length} reference site
                {references.sites.length === 1 ? '' : 's'} would be left dangling:
              </p>
              <ul className={styles.danglingList} data-testid="delete-dangling-list">
                {references.sites.map((site, index) => (
                  <li key={`${site.path}-${index}`} data-testid="delete-dangling-row">
                    <span className={styles.mono}>{siteLabel(site)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </ConfirmDialog>
      ) : null}
    </div>
  );
}

/**
 * The raw XML of one element, with gutter markers (spec section 8 F-VALIDATE: "a gutter marker
 * in the raw XML view"; task C2).
 *
 * The HONEST LIMITATION (spec section 6.4, `docs/API-FINDINGS.md` finding 15): the library's
 * elements carry no source line or column, so a marker CANNOT point at the line the element sat
 * on in the user's original file. What is marked here is the line of the element's start tag in
 * the LIBRARY'S RE-SERIALISATION of this subtree — the text you are looking at — which is stated
 * in the note below the block. `lib/issueLines.ts` computes the marks; its unit tests pin them
 * against real serialisations.
 */
function RawXmlWithGutter({
  xml,
  rootPath,
  issues,
}: {
  xml: string;
  rootPath: string;
  issues: readonly Issue[];
}): React.ReactElement {
  const marks = useMemo(() => markIssueLines(xml, rootPath, issues), [xml, rootPath, issues]);
  const byLine = useMemo(() => {
    const map = new Map<number, IssueLineMark[]>();
    for (const mark of marks) {
      const bucket = map.get(mark.line);
      if (bucket === undefined) {
        map.set(mark.line, [mark]);
      } else {
        bucket.push(mark);
      }
    }
    return map;
  }, [marks]);
  const lines = xml.split('\n');
  return (
    <div data-testid="rawxml-gutter">
      <pre
        className={styles.xmlBlock}
        data-testid="rawxml-lines"
        tabIndex={0}
        aria-label="Raw XML of this element, with issue markers in the gutter"
      >
        {lines.map((line, index) => {
          const lineNumber = index + 1;
          const lineMarks = byLine.get(lineNumber);
          if (lineMarks === undefined || lineMarks.length === 0) {
            return <span key={lineNumber}>{line + '\n'}</span>;
          }
          return (
            <span
              key={lineNumber}
              className={styles.xmlIssueLine}
              data-testid="rawxml-issue-line"
              data-line={lineNumber}
              title={lineMarks.map((mark) => `${mark.rule} (${mark.severity})`).join('; ')}
            >
              <span className={styles.xmlGutterMarker} aria-hidden="true">
                {lineMarks.map((mark, markIndex) => (
                  <span key={markIndex}>{severityIcon(mark.severity)}</span>
                ))}
              </span>
              <span
                className="sr-only"
                aria-label={`issue${lineMarks.length === 1 ? '' : 's'} on this line: ${lineMarks
                  .map((mark) => `${mark.rule}, ${mark.severity}`)
                  .join('; ')}`}
              >
                {'\u200b'}
              </span>
              {line + '\n'}
            </span>
          );
        })}
      </pre>
      <p className={styles.inspectorHint} data-testid="rawxml-gutter-note">
        {marks.length > 0
          ? `⚠ marks this re-serialisation: ${marks.length} issue${marks.length === 1 ? '' : 's'} on this element or inside it. `
          : 'No issues on this element or inside it. '}
        Line numbers refer to the library&apos;s serialisation of this subtree, NOT to positions in
        the original file — the library reports no source positions (spec section 6.4).
      </p>
    </div>
  );
}

/** The identifier label-mode toggle of the maths section (spec section 7.2: "Names are preferred
 *  in labels when present, with the id as secondary text, and the user can switch this"; the
 *  formula renderer reads the setting for `ci` labels — spec section 8 F-MATH). The setting lives
 *  in the store and persists locally (decision D19); the full settings view is task C9's. */
function LabelModeToggle() {
  const labelMode = useWorkbench((state) => state.labelMode);
  const setLabelMode = useWorkbench((state) => state.setLabelMode);
  return (
    <span role="group" aria-label="Identifier labels in formulas" data-testid="label-mode-toggle">
      <button
        type="button"
        className={
          labelMode === 'name'
            ? `${styles.labelToggle} ${styles.labelToggleActive}`
            : styles.labelToggle
        }
        aria-pressed={labelMode === 'name'}
        title="Show identifiers by the model object's name when it has one"
        onClick={() => setLabelMode('name')}
      >
        names
      </button>
      <button
        type="button"
        className={
          labelMode === 'id'
            ? `${styles.labelToggle} ${styles.labelToggleActive}`
            : styles.labelToggle
        }
        aria-pressed={labelMode === 'id'}
        title="Show identifiers by their SBML id"
        onClick={() => setLabelMode('id')}
      >
        ids
      </button>
    </span>
  );
}
