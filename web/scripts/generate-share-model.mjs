#!/usr/bin/env node
/**
 * The deterministic share-model generator (task C10.1.2; workbench spec section 8 F-SHARE, P2).
 *
 * F-SHARE's e2e needs a document whose SERIALIZATION compresses to just under the 200 KB
 * (204 800 gzip bytes — decision D58) threshold, and one just over it. Real SBML compresses
 * well (repetitive tags), so reaching "just under 200 KB compressed" with a realistic document
 * would take a multi-megabyte file; instead this generator fills the document with HIGH-ENTROPY
 * content — species names drawn from a seeded PRNG over the 62-character alphanumeric alphabet
 * (~5.95 bits/character, effectively incompressible) — which reaches the target band with a
 * document that stays small and comfortably parseable (the advisor's condition).
 *
 * Parameters (calibrated 2026-12-15 against the BUILT app — the numbers below are the
 * browser-CompressionStream gzip of the library's serialisation, measured with the pinned
 * Chromium; Node's zlib agrees byte for byte):
 *  - `seed`     — the mulberry32 PRNG seed; fixed, so the "names" are byte-identical everywhere;
 *  - `nameLen`  — characters per species name; fixed at 180;
 *  - `species`  — the number of species; the size knob. Measured: 1410 → 203 858 gzip bytes
 *    (just UNDER the 204 800 threshold, 99.5% of it); 1420 → 205 298 (just OVER). The e2e pins
 *    both. Each species adds ~144 incompressible characters-worth of gzip.
 *
 * The document is a minimal, valid Level 3 Version 2 SBML model: one compartment, `species`
 * species (ids `s0`…`sN-1`, each carrying one random name), no reactions. It parses cleanly and
 * serialises deterministically; the e2e compares serialisations, never the input formatting.
 *
 * Usage (writes under the gitignored `web/test-results/`, for manual inspection only — the e2e
 * imports `generateShareModel()` directly and feeds it through the file input as a buffer):
 *
 *     node web/scripts/generate-share-model.mjs --species 1410 --out web/test-results/
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** The mulberry32 PRNG (small, fast, deterministic from a 32-bit seed). */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

/** One high-entropy name of `length` characters (drawn from the 62-character alphabet). */
function randomName(rand, length) {
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += ALPHABET[Math.floor(rand() * ALPHABET.length)];
  }
  return out;
}

/**
 * Generates the share-test model.
 * @param {object} [options]
 * @param {number} [options.seed=0x5b011e] — the PRNG seed (fixed: the e2e pins the byte size).
 * @param {number} [options.nameLen=180] — characters per species name.
 * @param {number} [options.species=1410] — the number of species (the size knob).
 * @returns {string} the SBML document text.
 */
export function generateShareModel({ seed = 0x5b011e, nameLen = 180, species = 1410 } = {}) {
  const rand = mulberry32(seed);
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<sbml level="3" version="2" xmlns="http://www.sbml.org/sbml/level3/version2/core">',
    '  <model id="shareModel" name="shareModel">',
    '    <listOfCompartments>',
    '      <compartment id="c1" constant="true"/>',
    '    </listOfCompartments>',
    '    <listOfSpecies>',
  ];
  for (let i = 0; i < species; i += 1) {
    lines.push(
      `      <species id="s${i}" name="${randomName(rand, nameLen)}" compartment="c1" initialAmount="${i}" boundaryCondition="false" hasOnlySubstanceUnits="false" constant="false"/>`,
    );
  }
  lines.push('    </listOfSpecies>');
  lines.push('  </model>');
  lines.push('</sbml>');
  return lines.join('\n') + '\n';
}

// The CLI form: writes the document under the (gitignored) test-results directory.
if (process.argv[1] !== undefined && process.argv[1].endsWith('generate-share-model.mjs')) {
  const args = process.argv.slice(2);
  const getNumber = (name, fallback) => {
    const index = args.indexOf(`--${name}`);
    return index >= 0 && args[index + 1] !== undefined ? Number(args[index + 1]) : fallback;
  };
  const outDir = args.includes('--out') ? (args[args.indexOf('--out') + 1] ?? '.') : '.';
  const species = getNumber('species', 1370);
  const text = generateShareModel({
    species,
    seed: getNumber('seed', 0x5b011e),
    nameLen: getNumber('name-len', 180),
  });
  mkdirSync(outDir, { recursive: true });
  const target = join(outDir, `share-model-${species}.xml`);
  writeFileSync(target, text, 'utf8');
  console.log(`wrote ${target} (${text.length} bytes)`);
}
