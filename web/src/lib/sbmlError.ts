/**
 * Error translation for the binding layer (workbench spec, sections 5.1 rule 3 and 10.4).
 *
 * The wasm layer cannot construct a custom JS error subclass without evaluating script, which the
 * app's CSP forbids (see `docs/API-FINDINGS.md`, seeded finding 1). It therefore throws plain
 * `Error` instances whose `name` is `"SbmlValueError"` or `"SbmlFreedError"` and which carry
 * marker fields (`attribute`, `raw`, `class`). This module is the one place the app reads those
 * fields; consumers must match on `name`, never on `instanceof`.
 */

/** The parsed shape of an error thrown by the binding layer (or anything else). */
export interface SbmlErrorInfo {
  /** The error's `name` (`"Error"` for an unmarked error). */
  name: string;
  message: string;
  /** The attribute name a value error is about, when the error carries one. */
  attribute?: string;
  /** The unparsed raw text of a malformed attribute value, when the error carries one. */
  raw?: string;
  /** The class a freed-object error is about, when the error carries one. */
  class?: string;
}

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

/** Reads the marker fields off an unknown thrown value. */
export function parseSbmlError(error: unknown): SbmlErrorInfo {
  if (error instanceof Error) {
    const record = error as Error & Record<string, unknown>;
    const info: SbmlErrorInfo = { name: error.name, message: error.message };
    const attribute = optionalString(record['attribute']);
    const raw = optionalString(record['raw']);
    const clazz = optionalString(record['class']);
    if (attribute !== undefined) info.attribute = attribute;
    if (raw !== undefined) info.raw = raw;
    if (clazz !== undefined) info.class = clazz;
    return info;
  }
  if (typeof error === 'string') {
    return { name: 'Error', message: error };
  }
  return {
    name: 'Error',
    message: `a non-Error value was thrown: ${Object.prototype.toString.call(error)}`,
  };
}

/** `true` when the error is the binding layer's use-after-free throw. */
export function isFreedError(error: unknown): boolean {
  return parseSbmlError(error).name === 'SbmlFreedError';
}

/** `true` when the error is the binding layer's value/parse throw (`SbmlValueError`). */
export function isValueError(error: unknown): boolean {
  return parseSbmlError(error).name === 'SbmlValueError';
}
