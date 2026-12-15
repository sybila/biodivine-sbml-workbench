/**
 * The issue-count parity test (task C2 acceptance; workbench spec section 8 F-VALIDATE: "the
 * cholesterol fixture shows exactly the issue count the library reports natively — compared in a
 * test against a recorded count"; the advisor's condition: recorded AND live-checked, with the
 * severity breakdown pinned).
 *
 * Three readings of the SAME fixture, compared in ONE run:
 *
 *  1. the library DIRECTLY — `SbmlDocument.read(...).validate()`, the raw binding call;
 *  2. the WORKER's conversion — `DocumentSession.validate()`, the exact code path the UI's
 *     worker runs (spec section 4.1: the worker owns the document; the UI never touches wasm);
 *  3. the RECORDED constant — `tests/recordedIssueCounts.ts`, with its provenance.
 *
 * All three must agree on the total, the severity breakdown (150 error / 150 info — pinned so a
 * distribution shift cannot pass parity), the kind breakdown, the notValidated count and the
 * per-rule counts. Every converted issue must also pass the protocol's `issueSchema` — the
 * zod boundary the UI trusts (spec section 10.3: no unchecked casts of worker responses).
 *
 * The UI-side count the user SEES is `issues.length` / `severityCounts(issues)` in the store —
 * asserted here over the worker's conversion, and pinned end-to-end by the e2e suite
 * (`issues.spec.ts` asserts the status bar and the panel against the same recorded constant).
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { describe, it, expect, beforeAll } from 'vitest';
import init, * as sbml from '../src/wasm-pkg/biodivine_sbml_workbench_wasm.js';
import { DocumentSession } from '../src/worker/document';
import { issueSchema, type Issue } from '../src/protocol/messages';
import { severityCounts } from '../src/lib/issues';
import {
  RECORDED_CHOLESTEROL_ISSUES as RECORDED,
  RECORDED_CHOLESTEROL_RULE_COUNTS,
} from './recordedIssueCounts';

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = resolve(here, '..');
const CHOLESTEROL = resolve(
  webRoot,
  'public/examples/cholesterol_metabolism_and_atherosclerosis.xml',
);
const LEVEL1 = resolve(webRoot, 'public/examples/level1_minimal_selfauthored.xml');

let loaded = false;
async function ensureModule(): Promise<void> {
  if (loaded) {
    return;
  }
  const bytes = readFileSync(
    resolve(webRoot, 'src/wasm-pkg/biodivine_sbml_workbench_wasm_bg.wasm'),
  );
  await init({ module_or_path: bytes });
  loaded = true;
}

function breakdown(issues: readonly Issue[]): {
  total: number;
  bySeverity: Record<string, number>;
  byKind: Record<string, number>;
  notValidated: number;
  byRule: Record<string, number>;
} {
  const bySeverity: Record<string, number> = { error: 0, warning: 0, info: 0 };
  const byKind: Record<string, number> = {};
  const byRule: Record<string, number> = {};
  let notValidated = 0;
  for (const issue of issues) {
    bySeverity[issue.severity] = (bySeverity[issue.severity] ?? 0) + 1;
    byKind[issue.kind] = (byKind[issue.kind] ?? 0) + 1;
    byRule[issue.rule] = (byRule[issue.rule] ?? 0) + 1;
    if (issue.notValidated) {
      notValidated += 1;
    }
  }
  return { total: issues.length, bySeverity, byKind, notValidated, byRule };
}

describe('the cholesterol fixture: library-direct == worker conversion == recorded constant', () => {
  beforeAll(async () => {
    await ensureModule();
  });

  it('the library DIRECTLY reports exactly the recorded counts', () => {
    const doc = sbml.SbmlDocument.read(readFileSync(CHOLESTEROL, 'utf8'));
    let live;
    try {
      const issues = doc.validate();
      live = breakdown(
        issues.map((issue) => {
          const element = issue.element();
          const converted = {
            rule: issue.rule(),
            kind: issue.kind(),
            severity: issue.severity(),
            message: issue.message(),
            notValidated: issue.notValidated(),
            ruleSummary: issue.ruleSummary() ?? null,
            rulePackage: issue.rulePackage(),
            element: { revision: 0, nodeId: element.nodeId(), path: element.path(), id: null },
          };
          element.free();
          issue.free();
          return converted;
        }),
      );
    } finally {
      doc.free();
    }
    expect(live.total).toBe(RECORDED.total);
    expect(live.bySeverity).toEqual({ ...RECORDED.bySeverity });
    expect(live.byKind).toEqual({ ...RECORDED.byKind });
    expect(live.notValidated).toBe(RECORDED.notValidated);
    expect(live.byRule).toEqual({ ...RECORDED_CHOLESTEROL_RULE_COUNTS });
  });

  it('the WORKER conversion (the UI\\u2019s count) equals the library and the record, and passes the protocol schema', async () => {
    const session = new DocumentSession();
    await session.open(readFileSync(CHOLESTEROL, 'utf8'));
    const issues = session.validate();

    // The UI-side counting (spec section 8 F-VALIDATE's status bar and panel).
    const counts = severityCounts(issues);
    expect(counts.total).toBe(RECORDED.total);
    expect(counts.error).toBe(RECORDED.bySeverity.error);
    expect(counts.warning).toBe(RECORDED.bySeverity.warning);
    expect(counts.info).toBe(RECORDED.bySeverity.info);

    const live = breakdown(issues);
    expect(live.byKind).toEqual({ ...RECORDED.byKind });
    expect(live.notValidated).toBe(RECORDED.notValidated);
    expect(live.byRule).toEqual({ ...RECORDED_CHOLESTEROL_RULE_COUNTS });

    // Every issue the worker sends crosses the zod boundary the UI trusts.
    for (const issue of issues) {
      const parsed = issueSchema.safeParse(issue);
      expect(parsed.success, JSON.stringify(parsed.error?.issues ?? [])).toBe(true);
    }
  });

  it('the two readings agree with each other (nothing hardcoded from memory)', () => {
    // A second, independent live pass: the direct reading must equal the worker reading.
    const doc = sbml.SbmlDocument.read(readFileSync(CHOLESTEROL, 'utf8'));
    let directTotal = 0;
    try {
      const issues = doc.validate();
      directTotal = issues.length;
      for (const issue of issues) {
        issue.element().free();
        issue.free();
      }
    } finally {
      doc.free();
    }
    expect(directTotal).toBe(RECORDED.total);
  });
});

describe('the unmodelled-level fixture: the lint the panel must explain (task C2)', () => {
  beforeAll(async () => {
    await ensureModule();
  });

  it('reports exactly one info lint, unmodelled-level, on the document root', () => {
    const doc = sbml.SbmlDocument.read(readFileSync(LEVEL1, 'utf8'));
    try {
      const issues = doc.validate();
      expect(issues).toHaveLength(1);
      const issue = issues[0];
      expect(issue?.rule()).toBe('unmodelled-level');
      expect(issue?.severity()).toBe('info');
      expect(issue?.kind()).toBe('lint');
      expect(issue?.notValidated()).toBe(false);
      expect(issue?.element().path()).toBe('sbml');
      issue?.element().free();
      issue?.free();
    } finally {
      doc.free();
    }
  });
});
