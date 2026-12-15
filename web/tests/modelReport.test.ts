/**
 * The HTML model report's collector tests (task C10.3.2; workbench spec section 8 F-SAVE P2,
 * decision D67). The builder's own guarantees are pinned in `reportHtml.test.ts`; these pin the
 * collection rules the advisor set for this task:
 *
 *  - ONE capped `read.list` page per NON-EMPTY group, `limit = min(REPORT_TABLE_ROW_CAP, total)`
 *    — the existing protocol, no new message;
 *  - a group whose true count exceeds the cap truncates WITH THE VISIBLE NOTE (the builder
 *    renders it; the collector must not pretend the page is complete);
 *  - a fetch failure (the store's revision guard answers `{ok:false}` when the document moved)
 *    fails the export and downloads NOTHING;
 *  - the file name follows the export naming pattern (`<base>-report-rev<revision>.html`).
 *
 * The download helper is mocked (Node has no DOM/anchor); the recorded call IS the
 * self-containedness hand-off point the e2e picks up.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../src/lib/download', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/download')>();
  return { ...actual, downloadTextFile: vi.fn() };
});

import { downloadTextFile } from '../src/lib/download';
import {
  exportModelReportHtml,
  modelReportFileName,
  type ListPageFetcher,
} from '../src/lib/modelReport';
import { REPORT_TABLE_ROW_CAP } from '../src/lib/reportHtml';
import type { ListResult, OutlineResult, Summary } from '../src/protocol/messages';

const downloadMock = vi.mocked(downloadTextFile);

function summary(): Summary {
  return {
    level: 3,
    version: 2,
    modelId: 'm1',
    modelName: 'Test model',
    hasModel: true,
    packages: [],
  };
}

function group(listName: string, itemKind: string, count: number) {
  return {
    listName,
    js: itemKind + 's',
    itemKind,
    packageName: 'core',
    count,
  };
}

function outline(groups: OutlineResult['groups']): OutlineResult {
  return {
    revision: 1,
    model: { id: 'm1', name: 'Test model', metaid: null },
    groups,
    declarations: [],
    notesXml: null,
    rdfStatements: [],
    annotationTexts: [],
  };
}

function listResult(items: ListResult['items'], total: number): ListResult {
  return { revision: 1, listName: 'listOfSpecies', total, items };
}

function fakeRow(index: number) {
  return {
    index,
    kind: 'species',
    id: `s${index}`,
    name: null,
    metaid: null,
    listName: 'listOfSpecies',
    path: `model/listOfSpecies/species[${index}]`,
    handle: {
      revision: 1,
      nodeId: `n${index}`,
      path: `model/listOfSpecies/species[${index}]`,
      id: null,
    },
  };
}

beforeEach(() => {
  downloadMock.mockClear();
});

describe('exportModelReportHtml — collection', () => {
  it('fetches one capped page per non-empty group and skips the empty ones', async () => {
    const asked: Array<{ kind: string; limit: number }> = [];
    const fetchListPage: ListPageFetcher = async (kind, limit) => {
      asked.push({ kind, limit });
      return { ok: true, result: listResult([fakeRow(0)], 1) };
    };
    const outcome = await exportModelReportHtml({
      fileName: 'model.xml',
      revision: 1,
      summary: summary(),
      outline: outline([
        group('listOfCompartments', 'compartment', 1),
        group('listOfSpecies', 'species', 5_132),
        group('listOfEvents', 'event', 0),
      ]),
      issues: [],
      issuesRevision: 1,
      fetchListPage,
      generatedAt: '2026-12-15T00:00:00.000Z',
    });
    expect(outcome.ok).toBe(true);
    expect(asked).toEqual([
      { kind: 'listOfCompartments', limit: 1 },
      { kind: 'listOfSpecies', limit: REPORT_TABLE_ROW_CAP },
    ]);
    // The truncated group carries the honest note with its TRUE total.
    if (outcome.ok) {
      expect(outcome.html).toContain('Showing the first 1 of 5,132 species rows');
    }
  });

  it('downloads the built HTML under the report file name', async () => {
    const outcome = await exportModelReportHtml({
      fileName: null,
      revision: 7,
      summary: summary(),
      outline: outline([]),
      issues: null,
      issuesRevision: null,
      fetchListPage: async () => {
        throw new Error('no group — no fetch');
      },
      generatedAt: '2026-12-15T00:00:00.000Z',
    });
    expect(outcome.ok).toBe(true);
    expect(modelReportFileName(null, 7)).toBe('document-report-rev7.html');
    expect(downloadMock).toHaveBeenCalledTimes(1);
    const [fileName, html, mimeType] = downloadMock.mock.calls[0] as unknown as [
      string,
      string,
      string,
    ];
    expect(fileName).toBe('document-report-rev7.html');
    expect(mimeType).toBe('text/html;charset=utf-8');
    expect(html).toContain('<!DOCTYPE html>');
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
  });

  it('a fetch failure downloads NOTHING and reports the message', async () => {
    const outcome = await exportModelReportHtml({
      fileName: 'model.xml',
      revision: 1,
      summary: summary(),
      outline: outline([group('listOfSpecies', 'species', 3)]),
      issues: [],
      issuesRevision: 1,
      fetchListPage: async () => ({
        ok: false,
        message: 'the document changed while the report was being collected',
      }),
      generatedAt: '2026-12-15T00:00:00.000Z',
    });
    expect(outcome).toEqual({
      ok: false,
      message: 'the document changed while the report was being collected',
    });
    expect(downloadMock).not.toHaveBeenCalled();
  });
});

describe('modelReportFileName', () => {
  it('follows the export naming pattern (base, revision, .html)', () => {
    expect(modelReportFileName('cholesterol.xml', 12)).toBe('cholesterol-report-rev12.html');
    expect(modelReportFileName('my model.sbml', 0)).toBe('my_model-report-rev0.html');
  });
});
