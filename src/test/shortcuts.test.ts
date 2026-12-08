import { describe, expect, it } from 'vitest';
import { shortcutFor } from '../lib/shortcuts';

const key = (key: string, mods: Partial<Record<'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey', boolean>> = {}, code = '') =>
  ({ key, code: code || (key === ' ' ? 'Space' : ''), ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...mods });

describe('keyboard shortcuts', () => {
  it('maps keys to actions', () => {
    expect(shortcutFor(key(' '), false)).toBe('toggle');
    expect(shortcutFor(key('ArrowRight', { ctrlKey: true }), false)).toBe('next');
    expect(shortcutFor(key('ArrowLeft', { metaKey: true }), false)).toBe('prev');
    expect(shortcutFor(key('ArrowRight', { shiftKey: true }), false)).toBe('forward');
    expect(shortcutFor(key('ArrowUp', { ctrlKey: true }), false)).toBe('louder');
    expect(shortcutFor(key('S'), false)).toBe('shuffle');
    expect(shortcutFor(key('?', { shiftKey: true }), false)).toBe('help');
    expect(shortcutFor(key('f', { ctrlKey: true }), false)).toBe('search');
    expect(shortcutFor(key('ArrowLeft', { altKey: true }), false)).toBe('pageBack');
  });

  it('leaves plain arrows to the TV remote and letters to text boxes', () => {
    expect(shortcutFor(key('ArrowRight'), false)).toBeNull();
    expect(shortcutFor(key('ArrowDown'), false)).toBeNull();
    expect(shortcutFor(key('s'), true)).toBeNull();
    expect(shortcutFor(key(' '), true)).toBeNull();
    expect(shortcutFor(key('ArrowRight', { ctrlKey: true }), true)).toBeNull(); // word jump in a text box
    expect(shortcutFor(key('f', { ctrlKey: true }), true)).toBe('search');
    expect(shortcutFor(key('c', { ctrlKey: true }), false)).toBeNull(); // copy stays copy
  });
});
