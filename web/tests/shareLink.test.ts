/**
 * The share-link unit tests (task C10.1.2; workbench spec section 8 F-SHARE, P2).
 *
 * Covers the pure module `lib/shareLink.ts`:
 *  - the base64url encode/decode round trip (hand-written, no environment dependencies) and its
 *    refusal of a corrupted tail;
 *  - the gzip round trip through the REAL `CompressionStream`/`DecompressionStream` (Node ≥ 18
 *    provides both as globals — no polyfill needed here; the note for jsdom-style environments
 *    lives in DECISIONS.md D58);
 *  - cross-implementation interoperability: a gzip stream made by Node's `zlib` decompresses
 *    through the app's `gzipDecompress` (the browser stream and zlib agree on the format), and
 *    vice versa — the e2e builds links with `zlib` in Node and the browser opens them;
 *  - the THRESHOLD on both sides (the advisor's condition): the decision is made against the
 *    GZIP BYTE COUNT (decision D58), strictly under 200 × 1024 — 204 799 accepted, 204 800
 *    (the limit itself) and above refused;
 *  - the fragment readers: the reserved prefix, the corrupt-payload cases (bad characters,
 *    malformed tail, non-gzip stream) each answering an honest typed error.
 */

import { describe, expect, it } from 'vitest';
import { gzipSync } from 'node:zlib';
import { gunzipSync } from 'node:zlib';
import {
  SHARE_FRAGMENT_PREFIX,
  SHARE_LIMIT_BYTES,
  base64UrlDecode,
  base64UrlEncode,
  buildShareLink,
  createShareLink,
  decideShareSize,
  formatShareSize,
  gzipCompress,
  gzipDecompress,
  isShareFragment,
  readShareFragment,
} from '../src/lib/shareLink';

describe('base64url', () => {
  it('round-trips every byte value, every tail length', () => {
    for (const length of [0, 1, 2, 3, 4, 5, 255, 256]) {
      const bytes = Uint8Array.from({ length }, (_, i) => (i * 37 + 11) & 0xff);
      expect(base64UrlDecode(base64UrlEncode(bytes))).toEqual(bytes);
    }
  });

  it('uses the URL-safe alphabet and no padding (the fragment stays URL-safe)', () => {
    // 0xFB 0xFF produce `+` and `/` in standard base64; the url alphabet must not.
    const encoded = base64UrlEncode(Uint8Array.of(0xfb, 0xff, 0xbf));
    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(encoded).not.toContain('=');
  });

  it('refuses a character outside the alphabet', () => {
    expect(() => base64UrlDecode('AB!D')).toThrow(/not a base64url character/);
  });

  it('refuses a malformed tail (non-zero leftover bits)', () => {
    // A single trailing character encodes 6 bits; 4 of them must be zero in the canonical form.
    // 'A' is 000000 (fine, but a 1-char input leaves 6 leftover bits — refused as malformed);
    // 'B' is 000001: leftover bits non-zero — refused.
    expect(() => base64UrlDecode('B')).toThrow(/malformed base64url tail/);
  });
});

describe('the gzip round trip (the real CompressionStream/DecompressionStream)', () => {
  it('round-trips text with non-ASCII content', async () => {
    const text = '<?xml version="1.0"?>\n<sbml>species —葡萄糖 ✓</sbml>\n';
    const compressed = await gzipCompress(text);
    expect(await gzipDecompress(compressed)).toBe(text);
  });

  it('decompresses a gzip stream made by Node zlib (cross-implementation interop)', async () => {
    const text = '<sbml>interop check — the e2e builds links with zlib in Node</sbml>';
    const madeByNode = new Uint8Array(gzipSync(Buffer.from(text, 'utf8')));
    expect(await gzipDecompress(madeByNode)).toBe(text);
  });

  it('produces a stream Node zlib decompresses (the reverse direction)', async () => {
    const text = 'x'.repeat(1000);
    const compressed = await gzipCompress(text);
    expect(gunzipSync(Buffer.from(compressed)).toString('utf8')).toBe(text);
  });

  it('refuses a stream that is not gzip', async () => {
    await expect(gzipDecompress(Uint8Array.from([1, 2, 3, 4, 5]))).rejects.toThrow();
  });
});

