import { describe, expect, it } from 'vitest';
import { createPacer } from '../lib/framePace';
import { AUTO_LEVEL, VIZ_PROFILES, vizProfile } from '../lib/vizQuality';

describe('visualizer quality', () => {
  it('auto is High off Android (the tests run in a desktop browser)', () => {
    expect(AUTO_LEVEL).toBe('high');
    expect(vizProfile('auto')).toBe(VIZ_PROFILES.high);
  });

  it('each step down is no heavier than the one above', () => {
    const { low, medium, high } = VIZ_PROFILES;
    for (const [a, b] of [[low, medium], [medium, high]]) {
      expect(a.fps).toBeLessThanOrEqual(b.fps);
      expect(a.maxDpr).toBeLessThanOrEqual(b.maxDpr);
      expect(a.detail).toBeLessThanOrEqual(b.detail);
    }
    expect(low.effects).toBe(false);
    expect(high.effects).toBe(true);
  });

  it('Low draws under half the frames of High while playing', () => {
    const count = (fps: number) => {
      const pace = createPacer(20, () => false, fps);
      return Array.from({ length: 61 }, (_, i) => pace(i * (1000 / 60), true) > 0).filter(Boolean).length;
    };
    expect(count(VIZ_PROFILES.high.fps)).toBe(61);
    expect(count(VIZ_PROFILES.low.fps)).toBeLessThanOrEqual(30);
  });

});
