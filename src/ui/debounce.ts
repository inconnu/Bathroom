/**
 * A trailing debouncer: `schedule()` (re)starts the timer and `fn` runs once `ms` after the last call. `flush()` runs
 * a pending call now (used on page hide so the last edit is never lost); `cancel()` drops it. Timers are injectable
 * for tests.
 */

export interface Timers {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export interface Debouncer {
  schedule(): void;
  flush(): void;
  cancel(): void;
  readonly pending: boolean;
}

const globalTimers: Timers = {
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (handle) => {
    globalThis.clearTimeout(handle as ReturnType<typeof globalThis.setTimeout>);
  },
};

export function createDebouncer(fn: () => void, ms: number, timers: Timers = globalTimers): Debouncer {
  let handle: unknown = null;
  const clear = (): void => {
    if (handle !== null) timers.clearTimeout(handle);
    handle = null;
  };
  const run = (): void => {
    handle = null;
    fn();
  };
  return {
    schedule() {
      clear();
      handle = timers.setTimeout(run, ms);
    },
    flush() {
      if (handle === null) return;
      clear();
      fn();
    },
    cancel: clear,
    get pending() {
      return handle !== null;
    },
  };
}
