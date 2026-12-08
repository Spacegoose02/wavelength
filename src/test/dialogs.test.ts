import { describe, expect, it } from 'vitest';
import { ask, askText, cancelLabel, isDanger, okLabel, tell, toast, useDialogs } from '../lib/dialogs';

const FILES = import.meta.glob(['../**/*.ts', '../**/*.tsx', '!./**'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

describe('dialogs', () => {
  it('names the OK button from the question', () => {
    expect(okLabel('Delete "Road trip"?')).toBe('Delete');
    expect(okLabel('Sign out of the Hub on this device?')).toBe('Sign out');
    expect(okLabel('Turn Navidrome off? Everyone...')).toBe('Turn off');
    expect(okLabel('Put Rock FM on air? The stream stops')).toBe('Put on air');
    expect(okLabel('Mark 3 episodes as played?')).toBe('Mark');
    expect(okLabel('Is this right?')).toBe('OK');
    expect(okLabel('Delete it?', { ok: 'Yes' })).toBe('Yes');
    expect(cancelLabel('Cancel the rest of "Hour 3"?')).toBe("Don't cancel");
    expect(cancelLabel('Delete it?')).toBe('Cancel');
  });

  it('marks risky questions', () => {
    expect(isDanger('Delete "Road trip" for everyone?')).toBe(true);
    expect(isDanger("Restart the mixer? The stream drops for a few seconds.")).toBe(true);
    expect(isDanger('Get 12 missing songs?')).toBe(false);
    expect(isDanger('Get 12 missing songs?', { danger: true })).toBe(true);
  });

  it('answers in turn, one box at a time', async () => {
    const first = ask('Delete one?');
    const second = askText('Name?', { initial: 'Mix' });
    const third = tell('Done');
    const { queue } = useDialogs.getState();
    expect(queue.map((d) => d.kind)).toEqual(['ask', 'text', 'tell']);
    const [a, b, c] = queue;
    if (a.kind !== 'ask' || b.kind !== 'text' || c.kind !== 'tell') throw new Error('wrong kinds');
    a.resolve(true);
    b.resolve(null);
    c.resolve();
    expect(await first).toBe(true);
    expect(await second).toBeNull();
    await third;
    expect(useDialogs.getState().queue).toEqual([]);
  });

  it('keeps at most three toasts', () => {
    for (let i = 0; i < 5; i++) toast(`t${i}`);
    expect(useDialogs.getState().toasts.map((t) => t.message)).toEqual(['t2', 't3', 't4']);
  });

  it("isn't bypassed by the browser's own boxes", () => {
    const native: string[] = [];
    for (const [file, text] of Object.entries(FILES)) {
      text.split('\n').forEach((line, i) => {
        if (/^\s*(\/\/|\*)/.test(line)) return;
        if (/(^|[^\w.])(window\.)?(confirm|prompt|alert)\(/.test(line)) native.push(`${file}:${i + 1}`);
      });
    }
    expect(native).toEqual([]);
  });
});
