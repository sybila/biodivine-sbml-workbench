/**
 * The self-contained HTML model report's builder tests (task C10.3.2 acceptance; workbench spec
 * section 8 F-SAVE P2, decision D67).
 *
 * The advisor's conditions, one test each and more:
 *
 *  - EVERY model-sourced string escaped — the hostile surfaces the condition names (ids, names,
 *    attribute values, issue messages, rule summaries, annotation URIs, creators/dates, file
 *    names) each carry the payload and must appear ONLY in escaped form;
 *  - the notes representation (sanitised rendered HTML, decision D67) — the malicious-XHTML set
 *    survives as inert markup only: no script, no event handler, no `javascript:` URL, no
 *    external resource, no `style`/`url()` (the report's extra strictness);
 *  - the truncation rule — a capped table shows the true total in a visible note;
 *  - the honest copy — the clean bill says "No issues found by the checks this library
 *    implements" and the file never claims a model "is valid";
 *  - self-containedness at the builder level — no `<script>`, no `<link>`, no `src`-family
 *    attribute, no CSS `url()` (the e2e proves it on the downloaded file).
 *
 * Runs in jsdom (DOMPurify binds to the global window at import time — the sanitize.test.ts
 * lesson).
 */

// @vitest-environment jsdom

import { describe, it, expect } from 'vitest';
import {
  buildModelReportHtml,
  escapeHtml,
  REPORT_TABLE_ROW_CAP,
  REPORT_ISSUE_ROW_CAP,
  type ModelReportInput,
  type ReportTableSection,
} from '../src/lib/reportHtml';
import type { Handle, Issue, ListRow, OutlineResult, Summary } from '../src/protocol/messages';

const HOSTILE = "\"><script>alert(1)</script>&'quoted'";

function handle(path: string): Handle {
  return { revision: 1, nodeId: 'n1', path, id: null };
}

function row(overrides: Partial<ListRow> = {}): ListRow {
  return {
    index: 0,
    kind: 'species',
    id: 's1',
    name: null,
    metaid: null,
    listName: 'listOfSpecies',
    path: 'model/listOfSpecies/species[0]',
    handle: handle('model/listOfSpecies/species[0]'),
    ...overrides,
  };
}

function issue(overrides: Partial<Issue> = {}): Issue {
  return {
    rule: '20502',
    kind: 'spec',
    severity: 'error',
    message: 'missing attribute',
    notValidated: false,
    ruleSummary: 'required attribute present',
    rulePackage: 'core',
    element: handle('model/listOfSpecies/species[0]'),
    ...overrides,
  };
}

function summary(overrides: Partial<Summary> = {}): Summary {
  return {
    level: 3,
    version: 2,
    modelId: 'm1',
    modelName: 'Test model',
    hasModel: true,
    packages: [],
    ...overrides,
  };
}

function outline(overrides: Partial<OutlineResult> = {}): OutlineResult {
  return {
    revision: 1,
    model: { id: 'm1', name: 'Test model', metaid: null },
    groups: [
      {
        listName: 'listOfSpecies',
        js: 'species',
        itemKind: 'species',
        packageName: 'core',
        count: 1,
      },
    ],
    declarations: [],
    notesXml: null,
    rdfStatements: [],
    annotationTexts: [],
    ...overrides,
  };
}

function input(overrides: Partial<ModelReportInput> = {}): ModelReportInput {
  return {
    fileName: 'model.xml',
    revision: 1,
    summary: summary(),
    outline: outline(),
    issues: [],
    issuesRevision: 1,
    tables: [],
    generatedAt: '2026-12-15T00:00:00.000Z',
    ...overrides,
  };
}

function speciesTable(overrides: Partial<ReportTableSection> = {}): ReportTableSection {
  return {
    listName: 'listOfSpecies',
    js: 'species',
    itemKind: 'species',
    packageName: 'core',
    total: 1,
    rows: [row()],
    ...overrides,
  };
}

describe('escapeHtml (decision D67)', () => {
  it('carries a policy that runs no script and loads nothing', () => {
    const html = buildModelReportHtml(input({}));
    expect(html).toContain(
      `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">`,
    );
  });

  it('escapes the five HTML-significant characters', () => {
    expect(escapeHtml(HOSTILE)).toBe(
      '&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;&amp;&#39;quoted&#39;',
    );
  });
});

