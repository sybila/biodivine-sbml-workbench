/**
 * Protocol tests (workbench spec, sections 4.3 and 10.3): the zod schemas are the boundary
 * contract, so the tests pin both the happy shapes and the refusals — a malformed response must
 * throw, never pass through as a cast.
 */

import { describe, expect, it } from 'vitest';
import {
  handleSchema,
  issueSchema,
  parseWorkerResponse,
  ProtocolError,
  workerRequestSchema,
  workerResponseSchema,
  type Issue,
  type WorkerRequest,
} from '../src/protocol/messages';

const HANDLE = { revision: 3, nodeId: 'node-42', path: 'sbml/model/species[1]', id: 'glucose' };

function openRequest(overrides: Partial<Record<string, unknown>> = {}): WorkerRequest {
  return workerRequestSchema.parse({
    requestId: 'r1',
    type: 'session.open',
    text: '<sbml/>',
    fileName: 'm.xml',
    ...overrides,
  });
}

describe('workerRequestSchema', () => {
  it('parses the session.open request', () => {
    const request = openRequest();
    expect(request.type).toBe('session.open');
    if (request.type !== 'session.open') throw new Error('unreachable');
    expect(request.text).toBe('<sbml/>');
  });

  it('parses one minimal message of every request type of the protocol', () => {
    // The full section 4.3 set must stay parseable; the payloads below are the minimal ones.
    const minimal: Record<WorkerRequest['type'], Record<string, unknown>> = {
      'session.open': { text: '', fileName: null },
      'session.newDocument': {},
      'session.serialize': {},
      'session.close': {},
      'read.summary': {},
      'read.list': { kind: 'species' },
      'read.object': { handle: HANDLE },
      'read.children': { handle: HANDLE },
      'read.rawXml': { handle: HANDLE },
      'read.math': { handle: HANDLE, field: 'math' },
      'read.references': { sid: 'glucose' },
      'read.manifest': {},
      'read.rules': {},
      'read.outline': {},
      'read.search': { query: 's1' },
      validate: {},
      'edit.setAttribute': { handle: HANDLE, name: 'name', value: 'x' },
      'edit.clearAttribute': { handle: HANDLE, name: 'name' },
      'edit.create': { parentHandle: HANDLE, listName: 'speciesList', kind: 'Species' },
      'edit.remove': { handle: HANDLE },
      'edit.duplicate': { handle: HANDLE },
      'edit.move': { handle: HANDLE, newIndex: 2 },
      'edit.setMath': { handle: HANDLE, field: 'math', infixText: '2*x' },
      'edit.setNotes': { handle: HANDLE, xhtml: '<p/>' },
      'edit.renameSid': { old: 'a', new: 'b' },
      'edit.enablePackage': { pkg: 'qual' },
      'history.undo': {},
      'history.redo': {},
      'history.state': {},
    };
    for (const [type, payload] of Object.entries(minimal)) {
      const request = workerRequestSchema.parse({ requestId: 'r', type, ...payload });
      expect(request.type).toBe(type);
    }
    // And the map above covers every type the union knows about.
    expect(Object.keys(minimal).length).toBe(workerRequestSchema.options.length);
  });

  it('refuses a request with an unknown type and a request with a missing field', () => {
    expect(workerRequestSchema.safeParse({ requestId: 'r', type: 'session.explode' }).success).toBe(
      false,
    );
    expect(workerRequestSchema.safeParse({ requestId: 'r', type: 'session.open' }).success).toBe(
      false,
    );
    expect(
      workerRequestSchema.safeParse({ type: 'session.open', text: '', fileName: null }).success,
    ).toBe(false);
  });
});

describe('handle and issue schemas', () => {
  it('round-trips a handle', () => {
    expect(handleSchema.parse(HANDLE)).toEqual(HANDLE);
  });

  it('refuses a handle without a path or with a negative revision', () => {
    expect(handleSchema.safeParse({ revision: 1, nodeId: 'n', id: null }).success).toBe(false);
    expect(handleSchema.safeParse({ ...HANDLE, revision: -1 }).success).toBe(false);
  });

  it('validates a full issue with its element handle', () => {
    const issue: Issue = {
      rule: '20508',
      kind: 'spec',
      severity: 'error',
      message: 'the compartment is not declared',
      notValidated: false,
      ruleSummary: 'species reference an undeclared compartment',
      rulePackage: 'core',
      element: HANDLE,
    };
    expect(issueSchema.parse(issue)).toEqual(issue);
  });

  it('refuses an issue whose element is not a handle', () => {
    const broken = {
      rule: '20508',
      kind: 'spec',
      severity: 'error',
      message: 'm',
      notValidated: false,
      ruleSummary: null,
      rulePackage: 'core',
      element: { nodeId: 'n' },
    };
    expect(issueSchema.safeParse(broken).success).toBe(false);
  });
});

describe('parseWorkerResponse', () => {
  const summaryResult = {
    revision: 7,
    summary: {
      level: 3,
      version: 2,
      modelId: 'model_1',
      modelName: null,
      hasModel: true,
      packages: [],
    },
  };

  it("validates an ok response against the request type's schema", () => {
    const parsed = parseWorkerResponse(
      'read.summary',
      workerResponseSchema.parse({ requestId: 'r1', ok: true, result: summaryResult }),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) throw new Error('unreachable');
    expect(parsed.result.summary.level).toBe(3);
  });

  it('passes a typed error response through', () => {
    const parsed = parseWorkerResponse(
      'read.summary',
      workerResponseSchema.parse({
        requestId: 'r1',
        ok: false,
        error: { kind: 'notFound', message: 'no document' },
      }),
    );
    expect(parsed.ok).toBe(false);
    if (parsed.ok) throw new Error('unreachable');
    expect(parsed.error.kind).toBe('notFound');
  });

  it('throws a ProtocolError on a message that is not a response', () => {
    expect(() => parseWorkerResponse('read.summary', { hello: 'world' })).toThrow(ProtocolError);
  });

  it('throws a ProtocolError when the result does not match the schema', () => {
    expect(() =>
      parseWorkerResponse('read.summary', {
        requestId: 'r1',
        ok: true,
        result: { revision: 'seven', summary: {} },
      }),
    ).toThrow(ProtocolError);
  });

  it('throws a ProtocolError when the worker answers an unimplemented type with a result', () => {
    expect(() =>
      parseWorkerResponse('history.undo', { requestId: 'r1', ok: true, result: {} }),
    ).toThrow(ProtocolError);
  });

  it('validates the validate() result shape (the issue list with handles)', () => {
    const issue = {
      rule: '20502',
      kind: 'spec',
      severity: 'info',
      message: 'unmodelled package',
      notValidated: false,
      ruleSummary: null,
      rulePackage: 'core',
      element: HANDLE,
    };
    const parsed = parseWorkerResponse('validate', {
      requestId: 'r1',
      ok: true,
      result: { revision: 2, issues: [issue] },
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) throw new Error('unreachable');
    expect(parsed.result.issues[0]?.element.nodeId).toBe('node-42');
  });
});
