/**
 * The share-link e2e suite (task C10.1.2; workbench spec section 8 F-SHARE, P2).
 *
 * The documents come from the deterministic generator `web/scripts/generate-share-model.mjs`
 * (high-entropy seeded names; the parameters are calibrated in its header and recorded in the
 * TASK-LOG GC10.1.2 block — nothing is downloaded at test time, and the generated documents are
 * fed through the file input as buffers, so no fixture file is committed for them).
 *
 *  - **the near-threshold round trip** — a document whose serialisation compresses to just under
 *    the 204 800-byte limit (1410 species → 203 858 gzip bytes, measured through the app's own
 *    CompressionStream path and cross-checked with Node's zlib): the dialog accepts, shows the
 *    size and the "anyone with this link can read the model" warning, the clipboard carries the
 *    link (the suite grants the clipboard permissions — the recorded method), and a SECOND page
 *    opened at the link reconstructs the document BYTE FOR BYTE (the serialisations compared
 *    through the `window.sbmlWorkbench` oracle). The payload is gone from the URL afterwards
 *    (`#/overview`, decision D59), ordinary hash navigation works on the share-opened page, and
 *    the share-open page made no cross-origin request (the privacy rule of section 10.3: the
 *    fragment never reaches a server);
 *  - **the oversized refusal** — 1420 species (205 298 gzip bytes, just over): the dialog refuses
 *    WITH THE COMPRESSED SIZE SHOWN (the exact byte count, matching Node's zlib measurement) and
 *    creates no link;
 *  - **the corrupt payloads** — a bad base64url character, a valid base64url that is not gzip,
 *    and a valid gzip that is not SBML: each is refused with an honest error, the fragment is
 *    cleared (decision D59), and the app stays usable;
 *  - **the refresh consistency** (decision D59) — after a share-link open, a refresh shows the
 *    welcome screen (the payload was cleared; an unedited document has no autosave record — the
 *    same behaviour as opening any file without editing it).
 *
 * Every test asserts ZERO console errors (the strict pattern of `inspectSweep.spec.ts`).
 * The heavy tests (a 450 KB document through open + serialise + compress) carry the 120 s
 * timeout the cholesterol-driven specs established.
 */

import { test, expect, type Page } from '@playwright/test';
import { gzipSync } from 'node:zlib';
import { generateShareModel } from '../scripts/generate-share-model.mjs';
import { SHARE_FRAGMENT_PREFIX, SHARE_LIMIT_BYTES, base64UrlEncode } from '../src/lib/shareLink';

/** The calibrated species counts (the generator's header records the measurements). */
const NEAR_THRESHOLD_SPECIES = 1410; // 203 858 gzip bytes — just under 204 800
const OVERSIZED_SPECIES = 1420; // 205 298 gzip bytes — just over

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });
  page.on('pageerror', (error) => errors.push(String(error)));
  return errors;
}

/** The serialisation oracle (the `window.sbmlWorkbench` read-only handle, decision D26). */
async function serialize(page: Page): Promise<string> {
  return await page.evaluate(async () => {
    const handle = window.sbmlWorkbench;
    if (handle === undefined) {
      throw new Error('window.sbmlWorkbench is not installed');
    }
    return await handle.serialize();
  });
}

/** Opens a generated document through the app's file input (a buffer — nothing is written). */
async function openGenerated(page: Page, species: number): Promise<void> {
  const text = generateShareModel({ species });
  await page.goto('/');
  await page.getByTestId('file-input').setInputFiles({
    name: `share-${species}.xml`,
    mimeType: 'application/xml',
    buffer: Buffer.from(text, 'utf8'),
  });
  await expect(page.getByTestId('summary-model-id')).toHaveText('shareModel', {
    timeout: 60_000,
  });
}

/** The Node-side gzip of a serialisation (the cross-check: Node's zlib and the browser's
 *  CompressionStream agree byte for byte on these inputs — measured during calibration). */
function nodeGzipBytes(serialisation: string): number {
  return gzipSync(Buffer.from(serialisation, 'utf8')).length;
}

test.describe.configure({ timeout: 120_000 });

