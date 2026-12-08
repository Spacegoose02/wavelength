import { useSettings } from '../store/settings';
import { IDLE_FPS, LOW_POWER_FPS, MAX_FPS } from './framePace';
import { isAndroid, isTV } from './platform';

/**
 * Visualizer quality (Settings → Themes & critters → Visualizer): how hard the Now Playing scenes, the critters and
 * the player bar's bars work. A cheap TV box (an onn, a Fire TV stick) draws canvases on the CPU and can't keep up
 * with full quality while it also plays the music, so `auto` picks Low there, Medium on other Android devices and
 * High everywhere else. Per device, not synced: the TV and the desktop want different answers.
 *
 * While Low, html gets the `viz-lite` class: styles.css drops the blurred artwork behind Now Playing and the critters'
 * glow filter, the two heaviest effects to paint.
 */
export type VizQuality = 'auto' | 'low' | 'medium' | 'high';

export interface VizProfile {
  level: Exclude<VizQuality, 'auto'>;
  /** frame cap while music plays */
  fps: number;
  /** frame rate while paused (blinks, sways) */
  idleFps: number;
  /** canvases render at most this many pixels per CSS pixel */
  maxDpr: number;
  /** share of the particles, spokes and stars a scene draws (1 = all of them) */
  detail: number;
  /** glows and blurs (the oscilloscope's shadow, the critters' glow, the blurred artwork behind Now Playing) */
  effects: boolean;
}

export const VIZ_QUALITIES: { id: VizQuality; label: string }[] = [
  { id: 'auto', label: 'Automatic' },
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' },
];

export const VIZ_PROFILES: Record<VizProfile['level'], VizProfile> = {
  low: { level: 'low', fps: 24, idleFps: 12, maxDpr: 1, detail: 0.4, effects: false },
  // what Android always used before there was a choice (lib/framePace.ts LOW_POWER_FPS)
  medium: { level: 'medium', fps: LOW_POWER_FPS, idleFps: IDLE_FPS, maxDpr: 2, detail: 1, effects: true },
  high: { level: 'high', fps: MAX_FPS, idleFps: IDLE_FPS, maxDpr: 4, detail: 1, effects: true },
};

/** What `auto` means on this device. */
export const AUTO_LEVEL: VizProfile['level'] = isTV ? 'low' : isAndroid ? 'medium' : 'high';

export function vizProfile(q: VizQuality = useSettings.getState().vizQuality): VizProfile {
  return VIZ_PROFILES[q === 'auto' ? AUTO_LEVEL : q];
}

/** The profile to draw with; effects that depend on it restart when the setting changes. */
export function useVizProfile(): VizProfile {
  return vizProfile(useSettings((s) => s.vizQuality));
}

function apply() {
  document.documentElement.classList.toggle('viz-lite', !vizProfile().effects);
}

export function startVizQuality() {
  apply();
  useSettings.subscribe((s, prev) => s.vizQuality !== prev.vizQuality && apply());
}
