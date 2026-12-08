import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** Every .ts / .tsx file of the app, without the tests. */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'test' ? [] : sources(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });
}

describe('UI wording', () => {
  it('uses straight apostrophes in words ("don\'t", not "don’t")', () => {
    const curly: string[] = [];
    for (const file of sources(join(__dirname, '..'))) {
      readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
        const code = line.trim();
        // comments can say what they like
        if (/^(\/\/|\*|\/\*)/.test(code)) return;
        if (/[A-Za-z]’[A-Za-z]/.test(code.replace(/\/\/ .*$/, ''))) curly.push(`${file}:${i + 1}`);
      });
    }
    expect(curly).toEqual([]);
  });
});
