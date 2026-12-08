import { afterEach, describe, expect, it, vi } from 'vitest';
import { everyVisible } from '../lib/everyVisible';

function fakeDocument() {
  const listeners = new Set<() => void>();
  const doc = {
    visibilityState: 'visible' as 'visible' | 'hidden',
    addEventListener: (_: string, f: () => void) => listeners.add(f),
    removeEventListener: (_: string, f: () => void) => listeners.delete(f),
    show(state: 'visible' | 'hidden') {
      doc.visibilityState = state;
      listeners.forEach((f) => f());
    },
    listeners,
  };
  vi.stubGlobal('document', doc);
  return doc;
}

describe('everyVisible', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('skips ticks while hidden and catches up once when shown again', () => {
    vi.useFakeTimers();
    const doc = fakeDocument();
    const fn = vi.fn();
    const stop = everyVisible(fn, 1000);
    vi.advanceTimersByTime(2000);
    expect(fn).toHaveBeenCalledTimes(2);
    doc.show('hidden');
    vi.advanceTimersByTime(5000);
    expect(fn).toHaveBeenCalledTimes(2);
    doc.show('visible');
    expect(fn).toHaveBeenCalledTimes(3);
    stop();
    vi.advanceTimersByTime(5000);
    expect(fn).toHaveBeenCalledTimes(3);
    expect(doc.listeners.size).toBe(0);
  });

  it('does not run on showing again when no tick was missed', () => {
    vi.useFakeTimers();
    const doc = fakeDocument();
    const fn = vi.fn();
    everyVisible(fn, 1000);
    doc.show('hidden');
    doc.show('visible');
    expect(fn).not.toHaveBeenCalled();
  });
});
