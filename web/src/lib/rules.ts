/**
 * The rule table, fetched once per page life (workbench spec, section 5.3 `rules()`; the
 * overview's "What the validator checked" box of section 8 F-OVERVIEW is built from it).
 *
 * The table is static for the lifetime of the wasm module, so the promise is cached at module
 * level: every consumer (the coverage box today, the issue panel of C2 tomorrow) shares one
 * fetch. A failure is *not* cached — a retry on the next render is the honest behaviour.
 */

import { supervisor } from '../state/store';
import type { RuleInfo } from '../protocol/messages';

let pending: Promise<RuleInfo[]> | null = null;

/** The complete rule table (733 entries at the time of writing), as the protocol's `RuleInfo`. */
export function fetchRules(): Promise<RuleInfo[]> {
  if (pending === null) {
    pending = (async () => {
      const result = await supervisor.request({ requestId: '', type: 'read.rules' });
      if (!result.ok) {
        pending = null; // do not cache the failure
        throw new Error(result.error.message);
      }
      return result.result.rules;
    })();
  }
  return pending;
}

/** The rule table grouped by its `rulePackage`, with the counts the coverage box shows. */
export function groupRulesByPackage(
  rules: RuleInfo[],
): Array<{ packageName: string; count: number }> {
  const counts = new Map<string, number>();
  for (const rule of rules) {
    counts.set(rule.rulePackage, (counts.get(rule.rulePackage) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([packageName, count]) => ({ packageName, count }))
    .sort((a, b) => b.count - a.count || a.packageName.localeCompare(b.packageName));
}
