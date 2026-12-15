#!/usr/bin/env node
/**
 * The honest-copy audit (workbench spec, section 10.3: "Never say a model 'is valid'"; task C1A
 * acceptance: the rule is grep-checkable).
 *
 * Scans the UI copy (everything under `web/src` plus `web/index.html`) for the phrase "is valid"
 * with word boundaries. An occurrence is allowed only when it is plainly *negated or quoted as a
 * prohibition* — the preceding 80 characters contain "never say", "not ", "no ", or "claims".
 * Everything else fails the gate with the file, line and the quoted context.
 *
 * The audit checks copy, not logic: a comment that *describes* the rule (the way this file and
 * the overview's doc comment do) is allowed by the negation rule; a sentence that tells the user
 * a model "is valid" is not.
 */

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const SCAN_DIRS = [join(ROOT, 'web/src')];
const SCAN_FILES = [join(ROOT, 'web/index.html')];
const EXTENSIONS = new Set(['.ts', '.tsx', '.css', '.html']);

const PHRASE = /\bis valid\b/gi;
const NEGATION = /(never say|not |no |claims|without)/i;

function collect(dir, out) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stats = statSync(full);
    if (stats.isDirectory()) {
      if (entry === 'node_modules' || entry === 'wasm-pkg' || entry.startsWith('.')) {
        continue;
      }
      collect(full, out);
    } else if (EXTENSIONS.has(extname(full))) {
      out.push(full);
    }
  }
  return out;
}

const files = [...SCAN_FILES, ...SCAN_DIRS.flatMap((dir) => collect(dir, []))];
const violations = [];

for (const file of files) {
  const text = readFileSync(file, 'utf8');
  const lines = text.split('\n');
  lines.forEach((line, index) => {
    for (const match of line.matchAll(PHRASE)) {
      const before = line.slice(Math.max(0, match.index - 80), match.index);
      if (!NEGATION.test(before)) {
        violations.push(`${file.replace(ROOT, '')}:${index + 1}: ${line.trim()}`);
      }
    }
  });
}

if (violations.length > 0) {
  console.error('honest-copy audit FAILED (spec section 10.3: never say a model "is valid"):');
  for (const violation of violations) {
    console.error(`  ${violation}`);
  }
  process.exit(1);
}
console.log(
  `honest-copy audit: no "is valid" claim in ${files.length} UI-copy files (negated and quoted-as-prohibited uses allowed).`,
);