test.describe('F-SHARE: share links (spec section 8, task C10.1.2)', () => {
  test('a near-threshold document round-trips through a share link', async ({ page, context }) => {
    const errors = collectErrors(page);
    // The clipboard method (recorded in the TASK-LOG): the suite grants the real clipboard
    // permissions to the context — no stub — so the e2e exercises the REAL copy path.
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await openGenerated(page, NEAR_THRESHOLD_SPECIES);

    // The near-threshold fact, measured through the oracle and cross-checked with Node's zlib.
    const serialisation = await serialize(page);
    const gzBytes = nodeGzipBytes(serialisation);
    expect(gzBytes).toBeLessThan(SHARE_LIMIT_BYTES);
    expect(gzBytes).toBeGreaterThanOrEqual(199 * 1024); // "just under", not merely "under"

    // The dialog: accepted, with the size and the spec's warning.
    await page.getByTestId('file-menu').click();
    await page.getByTestId('share-link-item').click();
    await expect(page.getByTestId('share-dialog')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('share-size')).toContainText('KB');
    await expect(page.getByTestId('share-size')).toContainText(gzBytes.toLocaleString('en-US'));
    await expect(page.getByTestId('share-warning')).toContainText(
      'Anyone with this link can read the model.',
    );
    const link = await page.getByTestId('share-link-text').inputValue();
    expect(link).toContain(SHARE_FRAGMENT_PREFIX);
    expect(link.startsWith(`${new URL(page.url()).origin}/`)).toBe(true);

    // The copy: the real clipboard carries the link (the granted permission makes it work).
    await page.getByTestId('share-copy-button').click();
    await expect(page.getByTestId('share-copy-button')).toHaveText('Copied', {
      timeout: 10_000,
    });
    const clipboard = await page.evaluate(() => navigator.clipboard.readText());
    expect(clipboard).toBe(link);
    await page.getByTestId('share-close').click();

    // A SECOND page at the link reconstructs the document byte for byte, makes no cross-origin
    // request (the fragment never reaches a server — spec section 10.3) and clears the payload.
    const requests: string[] = [];
    const receiver = await context.newPage();
    receiver.on('request', (request) => requests.push(request.url()));
    const receiverErrors = collectErrors(receiver);
    await receiver.goto(link);
    await expect(receiver.getByTestId('summary-model-id')).toHaveText('shareModel', {
      timeout: 60_000,
    });
    expect(await serialize(receiver)).toBe(serialisation);
    // Decision D59: the payload is REPLACED by `#/overview` (a replaceState — no history entry).
    expect(new URL(receiver.url()).hash).toBe('#/overview');
    const origin = new URL(receiver.url()).origin;
    const crossOrigin = requests.filter(
      (url) => !url.startsWith(origin) && !url.startsWith('blob:') && !url.startsWith('data:'),
    );
    expect(crossOrigin, `cross-origin requests: ${crossOrigin.join(' | ')}`).toEqual([]);

    // Ordinary hash navigation works after a share-link open (the GM2 reopen-race lesson):
    // the router is untouched by the bootstrap and behaves normally from here on.
    await receiver.getByTestId('group-species').click();
    await expect(receiver).toHaveURL(/#\/group\/species$/);
    const settled = receiver
      .getByTestId('table-row')
      .or(receiver.getByTestId('table-empty'))
      .or(receiver.getByTestId('table-error'));
    await expect(settled.first()).toBeVisible({ timeout: 30_000 });
    await expect(receiver.getByTestId('table-row').first()).toBeVisible({ timeout: 30_000 });

    // The refresh consistency (decision D59): the payload was cleared and an unedited document
    // has no autosave record — a refresh shows the welcome screen, exactly like opening any
    // file without editing it.
    await receiver.reload();
    await expect(receiver.getByTestId('welcome-examples')).toBeVisible({ timeout: 30_000 });
    await expect(receiver.getByTestId('summary-model-id')).toHaveCount(0);

    expect(errors).toEqual([]);
    expect(receiverErrors).toEqual([]);
  });

  test('an oversized document is refused with the compressed size shown', async ({ page }) => {
    const errors = collectErrors(page);
    await openGenerated(page, OVERSIZED_SPECIES);

    const serialisation = await serialize(page);
    const gzBytes = nodeGzipBytes(serialisation);
    expect(gzBytes).toBeGreaterThanOrEqual(SHARE_LIMIT_BYTES); // the refusal is warranted

    await page.getByTestId('file-menu').click();
    await page.getByTestId('share-link-item').click();
    await expect(page.getByTestId('share-dialog')).toBeVisible({ timeout: 30_000 });
    // The refusal WITH THE SIZE SHOWN: the exact gzip byte count (matching Node's zlib) and the
    // limit; no link is created.
    await expect(page.getByTestId('share-oversized')).toContainText(
      gzBytes.toLocaleString('en-US'),
    );
    await expect(page.getByTestId('share-oversized')).toContainText(
      SHARE_LIMIT_BYTES.toLocaleString('en-US'),
    );
    await expect(page.getByTestId('share-link-text')).toHaveCount(0);
    await expect(page.getByTestId('share-copy-button')).toHaveCount(0);
    await page.getByTestId('share-close').click();

    expect(errors).toEqual([]);
  });

  test('a corrupt payload is refused honestly and the app stays usable', async ({ page }) => {
    const errors = collectErrors(page);

    // Case 1: characters outside the base64url alphabet.
    await page.goto(`/#share-not!base64!`);
    await expect(page.getByTestId('error-dialog')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('action-error-message')).toContainText(
      'share link could not be opened',
    );
    // Decision D59: a failed bootstrap never leaves the payload in the URL.
    expect(await page.evaluate(() => window.location.hash)).toBe('');
    // The app stays usable: close the error dialog (its backdrop blocks the top bar until then)
    // and the File menu opens on the welcome screen.
    await page.getByTestId('error-dialog-close').click();
    await page.getByTestId('file-menu').click();
    await expect(page.getByTestId('new-document')).toBeVisible();
    await page.keyboard.press('Escape');

    // Case 2: valid base64url that is not a gzip stream ('hello' in base64url, unpadded).
    // (about:blank first: a goto that differs only in the fragment would not reload the page,
    // and the bootstrap is an INITIAL-LOAD path — decision D59.)
    await page.goto('about:blank');
    await page.goto(`/#share-aGVsbG8`);
    await expect(page.getByTestId('error-dialog')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('action-error-message')).toContainText('not a gzip stream');
    expect(await page.evaluate(() => window.location.hash)).toBe('');
    await page.getByTestId('error-dialog-close').click();

    // Case 3: a valid gzip that is not SBML — the open path's own parse error reports it, with
    // the parser's wording, and the fragment is cleared too.
    const notSbml = base64UrlEncode(new Uint8Array(gzipSync(Buffer.from('not sbml at all'))));
    await page.goto('about:blank');
    await page.goto(`/#share-${notSbml}`);
    await expect(page.getByTestId('error-dialog')).toBeVisible({ timeout: 30_000 });
    expect(await page.evaluate(() => window.location.hash)).toBe('');
    await page.getByTestId('error-dialog-close').click();
    await expect(page.getByTestId('welcome-examples')).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('a small document shares and round-trips (the ordinary case)', async ({ page, context }) => {
    const errors = collectErrors(page);
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    // A tiny self-authored document through the file input (a buffer), then share it.
    await page.goto('/');
    await page.getByTestId('file-input').setInputFiles({
      name: 'share-tiny.xml',
      mimeType: 'application/xml',
      buffer: Buffer.from(
        '<?xml version="1.0" encoding="UTF-8"?>' +
          '<sbml level="3" version="2" xmlns="http://www.sbml.org/sbml/level3/version2/core">' +
          '<model id="shareTiny"><listOfCompartments>' +
          '<compartment id="c1" constant="true"/></listOfCompartments></model></sbml>',
        'utf8',
      ),
    });
    await expect(page.getByTestId('summary-model-id')).toHaveText('shareTiny', {
      timeout: 30_000,
    });
    const serialisation = await serialize(page);

    await page.getByTestId('file-menu').click();
    await page.getByTestId('share-link-item').click();
    await expect(page.getByTestId('share-dialog')).toBeVisible({ timeout: 20_000 });
    const link = await page.getByTestId('share-link-text').inputValue();

    const receiver = await context.newPage();
    const receiverErrors = collectErrors(receiver);
    await receiver.goto(link);
    await expect(receiver.getByTestId('summary-model-id')).toHaveText('shareTiny', {
      timeout: 30_000,
    });
    expect(await serialize(receiver)).toBe(serialisation);

    expect(errors).toEqual([]);
    expect(receiverErrors).toEqual([]);
  });
});
