/**
 * The source-layer half of the operator-exhaustiveness gate (task C3, workbench spec section 8
 * F-MATH).
 *
 * The renderer's operator table (`web/src/math/operatorTable.ts`) must cover EXACTLY the library's
 * closed `MathOperator`/`MathConstant` sets and the four SBML `csymbol` URLs. Two independent
 * readings prove it, in `web/tests/operatorCoverage.test.ts`:
 *
 *  1. the RUNTIME layer — the built wasm module's `mathOperatorNames()`/`mathConstantNames()`
 *     (generated from the library's `MathOperator::ALL`);
 *  2. the SOURCE layer — this module's parse of the library's `src/math/operator.rs`, which works
 *     even when `web/src/wasm-pkg` is stale.
 *
 * WHAT THE PARSER PARSES (and how it could silently stop matching — the documented fragility):
 *
 *  - the operator/constant sets are declared by the `math_name_set!` macro as variant lines of
 *    the form `    Variant => "element-name",` inside a `MathOperator { ... }` / `MathConstant { ... }`
 *    block; `parseMathNameSet` extracts the element-name strings of those lines;
 *  - the csymbol URLs are the match arms `MathSymbol::Variant => "http://...",` of
 *    `MathSymbol::definition_url`; `parseMathSymbolUrls` extracts the URL strings.
 *
 * If the library ever changes the macro's shape or the match-arm style, the parser finds ZERO
 * names and THROWS (it never answers an empty list silently); a rename that keeps the shape stays
 * covered because the test compares the parsed names against the checked-in table AND against the
 * wasm list — a silent drift fails at least one of the two. The failure mode itself is
 * demonstrated by `web/scripts/demo-operator-exhaustiveness.mjs` against a synthetic copy of the
 * source with an invented variant (recorded in the repository's TASK-LOG).
 */

import { readFileSync } from 'node:fs';

/** The library checkout's math operator source, relative to this file (`web/scripts/`): up three
 *  levels to the sandbox root, into the sibling checkout (the same tree `wasm/Cargo.toml`'s path
 *  dependency builds against). */
export const OPERATOR_SOURCE_PATH = '../../../biodivine-lib-sbml/src/math/operator.rs';

/** Reads the library's `src/math/operator.rs` (the sibling checkout is a documented build
 *  dependency — `wasm/Cargo.toml`'s path dependency points at the same tree). */
export function readOperatorSource(): string {
  return readFileSync(new URL(OPERATOR_SOURCE_PATH, import.meta.url), 'utf8');
}

/** Extracts the `math_name_set!` block of one enumeration (`MathOperator`, `MathConstant`, ...)
 *  and returns its element-name strings, in declaration order.
 *
 *  Throws when the block is absent or when the variant lines do not match the expected
 *  `Variant => "name",` shape — a macro reshaping must fail loudly, not parse to an empty list. */
export function parseMathNameSet(source: string, enumName: string): string[] {
  const blockStart = source.indexOf(`${enumName} {`);
  if (blockStart < 0) {
    throw new Error(
      `operatorCoverage: the library source has no "${enumName} { ..." block — the math_name_set! macro shape changed; teach the parser (web/scripts/operatorSource.mjs)`,
    );
  }
  // The variant list ends at the block's closing brace, indented four spaces inside the macro.
  const blockEnd = source.indexOf('\n    }', blockStart);
  if (blockEnd < 0) {
    throw new Error(
      `operatorCoverage: the "${enumName}" block has no closing brace — the math_name_set! macro shape changed`,
    );
  }
  const block = source.slice(blockStart, blockEnd);
  const names: string[] = [];
  const pattern = /^\s*[A-Za-z_]\w*\s*=>\s*"([^"]+)",\s*$/gm;
  for (const match of block.matchAll(pattern)) {
    const name = match[1];
    if (name !== undefined) {
      names.push(name);
    }
  }
  if (names.length === 0) {
    throw new Error(
      `operatorCoverage: the "${enumName}" block yielded no variant names — the variant-line shape changed; teach the parser (web/scripts/operatorSource.mjs)`,
    );
  }
  return names;
}

/** Extracts the four SBML `csymbol` definitionURLs from `MathSymbol::definition_url`'s match
 *  arms (`MathSymbol::Variant => "http://...",`). Throws on zero arms, like {@link
 *  parseMathNameSet}. */
export function parseMathSymbolUrls(source: string): string[] {
  const urls: string[] = [];
  const pattern = /MathSymbol::[A-Za-z_]\w*\s*=>\s*"(http:\/\/[^"]+)"/g;
  for (const match of source.matchAll(pattern)) {
    const url = match[1];
    if (url !== undefined) {
      urls.push(url);
    }
  }
  if (urls.length === 0) {
    throw new Error(
      'operatorCoverage: no MathSymbol definition_url match arms found — the source shape changed; teach the parser (web/scripts/operatorSource.mjs)',
    );
  }
  return urls;
}

/** The comparison both layers run: the set difference in both directions, as a human-readable
 *  failure message (empty string when the sets agree). */
export function describeNameSetMismatch(
  what: string,
  library: readonly string[],
  table: readonly string[],
): string {
  const librarySet = new Set(library);
  const tableSet = new Set(table);
  const missing = library.filter((name) => !tableSet.has(name));
  const extra = table.filter((name) => !librarySet.has(name));
  if (missing.length === 0 && extra.length === 0) {
    return '';
  }
  const parts: string[] = [];
  if (missing.length > 0) {
    parts.push(
      `the library has ${missing.length > 1 ? '' : 'it'}: ${missing.join(', ')} — no render entry covers ${missing.length > 1 ? 'them' : 'it'}`,
    );
  }
  if (extra.length > 0) {
    parts.push(
      `the table covers ${extra.length > 1 ? '' : 'it'}: ${extra.join(', ')} — the library no longer has ${extra.length > 1 ? 'them' : 'it'}`,
    );
  }
  return `${what}: ${parts.join('; ')}`;
}
