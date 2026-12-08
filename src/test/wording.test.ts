import { describe, expect, it } from 'vitest';

/** Every .ts / .tsx file of the app as text, without the tests. */
const FILES = import.meta.glob(['../**/*.ts', '../**/*.tsx', '!./**'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

describe('UI wording', () => {
  it('reads the app\'s files', () => {
    expect(Object.keys(FILES).length).toBeGreaterThan(100);
  });

  it('uses straight apostrophes in words ("don\'t", not "don’t")', () => {
    const curly: string[] = [];
    for (const [file, text] of Object.entries(FILES)) {
      text.split('\n').forEach((line, i) => {
        const code = line.trim();
        // comments can say what they like
        if (/^(\/\/|\*|\/\*)/.test(code)) return;
        if (/[A-Za-z]’[A-Za-z]/.test(code.replace(/\/\/ .*$/, ''))) curly.push(`${file}:${i + 1}`);
      });
    }
    expect(curly).toEqual([]);
  });
});
