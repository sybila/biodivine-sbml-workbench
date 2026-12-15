/**
 * The validation-panel helpers (task C1 acceptance… task C2 acceptance; workbench spec section 8
 * F-VALIDATE). Everything under test is a PURE function over the protocol's `Issue` shape, so no
 * worker, no wasm and no DOM is involved.
 *
 * The load-bearing assertions:
 *
 *  - filtering works on all three axes (severity, rule, package) and combinations of them;
 *  - the display order is deterministic (severity groups in error/warning/info order, then the
 *    key alphabetically) — the F8 navigation and the export both walk this order;
 *  - the CSV export is RFC 4180-correct under ADVERSARIAL content: messages with commas, double
 *    quotes, embedded newlines and non-ASCII text survive a round trip (the advisor's condition
 *    for C2);
 *  - the JSON export carries the envelope and exactly the visible issues;
 *  - a filter change provably changes the exported content (the advisor's condition);
 *  - the element routing of an issue (routeOfIssue / componentGroupForRoute / rowPathOfPath)
 *    resolves the reactions table for a nested `speciesReference` and the species table for a
 *    species — the paths are the REAL ones the library reports (API-FINDINGS C0-1 shape).
 */

import { describe, it, expect } from 'vitest';
import {
  NO_FILTERS,
  componentGroupForRoute,
  elementKindOfPath,
  filterIssues,
  groupIssues,
  groupListNameOfPath,
  issuesToJson,
  issuesToCsv,
  kindLabel,
  rowPathOfPath,
  routeOfIssue,
  severityCounts,
  unmodelledExplanation,
  visibleIssuesInDisplayOrder,
  type IssueFilters,
} from '../src/lib/issues';
import type { Issue } from '../src/protocol/messages';

/* -------------------------------------------------------------------------------------------- */
/* Fixtures                                                                                     */
/* -------------------------------------------------------------------------------------------- */

function issue(overrides: Partial<Issue> = {}): Issue {
  return {
    rule: '20623',
    kind: 'spec',
    severity: 'error',
    message: 'Sanity check failed: missing required attribute [hasOnlySubstanceUnits].',
    notValidated: false,
    ruleSummary: 'A Species object must have the required attributes.',
    rulePackage: 'core',
    element: {
      revision: 1,
      nodeId: '4806',
      path: 'sbml/model[0]/listOfSpecies[5]/species[0]',
      id: 'species_1',
    },
    ...overrides,
  };
}

const GROUPS = [
  { listName: 'listOfCompartments', js: 'compartments', itemKind: 'compartment' },
  { listName: 'listOfSpecies', js: 'species', itemKind: 'species' },
  { listName: 'listOfReactions', js: 'reactions', itemKind: 'reaction' },
];

/* -------------------------------------------------------------------------------------------- */
/* Filtering and grouping                                                                       */
/* -------------------------------------------------------------------------------------------- */

describe('filterIssues (spec section 8 F-VALIDATE: "filter by any of them")', () => {
  const issues = [
    issue(),
    issue({ severity: 'warning', rule: '21110', rulePackage: 'core' }),
    issue({ severity: 'info', rule: 'not-validated', rulePackage: 'lint', notValidated: true }),
    issue({ severity: 'info', rule: 'unmodelled-package', rulePackage: 'lint' }),
  ];

  it('keeps everything with no filters', () => {
    expect(filterIssues(issues, NO_FILTERS)).toHaveLength(4);
  });

  it('filters by severity', () => {
    const filters: IssueFilters = {
      severities: { error: true, warning: false, info: false },
      rule: null,
      pkg: null,
    };
    expect(filterIssues(issues, filters)).toHaveLength(1);
    expect(filterIssues(issues, filters)[0]?.rule).toBe('20623');
  });

  it('filters by rule', () => {
    const filters: IssueFilters = {
      severities: { error: true, warning: true, info: true },
      rule: 'not-validated',
      pkg: null,
    };
    expect(filterIssues(issues, filters)).toHaveLength(1);
    expect(filterIssues(issues, filters)[0]?.notValidated).toBe(true);
  });

  it('filters by package', () => {
    const filters: IssueFilters = {
      severities: { error: true, warning: true, info: true },
      rule: null,
      pkg: 'lint',
    };
    const filtered = filterIssues(issues, filters);
    // Both library lints report the package "lint" (the rule table states no package for a lint,
    // and the binding layer buckets it there) — the filter keeps both and nothing else.
    expect(filtered).toHaveLength(2);
    expect(filtered.map((issue) => issue.rule)).toEqual(['not-validated', 'unmodelled-package']);
  });

  it('combines all three axes', () => {
    const filters: IssueFilters = {
      severities: { error: false, warning: false, info: true },
      rule: 'not-validated',
      pkg: 'lint',
    };
    expect(filterIssues(issues, filters)).toHaveLength(1);
    const none: IssueFilters = {
      severities: { error: false, warning: false, info: true },
      rule: 'not-validated',
      pkg: 'core',
    };
    expect(filterIssues(issues, none)).toHaveLength(0);
  });
});

