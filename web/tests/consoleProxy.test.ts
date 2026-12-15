/**
 * The developer-console handle's read-only ENFORCEMENT tests (task C10.3.2 acceptance; workbench
 * spec section 8 F-SHOWCASE P2, decision D68 — the advisor's condition: "read-only BY
 * ENFORCEMENT, not by omission").
 *
 * The load-bearing test is the first one: an edit-family request CONSTRUCTED by the caller and
 * pushed through the handle's low-level `request` passthrough is REFUSED at the client boundary —
 * the fake sender is never called, so nothing could reach the worker even if the refusal were
 * only a convention. Every `edit.*` type of the 43-message protocol is tried, plus the session
 * state-changers, the history movers and an unknown type.
 *
 * The rest pins the surface: the allowlist contents, the convenience methods delegating to the
 * right protocol request, the D26 pair's exact shapes (the editing e2e's oracle) and the error
 * propagation.
 */

import { describe, it, expect, vi } from 'vitest';
import {
  CONSOLE_READ_ONLY_ALLOWLIST,
  CONSOLE_REFUSAL_PREFIX,
  consoleRequestAllowed,
  createWorkbenchConsoleHandle,
  type ConsoleRequestOutcome,
  type ConsoleSend,
} from '../src/lib/consoleProxy';
import { workerRequestSchema, type WorkerRequest } from '../src/protocol/messages';

/** Every edit-family type of the protocol (the request schemas are the source of truth). */
const EDIT_TYPES = [
  'edit.setAttribute',
  'edit.clearAttribute',
  'edit.create',
  'edit.remove',
  'edit.duplicate',
  'edit.move',
  'edit.setMath',
  'edit.checkMath',
  'edit.setNotes',
  'edit.setAnnotation',
  'edit.annotationQualifier',
  'edit.renameSid',
  'edit.enablePackage',
  'edit.saveLayoutPositions',
] as const;

function okSend(result: unknown = { ok: true }): ConsoleSend {
  return vi.fn(async () => ({ ok: true as const, result }) satisfies ConsoleRequestOutcome);
}

function refusedHandle(send: ConsoleSend) {
  return createWorkbenchConsoleHandle(send);
}

describe('the read-only enforcement (decision D68)', () => {
  it('REFUSES every edit-family request pushed through the passthrough — the sender is never called', async () => {
    const send = okSend();
    const handle = refusedHandle(send);
    for (const type of EDIT_TYPES) {
      await expect(
        handle.request(type, {
          handle: { revision: 1, nodeId: 'n', path: 'model', id: null },
          name: 'x',
          value: '1',
        }),
      ).rejects.toThrow(CONSOLE_REFUSAL_PREFIX);
    }
    expect(send).not.toHaveBeenCalled();
  });

  it('refuses the session state-changers, the history movers and unknown types', async () => {
    const send = okSend();
    const handle = refusedHandle(send);
    for (const type of [
      'session.open',
      'session.newDocument',
      'session.close',
      'history.undo',
      'history.redo',
      'diff.compare',
      'not.a.real.type',
      '',
    ]) {
      await expect(handle.request(type)).rejects.toThrow(CONSOLE_REFUSAL_PREFIX);
    }
    expect(send).not.toHaveBeenCalled();
  });

  it('the refusal message explains the guarantee and names the allowlist', async () => {
    const handle = refusedHandle(okSend());
    await expect(handle.request('edit.setAttribute')).rejects.toThrow(
      /read-only allowlist[\s\S]*can look; it cannot edit[\s\S]*read\.summary/,
    );
  });

  it('consoleRequestAllowed holds exactly the allowlist — and nothing else', () => {
    // Minimal valid args for the requests that REQUIRE a field beyond `type` (the zod schemas
    // are the source of truth: a type that does not parse here is not a protocol type).
    const MINIMAL_ARGS: Record<string, Record<string, unknown>> = {
      'read.list': { kind: 'listOfSpecies' },
      'read.search': { query: 'x' },
      'read.references': { sid: 'x' },
      'read.math': { field: 'math' },
      'read.children': { handle: { revision: 0, nodeId: 'n', path: 'model', id: null } },
      'read.unmodelledPackage': { pkg: 'render' },
    };
    for (const type of CONSOLE_READ_ONLY_ALLOWLIST) {
      expect(consoleRequestAllowed(type)).toBe(true);
      // Every allowlisted type is a REAL protocol type (the union is the source of truth).
      expect(() =>
        // The proxy sends `requestId: ''` (the supervisor stamps the real id); the parse
        // checks the type and the fields, so it substitutes a non-empty id.
        workerRequestSchema.parse({
          requestId: 'test-1',
          type,
          ...(MINIMAL_ARGS[type] ?? {}),
        }),
      ).not.toThrow();
    }
    // No edit type, no session mutator, no history mover is on it.
    for (const type of [
      ...EDIT_TYPES,
      'session.open',
      'session.newDocument',
      'session.close',
      'history.undo',
      'history.redo',
      'diff.compare',
    ]) {
      expect(consoleRequestAllowed(type)).toBe(false);
    }
    // The allowlist is the read family plus the three read-only non-read types.
    expect([...CONSOLE_READ_ONLY_ALLOWLIST].sort()).toEqual(
      [
        ...CONSOLE_READ_ONLY_ALLOWLIST.filter((t) => t.startsWith('read.')),
        'session.serialize',
        'validate',
        'history.state',
      ].sort(),
    );
  });
});

