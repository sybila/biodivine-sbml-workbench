/**
 * The bundled example gallery (workbench spec, sections 8 F-OPEN and 10.3).
 *
 * The gallery lists the models in `web/public/examples/`; each entry's source and licence are
 * recorded in `web/public/examples/README.md`. The list is written here, not discovered at
 * runtime: a static site has no directory listing, and the curation is the point (only models
 * with a recorded redistribution chain are bundled).
 */

export interface ExampleFile {
  /** The file name under `web/public/examples/`. */
  file: string;
  /** The gallery title. */
  title: string;
  /** One line of honest description (size, shape, what it demonstrates). */
  description: string;
}

export const EXAMPLES: readonly ExampleFile[] = [
  {
    file: 'cholesterol_metabolism_and_atherosclerosis.xml',
    title: 'Cholesterol metabolism and atherosclerosis',
    description:
      'A 322 kB Level 3 Version 2 core model (the library\u2019s largest fixture): whole-body cholesterol metabolism merged with an atherosclerosis model. Reports 300 issues.',
  },
  {
    file: 'Mukandavire2020.xml',
    title: 'Mukandavire2020 — SEIR model of early SARS-CoV-2 transmission',
    description:
      'A 42 kB Level 3 Version 2 core model declaring the typed layout package and the untyped render package — one document, both honest coverage cases.',
  },
  {
    file: 'level1_minimal_selfauthored.xml',
    title: 'Self-authored minimal Level 1 document',
    description:
      'A Level 1 Version 2 document — a level this library does not model. It opens with the library\u2019s unmodelled-level notice shown prominently and read-only views. Self-authored for this repository (no third-party source).',
  },
  {
    file: 'fix_broken_model_selfauthored.xml',
    title: 'Fix a broken model — the repair walkthrough',
    description:
      'A tiny Level 3 Version 2 model carrying exactly three deliberate issues (a missing `constant`, a malformed number, a formula naming an undeclared identifier). Opening it starts the repair walkthrough: a side panel guides each fix with the editors until the three planted rule ids are resolved. Self-authored for this repository (no third-party source).',
  },
] as const;

/** The URL of a bundled example, honouring the configurable base path (spec section 13, Q2). */
export function exampleUrl(file: string): string {
  return `${import.meta.env.BASE_URL}examples/${file}`;
}

/** Fetches a bundled example's text. Same-origin only (the app makes no other network requests,
 *  spec section 10.3). */
export async function fetchExample(file: string): Promise<string> {
  const response = await fetch(exampleUrl(file));
  if (!response.ok) {
    throw new Error(`could not fetch the example "${file}" (HTTP ${response.status})`);
  }
  return response.text();
}