describe('groupIssues (spec section 8 F-VALIDATE: "group by severity, by rule or by package")', () => {
  const issues = [
    issue({ severity: 'info', rule: 'not-validated', rulePackage: 'lint' }),
    issue({ severity: 'error', rule: '21116', rulePackage: 'core' }),
    issue({ severity: 'error', rule: '20623', rulePackage: 'core' }),
  ];

  it('orders severity groups error, warning, info', () => {
    const groups = groupIssues(issues, 'severity');
    expect(groups.map((group) => group.key)).toEqual(['error', 'info']);
    expect(groups[0]?.issues).toHaveLength(2);
  });

  it('groups by rule with the rule-table summary as the group detail', () => {
    const groups = groupIssues(issues, 'rule');
    expect(groups.map((group) => group.key)).toEqual(['20623', '21116', 'not-validated']);
    expect(groups[0]?.detail).toBe('A Species object must have the required attributes.');
  });

  it('groups by package', () => {
    const groups = groupIssues(issues, 'package');
    expect(groups.map((group) => group.key)).toEqual(['core', 'lint']);
    expect(groups[0]?.label).toBe('core package');
  });
});

describe('severityCounts', () => {
  it('counts each severity and the total', () => {
    const counts = severityCounts([
      issue(),
      issue({ severity: 'warning' }),
      issue({ severity: 'info' }),
      issue({ severity: 'info' }),
    ]);
    expect(counts).toEqual({ error: 1, warning: 1, info: 2, total: 4 });
  });
});

/* -------------------------------------------------------------------------------------------- */
/* Display order — what F8 walks and what the export writes                                     */
/* -------------------------------------------------------------------------------------------- */

describe('visibleIssuesInDisplayOrder (the exported content)', () => {
  const issues = [
    issue({ severity: 'info', rule: 'not-validated', rulePackage: 'lint' }),
    issue({ severity: 'error', rule: '21116', rulePackage: 'core' }),
    issue({ severity: 'error', rule: '20623', rulePackage: 'core' }),
  ];

  it('returns the issues group by group, in the grouping order', () => {
    const ordered = visibleIssuesInDisplayOrder(issues, NO_FILTERS, 'severity');
    // Groups in severity order (error, info); WITHIN a group the worker's order is preserved
    // (21116 came before 20623 in the fixture) — the order is stable, not re-sorted.
    expect(ordered.map((entry) => entry.rule)).toEqual(['21116', '20623', 'not-validated']);
  });

  it('a filter change provably changes the exported content (advisor condition)', () => {
    const all = visibleIssuesInDisplayOrder(issues, NO_FILTERS, 'severity');
    const errorsOnly = visibleIssuesInDisplayOrder(
      issues,
      { severities: { error: true, warning: false, info: false }, rule: null, pkg: null },
      'severity',
    );
    expect(all).toHaveLength(3);
    expect(errorsOnly).toHaveLength(2);
    expect(issuesToCsv(all)).not.toBe(issuesToCsv(errorsOnly));
    expect(JSON.parse(issuesToJson(errorsOnly, { fileName: null, revision: 1 })).issueCount).toBe(
      2,
    );
  });
});

