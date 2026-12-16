/**
 * The share links of workbench spec section 8 F-SHARE (P2, task C10.1.2): "Copy share link" for
 * documents under 200 KB compressed — the document is gzip-compressed and base64url-encoded
 * into the URL **fragment**, which is never sent to a server.
 *
 * The scheme (decisions D58 and D59 in `docs/DECISIONS.md`):
 *
 *  - **The threshold** is the **gzip byte count** of the document's serialisation (UTF-8),
 *    strictly under `SHARE_LIMIT_BYTES` = 200 × 1024 = 204 800 bytes. The base64url fragment is
 *    about 4/3 larger than the gzip stream and is NOT what "200 KB compressed" measures — the
 *    compressed artifact is the gzip stream, and that is the number the UI shows and the gate
 *    checks (both sides of the threshold are unit-tested: just-under accepted, just-over refused
 *    with the size shown).
 *  - **The fragment** is `#share-<payload>`: the payload is the base64url encoding (RFC 4648 §5,
 *    no padding) of the gzip stream. It cannot collide with the `#/...` route family — the router
 *    (`lib/hashRoute.ts`) never parses it as a route (an unrecognised hash is the welcome route),
 *    and `navigate()` never writes it. The characters used are all URL fragment-safe.
 *  - **Compression** is the browser's own `CompressionStream('gzip')` / `DecompressionStream`
 *    (no bundled library, no dependency — decision D58); both exist in every browser the spec
 *    targets and in Node ≥ 18 for the unit tests.
 *  - **Opening a share link is an INITIAL-LOAD bootstrap, not a navigation** (the GM2
 *    reopen-race lesson): the store's `bootstrapShareLink()` reads the fragment once on mount,
 *    decodes it and opens the reconstructed document through the ordinary open path; the open
 *    path then REPLACES the fragment with `#/overview` (a `replaceState`, not a `navigate()` —
 *    no history entry), so the payload does not linger in the URL, the back button or the hash
 *    router. A corrupt payload is refused with an honest error and the fragment is cleared too;
 *    the app stays on the welcome screen and stays usable.
 *
 * Privacy (spec section 10.3): a fragment is never sent to a server — the browser strips it from
 * the request line — so a share link makes no network request beyond the page load itself. This
 * module performs no I/O of any kind; the only side effect in the app is the clipboard write the
 * dialog does with the returned link.
 */

import { MAX_OPEN_BYTES, readCappedText, SizeLimitExceeded } from './cappedRead';

/** The share limit: the gzip byte count of the serialisation, strictly under this number
 *  (decision D58 — the threshold is measured against the COMPRESSED ARTIFACT, the gzip stream,
 *  not against the larger base64url fragment). */
export const SHARE_LIMIT_BYTES = 200 * 1024;

/** The fragment prefix of a share link: `#share-<base64url payload>` (decision D59). It cannot
 *  collide with the `#/...` route family and `navigate()` never writes it. */
export const SHARE_FRAGMENT_PREFIX = '#share-';

/** The file name a share-link open records (the recent-files list and the title bar show it;
 *  the save-back target stays unset, so a save suggests `model.xml` — decision D27's rule). */
export const SHARE_FILE_NAME = 'shared-model.xml';

/** The outcome of building a share link for one document. */
export type ShareOutcome =
  /** Under the limit: the link and the compressed size to show. */
  | { status: 'ok'; link: string; compressedBytes: number }
  /** Over the limit: refused, with the compressed size the UI must show. */
  | { status: 'oversized'; compressedBytes: number }
  /** Could not be built (a serialisation or compression failure): the honest message. */
  | { status: 'error'; message: string };

/** The outcome of reading a share fragment. */
export type ShareRead = { ok: true; text: string } | { ok: false; error: string };

/** `true` when the hash carries a share payload (the fragment starts with the reserved prefix
 *  and has a non-empty payload after it). */
export function isShareFragment(hash: string): boolean {
  return hash.startsWith(SHARE_FRAGMENT_PREFIX) && hash.length > SHARE_FRAGMENT_PREFIX.length;
}

/** The pure threshold decision, unit-tested on both sides: strictly under the limit is `ok`,
 *  AT the limit and above is `oversized` ("under 200 KB" excludes 200 KB itself). */
export function decideShareSize(compressedBytes: number): 'ok' | 'oversized' {
  return compressedBytes < SHARE_LIMIT_BYTES ? 'ok' : 'oversized';
}

/** The size the dialog shows, in KB with one decimal (the byte count is in the tooltip and in
 *  the oversized refusal's body text). */
export function formatShareSize(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

/* ---- base64url (RFC 4648 §5, no padding) — hand-written so the module has no environment
 * dependencies beyond the compression streams (the unit tests run it in plain Node). ---- */

const B64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** Encodes bytes as unpadded base64url. */
export function base64UrlEncode(bytes: Uint8Array): string {
  let out = '';
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    out += B64_ALPHABET[(n >> 18) & 63];
    out += B64_ALPHABET[(n >> 12) & 63];
    out += B64_ALPHABET[(n >> 6) & 63];
    out += B64_ALPHABET[n & 63];
  }
  const rest = bytes.length - i;
  if (rest === 1) {
    const n = bytes[i] << 16;
    out += B64_ALPHABET[(n >> 18) & 63];
    out += B64_ALPHABET[(n >> 12) & 63];
  } else if (rest === 2) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8);
    out += B64_ALPHABET[(n >> 18) & 63];
    out += B64_ALPHABET[(n >> 12) & 63];
    out += B64_ALPHABET[(n >> 6) & 63];
  }
  return out; // unpadded: the decoder infers the length from what remains
}

