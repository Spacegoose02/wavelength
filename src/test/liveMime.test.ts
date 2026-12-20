import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { liveMime } from '../player/liveStream';

// a WebView with MediaSource for MP3 and AAC only, like Chromium
beforeAll(() => vi.stubGlobal('MediaSource', { isTypeSupported: (t: string) => t === 'audio/mpeg' || t === 'audio/aac' }));
afterAll(() => vi.unstubAllGlobals());

describe('live radio through MediaSource', () => {
  test('MP3 and AAC stations are fed through MediaSource', () => {
    expect(liveMime('audio/mpeg')).toBe('audio/mpeg');
    expect(liveMime('audio/mpeg; charset=binary')).toBe('audio/mpeg');
    expect(liveMime('audio/aacp')).toBe('audio/aac');
    expect(liveMime('application/octet-stream', 'https://radio.example/live.mp3')).toBe('audio/mpeg');
  });

  test('anything MediaSource can't take plays as a plain stream', () => {
    expect(liveMime('application/ogg')).toBeUndefined();
    expect(liveMime('audio/x-mpegurl')).toBeUndefined();
    expect(liveMime(null, 'https://radio.example/stream')).toBeUndefined();
  });
});
