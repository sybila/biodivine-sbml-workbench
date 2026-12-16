/**
 * The limits the workbench puts on content it does not control: annotation URIs become links
 * only when they are web addresses, downloads and share links stop at the 20 MB open cap while
 * they are read, and the exported HTML report carries a policy that runs and loads nothing.
 */

import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { renderStatement, webLink } from '../src/lib/annotations';
import { MAX_OPEN_BYTES, readCapped, SizeLimitExceeded } from '../src/lib/cappedRead';
import { base64UrlEncode, gzipDecompress } from '../src/lib/shareLink';

/** A stream that serves `chunk` `count` times. */
function repeated(chunk: Uint8Array, count: number): ReadableStream<Uint8Array> {
  let served = 0;
  return new ReadableStream({
    pull(controller) {
      if (served === count) {
        controller.close();
        return;
      }
      served += 1;
      controller.enqueue(chunk);
    },
  });
}

describe('annotation links', () => {
  it('link web addresses and show every other URI as text', () => {
    expect(webLink('https://example.org/a')).toBe('https://example.org/a');
    expect(webLink('http://example.org/a')).toBe('http://example.org/a');
    expect(webLink('javascript:alert(1)')).toBeNull();
    expect(webLink('data:text/html,<b>x</b>')).toBeNull();
    expect(webLink('urn:miriam:obo.chebi:CHEBI%3A17234')).toBeNull();
    expect(webLink('not a uri')).toBeNull();
  });

  it('never turn a document-written script URI into a link', () => {
    const statement = renderStatement({
      qualifier: 'is',
      namespaceUri: 'http://biomodels.net/biology-qualifiers/',
      resource: 'javascript:alert(document.domain)',
      about: null,
    });
    expect(statement.href).toBeNull();
    expect(statement.resource).toBe('javascript:alert(document.domain)');
  });
});

describe('capped reads', () => {
  it('read a stream under the cap whole', async () => {
    const bytes = await readCapped(repeated(new Uint8Array([1, 2, 3]), 4), 12);
    expect([...bytes]).toEqual([1, 2, 3, 1, 2, 3, 1, 2, 3, 1, 2, 3]);
  });

  it('stop a stream as soon as it passes the cap', async () => {
    const chunk = new Uint8Array(1024);
    // An endless stream: the read must stop on its own.
    const endless = repeated(chunk, Number.POSITIVE_INFINITY);
    await expect(readCapped(endless, 10 * 1024)).rejects.toBeInstanceOf(SizeLimitExceeded);
  });

  it('refuse a share link whose payload inflates past the open cap', async () => {
    // A few dozen kilobytes of gzip that expand to more than 20 MB of zeros.
    const bomb = gzipSync(Buffer.alloc(MAX_OPEN_BYTES + 1024), { level: 9 });
    expect(base64UrlEncode(new Uint8Array(bomb)).length).toBeLessThan(200 * 1024);
    await expect(gzipDecompress(new Uint8Array(bomb))).rejects.toBeInstanceOf(SizeLimitExceeded);
  });
});