/* -------------------------------------------------------------------------------------------- */
/* The element routing of an issue (spec section 8 F-VALIDATE: "the element as a link")          */
/* -------------------------------------------------------------------------------------------- */

describe('path helpers over the REAL path shapes the library reports (API-FINDINGS C0-1)', () => {
  const speciesPath = 'sbml/model[0]/listOfSpecies[5]/species[0]';
  const referencePath =
    'sbml/model[0]/listOfReactions[8]/reaction[51]/listOfReactants[0]/speciesReference[3]';

  it('elementKindOfPath reads the local name of the last segment', () => {
    expect(elementKindOfPath(speciesPath)).toBe('species');
    expect(elementKindOfPath(referencePath)).toBe('speciesReference');
    expect(elementKindOfPath('sbml')).toBe('sbml');
  });

  it('groupListNameOfPath takes the FIRST listOf* after the model', () => {
    expect(groupListNameOfPath(speciesPath)).toBe('listOfSpecies');
    // A speciesReference nested inside a reaction belongs to the REACTIONS group — the table
    // that contains a row for it.
    expect(groupListNameOfPath(referencePath)).toBe('listOfReactions');
    expect(groupListNameOfPath('sbml')).toBeNull();
    expect(groupListNameOfPath('sbml/model[0]')).toBeNull();
  });

  it('rowPathOfPath truncates to the row that owns the element', () => {
    expect(rowPathOfPath(speciesPath)).toBe(speciesPath);
    expect(rowPathOfPath(referencePath)).toBe('sbml/model[0]/listOfReactions[8]/reaction[51]');
    expect(rowPathOfPath('sbml')).toBeNull();
  });

  it('routeOfIssue uses the id form when there is an id, the @path form when there is not', () => {
    expect(routeOfIssue(issue())).toEqual({
      view: 'object',
      kind: 'species',
      id: 'species_1',
    });
    const reference = issue({
      rule: '21116',
      element: { revision: 1, nodeId: '9', path: referencePath, id: null },
    });
    expect(routeOfIssue(reference)).toEqual({
      view: 'objectByPath',
      kind: 'speciesReference',
      path: referencePath,
    });
  });

  it('componentGroupForRoute resolves the table AND the focus row for both forms', () => {
    const byId = componentGroupForRoute(
      { view: 'object', kind: 'species', id: 'species_1' },
      GROUPS,
    );
    expect(byId).toEqual({
      listName: 'listOfSpecies',
      js: 'species',
      focus: { rowId: 'species_1' },
    });
    const byPath = componentGroupForRoute(
      { view: 'objectByPath', kind: 'speciesReference', path: referencePath },
      GROUPS,
    );
    expect(byPath).toEqual({
      listName: 'listOfReactions',
      js: 'reactions',
      focus: { rowPath: 'sbml/model[0]/listOfReactions[8]/reaction[51]' },
    });
    // An element outside every group (the document root) resolves to nothing — the overview
    // shows instead, honestly.
    expect(
      componentGroupForRoute({ view: 'objectByPath', kind: 'sbml', path: 'sbml' }, GROUPS),
    ).toBeNull();
  });
});

/* -------------------------------------------------------------------------------------------- */
/* The unmodelled explanations and the kind marking                                             */
/* -------------------------------------------------------------------------------------------- */

describe('unmodelledExplanation (spec section 8 F-VALIDATE: "explain unmodelled packages and levels")', () => {
  it('explains the two unmodelled lints and nothing else', () => {
    expect(unmodelledExplanation('unmodelled-level')).toContain('does not model');
    expect(unmodelledExplanation('unmodelled-package')).toContain('was not checked');
    expect(unmodelledExplanation('20623')).toBeNull();
    expect(unmodelledExplanation('not-validated')).toBeNull();
  });

  it('marks the two kinds visibly apart', () => {
    expect(kindLabel('spec')).toBe('specification rule');
    expect(kindLabel('lint')).toBe('library lint');
  });
});

