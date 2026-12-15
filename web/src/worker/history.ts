/**
 * The snapshot history of the document session (workbench spec, section 4.6; decision D24).
 *
 * After each successful edit transaction the worker serialises the document and pushes the string
 * onto this bounded history; undo re-parses the previous snapshot. The structure is a single
 * stack of serialised states with a cursor: `stack[cursor]` is always the live document's
 * serialisation. An edit pushes the new state and drops any redo tail; undo moves the cursor back
 * and re-parses; redo moves it forward.
 *
 * The bounds — **100 entries or 64 MB, whichever comes first** — live in {@link HISTORY_DEFAULTS}
 * and are constructor-configurable, so the unit test (`tests/workerEdits.test.ts`) can lower the
 * byte cap and prove the "whichever comes first" eviction. Sizes are counted in **UTF-8 bytes**
 * (TextEncoder), because "64 MB" is a byte statement (decision D24). Eviction drops the OLDEST
 * entries from the front; when the cursor reaches the front, {@link SnapshotHistory.canUndo} goes
 * false and undo is a clean no-op — the stack always keeps at least the current state, even when
 * that single state alone exceeds the byte cap (evicting the live document is not an option).
 *
 * This module runs inside the worker; it imports nothing wasm-related, so the Node tests exercise
 * the exact code path.
 */

/** The default bounds of spec section 4.6: "by default 100 entries or 64 MB, whichever comes
 *  first". One place, configurable (decision D24). */
export const HISTORY_DEFAULTS = Object.freeze({
  maxEntries: 100,
  maxBytes: 64 * 1024 * 1024,
});

/** The configurable bounds of one history (decision D24). */
export interface HistoryLimits {
  /** The maximum number of snapshots kept (the current state counts as one). */
  maxEntries: number;
  /** The maximum total size of the kept snapshots, in UTF-8 bytes. */
  maxBytes: number;
}

/** The public state of the history (the protocol's `history.state` payload, minus the revision). */
export interface HistoryState {
  canUndo: boolean;
  canRedo: boolean;
  /** The number of snapshots kept, the current state included. */
  depth: number;
}

const encoder = new TextEncoder();

function byteSize(xml: string): number {
  return encoder.encode(xml).length;
}

export class SnapshotHistory {
  private stack: string[] = [];
  private sizes: number[] = [];
  private totalBytes = 0;
  private cursor = -1;
  private readonly limits: HistoryLimits;

  constructor(limits: HistoryLimits = HISTORY_DEFAULTS) {
    this.limits = { ...limits };
  }

  /** The current state, or `null` when no document is open. */
  get current(): string | null {
    return this.cursor >= 0 ? (this.stack[this.cursor] ?? null) : null;
  }

  get canUndo(): boolean {
    return this.cursor > 0;
  }

  get canRedo(): boolean {
    return this.cursor >= 0 && this.cursor < this.stack.length - 1;
  }

  get depth(): number {
    return this.stack.length;
  }

  state(): HistoryState {
    return { canUndo: this.canUndo, canRedo: this.canRedo, depth: this.depth };
  }

  /** Establishes the baseline: the stack holds exactly the given state (a fresh open, or a new
   *  document). Undo past the baseline is disabled (`canUndo` false). */
  reset(xml: string): void {
    this.stack = [xml];
    this.sizes = [byteSize(xml)];
    this.totalBytes = this.sizes[0] ?? 0;
    this.cursor = 0;
  }

  /** Empties the history (a closed document). */
  clear(): void {
    this.stack = [];
    this.sizes = [];
    this.totalBytes = 0;
    this.cursor = -1;
  }

  /** Pushes the state after a successful edit transaction: the redo tail is dropped (a new edit
   *  abandons the abandoned futures), the state becomes current, and the bounds are enforced —
   *  oldest entries evicted while the stack is over either cap (decision D24: "whichever comes
   *  first", and never below the current state). */
  push(xml: string): void {
    if (this.cursor < this.stack.length - 1) {
      // Drop the redo tail.
      this.stack.length = this.cursor + 1;
      this.sizes.length = this.cursor + 1;
      this.totalBytes = this.sizes.reduce((sum, size) => sum + size, 0);
    }
    this.stack.push(xml);
    this.sizes.push(byteSize(xml));
    this.totalBytes += this.sizes[this.sizes.length - 1] ?? 0;
    this.cursor = this.stack.length - 1;
    this.enforceBounds();
  }

  private enforceBounds(): void {
    while (
      this.stack.length > 1 &&
      (this.stack.length > this.limits.maxEntries || this.totalBytes > this.limits.maxBytes)
    ) {
      this.totalBytes -= this.sizes.shift() ?? 0;
      this.stack.shift();
      this.cursor -= 1;
    }
    // The cursor stays on the current state, which is always the top of the stack.
    this.cursor = this.stack.length - 1;
  }

  /** Moves to the previous snapshot; `null` when there is nothing to undo (a clean no-op, not an
   *  error — decision D24). */
  undo(): string | null {
    if (!this.canUndo) {
      return null;
    }
    this.cursor -= 1;
    return this.stack[this.cursor] ?? null;
  }

  /** Moves to the next snapshot; `null` when there is nothing to redo. */
  redo(): string | null {
    if (!this.canRedo) {
      return null;
    }
    this.cursor += 1;
    return this.stack[this.cursor] ?? null;
  }
}
