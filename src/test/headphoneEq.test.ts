import { describe, expect, it } from 'vitest';
import { parametricUrl, parseIndex, parseParametric, searchHeadphones } from '../player/headphoneEq';

const INDEX = `# Index
This is a list of all equalization profiles.

- [Sennheiser HD 600](./crinacle/GRAS%2043AG-7%20over-ear/Sennheiser%20HD%20600) by crinacle on GRAS 43AG-7
- [Sennheiser HD 600](./oratory1990/over-ear/Sennheiser%20HD%20600) by oratory1990
- [Sennheiser HD 600 (2020)](./Kuulokenurkka/over-ear/Sennheiser%20HD%20600%20(2020)) by Kuulokenurkka
- [Sennheiser HD 650](./oratory1990/over-ear/Sennheiser%20HD%20650) by oratory1990
- [AKG K371](./oratory1990/over-ear/AKG%20K371) by oratory1990
- [Bad](./../../etc/passwd) by nobody
`;

describe('headphone correction (AutoEq)', () => {
  it('parses the model list and skips paths that leave results/', () => {
    const list = parseIndex(INDEX);
    expect(list).toHaveLength(5);
    expect(list[1]).toEqual({ name: 'Sennheiser HD 600', path: 'oratory1990/over-ear/Sennheiser%20HD%20600', source: 'oratory1990' });
    expect(list[0].source).toBe('crinacle on GRAS 43AG-7');
  });

  it('builds the ParametricEQ.txt address from the folder', () => {
    const [, e] = parseIndex(INDEX);
    expect(parametricUrl(e)).toBe('https://raw.githubusercontent.com/jaakkopasanen/AutoEq/master/results/oratory1990/over-ear/Sennheiser%20HD%20600/Sennheiser%20HD%20600%20ParametricEQ.txt');
    const odd = { name: 'A & B (C)', source: 'x', path: 'x/in-ear/A%20&%20B%20(C)' };
    expect(parametricUrl(odd)).toBe('https://raw.githubusercontent.com/jaakkopasanen/AutoEq/master/results/x/in-ear/A%20&%20B%20(C)/A%20%26%20B%20(C)%20ParametricEQ.txt');
  });

  it('reads an Equalizer APO parametric file', () => {
    const p = parseParametric(`Preamp: -6.7 dB\r
Filter 1: ON LSC Fc 105 Hz Gain 9.5 dB Q 0.70\r
Filter 2: ON PK Fc 2008 Hz Gain 4.7 dB Q 1.90\r
Filter 3: OFF PK Fc 1000 Hz Gain 3 dB Q 1\r
Filter 4: ON HSC Fc 10000 Hz Gain 3.4 dB Q 0.70\r
Filter 5: ON XYZ Fc 100 Hz Gain 1 dB Q 1\r
Filter 6: ON PK Fc 900000 Hz Gain 1 dB Q 1\r
Filter 7: ON PK Fc 300 Hz Gain -99 dB Q 50\r
Filter 8: ON HP Fc 20 Hz\r
`);
    expect(p?.preamp).toBe(-6.7);
    expect(p?.filters).toEqual([
      { type: 'lowshelf', freq: 105, q: 0.7, gain: 9.5 },
      { type: 'peaking', freq: 2008, q: 1.9, gain: 4.7 },
      { type: 'highshelf', freq: 10000, q: 0.7, gain: 3.4 },
      { type: 'peaking', freq: 300, q: 20, gain: -30 },
      { type: 'highpass', freq: 20, q: 0.71, gain: 0 },
    ]);
  });

  it('rejects text with no filters and caps the count', () => {
    expect(parseParametric('hello\nPreamp: -3 dB')).toBeNull();
    const many = Array.from({ length: 30 }, (_, i) => `Filter ${i + 1}: ON PK Fc ${100 + i} Hz Gain 1 dB Q 1`).join('\n');
    expect(parseParametric(many)?.filters).toHaveLength(16);
  });

  it('searches by any words, exact names and the best measurers first', () => {
    const list = parseIndex(INDEX);
    expect(searchHeadphones(list, 'hd 600').map((e) => `${e.name} / ${e.source}`)).toEqual([
      'Sennheiser HD 600 / oratory1990',
      'Sennheiser HD 600 / crinacle on GRAS 43AG-7',
      'Sennheiser HD 600 (2020) / Kuulokenurkka',
    ]);
    expect(searchHeadphones(list, 'sennheiser hd 600')[0].source).toBe('oratory1990');
    expect(searchHeadphones(list, 'k371 oratory')).toHaveLength(1);
    expect(searchHeadphones(list, '   ')).toEqual([]);
  });
});
