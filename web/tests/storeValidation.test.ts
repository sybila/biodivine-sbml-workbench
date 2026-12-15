/**
 * The store's validation lifecycle (task C2 acceptance; workbench spec section 8 F-VALIDATE:
 * "Validation runs automatically after open and after each edit transaction, debounced by
 * 400 ms. Results are tagged with the revision they belong to, and stale results are discarded").
 *
 * The supervisor is MOCKED (vi.mock) so the test drives the request/response order itself:
 *
 *  - the automatic validation after open is DEBOUNCED by 400 ms — nothing fires earlier, and two
 *    opens inside the window collapse into ONE validation request;
 *  - `validateNow()` (the top bar's button) fires immediately, cancelling the pending debounce;
 *  - the STALE-RESULT DISCIPLINE: a validate response that arrives after the document moved on
 *    (a second open) is DROPPED — the store never shows issues for a revision it has left. This
 *    is the advisor's condition for C2 and the guarantee task C4's edit-triggered validation
 *    builds on;
 *  - `afterEditTransaction()` — the clearly marked hook for task C4 — schedules the debounced
 *    validation exactly like the open path does.
 *
 * The environment is jsdom because the store touches `window` (hash routing) at module scope.
 */

// @vitest-environment jsdom

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

interface FakeCall {
  type: string;
  request: unknown;
  resolve: (value: unknown) => void;
  reject: (error: unknown) => void;
  settled: boolean;
}

const controls = vi.hoisted(() => ({
  calls: [] as FakeCall[],
  revision: 0,
}));

vi.mock('../src/lib/supervisor', () => {
  class FakeWorkerSupervisor {
    readonly status = 'ready' as const;
    request(request: { type: string }): Promise<unknown> {
      return new Promise((resolve, reject) => {
        controls.calls.push({
          type: request.type,
          request,
          resolve,
          reject,
          settled: false,
        });
      });
    }
    warmUp(): void {
      /* no worker to spawn */
    }
    dispose(): void {
      /* nothing to dispose */
    }
  }
  return { WorkerSupervisor: FakeWorkerSupervisor, DEFAULT_TIMEOUT_MS: 20_000 };
});

import { useWorkbench, VALIDATION_DEBOUNCE_MS } from '../src/state/store';
import type { Issue, Summary } from '../src/protocol/messages';

const SUMMARY: Summary = {
  level: 3,
  version: 2,
  modelId: 'm1',
  modelName: null,
  hasModel: true,
  packages: [],
};

function issueAt(rule: string): Issue {
  return {
    rule,
    kind: 'spec',
    severity: 'error',
    message: `issue ${rule}`,
    notValidated: false,
    ruleSummary: null,
    rulePackage: 'core',
    element: { revision: 1, nodeId: '1', path: 'sbml/model[0]', id: null },
  };
}

/** Resolves the FIRST unsettled call of a type with a successful envelope. */
function respondOk(type: string, result: unknown): FakeCall {
  const call = controls.calls.find((entry) => entry.type === type && !entry.settled);
  if (call === undefined) {
    throw new Error(`no pending "${type}" call to respond to`);
  }
  call.settled = true;
  call.resolve({ ok: true, result });
  return call;
}

function pendingCalls(type: string): FakeCall[] {
  return controls.calls.filter((entry) => entry.type === type && !entry.settled);
}

/** Resolves the FIRST unsettled call of a type with a failed envelope. */
function respondError(type: string, message: string): FakeCall {
  const call = controls.calls.find((entry) => entry.type === type && !entry.settled);
  if (call === undefined) {
    throw new Error(`no pending "${type}" call to respond to`);
  }
  call.settled = true;
  call.resolve({ ok: false, error: { kind: 'internal', message } });
  return call;
}

/** Opens a document and lets the store finish processing the (mocked) session.open response.
 *  The fake supervisor records the request SYNCHRONOUSLY (the store calls `request()` before its
 *  first await), so no polling is needed — and none may be used: `vi.waitFor` would deadlock
 *  under the fake timers this file runs on. */
