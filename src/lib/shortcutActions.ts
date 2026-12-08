import { usePlayer } from '../store/player';
import type { ShortcutAction } from './shortcuts';

/** Runs the player's part of a shortcut; returns false for the ones App.tsx handles (pages and panels). */
export function runPlayerShortcut(a: ShortcutAction): boolean {
  const p = usePlayer.getState();
  switch (a) {
    case 'toggle': p.toggle(); return true;
    case 'next': p.next(); return true;
    case 'prev': p.prev(); return true;
    case 'forward': p.skipBy(10); return true;
    case 'back10': p.skipBy(-10); return true;
    case 'louder': p.setVolume(Math.min(1, Math.round((p.volume + 0.05) * 100) / 100)); return true;
    case 'quieter': p.setVolume(Math.max(0, Math.round((p.volume - 0.05) * 100) / 100)); return true;
    case 'shuffle': p.toggleShuffle(); return true;
    case 'repeat': p.cycleRepeat(); return true;
    default: return false;
  }
}
