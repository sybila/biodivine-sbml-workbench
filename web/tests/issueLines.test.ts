/**
 * The raw-XML gutter markers (task C2 acceptance; workbench spec section 8 F-VALIDATE: "a gutter
 * marker in the raw XML view"; the advisor's condition: "a test asserts markers land on the lines
 * of the serialised text for a fixture with known issues").
 *
 * Two halves:
 *
 *  1. hand-written serialisations pin the scanner's edge cases — nested elements, self-closing
 *     tags, comments, CDATA, quoted attribute values containing `>`, prefixed tags (the binding's
 *     paths use LOCAL names), several issues on one element, and issues outside the subtree;
 *  2. REAL serialisations from the built wasm module (the same pattern as
 *     `outlineCounts.test.ts`): the cholesterol fixture's reaction[0] subtree carries four issues
 *     on two `speciesReference` elements, and the marks must land exactly on the lines those
 *     start tags open — compared against an INDEPENDENT line scan, not against hardcoded numbers.
 *
 * The limitation this pins honestly (spec section 6.4, API-FINDINGS finding 15): markers refer to
 * the LIBRARY'S RE-SERIALISATION, not to positions in the user's original file — the library
 * reports no source line/column.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { describe, it, expect, beforeAll } from 'vitest';
import init, * as sbml from '../src/wasm-pkg/biodivine_sbml_workbench_wasm.js';
import { markIssueLines } from '../src/lib/issueLines';
import type { Issue } from '../src/protocol/messages';

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = resolve(here, '..');
const FIXTURE = resolve(webRoot, 'public/examples/cholesterol_metabolism_and_atherosclerosis.xml');

function issueAt(path: string, overrides: Partial<Issue> = {}): Issue {
  return {
    rule: '20623',
    kind: 'spec',
    severity: 'error',
    message: 'message',
    notValidated: false,
    ruleSummary: null,
    rulePackage: 'core',
    element: { revision: 1, nodeId: '1', path, id: null },
    ...overrides,
  };
}

describe('markIssueLines on hand-written serialisations', () => {
  it('marks the line of the element whose start tag opens it', () => {
    const xml = [
      '<reaction id="r1">', // line 1
      '  <listOfReactants>', // line 2
      '    <speciesReference species="s1"/>', // line 3  <- issue here
      '    <speciesReference species="s2"/>', // line 4
      '  </listOfReactants>', // line 5
      '</reaction>', // line 6
    ].join('\n');
    const marks = markIssueLines(xml, 'sbml/model[0]/listOfReactions[0]/reaction[0]', [
      issueAt(
        'sbml/model[0]/listOfReactions[0]/reaction[0]/listOfReactants[0]/speciesReference[0]',
      ),
    ]);
    expect(marks).toEqual([{ line: 3, severity: 'error', rule: '20623' }]);
  });

  it('marks the subtree root itself when the issue is on it', () => {
    const xml = '<species id="s1" name="x"/>\n';
    const marks = markIssueLines(xml, 'sbml/model[0]/listOfSpecies[5]/species[0]', [
      issueAt('sbml/model[0]/listOfSpecies[5]/species[0]'),
    ]);
    expect(marks.map((mark) => mark.line)).toEqual([1]);
  });

  it('stacks several issues on one element, one mark each', () => {
    const xml = '<species id="s1">\n</species>\n';
    const path = 'sbml/model[0]/listOfSpecies[5]/species[0]';
    const marks = markIssueLines(xml, path, [
      issueAt(path),
      issueAt(path, { rule: 'not-validated', severity: 'info', kind: 'lint', notValidated: true }),
    ]);
    expect(marks).toHaveLength(2);
    expect(marks.every((mark) => mark.line === 1)).toBe(true);
  });

  it('counts sibling elements for the path index, self-closing ones included', () => {
    const xml = [
      '<listOfReactants>', // line 1
      '  <speciesReference species="s0"/>', // line 2  (index 0)
      '  <annotation><!-- not an element --></annotation>', // line 3 (annotation, index 1)
      '  <speciesReference species="s1"/>', // line 4  (index 2)
      '</listOfReactants>',
    ].join('\n');
    const marks = markIssueLines(
      xml,
      'sbml/model[0]/listOfReactions[0]/reaction[0]/listOfReactants[0]',
      [
        issueAt(
          'sbml/model[0]/listOfReactions[0]/reaction[0]/listOfReactants[0]/speciesReference[2]',
        ),
      ],
    );
    expect(marks.map((mark) => mark.line)).toEqual([4]);
  });

  it('skips comments, CDATA and processing instructions without shifting lines', () => {
    const xml = [
      '<!-- a comment with <fake> tags -->', // line 1
      '<?pi target?>', // line 2
      '<species id="s1">', // line 3
      '  <notes>', // line 4
      '    <body><![CDATA[ <not-a-tag> ]]></body>', // line 5
      '  </notes>', // line 6
      '</species>', // line 7
    ].join('\n');
    const marks = markIssueLines(xml, 'sbml/model[0]/listOfSpecies[5]/species[0]', [
      issueAt('sbml/model[0]/listOfSpecies[5]/species[0]/notes[0]/body[0]'),
    ]);
    expect(marks.map((mark) => mark.line)).toEqual([5]);
  });

  it('handles a quoted attribute value containing ">"', () => {
    const xml = [
      '<reaction id="r>1" name="a > b">', // line 1
      '  <listOfProducts>', // line 2
      '    <speciesReference species="s1"/>', // line 3  <- issue here
      '  </listOfProducts>', // line 4
      '</reaction>', // line 5
    ].join('\n');
    const marks = markIssueLines(xml, 'sbml/model[0]/listOfReactions[0]/reaction[0]', [
      issueAt('sbml/model[0]/listOfReactions[0]/reaction[0]/listOfProducts[0]/speciesReference[0]'),
    ]);
    expect(marks.map((mark) => mark.line)).toEqual([3]);
  });

  it('strips namespace prefixes (the binding paths use LOCAL names)', () => {
    const xml = [
      '<sbml:root xmlns:sbml:x="urn:x">', // line 1  <- the subtree root, path = rootPath
      '  <sbml:x:model>', // line 2  -> sbml/model[0]
      '    <sbml:x:listOfSpecies>', // line 3  -> sbml/model[0]/listOfSpecies[0]
      '      <sbml:x:species id="s1"/>', // line 4  <- issue here (local names throughout)
      '    </sbml:x:listOfSpecies>', // line 5
      '  </sbml:x:model>', // line 6
      '</sbml:root>', // line 7
    ].join('\n');
    const marks = markIssueLines(xml, 'sbml', [
      issueAt('sbml/model[0]/listOfSpecies[0]/species[0]'),
    ]);
    expect(marks.map((mark) => mark.line)).toEqual([4]);
  });

  it('ignores issues outside the subtree and answers [] for an empty issue list', () => {
    const xml = '<species id="s1">\n</species>\n';
    const path = 'sbml/model[0]/listOfSpecies[5]/species[0]';
    expect(markIssueLines(xml, path, [])).toEqual([]);
    expect(
      markIssueLines(xml, path, [
        issueAt('sbml/model[0]/listOfSpecies[5]/species[1]'), // a sibling, not inside
        issueAt('sbml'), // the root, outside
      ]),
    ).toEqual([]);
  });

  it('returns marks sorted by line', () => {
    const xml = [
      '<listOfReactants>', // line 1
      '  <speciesReference species="s0"/>', // line 2
      '  <speciesReference species="s1"/>', // line 3
      '</listOfReactants>', // line 4
    ].join('\n');
    const base = 'sbml/model[0]/listOfReactions[0]/reaction[0]/listOfReactants[0]';
    const marks = markIssueLines(xml, base, [
      issueAt(`${base}/speciesReference[1]`),
      issueAt(`${base}/speciesReference[0]`),
    ]);
    expect(marks.map((mark) => mark.line)).toEqual([2, 3]);
  });
});

describe('markIssueLines on the REAL serialisation of a fixture with known issues', () => {
  let loaded = false;
  beforeAll(async () => {
    if (loaded) {
      return;
    }
    const bytes = readFileSync(
      resolve(webRoot, 'src/wasm-pkg/biodivine_sbml_workbench_wasm_bg.wasm'),
    );
    await init({ module_or_path: bytes });
    loaded = true;
  });

  it('lands every mark on the line of a speciesReference start tag in reaction[0]', () => {
    const doc = sbml.SbmlDocument.read(readFileSync(FIXTURE, 'utf8'));
    try {
      const model = doc.root().childElements()[0];
      const listOfReactions = model
        .childElements()
        .find((child) => child.localName() === 'listOfReactions');
      expect(listOfReactions).toBeDefined();
      const reaction0 = (listOfReactions as sbml.XmlElement).childElements()[0];
      const reactionPath = reaction0.path();
      const xml = reaction0.toXmlString();

      // The issues under this reaction, in the protocol's shape (the worker's conversion).
      const issues = doc
        .validate()
        .filter((issue) => {
          const path = issue.element().path();
          return path === reactionPath || path.startsWith(`${reactionPath}/`);
        })
        .map((issue) =>
          issueAt(issue.element().path(), {
            rule: issue.rule(),
            severity: issue.severity(),
          }),
        );
      expect(issues.length).toBeGreaterThan(0);

      const marks = markIssueLines(xml, reactionPath, issues);
      expect(marks).toHaveLength(issues.length);

      // INDEPENDENT check: the marked lines are exactly the lines whose trimmed text opens a
      // <speciesReference start tag — no hardcoded line numbers.
      const lines = xml.split('\n');
      const referenceLines = new Set<number>();
      lines.forEach((line, index) => {
        if (line.trim().startsWith('<speciesReference')) {
          referenceLines.add(index + 1);
        }
      });
      expect(referenceLines.size).toBeGreaterThan(0);
      const markedLines = new Set(marks.map((mark) => mark.line));
      expect([...markedLines].sort()).toEqual([...referenceLines].sort());
      for (const mark of marks) {
        expect(lines[mark.line - 1]?.trim()).toMatch(/^<speciesReference[ >]/);
      }
    } finally {
      doc.free();
    }
  });

  it('marks line 1 when the issue is on the subtree root itself (a species)', () => {
    const doc = sbml.SbmlDocument.read(readFileSync(FIXTURE, 'utf8'));
    try {
      const model = doc.root().childElements()[0];
      const listOfSpecies = model
        .childElements()
        .find((child) => child.localName() === 'listOfSpecies');
      const species0 = (listOfSpecies as sbml.XmlElement).childElements()[0];
      const speciesPath = species0.path();
      const xml = species0.toXmlString();
      const issues = doc
        .validate()
        .filter((issue) => {
          const path = issue.element().path();
          return path === speciesPath || path.startsWith(`${speciesPath}/`);
        })
        .map((issue) => issueAt(issue.element().path(), { rule: issue.rule() }));
      expect(issues.length).toBeGreaterThan(0);
      const marks = markIssueLines(xml, speciesPath, issues);
      expect(marks).toHaveLength(issues.length);
      // Every issue is ON the species element itself — all marks land on its start tag (line 1).
      expect(marks.every((mark) => mark.line === 1)).toBe(true);
    } finally {
      doc.free();
    }
  });
});
