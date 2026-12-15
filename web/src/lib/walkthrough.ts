/**
 * The repair walkthrough (task C9 part 2, workbench spec section 8 F-SHOWCASE: "Repair
 * walkthrough: an example in the gallery ('Fix a broken model') opens a model with a few
 * deliberate issues and a side panel that guides the user through repairing it with the editor.
 * This demonstrates the read, repair and validate loop.").
 *
 * The guidance is DATA-DRIVEN, keyed by rule id (the advisor's condition): each planted rule id
 * maps to what it means and how to repair it with the C4/C5 editors. The panel derives its steps
 * from the issues the validator reports RIGHT NOW — not from a hardcoded list of this fixture's
 * issues — so a step closes when its rule id stops appearing, whatever the user did.
 *
 * **The completion criterion is explicit** (the advisor's condition): the walkthrough is complete
 * when the PLANTED rule ids are resolved — not a blanket zero-issues claim. On this fixture the
 * two coincide (the base carries no issues beyond the planted ones and their `not-validated`
 * lints — verified: repairing all three leaves the report empty), and the panel says exactly
 * that; for any other document the panel states which issues are in scope and lists the rest
 * honestly as "other issues".
 *
 * The rule ids are the library's own (`RuleDescriptor.id` in the rule table; the issues carry
 * them). The three planted rules:
 *
 *  - `20517` — a required attribute missing on an element (the compartment's `constant`);
 *  - `20618` — an attribute value that does not conform to its data type (`initialAmount="oops"`);
 *  - `10215` — a `<ci>` in a formula naming an identifier the model does not declare.
 */

import type { HashRoute } from './hashRoute';
import { elementKindOfPath, routeOfIssue } from './issues';
import type { Issue } from '../protocol/messages';

/** The gallery example the walkthrough belongs to (the file name the open path records). */
export const WALKTHROUGH_EXAMPLE_FILE = 'fix_broken_model_selfauthored.xml';

/** What one planted rule means and how to repair it with the editors. `target` says where the
 *  step's "Go to element" button navigates: the issue's own element, or the nearest rule element
 *  above it (a formula issue is reported on the `<ci>`, but the REPAIR happens on the rule's
 *  formula field). */
export interface RepairGuidance {
  ruleId: string;
  title: string;
  howTo: string;
  target: 'issue' | 'ruleAncestor';
}

/** The planted rules, in walkthrough order. Adding a rule here (and planting it in the fixture)
 *  adds a step — the derivation below is the only machinery. */
export const PLANTED_RULES: readonly RepairGuidance[] = [
  {
    ruleId: '20517',
    title: 'A compartment is missing its required `constant` attribute',
    howTo:
      'Open the compartment (the button below), then in the inspector\u2019s Attributes form tick `constant` — the checkbox commits on click — and the automatic re-validation re-runs.',
    target: 'issue',
  },
  {
    ruleId: '20618',
    title: 'A numeric attribute holds text (`initialAmount="oops"` is not a number)',
    howTo:
      'Open the species: the malformed value is shown raw with a red marker and the parse error. Replace it with a valid number (for example 2.5) — the field commits on blur or Enter — and validation re-runs.',
    target: 'issue',
  },
  {
    ruleId: '10215',
    title: 'A formula references an identifier the model does not declare (`ghost`)',
    howTo:
      'Open the rule, expand its formula field and use the infix editor: replace `ghost` with a declared species (the autocomplete lists the identifiers in scope — `A` is the natural choice), then Apply. The edit is one transaction.',
    target: 'ruleAncestor',
  },
];

/** The rule-id patterns a formula issue's path is truncated at (the `<ci>` carries no id and no
 *  editable form of its own; the rule above it does). */
const RULE_ANCESTOR_PATTERN = /^(algebraicRule|assignmentRule|rateRule)(\[\d+\])?$/;

/** One walkthrough step: the guidance plus the CURRENT state derived from the issue list. */
export interface WalkthroughStep extends RepairGuidance {
  /** `true` when no issue of this rule is present any more (the step is repaired). */
  fixed: boolean;
  /** The first unresolved issue of this rule (null when fixed) — the "Go to element" target. */
  issue: Issue | null;
}

/** The panel's derived state. */
export interface WalkthroughState {
  steps: WalkthroughStep[];
  fixedCount: number;
  total: number;
  /** The completion criterion: every planted rule id resolved. */
  complete: boolean;
  /** Unresolved issues that are neither planted nor a `not-validated` lint — the honest
   *  "other issues" list (empty on this fixture while the planted ones are open). */
  otherIssues: Issue[];
  /** The `not-validated` lints currently present (each resolves with the error that causes it). */
  lintIssues: Issue[];
}

/** Derives the steps and the counts from the issues of the current revision.
 *
 *  `null` issues means the validator has NOT produced results for this revision yet: every step
 *  stays open (nothing is claimed repaired without evidence) and `complete` is false — the panel
 *  shows its "waiting" state. An EMPTY list is a clean report: every step is resolved. */
export function buildWalkthroughState(issues: Issue[] | null): WalkthroughState {
  if (issues === null) {
    return {
      steps: PLANTED_RULES.map((guidance) => ({ ...guidance, fixed: false, issue: null })),
      fixedCount: 0,
      total: PLANTED_RULES.length,
      complete: false,
      otherIssues: [],
      lintIssues: [],
    };
  }
  const list = issues;
  const steps: WalkthroughStep[] = PLANTED_RULES.map((guidance) => {
    const issue = list.find((candidate) => candidate.rule === guidance.ruleId) ?? null;
    return { ...guidance, fixed: issue === null, issue };
  });
  const fixedCount = steps.filter((step) => step.fixed).length;
  const planted = new Set(PLANTED_RULES.map((guidance) => guidance.ruleId));
  const otherIssues = list.filter((issue) => !planted.has(issue.rule) && !issue.notValidated);
  const lintIssues = list.filter((issue) => issue.notValidated);
  return {
    steps,
    fixedCount,
    total: steps.length,
    complete: fixedCount === steps.length,
    otherIssues,
    lintIssues,
  };
}

/** The route a step's "Go to element" button navigates to. For `ruleAncestor` guidance the
 *  issue's path is truncated at the nearest rule element (the `<ci>` itself has no editable form
 *  of its own); anything else uses the shared issue route (the id form when the element has one).
 *  A malformed or unexpected path falls back to the shared route honestly. */
export function walkthroughRouteFor(issue: Issue, guidance: RepairGuidance): HashRoute {
  if (guidance.target !== 'ruleAncestor') {
    return routeOfIssue(issue);
  }
  const segments = issue.element.path.split('/');
  for (let i = segments.length - 1; i >= 1; i -= 1) {
    const segment = segments[i];
    if (segment === undefined) {
      continue;
    }
    const local = segment.replace(/\[\d+\]$/, '');
    if (RULE_ANCESTOR_PATTERN.test(local)) {
      return {
        view: 'objectByPath',
        kind: elementKindOfPath(segments.slice(0, i + 1).join('/')) ?? local,
        path: segments.slice(0, i + 1).join('/'),
      };
    }
  }
  return routeOfIssue(issue);
}
