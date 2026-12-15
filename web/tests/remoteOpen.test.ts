/**
 * The remote-open paths' unit tests (task C9 part 2, workbench spec section 8 F-OPEN P1): URL
 * validation, the BioModels identifier validation and URL construction, the name suggestion, and
 * the error messages — above all the CORS-blocked one, which must be CLEAR (the spec's wording:
 * "show a clear message when CORS blocks it") and must not promise a workaround the app does not
 * have (no proxy).
 *
 * The fetch itself is stubbed (`vi.stubGlobal`): these tests pin the messages and the URL shapes;
 * the real-browser behaviour (a CORS-allowed server opens, a blocked one shows the message) is
 * `e2e/remoteOpen.spec.ts`, and the BioModels API's CORS support is verified against the live
 * service (decision D50 records the curl evidence and the manual browser run).
 */

import { describe, it, expect, afterEach, vi } from 'vitest';
import {
  blockedMessage,
  bioModelsDownloadUrl,
  fetchBioModels,
  fetchRemoteText,
  nameFromUrl,
  validateBioModelsId,
  validateHttpUrl,
} from '../src/lib/remoteOpen';

afterEach(() => {
  vi.unstubAllGlobals();
});

/** A fake fetch answering with the given body/status. */
function stubFetch(body: string, init: { status?: number; error?: Error } = {}): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      if (init.error !== undefined) {
        throw init.error;
      }
      return new Response(body, { status: init.status ?? 200 });
    }),
  );
}

describe('validateHttpUrl', () => {
  it('accepts http and https URLs', () => {
    expect(validateHttpUrl('https://example.org/model.xml').href).toBe(
      'https://example.org/model.xml',
    );
    expect(validateHttpUrl(' http://127.0.0.1:4599/m.xml ').protocol).toBe('http:');
  });

  it('refuses anything that is not a URL, and any other scheme', () => {
    expect(() => validateHttpUrl('')).toThrow(/enter a URL/);
    expect(() => validateHttpUrl('not a url')).toThrow(/not a valid URL/);
    expect(() => validateHttpUrl('ftp://example.org/model.xml')).toThrow(/only http and https/);
    expect(() => validateHttpUrl('file:///etc/passwd')).toThrow(/only http and https/);
  });
});

describe('the BioModels identifier validation and URL', () => {
  it('accepts the real identifier forms and refuses everything else', () => {
    expect(validateBioModelsId('BIOMD0000000010')).toBe('BIOMD0000000010');
    expect(validateBioModelsId(' MODEL1002160000 ')).toBe('MODEL1002160000');
    expect(() => validateBioModelsId('')).toThrow(/enter a BioModels identifier/);
    // The identifier is embedded in a URL: injection attempts never reach it.
    expect(() => validateBioModelsId('../../etc/passwd')).toThrow(/not a valid BioModels/);
    expect(() => validateBioModelsId('BIOMD x')).toThrow(/not a valid BioModels/);
    expect(() => validateBioModelsId('a'.repeat(200))).toThrow(/not a valid BioModels/);
  });

  it('builds the documented download endpoint', () => {
    expect(bioModelsDownloadUrl('BIOMD0000000010')).toBe(
      'https://www.biomodels.org/model/download/BIOMD0000000010?filename=BIOMD0000000010_url.xml',
    );
  });
});

describe('nameFromUrl', () => {
  it('suggests the last path segment, safely', () => {
    expect(nameFromUrl(new URL('https://example.org/models/cholesterol.xml'))).toBe(
      'cholesterol.xml',
    );
    expect(nameFromUrl(new URL('https://example.org/model.xml?v=2'))).toBe('model.xml');
    // No usable segment → the store's fallback name.
    expect(nameFromUrl(new URL('https://example.org'))).toBe('model.xml');
    expect(nameFromUrl(new URL('https://example.org/weird name%20x.xml'))).toBe('weird_name_x.xml');
  });
});

describe('fetchRemoteText', () => {
  it('returns the text and the suggested name on success', async () => {
    stubFetch('<sbml/>');
    const result = await fetchRemoteText('https://example.org/m.xml');
    expect(result.text).toBe('<sbml/>');
    expect(result.suggestedName).toBe('m.xml');
  });

  it('reports an HTTP error status with the status', async () => {
    stubFetch('nope', { status: 503 });
    await expect(fetchRemoteText('https://example.org/m.xml')).rejects.toThrow(
      /HTTP 503 for https:\/\/example\.org\/m\.xml/,
    );
    stubFetch('nope', { status: 404 });
    await expect(fetchRemoteText('https://example.org/m.xml')).rejects.toThrow(
      /HTTP 404 .*no document at that address/,
    );
  });

  it('reports a CORS/network block with the clear, honest message', async () => {
    // A CORS block surfaces in the browser as an opaque TypeError; the message must say what
    // happened, why it happened, and that the app will not proxy around it.
    stubFetch('', { error: new TypeError('Failed to fetch') });
    const error = await fetchRemoteText('https://example.org/m.xml').catch((e: Error) => e);
    expect(error).toBeInstanceOf(Error);
    const message = (error as Error).message;
    expect(message).toContain('blocked or failed');
    expect(message).toContain('CORS');
    expect(message).toContain('Access-Control-Allow-Origin');
    expect(message).toContain('no proxy');
    expect(message).toContain('https://example.org/m.xml');
  });

  it('reports a timeout distinctly', async () => {
    const timeoutError = new DOMException('signal timed out', 'TimeoutError');
    stubFetch('', { error: timeoutError });
    await expect(fetchRemoteText('https://example.org/m.xml')).rejects.toThrow(/timed out/);
  });

  it('refuses a document over the 20 MB open cap', async () => {
    stubFetch('x'.repeat(20 * 1024 * 1024 + 1));
    await expect(fetchRemoteText('https://example.org/big.xml')).rejects.toThrow(/20 MB/);
  });
});

describe('fetchBioModels', () => {
  it('opens a model that exists', async () => {
    stubFetch('<sbml/>');
    const result = await fetchBioModels('BIOMD0000000010');
    expect(result.text).toBe('<sbml/>');
    expect(result.suggestedName).toBe('BIOMD0000000010_url.xml');
  });

  it('names the identifier in the 404 message', async () => {
    stubFetch('not found', { status: 404 });
    await expect(fetchBioModels('NOPE0000000000')).rejects.toThrow(
      /BioModels has no model with the identifier "NOPE0000000000"/,
    );
  });

  it('keeps the CORS message for a blocked request (no proxy, honest reason)', async () => {
    stubFetch('', { error: new TypeError('Failed to fetch') });
    await expect(fetchBioModels('BIOMD0000000010')).rejects.toThrow(/CORS/);
  });
});

describe('blockedMessage', () => {
  it('is the single source of the CORS wording', () => {
    const message = blockedMessage('https://x/y', new TypeError('Failed to fetch'));
    expect(message).toBe(blockedMessage('https://x/y', new Error('anything else')));
  });
});
