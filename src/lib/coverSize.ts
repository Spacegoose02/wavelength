/**
 * A server cover asked for at `px` instead of the 500 px every cover URL starts with (sources/navidrome.ts), for
 * small tiles and rows: a 500 px picture decoded for a 180 px card is about 1 MB of memory each, which a scrolled
 * grid on a TV box feels. Only Subsonic getCoverArt addresses (the Hub's and Navidrome's) change; the Hub keeps each
 * size in its cover cache.
 */
export function sizedCover(src: string | undefined, px: number | undefined): string | undefined {
  if (!src || !px || !src.includes('/getCoverArt')) return src;
  return src.replace(/([?&]size=)\d+/, `$1${px}`);
}

/** Grid cards: about twice the card's width, for sharp covers on high-density screens. */
export const CARD_COVER_PX = 300;
/** The small cover at the start of a track row. */
export const ROW_COVER_PX = 120;
