import { useDialogs } from './dialogs';

/**
 * Desktop keyboard shortcuts (App.tsx listens; components/Shortcuts.tsx lists them on "?"). Letters only work while
 * not typing in a box, and none take plain arrow keys, which move focus on a TV remote (lib/tvNav.ts).
 */
export interface Shortcut {
  keys: string;
  what: string;
}

const mod = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl';

export const SHORTCUTS: Shortcut[] = [
  { keys: 'Space', what: 'Play or pause' },
  { keys: `${mod} →`, what: 'Next song' },
  { keys: `${mod} ←`, what: 'Previous song' },
  { keys: 'Shift →', what: 'Forward 10 seconds' },
  { keys: 'Shift ←', what: 'Back 10 seconds' },
  { keys: `${mod} ↑`, what: 'Volume up' },
  { keys: `${mod} ↓`, what: 'Volume down' },
  { keys: 'S', what: 'Shuffle on or off' },
  { keys: 'R', what: 'Repeat: off, all, one' },
  { keys: 'N', what: 'Open or close Now Playing' },
  { keys: 'Q', what: 'Show or hide the queue' },
  { keys: `${mod} F`, what: 'Search' },
  { keys: 'Alt ←', what: 'Back a page' },
  { keys: 'Esc', what: 'Close Now Playing or a box' },
  { keys: '?', what: 'This list' },
];

export type ShortcutAction = 'toggle' | 'next' | 'prev' | 'forward' | 'back10' | 'louder' | 'quieter' | 'shuffle' | 'repeat' | 'nowPlaying' | 'queue' | 'search' | 'pageBack' | 'escape' | 'help';

/** Which shortcut a key press is, if any. `typing`: focus is in a text box, where only the modified ones count. */
export function shortcutFor(e: Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>, typing: boolean): ShortcutAction | null {
  const cmd = e.ctrlKey || e.metaKey;
  if (cmd && !e.altKey && !e.shiftKey) {
    if (e.key === 'ArrowRight') return typing ? null : 'next';
    if (e.key === 'ArrowLeft') return typing ? null : 'prev';
    if (e.key === 'ArrowUp') return 'louder';
    if (e.key === 'ArrowDown') return 'quieter';
    if (e.key.toLowerCase() === 'f') return 'search';
    return null;
  }
  if (e.altKey && !cmd && e.key === 'ArrowLeft') return 'pageBack';
  if (e.key === 'Escape') return 'escape';
  if (typing || cmd || e.altKey) return null;
  if (e.shiftKey && e.key === 'ArrowRight') return 'forward';
  if (e.shiftKey && e.key === 'ArrowLeft') return 'back10';
  if (e.code === 'Space') return 'toggle';
  if (e.key === '?') return 'help';
  switch (e.key.toLowerCase()) {
    case 's': return 'shuffle';
    case 'r': return 'repeat';
    case 'n': return 'nowPlaying';
    case 'q': return 'queue';
    default: return null;
  }
}

/** A question box is open (components/Dialogs.tsx): it has the keyboard to itself. */
export const dialogOpen = () => useDialogs.getState().queue.length > 0;
