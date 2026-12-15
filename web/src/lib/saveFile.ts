/**
 * The save-to-disk helpers (workbench spec, section 8 F-SAVE; task C4 part 2).
 *
 * "Download as `.xml` with the original filename (or `model.xml`). The first time per session, a
 * notice explains that the formatting inside tags may change (attribute order, line breaks inside
 * tags) while the content is preserved. Use the File System Access API where available (Chromium)
 * for 'Save' back to the same file, and fall back to download elsewhere."
 *
 * This module holds the file-side of that: the filename rules, the once-per-session notice flag
 * (sessionStorage — per tab session, so a fresh browser context sees the notice again; decision
 * D27), and the two write paths (File System Access API when the browser offers it, anchor
 * download otherwise). The save *flow* (notice dialog, dirty-marker reset) lives in the store,
 * which is what the unit and e2e tests drive.
 *
 * The File System Access API is deliberately NOT cached at module load: the feature detection
 * runs at save time, so a test (or a browser without the API) can swap `showSaveFilePicker`
 * before the click. The types are declared here rather than pulled in — TypeScript 5.9's DOM lib
 * does not include `showSaveFilePicker`, and the workbench only needs the two methods it uses
 * (decision D27).
 */

import { downloadTextFile } from './download';

/** The result of one save attempt. `fs-access` and `download` both mean the bytes are on the
 *  user's disk; `cancelled` means the user dismissed the File System Access picker; `error`
 *  carries what the UI should show. */
export type SaveOutcome =
  | { kind: 'fs-access'; name?: string }
  | { kind: 'download' }
  | { kind: 'cancelled' }
  | { kind: 'error'; message: string };

/** The sessionStorage key of the once-per-session formatting notice (decision D27). */
export const SAVE_NOTICE_SESSION_KEY = 'sbml-workbench:save-notice-shown';

/** `true` when the formatting-change notice has already been acknowledged in this tab session.
 *  A browser that refuses sessionStorage (private mode, quota) reports `false` — the notice shows
 *  again rather than being silently skipped. */
export function hasSeenSaveNotice(): boolean {
  try {
    return window.sessionStorage.getItem(SAVE_NOTICE_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

/** Marks the formatting-change notice as acknowledged for this tab session. */
export function markSaveNoticeSeen(): void {
  try {
    window.sessionStorage.setItem(SAVE_NOTICE_SESSION_KEY, '1');
  } catch {
    // A browser that refuses sessionStorage: the notice will show again next time.
  }
}

/** The filename a save suggests for a document: the name the open path remembered (decision
 *  D27 — the file picker and the gallery remember it; drag-and-drop and paste do not), or
 *  `model.xml`. A remembered name keeps its `.xml`/`.sbml` extension; any other name gets `.xml`
 *  appended (the spec's "download as `.xml`"); path separators and control characters are
 *  stripped, and a name that sanitises to nothing falls back to `model.xml`. */
export function saveFileNameFor(saveFileName: string | null): string {
  const raw = (saveFileName ?? '').trim();
  if (raw.length === 0) {
    return 'model.xml';
  }
  const lastSegment = raw.split(/[/\\]/).pop() ?? '';
  const cleaned =
    // eslint-disable-next-line no-control-regex -- intentional: strip control characters.
    lastSegment.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (cleaned.length === 0) {
    return 'model.xml';
  }
  return /\.(xml|sbml)$/i.test(cleaned) ? cleaned : `${cleaned}.xml`;
}

/** Minimal structural types for the File System Access API's save picker (TypeScript 5.9's DOM
 *  lib does not declare `showSaveFilePicker`; the workbench uses only these members). */
interface SaveFilePickerOptionsLike {
  suggestedName?: string;
  types?: Array<{ description: string; accept: Record<string, string[]> }>;
}
interface WritableStreamLike {
  write(data: string): Promise<void>;
  close(): Promise<void>;
}
interface SaveFileHandleLike {
  name?: string;
  createWritable(): Promise<WritableStreamLike>;
}

/** `true` when this browser offers the File System Access save picker. Checked at CALL time (not
 *  cached) so tests can stub it away for the download-fallback path. */
export function fileSystemAccessAvailable(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  const candidate = (window as unknown as { showSaveFilePicker?: unknown }).showSaveFilePicker;
  return typeof candidate === 'function';
}

function getShowSaveFilePicker():
  ((options?: SaveFilePickerOptionsLike) => Promise<SaveFileHandleLike>) | undefined {
  if (!fileSystemAccessAvailable()) {
    return undefined;
  }
  return (
    window as unknown as {
      showSaveFilePicker: (options?: SaveFilePickerOptionsLike) => Promise<SaveFileHandleLike>;
    }
  ).showSaveFilePicker;
}

/** `true` for the DOMException the picker rejects with when the user dismisses it. */
function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { name?: unknown }).name === 'AbortError'
  );
}

/** Writes `xml` to disk under `suggestedName`: the File System Access picker when the browser
 *  offers it (the spec's "Save back to the same file" path — the handle's own name then updates
 *  the remembered filename so the next save suggests it again), the anchor download otherwise. A
 *  picker failure that is not a user cancellation falls back to the download, so a save never
 *  fails merely because the picker did. */
export async function saveDocumentXml(xml: string, suggestedName: string): Promise<SaveOutcome> {
  const showSaveFilePicker = getShowSaveFilePicker();
  if (showSaveFilePicker !== undefined) {
    try {
      const handle = await showSaveFilePicker({
        suggestedName,
        types: [{ description: 'SBML model', accept: { 'application/xml': ['.xml', '.sbml'] } }],
      });
      const writable = await handle.createWritable();
      await writable.write(xml);
      await writable.close();
      return typeof handle.name === 'string' && handle.name.length > 0
        ? { kind: 'fs-access', name: handle.name }
        : { kind: 'fs-access' };
    } catch (error) {
      if (isAbortError(error)) {
        return { kind: 'cancelled' };
      }
      // Any other picker failure: fall through to the download so the user still gets the file.
    }
  }
  try {
    downloadTextFile(suggestedName, xml, 'application/xml');
    return { kind: 'download' };
  } catch (error) {
    return {
      kind: 'error',
      message: error instanceof Error ? error.message : String(error),
    };
  }
}
