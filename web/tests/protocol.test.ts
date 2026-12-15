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
      'read.comp': {},
      'read.multi': {},
      'read.unmodelledPackage': { pkg: 'render' },
      'read.manifest': {},
      'read.rules': {},
      'read.libraryInfo': {},
      'read.mathScope': {},
      'read.layout': {},
      'read.qual': {},
      'read.fbc': {},
      'read.groups': {},
      'read.outline': {},
      'read.search': { query: 's1' },
      'diff.compare': { text: '' },
      validate: {},
      'edit.setAttribute': { handle: HANDLE, name: 'name', value: 'x' },
      'edit.clearAttribute': { handle: HANDLE, name: 'name' },
      'edit.create': { parentHandle: HANDLE, listName: 'speciesList', kind: 'Species' },
      'edit.remove': { handle: HANDLE },
      'edit.duplicate': { handle: HANDLE },
      'edit.move': { handle: HANDLE, newIndex: 2 },
      'edit.setMath': { handle: HANDLE, field: 'math', infixText: '2*x' },
      'edit.checkMath': { infixText: '2*x' },
      'edit.setNotes': { handle: HANDLE, xhtml: '<p/>' },
      'edit.setAnnotation': { handle: HANDLE, xml: '<annotation/>' },
      'edit.annotationQualifier': {
        handle: HANDLE,
        action: 'add',
        namespaceUri: 'http://biomodels.net/biology-qualifiers/',
        qualifier: 'is',
        resource: 'urn:miriam:go:0008150',
      },
      'edit.renameSid': { old: 'a', new: 'b' },
      'edit.enablePackage': { pkg: 'qual' },
      'edit.saveLayoutPositions': { nodes: [{ kind: 'species', refId: 'a', x: 0, y: 0 }] },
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

/* -------------------------------------------------------------------------------------------- */
/* The C1B reads (task GC1B): the inspector reads and the table-page options of `read.list`.     */
/* -------------------------------------------------------------------------------------------- */

import {
  attributeValueSchema,
  listRowSchema,
  objectResultSchema,
  childrenResultSchema,
  rawXmlResultSchema,
  readListSchema,
  readObjectSchema,
  reactionEquationSchema,
} from '../src/protocol/messages';

describe('the C1B protocol additions', () => {
  it('parses read.list with the filter, sort and columns options', () => {
    const request = readListSchema.parse({
      requestId: 'r1',
      type: 'read.list',
      kind: 'species',
      options: {
        offset: 200,
        limit: 200,
        sort: { by: 'initialAmount', direction: 'asc' },
        filter: 's00',
        columns: ['id', 'compartment', 'mathXml'],
      },
    });
    expect(request.options?.sort?.by).toBe('initialAmount');
    expect(request.options?.filter).toBe('s00');
    expect(request.options?.columns).toHaveLength(3);
  });

  it('refuses a sort direction that is not asc/desc', () => {
    expect(
      readListSchema.safeParse({
        requestId: 'r1',
        type: 'read.list',
        kind: 'species',
        options: { sort: { by: 'id', direction: 'sideways' } },
      }).success,
    ).toBe(false);
  });

  it('parses read.object addressed by handle, by path or by sid', () => {
    expect(
      readObjectSchema.parse({ requestId: 'r', type: 'read.object', handle: HANDLE }).handle
        ?.nodeId,
    ).toBe('node-42');
    expect(
      readObjectSchema.parse({
        requestId: 'r',
        type: 'read.object',
        path: 'sbml/model[0]/listOfRules[0]/rateRule[0]',
      }).path,
    ).toBe('sbml/model[0]/listOfRules[0]/rateRule[0]');
    expect(
      readObjectSchema.parse({ requestId: 'r', type: 'read.object', sid: 'glucose' }).sid,
    ).toBe('glucose');
  });

  it('validates an attribute value read in every state', () => {
    expect(attributeValueSchema.parse({ state: 'ok', value: 1.5 })).toEqual({
      state: 'ok',
      value: 1.5,
    });
    expect(
      attributeValueSchema.parse({ state: 'malformed', error: 'not a float', raw: 'oops' }),
    ).toEqual({ state: 'malformed', error: 'not a float', raw: 'oops' });
    expect(attributeValueSchema.parse({ state: 'untyped', raw: null })).toEqual({
      state: 'untyped',
      raw: null,
    });
    expect(attributeValueSchema.parse({ state: 'absent' })).toEqual({ state: 'absent' });
    expect(attributeValueSchema.safeParse({ state: 'guessed' }).success).toBe(false);
  });

  it('validates a reaction row carrying equation data in one payload', () => {
    const row = listRowSchema.parse({
      index: 0,
      kind: 'reaction',
      id: 'r1',
      name: null,
      metaid: null,
      listName: 'listOfReactions',
      path: 'sbml/model[0]/listOfReactions[0]/reaction[0]',
      handle: HANDLE,
      equation: {
        reactants: [{ species: 'A', stoichiometry: 2 }],
        products: [{ species: 'C', stoichiometry: null }],
        modifiers: [{ species: 'E', stoichiometry: null }],
        reversible: false,
      },
      rateLawXml: '<math/>',
      values: { id: { state: 'ok', value: 'r1' }, initialAmount: { state: 'absent' } },
    });
    expect(reactionEquationSchema.parse(row.equation).reversible).toBe(false);
    expect(row.values?.['initialAmount']).toEqual({ state: 'absent' });
  });

  it('validates the read.object result shape', () => {
    const parsed = parseWorkerResponse('read.object', {
      requestId: 'r1',
      ok: true,
      result: {
        revision: 1,
        kind: 'species',
        listName: 'listOfSpecies',
        indexInParent: 0,
        siblingCount: 1,
        path: 'sbml/model[0]/listOfSpecies[0]/species[0]',
        id: 'glucose',
        name: null,
        metaid: null,
        sboTerm: null,
        attributes: [
          {
            name: 'initialAmount',
            namespaceUri: '',
            value: 'oops',
            typed: { state: 'malformed', error: 'not a float', raw: 'oops' },
          },
        ],
        mathFields: [],
        notesXml: null,
        annotation: { rdfStatements: [], annotationTexts: [], rawXml: null },
        childLists: [],
      },
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) throw new Error('unreachable');
    expect(parsed.result.attributes[0]?.typed).toEqual({
      state: 'malformed',
      error: 'not a float',
      raw: 'oops',
    });
    expect(objectResultSchema.parse(parsed.result).kind).toBe('species');
  });

  it('validates the read.children and read.rawXml results', () => {
    const children = parseWorkerResponse('read.children', {
      requestId: 'r1',
      ok: true,
      result: {
        revision: 1,
        children: [
          {
            kind: 'math',
            id: null,
            name: null,
            path: 'sbml/model[0]/listOfReactions[0]/reaction[0]/kineticLaw[0]/math[0]',
            handle: HANDLE,
          },
        ],
        lists: [
          { listName: 'listOfReactants', js: 'reactants', itemKind: 'speciesReference', count: 1 },
        ],
      },
    });
    expect(children.ok).toBe(true);
    const raw = parseWorkerResponse('read.rawXml', {
      requestId: 'r2',
      ok: true,
      result: { revision: 1, xml: '<species/>' },
    });
    expect(raw.ok && raw.result.xml).toBe('<species/>');
    expect(
      childrenResultSchema.parse((children as { ok: true; result: unknown }).result).lists,
    ).toHaveLength(1);
    expect(rawXmlResultSchema.parse((raw as { ok: true; result: unknown }).result).revision).toBe(
      1,
    );
  });
});
