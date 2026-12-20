import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDebouncer } from '../../src/ui/debounce.ts';

describe('createDebouncer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('runs once, ms after the last schedule', () => {
    const fn = vi.fn();
    const d = createDebouncer(fn, 500);
    d.schedule();
    vi.advanceTimersByTime(300);
    d.schedule();
    vi.advanceTimersByTime(499);
    expect(fn).not.toHaveBeenCalled();
    expect(d.pending).toBe(true);
    vi.advanceTimersByTime(1);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(d.pending).toBe(false);
  });

  it('flush runs a pending call immediately, and only then', () => {
    const fn = vi.fn();
    const d = createDebouncer(fn, 500);
    d.flush();
    expect(fn).not.toHaveBeenCalled();
    d.schedule();
    d.flush();
    expect(fn).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1000);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('cancel drops a pending call', () => {
    const fn = vi.fn();
    const d = createDebouncer(fn, 500);
    d.schedule();
    d.cancel();
    vi.advanceTimersByTime(1000);
    expect(fn).not.toHaveBeenCalled();
  });

  it('allows rescheduling from inside the callback', () => {
    let n = 0;
    const d = createDebouncer(() => {
      n += 1;
      if (n === 1) d.schedule();
    }, 100);
    d.schedule();
    vi.advanceTimersByTime(100);
    expect(d.pending).toBe(true);
    vi.advanceTimersByTime(100);
    expect(n).toBe(2);
  });
});