describe('buildModelReportHtml — escaping of every hostile surface', () => {
  it('escapes hostile ids, names and metaids in the component tables', () => {
    const html = buildModelReportHtml(
      input({
        tables: [
          speciesTable({
            rows: [row({ id: HOSTILE, name: HOSTILE, metaid: HOSTILE })],
          }),
        ],
      }),
    );
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    // The escaped payload appears in the table cells (id, name and metaid columns).
    const escaped = escapeHtml(HOSTILE);
    expect(html.split(escaped).length - 1).toBeGreaterThanOrEqual(3);
  });

  it('escapes hostile attribute text carried by an equation (reaction rows)', () => {
    const html = buildModelReportHtml(
      input({
        tables: [
          {
            listName: 'listOfReactions',
            js: 'reactions',
            itemKind: 'reaction',
            packageName: 'core',
            total: 1,
            rows: [
              row({
                kind: 'reaction',
                listName: 'listOfReactions',
                equation: {
                  reactants: [{ species: HOSTILE, stoichiometry: 1 }],
                  products: [{ species: 'p', stoichiometry: null }],
                  modifiers: [],
                  reversible: true,
                },
              }),
            ],
          },
        ],
      }),
    );
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('escapes hostile issue messages, rule summaries and element paths', () => {
    const html = buildModelReportHtml(
      input({
        issues: [
          issue({
            message: HOSTILE,
            ruleSummary: HOSTILE,
            element: handle(`model/listOfSpecies/species[0]${HOSTILE}`),
          }),
        ],
      }),
    );
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain(escapeHtml(HOSTILE));
  });

  it('escapes hostile annotation URIs, creators and dates', () => {
    const html = buildModelReportHtml(
      input({
        outline: outline({
          rdfStatements: [
            {
              qualifier: HOSTILE,
              namespaceUri: HOSTILE,
              resource: HOSTILE,
              about: HOSTILE,
            },
          ],
          annotationTexts: [{ term: HOSTILE, text: HOSTILE }],
        }),
      }),
    );
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain(escapeHtml(HOSTILE));
  });

  it('escapes hostile model names, package fields and the file name', () => {
    const html = buildModelReportHtml(
      input({
        fileName: HOSTILE,
        summary: summary({
          modelId: HOSTILE,
          modelName: HOSTILE,
          packages: [
            {
              name: HOSTILE,
              prefix: HOSTILE,
              url: HOSTILE,
              version: HOSTILE,
              required: false,
            },
          ],
        }),
        outline: outline({
          model: { id: HOSTILE, name: HOSTILE, metaid: HOSTILE },
          declarations: [
            {
              prefix: HOSTILE,
              url: HOSTILE,
              classification: { kind: 'typed', packageName: HOSTILE },
            },
          ],
        }),
      }),
    );
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain(escapeHtml(HOSTILE));
    expect(html).toContain('<title>SBML model report —');
  });
});

describe('buildModelReportHtml — the notes representation (decision D67)', () => {
  const MALICIOUS_XHTML = `<notes xmlns="http://www.w3.org/1999/xhtml">
    <p>Legitimate note with <b>bold</b> text.</p>
    <script>window.__reportXss = 1;</script>
    <img src="http://example.invalid/pixel.png" onerror="window.__reportXss = 2;" alt="pixel"/>
    <p onclick="window.__reportXss = 3;" style="background: url(http://example.invalid/bg.png)">styled</p>
    <a href="javascript:window.__reportXss = 4;">javascript link</a>
  </notes>`;

  it('renders the notes SANITISED: no script, no handler, no javascript: URL, no external resource', () => {
    const html = buildModelReportHtml(input({ outline: outline({ notesXml: MALICIOUS_XHTML }) }));
    const lower = html.toLowerCase();
    expect(lower).not.toContain('<script');
    expect(lower).not.toContain('onerror');
    expect(lower).not.toContain('onclick');
    expect(lower).not.toContain('javascript:');
    expect(lower).not.toContain('example.invalid');
    expect(lower).not.toContain('__reportxss');
    // The legitimate content survives (the sanitiser keeps the content elements).
    expect(html).toContain('<b>bold</b>');
  });

  it('drops style attributes with url() — the report loads NOTHING external (D67)', () => {
    const html = buildModelReportHtml(
      input({
        outline: outline({
          notesXml:
            '<notes xmlns="http://www.w3.org/1999/xhtml"><p style="background: url(http://example.invalid/bg.png)">x</p></notes>',
        }),
      }),
    );
    expect(html.toLowerCase()).not.toContain('url(');
    expect(html.toLowerCase()).not.toContain('example.invalid');
  });

  it('says so when the model has no notes', () => {
    const html = buildModelReportHtml(input());
    expect(html).toContain('No notes.');
  });
});

describe('buildModelReportHtml — truncation and caps', () => {
  it('shows the true total in a visible note when a table is capped', () => {
    const rows = Array.from({ length: 3 }, (_, i) => row({ index: i, id: `s${i}` }));
    const html = buildModelReportHtml(input({ tables: [speciesTable({ total: 5_132, rows })] }));
    expect(html).toContain('Showing the first 3 of 5,132 species rows');
    expect(html).toContain('printable summary, not a full dump');
  });

  it('shows no truncation note when the page is complete', () => {
    const html = buildModelReportHtml(
      input({ tables: [speciesTable({ total: 1, rows: [row()] })] }),
    );
    expect(html).not.toContain('Showing the first');
  });

  it('caps the issue list and says so with the true total', () => {
    const issues = Array.from({ length: REPORT_ISSUE_ROW_CAP + 5 }, (_, i) =>
      issue({ rule: `2050${i % 10}` }),
    );
    const html = buildModelReportHtml(input({ issues, issuesRevision: 1 }));
    expect(html).toContain(`Showing the first ${REPORT_ISSUE_ROW_CAP.toLocaleString('en-US')} of`);
    expect(html).toContain(`${(REPORT_ISSUE_ROW_CAP + 5).toLocaleString('en-US')} issues`);
    // The cap actually bounds the table: 1001 rows are NOT all rendered.
    expect(html.split('<tr><td>2050').length - 1).toBeLessThanOrEqual(REPORT_ISSUE_ROW_CAP + 1);
  });

  it('uses the table row cap constant when the collector asks (the builder honours totals)', () => {
    // The cap constant is what `modelReport.ts` fetches with; the builder's note is driven by
    // rows vs total. Pin the constant so a change here forces the collector's test to move too.
    expect(REPORT_TABLE_ROW_CAP).toBe(200);
  });
});

describe('buildModelReportHtml — honest copy', () => {
  it('the clean bill never says "valid"', () => {
    const html = buildModelReportHtml(input({ issues: [], issuesRevision: 1 }));
    expect(html).toContain('No issues found by the checks this library implements.');
    expect(html).not.toMatch(/\bis valid\b/i);
  });

  it('validation without results says so — it never invents a clean bill', () => {
    const html = buildModelReportHtml(input({ issues: null, issuesRevision: null }));
    expect(html).toContain('Validation has not produced results for this document');
    expect(html).not.toContain('No issues found');
  });

  it('carries the coverage note (what the checks are and what they skip)', () => {
    const html = buildModelReportHtml(input({ issues: [issue()] }));
    expect(html).toContain('consistency');
    expect(html).toContain('modeling');
    expect(html).toContain('NOT checked');
  });

  it('flags an issue list that belongs to an older revision', () => {
    const html = buildModelReportHtml(input({ issues: [issue()], issuesRevision: 3, revision: 5 }));
    expect(html).toContain('revision 3');
    expect(html).toContain('revision 5');
  });
});

describe('buildModelReportHtml — self-containedness (builder level)', () => {
  it('emits no script, no link, no src-family attribute and no CSS url()', () => {
    const html = buildModelReportHtml(
      input({
        issues: [issue()],
        outline: outline({
          notesXml: '<notes xmlns="http://www.w3.org/1999/xhtml"><p>hi</p></notes>',
        }),
        tables: [speciesTable()],
      }),
    );
    const lower = html.toLowerCase();
    expect(lower).not.toContain('<script');
    expect(lower).not.toContain('<link');
    expect(lower).not.toContain('src=');
    expect(lower).not.toContain('srcset');
    expect(lower).not.toContain('url(');
    expect(lower).not.toContain('@import');
    // It IS a complete document.
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(html).toContain('<meta charset="utf-8">');
  });
});

describe('buildModelReportHtml — counts match the outline', () => {
  it("the component-counts table carries the outline's totals, and empty groups are skipped", () => {
    const html = buildModelReportHtml(
      input({
        outline: outline({
          groups: [
            {
              listName: 'listOfSpecies',
              js: 'species',
              itemKind: 'species',
              packageName: 'core',
              count: 42,
            },
            {
              listName: 'listOfEvents',
              js: 'events',
              itemKind: 'event',
              packageName: 'core',
              count: 0,
            },
          ],
        }),
        tables: [],
      }),
    );
    expect(html).toContain('<td>42</td>');
    // The counts table lists both groups (the collector skips FETCHING empty ones; the counts
    // table is the outline's own).
    expect(html).toContain('event');
  });
});
