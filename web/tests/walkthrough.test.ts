/**
 * The repair walkthrough's derivation (task C9 part 2, workbench spec section 8 F-SHOWCASE):
 * the steps come from the guidance table crossed with the CURRENT issue list — a step closes
 * when its planted rule id stops appearing — and the completion criterion is the planted rule
 * ids resolved (the advisor's condition: NOT a blanket zero-issues claim). The route helper
 * truncates a formula issue's path at its rule element (the `<ci>` carries no editable form of
 * its own; the rule's formula field does).
 */

// @vitest-environment node

import { describe, it, expect } from 'vitest';
import {
  PLANTED_RULES,
  WALKTHROUGH_EXAMPLE_FILE,
  buildWalkthroughState,
  walkthroughRouteFor,
} from '../src/lib/walkthrough';
import type { Issue } from '../src/protocol/messages';

/** A synthetic issue of `rule` on `path` (the derivation reads only rule/notValidated/element). */
function issue(
  rule: string,
  path: string,
  options: { id?: string | null; notValidated?: boolean } = {},
): Issue {
  return {
    rule,
    kind: options.notValidated === true ? 'lint' : 'spec',
    severity: options.notValidated === true ? 'info' : 'error',
    message: `synthetic ${rule}`,
    notValidated: options.notValidated === true,
    ruleSummary: null,
    rulePackage: options.notValidated === true ? 'lint' : 'core',
    element: {
      revision: 1,
      nodeId: `node-${path}`,
      path,
      id: options.id ?? null,
    },
  };
}

const CI_PATH = 'sbml/model[0]/listOfRules[3]/assignmentRule[0]/math[0]/apply[0]/ci[1]';

describe('the walkthrough derivation', () => {
  it('the fixture is the walkthrough example, and the guidance covers exactly three rules', () => {
    expect(WALKTHROUGH_EXAMPLE_FILE).toBe('fix_broken_model_selfauthored.xml');
    expect(PLANTED_RULES.map((rule) => rule.ruleId)).toEqual(['20517', '20618', '10215']);
    for (const rule of PLANTED_RULES) {
      expect(rule.title.length).toBeGreaterThan(0);
      expect(rule.howTo.length).toBeGreaterThan(0);
    }
  });

  it('no validation results yet: every step open, nothing claimed fixed', () => {
    const state = buildWalkthroughState(null);
    expect(state.total).toBe(3);
    expect(state.fixedCount).toBe(0);
    expect(state.complete).toBe(false);
    expect(state.steps.every((step) => !step.fixed && step.issue === null)).toBe(true);
  });

  it('the fixture\u2019s issue shape: all three open, the lints tracked separately', () => {
    const issues = [
      issue('20517', 'sbml/model[0]/listOfCompartments[0]/compartment[0]', { id: 'cell' }),
      issue('20618', 'sbml/model[0]/listOfSpecies[1]/species[0]', { id: 'A' }),
      issue('not-validated', 'sbml/model[0]/listOfCompartments[0]/compartment[0]', {
        id: 'cell',
        notValidated: true,
      }),
      issue('not-validated', 'sbml/model[0]/listOfSpecies[1]/species[0]', {
        id: 'A',
        notValidated: true,
      }),
      issue('10215', CI_PATH),
    ];
    const state = buildWalkthroughState(issues);
    expect(state.fixedCount).toBe(0);
    expect(state.complete).toBe(false);
    expect(state.lintIssues).toHaveLength(2);
    // The lints are NOT "other issues" — they resolve with their cause.
    expect(state.otherIssues).toHaveLength(0);
    expect(state.steps.map((step) => step.fixed)).toEqual([false, false, false]);
  });

  it('a step closes when its rule id stops appearing (whatever the user did)', () => {
    const issues = [
      issue('20618', 'sbml/model[0]/listOfSpecies[1]/species[0]', { id: 'A' }),
      issue('10215', CI_PATH),
    ];
    const state = buildWalkthroughState(issues);
    expect(state.steps.map((step) => step.fixed)).toEqual([true, false, false]);
    expect(state.fixedCount).toBe(1);
    expect(state.complete).toBe(false);
  });

  it('completion is the planted rules resolved — the criterion, not a zero-issues claim', () => {
    // All three planted rules gone, but an unrelated issue remains: COMPLETE (the criterion is
    // the planted ids), and the other issue is listed honestly, not swallowed.
    const issues = [issue('99999', 'sbml/model[0]/listOfSpecies[1]/species[1]', { id: 'B' })];
    const state = buildWalkthroughState(issues);
    expect(state.complete).toBe(true);
    expect(state.fixedCount).toBe(state.total);
    expect(state.otherIssues).toHaveLength(1);
    // With nothing left at all: complete and no other issues.
    const clean = buildWalkthroughState([]);
    expect(clean.complete).toBe(true);
    expect(clean.otherIssues).toHaveLength(0);
  });
});

describe('walkthroughRouteFor', () => {
  it('a plain issue routes to its element (the id form when it has one)', () => {
    const guidance = PLANTED_RULES[0]!;
    const withId = issue('20517', 'sbml/model[0]/listOfCompartments[0]/compartment[0]', {
      id: 'cell',
    });
    expect(walkthroughRouteFor(withId, guidance)).toEqual({
      view: 'object',
      kind: 'compartment',
      id: 'cell',
    });
    const withoutId = issue('20517', 'sbml/model[0]/listOfCompartments[0]/compartment[0]');
    expect(walkthroughRouteFor(withoutId, guidance)).toEqual({
      view: 'objectByPath',
      kind: 'compartment',
      path: 'sbml/model[0]/listOfCompartments[0]/compartment[0]',
    });
  });

  it('a formula issue routes to its RULE element (the ci has no editable form of its own)', () => {
    const guidance = PLANTED_RULES[2]!;
    const ciIssue = issue('10215', CI_PATH);
    expect(walkthroughRouteFor(ciIssue, guidance)).toEqual({
      view: 'objectByPath',
      kind: 'assignmentRule',
      path: 'sbml/model[0]/listOfRules[3]/assignmentRule[0]',
    });
  });

  it('a ruleAncestor issue with no rule above falls back to the plain route', () => {
    const guidance = { ...PLANTED_RULES[2]!, target: 'ruleAncestor' as const };
    const orphan = issue('10215', 'sbml/model[0]/listOfSpecies[1]/species[0]', { id: 'A' });
    expect(walkthroughRouteFor(orphan, guidance)).toEqual({
      view: 'object',
      kind: 'species',
      id: 'A',
    });
  });
});
