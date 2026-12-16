/**
 * The DOMPurify sanitising test (task C1B acceptance; workbench spec section 10.3: "sanitise all
 * notes XHTML with DOMPurify, allowing no scripts, event handlers or external resources by
 * default"). The malicious-XHTML fixture below is the one the e2e suite also renders (the
 * `<notes>` of species `s1` in `e2e/fixtures/malicious_notes_selfauthored.xml`): the output must
 * carry no script, no event-handler attribute, no `javascript:` URL and no external resource,
 * while the legitimate content survives.
 *
 * The test runs in a jsdom environment (the DOMPurify instance binds to the global `window` at
 * import time — in plain Node it is a factory, which is exactly why the browser code path and
 * this test path must both be exercised).
 */

// @vitest-environment jsdom

import { describe, it, expect } from 'vitest';
import { sanitizeNotes } from '../src/lib/sanitize';

/** The malicious payload set, mirroring the e2e fixture's `<notes>`. */
const MALICIOUS_XHTML = `<notes xmlns="http://www.w3.org/1999/xhtml">
  <p>Legitimate note with <b>bold</b> text.</p>
  <script>window.__xssFired = 1;</script>
  <img src="http://example.invalid/pixel.png" onerror="window.__xssFired = 2;" alt="tracking pixel"/>
  <a href="javascript:window.__xssFired = 3;">click me</a>
  <p onclick="window.__xssFired = 4;">event handler paragraph</p>
</notes>`;

describe('sanitizeNotes (spec section 10.3)', () => {
  it('neutralises the malicious fixture: no script, no handler, no javascript: URL', () => {
    const out = sanitizeNotes(MALICIOUS_XHTML);
    expect(out.toLowerCase()).not.toContain('<script');
    expect(out.toLowerCase()).not.toContain('onerror');
    expect(out.toLowerCase()).not.toContain('onclick');
    expect(out.toLowerCase()).not.toContain('javascript:');
    expect(out.toLowerCase()).not.toContain('__xssfired');
  });

  it('opens note links in a new tab without opener or referrer', () => {
    const out = sanitizeNotes(
      '<p xmlns="http://www.w3.org/1999/xhtml"><a href="https://example.org" target="_self">x</a></p>',
    );
    expect(out).toContain('target="_blank"');
    expect(out).toContain('rel="noopener noreferrer"');
    expect(out).not.toContain('_self');
  });

  it('drops the external resource (no img src survives)', () => {
    const out = sanitizeNotes(MALICIOUS_XHTML);
    expect(out.toLowerCase()).not.toContain('example.invalid');
    expect(out).not.toMatch(/<img[^>]+src/i);
  });

  it('keeps the legitimate content', () => {
    const out = sanitizeNotes(MALICIOUS_XHTML);
    expect(out).toContain('Legitimate note with');
    expect(out).toContain('<b>bold</b>');
    expect(out).toContain('event handler paragraph');
  });

  it('sanitises a second vector set: style, iframe, data and form-action attributes', () => {
    const out = sanitizeNotes(
      '<div><style>body{display:none}</style><iframe src="http://evil.example"></iframe>' +
        '<p formaction="http://evil.example">x</p><a ping="http://evil.example" href="/ok">ok</a></div>',
    );
    expect(out.toLowerCase()).not.toContain('<style');
    expect(out.toLowerCase()).not.toContain('<iframe');
    expect(out.toLowerCase()).not.toContain('formaction');
    expect(out.toLowerCase()).not.toContain('ping=');
    expect(out.toLowerCase()).not.toContain('evil.example');
    expect(out).toContain('ok');
  });
});
