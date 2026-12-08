import { describe, expect, it } from 'vitest';
import { sizedCover } from '../lib/coverSize';

describe('sizedCover', () => {
  it('asks a Subsonic server for a smaller cover', () => {
    expect(sizedCover('https://hub.test/nd/1/rest/getCoverArt.view?u=a&id=al-1&size=500&v=1', 300)).toBe('https://hub.test/nd/1/rest/getCoverArt.view?u=a&id=al-1&size=300&v=1');
    expect(sizedCover('https://nd.test/rest/getCoverArt?size=500&id=x', 120)).toBe('https://nd.test/rest/getCoverArt?size=120&id=x');
  });
  it('leaves other pictures, and no size, alone', () => {
    expect(sizedCover('https://plex.test/photo/:/transcode?width=500', 300)).toBe('https://plex.test/photo/:/transcode?width=500');
    expect(sizedCover('asset://localhost/covers/a.jpg', 300)).toBe('asset://localhost/covers/a.jpg');
    expect(sizedCover('https://nd.test/rest/getCoverArt?size=500&id=x', undefined)).toBe('https://nd.test/rest/getCoverArt?size=500&id=x');
    expect(sizedCover(undefined, 300)).toBeUndefined();
  });
});