describe('the threshold (decision D58: the gzip byte count, strictly under the limit)', () => {
  it('accepts just under the limit', () => {
    expect(decideShareSize(SHARE_LIMIT_BYTES - 1)).toBe('ok');
  });

  it('refuses AT the limit and above, so the size can be shown', () => {
    expect(decideShareSize(SHARE_LIMIT_BYTES)).toBe('oversized');
    expect(decideShareSize(SHARE_LIMIT_BYTES + 1)).toBe('oversized');
  });

  it('measures the GZIP artifact, not the base64url fragment (the two differ by ~4/3)', async () => {
    // A payload whose gzip is comfortably small: the outcome's compressedBytes is the GZIP
    // length, and the fragment (base64url of it) is LONGER — the threshold does not measure it.
    const serialisation = '<sbml>' + 'a'.repeat(50_000) + '</sbml>';
    const outcome = await createShareLink('http://localhost:4173/', serialisation);
    expect(outcome.status).toBe('ok');
    if (outcome.status !== 'ok') {
      throw new Error('unreachable');
    }
    const compressed = await gzipCompress(serialisation);
    expect(outcome.compressedBytes).toBe(compressed.byteLength);
    const payload = outcome.link.split(SHARE_FRAGMENT_PREFIX)[1] ?? '';
    expect(payload.length).toBeGreaterThan(outcome.compressedBytes); // base64 inflates
  });

  it('builds a link under the reserved fragment with the page base intact', async () => {
    const outcome = await createShareLink(
      'http://localhost:4173/workbench/#/overview',
      '<sbml>small</sbml>',
    );
    expect(outcome.status).toBe('ok');
    if (outcome.status !== 'ok') {
      throw new Error('unreachable');
    }
    // The old fragment is dropped, the (configurable) base path survives (spec section 13 Q2).
    expect(outcome.link.startsWith('http://localhost:4173/workbench/#share-')).toBe(true);
  });
});

describe('the fragment readers', () => {
  it('recognises only the reserved prefix with a non-empty payload', () => {
    expect(isShareFragment('#share-abc')).toBe(true);
    expect(isShareFragment('#share-')).toBe(false);
    expect(isShareFragment('')).toBe(false);
    expect(isShareFragment('#/overview')).toBe(false);
    expect(isShareFragment('#shared-x')).toBe(false); // a route-like hash is not a share link
  });

  it('round-trips a serialisation through build + read', async () => {
    const text = '<?xml version="1.0"?><sbml id="rt">round trip ✓</sbml>';
    const compressed = await gzipCompress(text);
    const hash = `${SHARE_FRAGMENT_PREFIX}${base64UrlEncode(compressed)}`;
    const read = await readShareFragment(hash);
    expect(read).toEqual({ ok: true, text });
  });

  it('refuses a payload with characters outside the alphabet', async () => {
    const read = await readShareFragment('#share-not!base64!');
    expect(read.ok).toBe(false);
    if (!read.ok) {
      expect(read.error).toMatch(/could not be decoded/);
    }
  });

  it('refuses valid base64url that is not a gzip stream', async () => {
    const notGzip = base64UrlEncode(Uint8Array.from([104, 101, 108, 108, 111]));
    const read = await readShareFragment(`${SHARE_FRAGMENT_PREFIX}${notGzip}`);
    expect(read.ok).toBe(false);
    if (!read.ok) {
      expect(read.error).toMatch(/not a gzip stream/);
    }
  });

  it('refuses a hash that is not a share fragment at all', async () => {
    const read = await readShareFragment('#/overview');
    expect(read.ok).toBe(false);
  });
});

describe('buildShareLink and formatShareSize', () => {
  it('replaces any existing fragment and keeps origin + path + search', () => {
    expect(buildShareLink('http://x/y?a=1#/old', 'PAYLOAD')).toBe('http://x/y?a=1#share-PAYLOAD');
  });

  it('formats a size in KB with one decimal', () => {
    expect(formatShareSize(2048)).toBe('2.0 KB');
    expect(formatShareSize(1536)).toBe('1.5 KB');
  });
});
