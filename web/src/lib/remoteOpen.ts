import { MAX_OPEN_BYTES, readCappedText, SizeLimitExceeded } from './cappedRead';
/**
 * The remote open paths (task C9 part 2, workbench spec section 8 F-OPEN): "Open from URL is P1:
 * fetch with CORS, and show a clear message when CORS blocks it" and "Open from BioModels by
 * identifier is P1 … Do not add a proxy".
 *
 * These are the ONLY network requests the app makes beyond its own static assets (section 10.3 —
 * the privacy audit `e2e/privacy.spec.ts` holds that line: a normal session's request log is
 * same-origin only, and these two explicit actions are the sanctioned exceptions). The CSP's
 * `connect-src` was widened deliberately for them (decision D49 in `docs/DECISIONS.md`); the
 * BioModels CORS support was verified against the live API before the feature was built
 * (decision D50 — the curl evidence is recorded there).
 *
 * No proxy, ever: the browser's own CORS rules decide what may be read. A blocked response is
 * reported as such, in plain words, with the reason the workbench cannot work around it.
 */

/** The BioModels host the download and search APIs are served from (verified 2026-12-16 against
 *  the live API: the download endpoint answers `Access-Control-Allow-Origin: *` — decision D50
 *  records the evidence). The `www.ebi.ac.uk/biomodels/...` spellings 301-redirect here. */
export const BIOMODELS_BASE = 'https://www.biomodels.org';

/** A fetch that hangs is reported, not waited on forever. */
const FETCH_TIMEOUT_MS = 60_000;

/** The result of a successful remote fetch: the text and the file name the open path suggests. */
export interface RemoteFetchResult {
  text: string;
  suggestedName: string;
}

/** Validates a user-typed URL: it must parse and be http(s). Any other scheme is refused with a
 *  message that names the rule (the app makes no other network requests, section 10.3). */
export function validateHttpUrl(raw: string): URL {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    throw new Error('enter a URL first (http:// or https://).');
  }
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new Error(`"${trimmed}" is not a valid URL.`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(
      `only http and https URLs can be opened (got "${url.protocol.replace(':', '')}") — the app makes no other network requests (spec section 10.3).`,
    );
  }
  return url;
}

/** Validates a BioModels identifier. The real identifiers are alphanumeric with dots, dashes and
 *  underscores (`BIOMD0000000010`, `MODEL1002160000`); anything else is refused before it ever
 *  reaches the URL (it is embedded in one). */
export function validateBioModelsId(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    throw new Error('enter a BioModels identifier first (for example BIOMD0000000010).');
  }
  if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/.test(trimmed)) {
    throw new Error(
      `"${trimmed}" is not a valid BioModels identifier — the expected form is alphanumeric with dots, dashes and underscores (for example BIOMD0000000010).`,
    );
  }
  return trimmed;
}

/** The download URL of a BioModels model: the documented download endpoint of the REST API. */
export function bioModelsDownloadUrl(id: string): string {
  const encoded = encodeURIComponent(id);
  return `${BIOMODELS_BASE}/model/download/${encoded}?filename=${encoded}_url.xml`;
}

/** The file name a URL suggests: its last path segment, decoded and trimmed to something
 *  file-name-safe; `model.xml` when the URL has no usable segment (the store's fallback name). */
export function nameFromUrl(url: URL): string {
  const segment = url.pathname
    .split('/')
    .filter((part) => part.length > 0)
    .pop();
  if (segment === undefined) {
    return 'model.xml';
  }
  let decoded: string;
  try {
    decoded = decodeURIComponent(segment);
  } catch {
    decoded = segment;
  }
  const safe = decoded.replace(/[^\w.-]+/g, '_').slice(0, 120);
  return safe.length > 0 ? safe : 'model.xml';
}

/** The clear message for a fetch that the browser refused or that never arrived: a CORS block
 *  surfaces as a `TypeError` with no details (the browser keeps the reason from the page for
 *  security), so the message says both possibilities honestly — and why the workbench cannot fix
 *  either one (no proxy, spec section 8 F-OPEN). */
export function blockedMessage(url: string, error: unknown): string {
  if (error instanceof Error && error.name === 'TimeoutError') {
    return `The request to ${url} timed out after ${FETCH_TIMEOUT_MS / 1000} s.`;
  }
  return (
    `The request to ${url} was blocked or failed before a response arrived. ` +
    `If the address is correct, the server most likely does not allow cross-origin reads ` +
    `(CORS): a browser accepts a response only when the server sends an ` +
    `Access-Control-Allow-Origin header covering this app. The workbench has no proxy and will ` +
    `not add one (spec section 8, F-OPEN) — save the file and open it from disk instead.`
  );
}

/** Fetches a remote document as text. Throws an `Error` whose message is user-ready (the dialog
 *  shows it verbatim): invalid URL, HTTP error status, CORS/network block, timeout, or the 20 MB
 *  cap. On success the text and the suggested file name come back. */
export async function fetchRemoteText(
  url: string,
  options: { timeoutMs?: number } = {},
): Promise<RemoteFetchResult> {
  const parsed = validateHttpUrl(url);
  const timeoutMs = options.timeoutMs ?? FETCH_TIMEOUT_MS;
  let response: Response;
  try {
    response = await fetch(parsed.toString(), {
      // The default `credentials: 'same-origin'` sends NO credentials cross-origin — the
      // request carries nothing of the user's (section 10.3).
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    throw new Error(blockedMessage(parsed.toString(), error));
  }
  if (!response.ok) {
    const missing = response.status === 404 ? ' — there is no document at that address' : '';
    throw new Error(
      `The server answered HTTP ${response.status} for ${parsed.toString()}${missing}.`,
    );
  }
  // The cap is enforced while the body arrives: a larger response is abandoned at 20 MB rather
  // than read whole first.
  const tooLarge = `The document at ${parsed.toString()} is larger than the workbench's 20 MB open cap.`;
  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > MAX_OPEN_BYTES) {
    throw new Error(tooLarge);
  }
  let text: string;
  try {
    text = response.body === null ? '' : await readCappedText(response.body, MAX_OPEN_BYTES);
  } catch (error) {
    if (error instanceof SizeLimitExceeded) {
      throw new Error(tooLarge);
    }
    throw new Error(
      `The document at ${parsed.toString()} could not be read as UTF-8 text: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
  return { text, suggestedName: nameFromUrl(parsed) };
}

/** Fetches a BioModels model by identifier. The 404 case gets the identifier-specific message
 *  (the download endpoint answers 404 for an identifier the catalogue does not have). The
 *  suggested name is the one the API's `content-disposition` uses (`<id>_url.xml`) — the URL's
 *  last path segment is the bare identifier. */
export async function fetchBioModels(id: string): Promise<RemoteFetchResult> {
  const validated = validateBioModelsId(id);
  const url = bioModelsDownloadUrl(validated);
  try {
    const result = await fetchRemoteText(url);
    return { text: result.text, suggestedName: `${validated}_url.xml` };
  } catch (error) {
    if (error instanceof Error && error.message.includes('HTTP 404')) {
      throw new Error(
        `BioModels has no model with the identifier "${validated}" (the download endpoint answered HTTP 404).`,
      );
    }
    throw error;
  }
}