describe('the convenience methods', () => {
  it('delegate to the right protocol request and answer its validated result', async () => {
    const send = vi.fn(async (request: WorkerRequest): Promise<ConsoleRequestOutcome> => {
      // The request the method built must be a real protocol message (zod-validated shape;
      // the requestId substitute mirrors the supervisor's stamping).
      expect(() => workerRequestSchema.parse({ ...request, requestId: 'test-1' })).not.toThrow();
      switch (request.type) {
        case 'read.summary':
          return { ok: true as const, result: { revision: 2, summary: { level: 3 } } };
        case 'read.list':
          return {
            ok: true as const,
            result: { revision: 2, listName: 'listOfSpecies', total: 0, items: [] },
          };
        case 'validate':
          return { ok: true as const, result: { revision: 2, issues: [] } };
        case 'read.search':
          return { ok: true as const, result: { revision: 2, matches: [] } };
        default:
          return { ok: true as const, result: { revision: 2 } };
      }
    });
    const handle = createWorkbenchConsoleHandle(send);

    await handle.summary();
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ type: 'read.summary' }));

    await handle.list('listOfSpecies', { offset: 0, limit: 10 });
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'read.list',
        kind: 'listOfSpecies',
        options: { offset: 0, limit: 10 },
      }),
    );

    await handle.issues();
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ type: 'validate' }));

    await handle.search('glucose');
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'read.search', query: 'glucose' }),
    );

    await handle.object({ path: 'model/listOfSpecies/species[0]' });
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'read.object', path: 'model/listOfSpecies/species[0]' }),
    );

    await handle.references('glucose');
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'read.references', sid: 'glucose' }),
    );
  });

  it('the D26 pair keeps its exact shapes (the editing e2e oracle)', async () => {
    const send: ConsoleSend = async (request) =>
      request.type === 'session.serialize'
        ? { ok: true, result: { revision: 4, xml: '<sbml/>' } }
        : { ok: true, result: { revision: 4, canUndo: true, canRedo: false, depth: 2 } };
    const handle = createWorkbenchConsoleHandle(send);
    await expect(handle.serialize()).resolves.toBe('<sbml/>');
    await expect(handle.historyState()).resolves.toEqual({
      revision: 4,
      canUndo: true,
      canRedo: false,
      depth: 2,
    });
  });

  it('a protocol error propagates as a rejection with the message', async () => {
    const send: ConsoleSend = async () => ({
      ok: false,
      error: { kind: 'notFound', message: 'no document is open' },
    });
    const handle = createWorkbenchConsoleHandle(send);
    await expect(handle.summary()).rejects.toThrow('no document is open');
  });

  it('exposes the allowlist for introspection', () => {
    const handle = refusedHandle(okSend());
    expect(handle.readOnlyRequestTypes).toBe(CONSOLE_READ_ONLY_ALLOWLIST);
  });
});
