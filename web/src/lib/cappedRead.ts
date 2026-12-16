/**
 * Reads a byte stream into memory with a size cap, for content the workbench does not control (a
 * fetched document, a decompressed share link).
 *
 * The cap is enforced while the bytes arrive, so a response or a decompressed payload larger than
 * the cap is abandoned as soon as it passes it, instead of being read whole and measured after.
 */

/** The largest document the workbench opens: 20 MB, whether it comes from a file, a URL or a
 *  share link. */
export const MAX_OPEN_BYTES = 20 * 1024 * 1024;

/** The error a read over the cap throws; `limit` is the cap in bytes. */
export class SizeLimitExceeded extends Error {
  constructor(readonly limit: number) {
    super(`the content is larger than ${limit} bytes`);
    this.name = 'SizeLimitExceeded';
  }
}

/** Reads `stream` to the end into one buffer; throws {@link SizeLimitExceeded} (and cancels the
 *  stream) as soon as more than `limit` bytes have arrived. */
export async function readCapped(
  stream: ReadableStream<Uint8Array>,
  limit: number,
): Promise<Uint8Array> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      throw new SizeLimitExceeded(limit);
    }
    chunks.push(value);
  }
  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

/** {@link readCapped}, decoded as UTF-8; invalid UTF-8 throws. */
export async function readCappedText(
  stream: ReadableStream<Uint8Array>,
  limit: number,
): Promise<string> {
  return new TextDecoder('utf-8', { fatal: true }).decode(await readCapped(stream, limit));
}