/** Decodes unpadded base64url. Throws on a character outside the alphabet or a malformed tail
 *  (the caller turns that into the honest "could not be decoded" error). */
export function base64UrlDecode(text: string): Uint8Array {
  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const char of text) {
    const value = B64_ALPHABET.indexOf(char);
    if (value < 0) {
      throw new Error(`"${char}" is not a base64url character`);
    }
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 0xff);
    }
  }
  // A valid unpadded encoding leaves at most 4 leftover bits, and they must be ZERO (the
  // canonical form): anything else is a corrupted payload, refused rather than silently fixed.
  if (bits >= 6 || (bits > 0 && (buffer & ((1 << bits) - 1)) !== 0)) {
    throw new Error('the payload has a malformed base64url tail');
  }
  return Uint8Array.from(bytes);
}

/* ---- the compression streams (decision D58: the browser's own, no bundled library) ---- */

function compressionUnavailable(): never {
  throw new Error(
    'this browser has no CompressionStream/DecompressionStream — share links need them ' +
      '(every browser the spec targets has them; decision D58)',
  );
}

/** The serialisation's gzip stream (the compressed artifact the threshold measures). */
export async function gzipCompress(text: string): Promise<Uint8Array> {
  if (typeof CompressionStream === 'undefined') {
    compressionUnavailable();
  }
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** The gzip stream back to its UTF-8 text. Throws when the stream is not valid gzip, its content
 *  is not valid UTF-8 (a corrupt payload is refused, never guessed at), or it expands past the
 *  workbench's open cap: a link of a few hundred kilobytes can carry a payload that inflates a
 *  thousandfold, and the decoder stops at the cap rather than allocate it. */
export async function gzipDecompress(bytes: Uint8Array): Promise<string> {
  if (typeof DecompressionStream === 'undefined') {
    compressionUnavailable();
  }
  const stream = new Blob([bytes as BlobPart])
    .stream()
    .pipeThrough(new DecompressionStream('gzip'));
  return readCappedText(stream, MAX_OPEN_BYTES);
}

/* ---- the fragment builders and readers ---- */

/** The full share link for a payload: the page's own URL without its fragment (the base path
 *  survives — the deployment base is configurable, spec section 13 Q2) plus the reserved
 *  fragment. No server ever sees the fragment (spec section 10.3). */
export function buildShareLink(pageUrl: string, payload: string): string {
  return `${pageUrl.replace(/#.*$/, '')}${SHARE_FRAGMENT_PREFIX}${payload}`;
}

/** Builds the share link for one serialisation: compresses, applies the threshold and assembles
 *  the fragment. The oversized case is a RESULT (with the size to show), not an exception — the
 *  dialog renders the refusal; the exception path is reserved for genuine failures. */
export async function createShareLink(
  pageUrl: string,
  serialisation: string,
): Promise<ShareOutcome> {
  let compressed: Uint8Array;
  try {
    compressed = await gzipCompress(serialisation);
  } catch (error) {
    return {
      status: 'error',
      message: error instanceof Error ? error.message : String(error),
    };
  }
  const compressedBytes = compressed.byteLength;
  if (decideShareSize(compressedBytes) === 'oversized') {
    return { status: 'oversized', compressedBytes };
  }
  return {
    status: 'ok',
    link: buildShareLink(pageUrl, base64UrlEncode(compressed)),
    compressedBytes,
  };
}

/** Reads a share fragment (the whole `location.hash`, prefix included) back into the document
 *  text. Every failure mode is an honest, typed error the bootstrap shows: a bad character, a
 *  malformed tail, a stream that is not gzip, content that is not UTF-8. A payload that decodes
 *  to something that is NOT well-formed SBML is not handled here — the open path's own parse
 *  error reports it, with the parser's wording. */
export async function readShareFragment(hash: string): Promise<ShareRead> {
  if (!isShareFragment(hash)) {
    return { ok: false, error: 'the URL fragment is not a share link' };
  }
  const payload = hash.slice(SHARE_FRAGMENT_PREFIX.length);
  let compressed: Uint8Array;
  try {
    compressed = base64UrlDecode(payload);
  } catch (error) {
    return {
      ok: false,
      error: `the share payload could not be decoded: ${
        error instanceof Error ? error.message : String(error)
      }`,
    };
  }
  let text: string;
  try {
    text = await gzipDecompress(compressed);
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof SizeLimitExceeded
          ? 'the share payload expands past the 20 MB open cap'
          : 'the share payload could not be decompressed — it is not a gzip stream',
    };
  }
  return { ok: true, text };
}