async function openAndSettle(fileName: string): Promise<void> {
  const opening = useWorkbench.getState().openText(fileName, `<sbml>${fileName}</sbml>`);
  respondOk('session.open', {
    revision: ++controls.revision,
    fileName,
    summary: SUMMARY,
  });
  await opening;
  // Let the open path's follow-ups (loadOutline) settle so they cannot interleave.
  await vi.advanceTimersByTimeAsync(0);
}

beforeEach(() => {
  controls.calls.length = 0;
  controls.revision = 0;
  vi.useFakeTimers();
  useWorkbench.setState({
    document: null,
    issues: null,
    issuesRevision: null,
    validating: false,
    validationError: null,
    outline: null,
    busy: false,
    actionError: null,
    activeIssueIndex: null,
    issuesPanelOpen: false,
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllTimers();
});

describe('the automatic validation (spec section 8 F-VALIDATE)', () => {
  it('is debounced by 400 ms after open — nothing fires early, then exactly one request', async () => {
    await openAndSettle('a.xml');
    expect(pendingCalls('validate')).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(VALIDATION_DEBOUNCE_MS - 1);
    expect(pendingCalls('validate')).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(1);
    expect(pendingCalls('validate')).toHaveLength(1);
    expect(useWorkbench.getState().validating).toBe(true);

    // The response lands, tagged with its revision.
    respondOk('validate', { revision: 1, issues: [issueAt('20623')] });
    await vi.advanceTimersByTimeAsync(0);
    const state = useWorkbench.getState();
    expect(state.issues?.map((issue) => issue.rule)).toEqual(['20623']);
    expect(state.issuesRevision).toBe(1);
    expect(state.validating).toBe(false);
  });

  it('collapses two opens inside the window into ONE validation (the debounce coalesces)', async () => {
    const first = useWorkbench.getState().openText('a.xml', '<sbml>a</sbml>');
    respondOk('session.open', {
      revision: ++controls.revision,
      fileName: 'a.xml',
      summary: SUMMARY,
    });
    await first;

    await vi.advanceTimersByTimeAsync(200);
    const second = useWorkbench.getState().openText('b.xml', '<sbml>b</sbml>');
    respondOk('session.open', {
      revision: ++controls.revision,
      fileName: 'b.xml',
      summary: SUMMARY,
    });
    await second;

    await vi.advanceTimersByTimeAsync(VALIDATION_DEBOUNCE_MS + 50);
    expect(controls.calls.filter((call) => call.type === 'validate')).toHaveLength(1);
  });

  it('validateNow() fires immediately and cancels the pending debounce', async () => {
    await openAndSettle('a.xml');
    await vi.advanceTimersByTimeAsync(100); // a debounce is pending

    void useWorkbench.getState().validateNow();
    await vi.advanceTimersByTimeAsync(0);
    expect(pendingCalls('validate')).toHaveLength(1);

    // The pending debounce was cancelled: no second request later.
    respondOk('validate', { revision: 1, issues: [] });
    await vi.advanceTimersByTimeAsync(VALIDATION_DEBOUNCE_MS * 2);
    expect(controls.calls.filter((call) => call.type === 'validate')).toHaveLength(1);
  });

  it('afterEditTransaction() — the task C4 hook — schedules the debounced validation', async () => {
    await openAndSettle('a.xml');
    await vi.advanceTimersByTimeAsync(VALIDATION_DEBOUNCE_MS);
    respondOk('validate', { revision: 1, issues: [issueAt('20623')] });
    await vi.advanceTimersByTimeAsync(0);
    expect(useWorkbench.getState().issues).toHaveLength(1);

    useWorkbench.getState().afterEditTransaction();
    expect(pendingCalls('validate')).toHaveLength(0); // still inside the debounce window
    await vi.advanceTimersByTimeAsync(VALIDATION_DEBOUNCE_MS);
    expect(pendingCalls('validate')).toHaveLength(1);
  });
});

describe('the stale-result discipline (the advisor\\u2019s condition for C2)', () => {
  it('drops a validate response that arrives after the document moved on', async () => {
    // Document A opens; its validation is in flight when document B opens.
    await openAndSettle('a.xml');
    await vi.advanceTimersByTimeAsync(VALIDATION_DEBOUNCE_MS);
    expect(pendingCalls('validate')).toHaveLength(1); // validate for revision 1, in flight

    await openAndSettle('b.xml'); // document moves to revision 2; issues reset to null
    await vi.advanceTimersByTimeAsync(VALIDATION_DEBOUNCE_MS);
    // TWO validations are now in flight: the stale one for revision 1 (never settled) and the
    // current one for revision 2.
    expect(pendingCalls('validate')).toHaveLength(2);

    // The STALE response (revision 1) arrives late — it must be dropped.
    respondOk('validate', { revision: 1, issues: [issueAt('stale-rule')] });
    await vi.advanceTimersByTimeAsync(0);
    expect(useWorkbench.getState().issues).toBeNull();
    expect(useWorkbench.getState().issuesRevision).toBeNull();

    // The CURRENT response (revision 2) lands and is shown.
    respondOk('validate', { revision: 2, issues: [issueAt('fresh-rule')] });
    await vi.advanceTimersByTimeAsync(0);
    const state = useWorkbench.getState();
    expect(state.issues?.map((issue) => issue.rule)).toEqual(['fresh-rule']);
    expect(state.issuesRevision).toBe(2);
  });

  it('a validation ERROR for the current revision surfaces; one for a stale revision does not', async () => {
    await openAndSettle('a.xml');
    await vi.advanceTimersByTimeAsync(VALIDATION_DEBOUNCE_MS);
    await openAndSettle('b.xml');
    await vi.advanceTimersByTimeAsync(VALIDATION_DEBOUNCE_MS);

    // The stale call fails — the error must NOT surface over the current document.
    respondError('validate', 'stale failure');
    await vi.advanceTimersByTimeAsync(0);
    expect(useWorkbench.getState().validationError).toBeNull();

    respondError('validate', 'the current failure');
    await vi.advanceTimersByTimeAsync(0);
    expect(useWorkbench.getState().validationError).toBe('the current failure');
  });
});

describe('the issues panel selection (task C2)', () => {
  function withIssues(issues: Issue[]): void {
    useWorkbench.setState({
      document: { fileName: 'a.xml', revision: 1, summary: SUMMARY, saveFileName: null },
      issues,
      issuesRevision: 1,
    });
  }

  it('selectIssue sets the active index and navigates to the element', () => {
    withIssues([issueAt('20623'), issueAt('21116')]);
    useWorkbench.setState({
      issues: [
        issueAt('20623'),
        {
          ...issueAt('21116'),
          element: {
            revision: 1,
            nodeId: '2',
            path: 'sbml/model[0]/listOfReactions[8]/reaction[51]/listOfReactants[0]/speciesReference[0]',
            id: null,
          },
        },
      ],
    });
    useWorkbench.getState().selectIssue(1);
    expect(useWorkbench.getState().activeIssueIndex).toBe(1);
    // The @path form (decision D15): the element carries no id.
    expect(window.location.hash).toBe(
      '#/object/speciesReference/@sbml%2Fmodel%5B0%5D%2FlistOfReactions%5B8%5D%2Freaction%5B51%5D%2FlistOfReactants%5B0%5D%2FspeciesReference%5B0%5D',
    );
  });

  it('nextIssue cycles the visible issues in display order and opens the panel', () => {
    withIssues([
      { ...issueAt('info-rule'), severity: 'info', kind: 'lint' },
      issueAt('20623'),
      issueAt('21116'),
    ]);
    // Default grouping is severity: the error group (20623, 21116 in worker order) comes first.
    useWorkbench.getState().nextIssue();
    expect(useWorkbench.getState().activeIssueIndex).toBe(1); // 20623 — its full-list index
    expect(useWorkbench.getState().issuesPanelOpen).toBe(true);
    useWorkbench.getState().nextIssue();
    expect(useWorkbench.getState().activeIssueIndex).toBe(2); // 21116
    useWorkbench.getState().nextIssue();
    expect(useWorkbench.getState().activeIssueIndex).toBe(0); // wraps to the info issue
    useWorkbench.getState().nextIssue();
    expect(useWorkbench.getState().activeIssueIndex).toBe(1); // wraps again
  });

  it('nextIssue with no issues is a no-op', () => {
    withIssues([]);
    useWorkbench.getState().nextIssue();
    expect(useWorkbench.getState().activeIssueIndex).toBeNull();
  });
});
