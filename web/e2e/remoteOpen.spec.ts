/**
 * The remote-open e2e (task C9 part 2, workbench spec section 8 F-OPEN P1): "Open from URL is P1:
 * fetch with CORS, and show a clear message when CORS blocks it."
 *
 * The tests run REAL cross-origin fetches in the real browser against two tiny local HTTP servers
 * (node:http, ephemeral ports): one that answers with `Access-Control-Allow-Origin: *` (the model
 * opens) and one that does not (the browser blocks the response and the app shows the clear
 * message — the CORS-blocked case is real browser behaviour, not a mocked failure). The BioModels
 * feature's live-API verification is a manual run recorded in decision D50 (the automated suite
 * never touches the internet: spec section 10.3 — "Do not download models from the internet at
 * test time").
 *
 * Note on the blocked test: Chromium logs its own CORS violation to the console — that is the
 * BROWSER's message about the refused response, not an app error; this spec therefore does not
 * attach the strict console-error assertion to the blocked case (the success case does).
 */

import { test, expect } from '@playwright/test';
import http from 'node:http';
import type { AddressInfo } from 'node:net';

/** A tiny self-authored L3V2 model (MIT, like the repository) served over the test HTTP servers. */
const MODEL_XML = `<?xml version="1.0" encoding="UTF-8"?>
<sbml xmlns="http://www.sbml.org/sbml/level3/version2/core" level="3" version="2">
  <model id="remoteOpenModel" name="Remote open (test server)">
    <listOfCompartments>
      <compartment id="cell" name="cell" size="1.0" constant="true"/>
    </listOfCompartments>
    <listOfSpecies>
      <species id="s1" name="s1" compartment="cell" initialAmount="1.0"
               boundaryCondition="false" constant="false" hasOnlySubstanceUnits="false"/>
    </listOfSpecies>
  </model>
</sbml>`;

let corsServer: http.Server;
let blockedServer: http.Server;
let corsPort = 0;
let blockedPort = 0;

test.beforeAll(async () => {
  // The CORS-ALLOWING server: the header that makes a cross-origin response readable.
  corsServer = http.createServer((_request, response) => {
    response.writeHead(200, {
      'Content-Type': 'application/xml',
      'Access-Control-Allow-Origin': '*',
    });
    response.end(MODEL_XML);
  });
  // The CORS-BLOCKING server: the same document, WITHOUT the header — the browser refuses the
  // response and the app must show the clear message.
  blockedServer = http.createServer((_request, response) => {
    response.writeHead(200, { 'Content-Type': 'application/xml' });
    response.end(MODEL_XML);
  });
  await new Promise<void>((resolveListen) => corsServer.listen(0, '127.0.0.1', resolveListen));
  await new Promise<void>((resolveListen) => blockedServer.listen(0, '127.0.0.1', resolveListen));
  corsPort = (corsServer.address() as AddressInfo).port;
  blockedPort = (blockedServer.address() as AddressInfo).port;
});

test.afterAll(async () => {
  corsServer.close();
  blockedServer.close();
});

test.describe('F-OPEN P1: Open from URL (spec section 8)', () => {
  test('a model over HTTP opens through the dialog', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') {
        errors.push(message.text());
      }
    });
    page.on('pageerror', (error) => errors.push(String(error)));
    await page.goto('/');
    await page.getByTestId('file-menu').click();
    await page.getByTestId('open-url-item').click();
    await expect(page.getByTestId('remote-open-dialog')).toBeVisible();
    await page
      .getByTestId('remote-open-input')
      .fill(`http://127.0.0.1:${corsPort}/remote_open_test.xml`);
    await page.getByTestId('remote-open-submit').click();
    // The document opens through the same session open as every other path.
    await expect(page.getByTestId('summary-level')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('summary-model-id')).toContainText('remoteOpenModel');
    // The suggested name is the URL's last segment.
    await expect(page).toHaveTitle(/remote_open_test\.xml/);
    // No error state, no app console error (the success path fetches cleanly).
    await expect(page.getByTestId('error-dialog')).toHaveCount(0);
    expect(errors, `console errors: ${errors.join(' | ')}`).toEqual([]);
  });

  test('a CORS-blocked response shows the clear message — and no workaround is promised', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByTestId('file-menu').click();
    await page.getByTestId('open-url-item').click();
    await page.getByTestId('remote-open-input').fill(`http://127.0.0.1:${blockedPort}/secret.xml`);
    await page.getByTestId('remote-open-submit').click();
    const error = page.getByTestId('remote-open-error');
    await expect(error).toBeVisible({ timeout: 20_000 });
    // The message is clear about WHAT happened, WHY, and that the app has no proxy (F-OPEN).
    await expect(error).toContainText('blocked or failed');
    await expect(error).toContainText('CORS');
    await expect(error).toContainText('Access-Control-Allow-Origin');
    await expect(error).toContainText('no proxy');
    // The dialog stays open for a correction; nothing opened.
    await expect(page.getByTestId('remote-open-dialog')).toBeVisible();
    await expect(page.getByTestId('summary-level')).toHaveCount(0);
  });

  test('a non-http URL is refused before any request goes out', async ({ page }) => {
    const requests: string[] = [];
    page.on('request', (request) => requests.push(request.url()));
    await page.goto('/');
    await page.getByTestId('file-menu').click();
    await page.getByTestId('open-url-item').click();
    await page.getByTestId('remote-open-input').fill('ftp://example.org/model.xml');
    await page.getByTestId('remote-open-submit').click();
    await expect(page.getByTestId('remote-open-error')).toContainText('only http and https');
    // No network request was made for the refused scheme.
    expect(requests.filter((url) => url.includes('example.org'))).toEqual([]);
  });
});

test.describe('F-OPEN P1: Open from BioModels (spec section 8)', () => {
  test('the dialog validates the identifier before any request (a bad id never reaches the API)', async ({
    page,
  }) => {
    const requests: string[] = [];
    page.on('request', (request) => requests.push(request.url()));
    await page.goto('/');
    await page.getByTestId('file-menu').click();
    await page.getByTestId('open-biomodels-item').click();
    await expect(page.getByTestId('remote-open-dialog')).toBeVisible();
    await page.getByTestId('remote-open-input').fill('../../etc/passwd');
    await page.getByTestId('remote-open-submit').click();
    await expect(page.getByTestId('remote-open-error')).toContainText(
      'not a valid BioModels identifier',
    );
    expect(requests.filter((url) => url.includes('biomodels'))).toEqual([]);
  });

  // The live-API run (identifier → download → open against biomodels.org) is the MANUAL test
  // recorded in decision D50 with its evidence; the automated suite never touches the internet
  // (spec section 10.3). The URL construction and the error mapping are pinned by
  // tests/remoteOpen.test.ts; the dialog wiring by the two tests above.
});
