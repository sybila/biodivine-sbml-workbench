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

import DOMPurify from 'dompurify';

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

/** Sanitises an XHTML/XML string for safe insertion into the page. Returns HTML (DOMPurify's
 *  output), never the input verbatim. */
export function sanitizeNotes(input: string): string {
  return DOMPurify.sanitize(input, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: FORBIDDEN_TAGS,
    FORBID_ATTR: FORBIDDEN_ATTRIBUTES,
    // Notes are XML written for the XHTML namespace; DOMPurify's HTML profile keeps the content
    // elements (`p`, `b`, `ul`, ...) and drops the namespace bookkeeping, which is what the
    // browser needs to render it.
    ALLOW_DATA_ATTR: false,
  });
}
