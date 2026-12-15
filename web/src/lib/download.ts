/**
 * The file-download helper (workbench spec, section 3.2's `lib/` — "small utilities
 * (sanitising, identifiers.org links, download)"; first consumer: task C2's issue export).
 *
 * Builds a Blob, clicks a temporary anchor with the `download` attribute, and revokes the object
 * URL. Everything stays inside the page — no network, no third parties (spec section 10.3) — and
 * the CSP needs no widening: a blob: download triggered by a user gesture is not a navigation
 * the policy governs.
 */

/** Triggers a download of `text` as `filename` with the given MIME type. */
export function downloadTextFile(filename: string, text: string, mimeType: string): void {
  const blob = new Blob([text], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  // Revoke on the next macrotask so the click has been processed by the browser.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** Triggers a download of a binary `Blob` (the network graph's PNG export, task C7) as
 *  `filename` with the given MIME type — the same anchor mechanics as {@link downloadTextFile}. */
export function downloadBlobFile(filename: string, blob: Blob, mimeType: string): void {
  const typed = blob.type === '' ? blob.slice(0, blob.size, mimeType) : blob;
  const url = URL.createObjectURL(typed);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** The document's name sanitised for use in an export file name (extension stripped, unsafe
 *  characters replaced, length capped). Shared by the issue export (task C2) and the table
 *  export (task C4 part 2) so both name files the same way. */
export function safeDocumentBaseName(fileName: string | null): string {
  const base = (fileName ?? 'document').replace(/\.(xml|sbml)$/i, '');
  return base.replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 80) || 'document';
}

/** A filesystem-safe file name for the issue export: the document's name (when it has one) with
 *  the revision, so exporting twice after an edit does not overwrite silently. */
export function issueExportBaseName(fileName: string | null, revision: number): string {
  return `${safeDocumentBaseName(fileName)}-issues-rev${revision}`;
}
