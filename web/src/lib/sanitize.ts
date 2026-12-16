/**
 * Sanitising the XHTML notes (workbench spec, section 10.3: "sanitise all notes XHTML with
 * DOMPurify, allowing no scripts, event handlers or external resources by default").
 *
 * The notes come from the document (the worker returns the `<notes>` subtree as XML text); they
 * are untrusted content and are rendered with `dangerouslySetInnerHTML` **only after** passing
 * through here. DOMPurify's defaults already drop `<script>`, event-handler attributes and
 * `javascript:` URLs; this module adds the workbench's own strictness: no external-resource
 * attributes (an `<img src="http://...">` in a note would be a network request the app promises
 * not to make) and no `<style>`/`form` elements.
 */

import DOMPurify, { type Config as DOMPurifyConfig } from 'dompurify';

/** Attributes that would pull an external resource or navigate the page. */
const FORBIDDEN_ATTRIBUTES = [
  'src',
  'srcset',
  'poster',
  'data',
  'action',
  'formaction',
  'background',
  'ping',
  'longdesc',
  'usemap',
  'codebase',
];

/** Elements that are never part of a note's content. */
const FORBIDDEN_TAGS = ['script', 'style', 'iframe', 'object', 'embed', 'form', 'link', 'meta'];

let linkHookInstalled = false;

/** Makes a link in a note open in a new tab, without the opener or the referrer, so following it
 *  never replaces the open document (the same treatment as annotation links). Installed on the
 *  first sanitize call: DOMPurify only has a DOM, and hooks, once a window exists. */
function installLinkHook(): void {
  if (linkHookInstalled) {
    return;
  }
  linkHookInstalled = true;
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'A' && node.hasAttribute('href')) {
      node.setAttribute('target', '_blank');
      node.setAttribute('rel', 'noopener noreferrer');
    }
  });
}

/** The workbench's DOMPurify configuration for notes (task C1B). One object so the in-app
 *  rendering and the HTML report (task C10.3.2, decision D67) cannot drift apart. */
const NOTES_CONFIG: DOMPurifyConfig = {
  USE_PROFILES: { html: true },
  FORBID_TAGS: FORBIDDEN_TAGS,
  FORBID_ATTR: FORBIDDEN_ATTRIBUTES,
  // Notes are XML written for the XHTML namespace; DOMPurify's HTML profile keeps the content
  // elements (`p`, `b`, `ul`, ...) and drops the namespace bookkeeping, which is what the
  // browser needs to render it.
  ALLOW_DATA_ATTR: false,
};

/** Sanitises an XHTML/XML string for safe insertion into the page. Returns HTML (DOMPurify's
 *  output), never the input verbatim. */
export function sanitizeNotes(input: string): string {
  installLinkHook();
  return DOMPurify.sanitize(input, NOTES_CONFIG);
}

/**
 * The notes sanitiser of the self-contained HTML report (task C10.3.2, decision D67): the SAME
 * DOMPurify configuration as {@link sanitizeNotes}, plus `style` on the forbidden-attribute list.
 *
 * The report's extra strictness exists because of its self-containedness promise: the report must
 * contain NO loadable external resource, and a `style` attribute can carry `url(http://...)`,
 * which DOMPurify's HTML profile lets through (it sanitises markup, not CSS values). In the app
 * the attribute is harmless enough (the CSP governs the page); in a standalone file that a user
 * opens and prints, it would be a network request the report promised never to make. Everything
 * else — script tags, event handlers, `javascript:` URLs, `src`-family attributes, `<style>`,
 * `<iframe>` — is forbidden by the shared configuration already.
 */
export function sanitizeNotesForReport(input: string): string {
  installLinkHook();
  return DOMPurify.sanitize(input, {
    ...NOTES_CONFIG,
    FORBID_ATTR: [...FORBIDDEN_ATTRIBUTES, 'style'],
  });
}