/* -------------------------------------------------------------------------------------------- */
/* The exports (spec section 8 F-VALIDATE: "Export the issue list as CSV and as JSON")           */
/* -------------------------------------------------------------------------------------------- */

describe('issuesToCsv under adversarial content (advisor condition)', () => {
  /** A minimal RFC 4180 parser for the round trip (fields, quoted fields, doubled quotes). */
  function parseCsv(text: string): string[][] {
    const rows: string[][] = [];
    let row: string[] = [];
    let field = '';
    let quoted = false;
    let i = 0;
    const pushField = (): void => {
      row.push(field);
      field = '';
    };
    while (i < text.length) {
      const char = text[i];
      if (quoted) {
        if (char === '"') {
          if (text[i + 1] === '"') {
            field += '"';
            i += 2;
            continue;
          }
          quoted = false;
          i += 1;
          continue;
        }
        field += char;
        i += 1;
        continue;
      }
      if (char === '"') {
        quoted = true;
        i += 1;
        continue;
      }
      if (char === ',') {
        pushField();
        i += 1;
        continue;
      }
      if (char === '\r' && text[i + 1] === '\n') {
        pushField();
        rows.push(row);
        row = [];
        i += 2;
        continue;
      }
      field += char;
      i += 1;
    }
    if (field.length > 0 || row.length > 0) {
      pushField();
      rows.push(row);
    }
    return rows;
  }

  it('quotes and doubles correctly: commas, quotes, newlines, non-ASCII all round trip', () => {
    const nasty = issue({
      message: 'has "quotes", a comma\nand a newline — ünïcødé, 漢字, and an emoji 😀',
      ruleSummary: 'summary with, commas "and" quotes\r\nand a CRLF',
    });
    const csv = issuesToCsv([nasty]);
    const rows = parseCsv(csv);
    expect(rows).toHaveLength(2); // header + one data row — the newlines did NOT split rows
    expect(rows[0]).toEqual([
      'severity',
      'kind',
      'rule',
      'rulePackage',
      'notValidated',
      'message',
      'ruleSummary',
      'elementKind',
      'elementPath',
      'elementId',
    ]);
    expect(rows[1]?.[5]).toBe(nasty.message);
    expect(rows[1]?.[6]).toBe('summary with, commas "and" quotes\r\nand a CRLF');
    expect(rows[1]?.[7]).toBe('species');
    expect(rows[1]?.[8]).toBe('sbml/model[0]/listOfSpecies[5]/species[0]');
    expect(rows[1]?.[9]).toBe('species_1');
  });

  it('writes one row per issue in the given order, with a header', () => {
    const csv = issuesToCsv([issue({ rule: 'b' }), issue({ rule: 'a' })]);
    const rows = parseCsv(csv);
    expect(rows).toHaveLength(3);
    expect(rows[1]?.[2]).toBe('b');
    expect(rows[2]?.[2]).toBe('a');
    expect(csv.endsWith('\r\n')).toBe(true);
  });

  it('an empty ruleSummary exports as an empty field, not "null"', () => {
    const csv = issuesToCsv([issue({ ruleSummary: null })]);
    const rows = parseCsv(csv);
    expect(rows[1]?.[6]).toBe('');
  });
});

describe('issuesToJson (spec section 8 F-VALIDATE)', () => {
  it('carries the envelope and exactly the visible issues', () => {
    const issues = [issue(), issue({ rule: '21116' })];
    const parsed: unknown = JSON.parse(
      issuesToJson(issues, { fileName: 'model.xml', revision: 7 }),
    );
    const envelope = parsed as {
      format: string;
      fileName: string | null;
      revision: number;
      issueCount: number;
      issues: Issue[];
      exportedAt: string;
    };
    expect(envelope.format).toBe('sbml-workbench-issues');
    expect(envelope.fileName).toBe('model.xml');
    expect(envelope.revision).toBe(7);
    expect(envelope.issueCount).toBe(2);
    expect(envelope.issues).toEqual(issues);
    expect(Number.isNaN(Date.parse(envelope.exportedAt))).toBe(false);
  });
});
