import { chartFetch, getJson, qs } from '../lib/http';
import { readSpotifyEmbed } from '../lib/spotifyEmbed';
import { primaryArtist } from '../lib/match';
import { norm } from './registry';

export type Genre = 'all' | 'new' | 'hiphop' | 'pop' | 'country' | 'rock' | 'edm' | 'rnb' | 'alt';
export type ChartSource =
  | 'billboard' | 'apple' | 'deezer'
  | 'spNewMusicFriday'
  | 'dzRadarWeekly' | 'dzFreshRap' | 'dzFreshPop' | 'dzFreshRnb' | 'dzMetalRadar'
  | 'dzElectronic' | 'dzNewDance' | 'dzDanceHits'
  | 'rwRhythmic' | 'rwPop' | 'rwCountry' | 'rwAltRock' | 'rwBigRock'
  | 'ihHitsNow' | 'ihPopPulse' | 'ihRapRising' | 'ihBreakingCountry' | 'ihNewlyReleased' | 'ihFreshPicks' | 'ihEverydayGroove'
  | 'ihPopTop40' | 'ihCountryTop40' | 'ihHotAcTop40' | 'ihHipHopRnbTop40' | 'ihRockTop40' | 'ihDanceTop40' | 'ihRnbHits';

export const GENRES: { id: Genre; label: string }[] = [
  { id: 'all', label: 'Top overall' },
  { id: 'new', label: 'New releases' },
  { id: 'hiphop', label: 'Rap / Hip-Hop' },
  { id: 'edm', label: 'EDM / Dance' },
  { id: 'rock', label: 'Rock' },
  { id: 'country', label: 'Country' },
  { id: 'pop', label: 'Pop' },
  { id: 'rnb', label: 'R&B' },
  { id: 'alt', label: 'Alternative' },
];

export const CHART_LABELS: Record<ChartSource, string> = {
  billboard: 'Billboard',
  apple: 'Apple Music',
  deezer: 'Deezer',
  spNewMusicFriday: 'New Music Friday',
  dzRadarWeekly: 'Radar Weekly',
  dzFreshRap: 'Fresh Rap',
  dzFreshPop: 'Fresh Pop',
  dzFreshRnb: 'Fresh R&B',
  dzMetalRadar: 'Metal Radar',
  dzElectronic: 'Electronic Hits',
  dzNewDance: 'New Dance',
  dzDanceHits: 'Global Dance Hits',
  rwRhythmic: 'Rhythmic 100',
  rwPop: 'Pop / Top 40',
  rwCountry: 'Hot Country 100',
  rwAltRock: 'Alternative Rock 100',
  rwBigRock: 'Big Rock 100',
  ihHitsNow: 'Hits Now',
  ihPopPulse: 'Pop Pulse',
  ihRapRising: 'Rap Rising',
  ihBreakingCountry: 'Breaking Country',
  ihNewlyReleased: 'Newly Released',
  ihFreshPicks: 'Fresh Picks',
  ihEverydayGroove: 'Everyday Groove',
  ihPopTop40: 'Pop Top 40',
  ihCountryTop40: 'Country Top 40',
  ihHotAcTop40: 'Hot AC Top 40',
  ihHipHopRnbTop40: 'Hip-Hop & R&B Top 40',
  ihRockTop40: 'Rock Top 40',
  ihDanceTop40: 'Dance Top 40',
  ihRnbHits: 'R&B Hits',
};
/** 1–2 letter badge for the Mix view. */
export const CHART_SHORT: Record<ChartSource, string> = {
  billboard: 'B', apple: 'A', deezer: 'D', spNewMusicFriday: 'NF',
  dzRadarWeekly: 'RW', dzFreshRap: 'FR', dzFreshPop: 'FP', dzFreshRnb: 'FB', dzMetalRadar: 'MR', dzElectronic: 'EH', dzNewDance: 'ND', dzDanceHits: 'DH',
  rwRhythmic: 'R', rwPop: 'R', rwCountry: 'R', rwAltRock: 'R', rwBigRock: 'R',
  ihHitsNow: 'iH', ihPopPulse: 'iH', ihRapRising: 'iH', ihBreakingCountry: 'iH', ihNewlyReleased: 'iH', ihFreshPicks: 'iH', ihEverydayGroove: 'iH', ihPopTop40: 'iH', ihCountryTop40: 'iH', ihHotAcTop40: 'iH', ihHipHopRnbTop40: 'iH', ihRockTop40: 'iH', ihDanceTop40: 'iH', ihRnbHits: 'iH',
};
export const CHART_COLORS: Record<ChartSource, string> = {
  billboard: '#ff3b3b', apple: '#fa2d48', deezer: '#a238ff', spNewMusicFriday: '#1a9e4b',
  dzRadarWeekly: '#a238ff', dzFreshRap: '#a238ff', dzFreshPop: '#a238ff', dzFreshRnb: '#a238ff', dzMetalRadar: '#a238ff',
  dzElectronic: '#7a3cff', dzNewDance: '#c13cff', dzDanceHits: '#ff3cc7',
  rwRhythmic: '#1f9d55', rwPop: '#1f9d55', rwCountry: '#1f9d55', rwAltRock: '#1f9d55', rwBigRock: '#1f9d55',
  ihHitsNow: '#c6002b', ihPopPulse: '#c6002b', ihRapRising: '#c6002b', ihBreakingCountry: '#c6002b', ihNewlyReleased: '#c6002b', ihFreshPicks: '#c6002b', ihEverydayGroove: '#c6002b', ihPopTop40: '#c6002b', ihCountryTop40: '#c6002b', ihHotAcTop40: '#c6002b', ihHipHopRnbTop40: '#c6002b', ihRockTop40: '#c6002b', ihDanceTop40: '#c6002b', ihRnbHits: '#c6002b',
};

/**
 * Deezer editors' playlists, each kept current by one of Deezer's genre editors (checked Oct 2026):
 * Radar Weekly (the week's biggest new releases, every Friday), Fresh Rap (daily), Fresh Pop, Fresh R&B and
 * Metal Radar (weekly), and the Dance & EDM editor's three.
 */
const DEEZER_PLAYLISTS: Partial<Record<ChartSource, number>> = {
  dzRadarWeekly: 1282495565,
  dzFreshRap: 6682665064,
  dzFreshPop: 2228601362,
  dzFreshRnb: 2021225582,
  dzMetalRadar: 1050179021,
  dzElectronic: 1902101402,
  dzNewDance: 2249258602,
  dzDanceHits: 706093725,
};

/**
 * Spotify's editorial playlists, read from the public embed page (lib/spotifyEmbed.ts). Spotify's Web API
 * stopped serving its own editorial playlists to new apps in Nov 2024, but the embed page needs no login.
 */
const SPOTIFY_PLAYLISTS: Partial<Record<ChartSource, string>> = { spNewMusicFriday: '37i9dQZF1DX4JAvHpjipBk' };

/** RadioWave Monitor (airplay + streaming + sales) chart pages. */
const RADIOWAVE: Partial<Record<ChartSource, number>> = { rwAltRock: 1, rwPop: 4, rwCountry: 6, rwBigRock: 8, rwRhythmic: 9 };

/** iHeartRadio editorial playlists (all owned by iHeart's editors account). */
const IHEART_OWNER = 312064750;
const IHEART: Partial<Record<ChartSource, string>> = {
  ihHitsNow: 'HUuUPpCJBxuZ69sRhCYj3x',
  ihPopPulse: '2puGTQCJX6QgL9wY4aAEAv',
  ihRapRising: 'WPoxcYDJRgwQgYoWZdEi1B',
  ihBreakingCountry: 'XCyZrCKmAdaVFHAbAbNm35',
  ihNewlyReleased: 'JwZCfk5kxHoV7u2yFQ7hQC',
  ihFreshPicks: 'CAXLyAeaixZp4GLvM4SnKD',
  ihEverydayGroove: '6xw6FLJD2TdyW2nWvGC3rf',
  ihPopTop40: 'GyZXToRd3rRqdcpVy8A6JW',
  ihCountryTop40: 'XGn5crADtwCekAuLgzjEa7',
  ihHotAcTop40: '3Vn11x1Rhprvgs35c5F5nT',
  ihHipHopRnbTop40: 'ViFEMBbVN6YdFceSzi234o',
  ihRockTop40: 'NJCTNpPvjHrjdW92uGvRBG',
  ihDanceTop40: 'MxZQcqRw33bJymbATrhHX5',
  ihRnbHits: 'PZaaHuWgAjne4L39rrtQx3',
};

export interface ChartEntry {
  rank: number;
  title: string;
  artist: string;
  cover?: string;
  deezerLink?: string;
  /** 30-second preview clip (Deezer) — looked up on demand for other charts. */
  preview?: string;
  /** Deezer's explicit-lyrics flag, when known (Deezer charts, or once looked up). Kid profiles need it. */
  explicit?: boolean;
  /** Which charts it appears on (Mix view), with its rank on each. */
  sources: { source: ChartSource; rank: number }[];
}

export interface Chart {
  entries: ChartEntry[];
  /** When the source last updated this chart (human readable). */
  asOf?: string;
}

/*
 * Only charts verified to update (checked Oct 2026). Deezer's genre charts and several Billboard
 * genre pages are frozen; Shazam was dropped (its genre CSVs weren't wanted in the mix); Beatport/Traxsource block apps.
 * Every fetch is also checked for staleness.
 */
const BILLBOARD: Partial<Record<Genre, string>> = {
  all: 'hot-100',
  pop: 'pop-songs',
  country: 'country-songs',
  rock: 'hot-rock-songs',
};
const APPLE: Partial<Record<Genre, RegExp | null>> = {
  all: null,
  hiphop: /hip-hop|rap/i,
  pop: /^pop/i,
  country: /country/i,
  rock: /rock|alternative|metal/i,
  rnb: /r&b|soul/i,
  alt: /alternative|indie/i,
};

const BY_GENRE: Record<Genre, ChartSource[]> = {
  all: ['billboard', 'apple', 'deezer', 'ihHitsNow', 'ihHotAcTop40'],
  new: ['spNewMusicFriday', 'dzRadarWeekly', 'ihNewlyReleased', 'ihFreshPicks'],
  hiphop: ['dzFreshRap', 'ihRapRising', 'apple', 'rwRhythmic', 'ihHipHopRnbTop40'],
  pop: ['billboard', 'apple', 'rwPop', 'ihPopTop40', 'ihPopPulse', 'dzFreshPop'],
  country: ['billboard', 'apple', 'rwCountry', 'ihCountryTop40', 'ihBreakingCountry'],
  rock: ['billboard', 'apple', 'rwAltRock', 'rwBigRock', 'ihRockTop40', 'dzMetalRadar'],
  edm: ['dzNewDance', 'ihDanceTop40', 'dzElectronic', 'dzDanceHits'],
  rnb: ['ihRnbHits', 'dzFreshRnb', 'apple', 'ihHipHopRnbTop40', 'rwRhythmic'],
  // Apple's most played filtered to alternative and indie, plus RadioWave's Alternative Rock 100 (added Nov 2026)
  alt: ['rwAltRock', 'apple'],
};

/** The charts each genre uses out of the box (Settings → Discover charts can override them). */
export function defaultSourcesFor(g: Genre): ChartSource[] {
  return BY_GENRE[g];
}

/** The charts a genre is using: the user's pick from Settings if they made one, else the defaults. */
export function sourcesFor(g: Genre, custom?: Partial<Record<Genre, ChartSource[]>>): ChartSource[] {
  const pick = custom?.[g]?.filter((s) => chartsFor(g).includes(s));
  return pick?.length ? pick : BY_GENRE[g];
}

/**
 * Every chart that can serve a genre. Billboard and Apple only have some genres; the playlist
 * charts (Deezer editors, RadioWave, iHeartRadio) are one fixed list, so they fit under any genre.
 */
export function chartsFor(g: Genre): ChartSource[] {
  return (Object.keys(CHART_LABELS) as ChartSource[]).filter((s) =>
    s === 'billboard' ? !!BILLBOARD[g] : s === 'apple' ? g in APPLE : true,
  );
}

/** Who publishes a chart, for grouping in Settings. */
export function chartProvider(s: ChartSource): string {
  if (s.startsWith('ih')) return 'iHeartRadio';
  if (s.startsWith('rw')) return 'RadioWave';
  if (s.startsWith('dz')) return 'Deezer editors';
  if (s.startsWith('sp')) return 'Spotify editors';
  return CHART_LABELS[s];
}

/** RadioWave publishes with a ~2-week lag, so it gets a longer window. */
const MAX_AGE_DAYS: Partial<Record<ChartSource, number>> = { ihRnbHits: 45, rwRhythmic: 35, rwPop: 35, rwCountry: 35, rwAltRock: 35, rwBigRock: 35 };
function assertFresh(source: ChartSource, when: Date | undefined) {
  if (!when || Number.isNaN(when.getTime())) throw new Error(`${CHART_LABELS[source]} didn't say when this chart was updated`);
  // Billboard dates charts a few days ahead ("week of"), so allow future dates
  if ((Date.now() - when.getTime()) / 86_400_000 > (MAX_AGE_DAYS[source] ?? 21)) {
    throw new Error(`${CHART_LABELS[source]} hasn't updated since ${when.toLocaleDateString()}`);
  }
}

/** Filled in while a chart is fetched: set when the Hub's source failed and it sent its last good copy. */
interface Got {
  stale?: Date;
}

/** A chart page, from the Hub's copy when signed in to one (lib/http.ts chartFetch). */
async function page(url: string, got: Got, init?: RequestInit): Promise<Response> {
  const { res, stale } = await chartFetch(url, init);
  if (stale && (!got.stale || stale < got.stale)) got.stale = stale;
  return res;
}

async function pageJson(url: string, got: Got): Promise<any> {
  const res = await page(url, got);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText || 'error'} — ${url.split('?')[0]}`);
  const body = await res.json();
  // Deezer answers rate limits with a 200 and an error object
  if (body?.error && url.startsWith('https://api.deezer.com/')) throw new Error(`Deezer: ${body.error.message ?? 'error'}`);
  return body;
}

/** "ALL MY EXES (W/ CHASE MATTHEW)" → "All My Exes (w/ Chase Matthew)" */
function titleCase(s: string) {
  return s.toLowerCase().replace(/(^|[\s(\-/"'])([a-z])/g, (_, p, c) => p + c.toUpperCase()).replace(/\bW\//g, 'w/');
}

function decodeEntities(s: string) {
  return s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;|&#8217;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
}

function radiowave(source: ChartSource) {
  return async (_g: Genre, got: Got): Promise<Chart> => {
    const res = await page(`https://www.radiowavemonitor.com/pub_charts/r100_${RADIOWAVE[source]}.aspx`, got, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0) Wavelength' } });
    if (!res.ok) throw new Error(`RadioWave ${res.status}`);
    const html = await res.text();
    // strip tags: the page flattens to "...| #1 | TITLE | ARTIST | LABEL | #2 | ..."
    const cells = html
      .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, '')
      .replace(/<[^>]+>/g, '|')
      .split('|')
      .map((s) => decodeEntities(s).trim())
      .filter(Boolean);
    const week = html.match(/WEEK OF (\d\d)\/(\d\d)\/(\d{4})/);
    const when = week ? new Date(Number(week[3]), Number(week[1]) - 1, Number(week[2])) : undefined;
    assertFresh(source, when);
    // the #1 "hero" block repeats above the list — start after the chart's explanation text
    const start = Math.max(0, cells.findIndex((c) => /calculated using/i.test(c)));
    const entries: ChartEntry[] = [];
    for (let i = start; i < cells.length - 2; i++) {
      const m = cells[i].match(/^#(\d{1,3})$/);
      if (!m || Number(m[1]) !== entries.length + 1) continue;
      const rank = Number(m[1]);
      entries.push({ rank, title: titleCase(cells[i + 1]), artist: titleCase(cells[i + 2]), sources: [{ source, rank }] });
    }
    if (!entries.length) throw new Error('RadioWave page layout changed — no rows found');
    return { entries, asOf: when ? `Week of ${when.toLocaleDateString()}` : undefined };
  };
}

function iheart(source: ChartSource) {
  return async (_g: Genre, got: Got): Promise<Chart> => {
    const c = await pageJson(`https://us.api.iheart.com/api/v3/collection/user/${IHEART_OWNER}/collection/${IHEART[source]}`, got);
    const updated = c.lastUpdated ? new Date(c.lastUpdated) : undefined;
    assertFresh(source, updated);
    const ids: number[] = (c.tracks ?? []).map((t: any) => t.trackId).filter(Boolean);
    const details: any[] = [];
    for (let i = 0; i < ids.length; i += 50) {
      const r = await pageJson(`https://us.api.iheart.com/api/v3/catalog/tracks/${ids.slice(i, i + 50).join(',')}`, got);
      details.push(...(r.tracks ?? []));
    }
    const byId = new Map(details.map((t) => [t.id, t]));
    const entries = ids
      .map((id) => byId.get(id))
      .filter(Boolean)
      .map((t: any, i: number) => ({
        rank: i + 1,
        title: t.title,
        artist: t.artistName,
        cover: t.imageUrl?.replace(/^http:/, 'https:'),
        sources: [{ source, rank: i + 1 }],
      }));
    return { entries, asOf: `iHeartRadio editors · updated ${updated?.toLocaleDateString()}` };
  };
}

async function billboard(g: Genre, got: Got): Promise<Chart> {
  const res = await page(`https://www.billboard.com/charts/${BILLBOARD[g]}/`, got, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0) Wavelength' } });
  if (!res.ok) throw new Error(`Billboard ${res.status}`);
  const html = await res.text();
  const week = html.match(/Week of ([A-Z][a-z]+ \d{1,2}, \d{4})/)?.[1];
  assertFresh('billboard', week ? new Date(week) : undefined);
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const entries: ChartEntry[] = [];
  doc.querySelectorAll('ul.o-chart-results-list-row').forEach((row) => {
    const h3 = row.querySelector('.a-chart-result-item-container h3#title-of-a-story') ?? row.querySelector('h3#title-of-a-story');
    const title = h3?.textContent?.trim();
    const artist = h3?.nextElementSibling?.textContent?.trim();
    const rank = Number(row.querySelector('.c-label')?.textContent?.trim()) || entries.length + 1;
    const img = row.querySelector('img.c-lazy-image__img');
    const cover = img?.getAttribute('data-lazy-src') ?? img?.getAttribute('src') ?? undefined;
    if (title && artist) entries.push({ rank, title, artist, cover: cover?.startsWith('http') && !cover.includes('lazyload') ? cover : undefined, sources: [{ source: 'billboard', rank }] });
  });
  if (!entries.length) throw new Error('Billboard page layout changed — no rows found');
  return { entries, asOf: `Week of ${week}` };
}

/**
 * One Apple feed serves every genre (filtered below) — fetch it once, not once per genre. Apple moved the
 * feed from rss.applemarketingtools.com to rss.marketingtools.apple.com (Oct 2026; the old host redirects).
 */
let appleFeed: { at: number; got: Got; data: Promise<any> } | undefined;
function appleMostPlayed() {
  if (!appleFeed || Date.now() - appleFeed.at > 30 * 60_000) {
    const got: Got = {};
    const data = pageJson('https://rss.marketingtools.apple.com/api/v2/us/music/most-played/100/songs.json', got);
    appleFeed = { at: Date.now(), got, data };
    data.catch(() => (appleFeed = undefined));
  }
  return appleFeed;
}

async function apple(g: Genre, got: Got): Promise<Chart> {
  const feed = appleMostPlayed();
  const r = await feed.data;
  got.stale ??= feed.got.stale;
  const updated = r.feed?.updated ? new Date(r.feed.updated) : undefined;
  assertFresh('apple', updated);
  const filter = APPLE[g] ?? null;
  const entries = (r.feed?.results ?? [])
    .filter((s: any) => !filter || (s.genres ?? []).some((x: any) => filter.test(x.name)))
    .map((s: any, i: number) => ({
      rank: i + 1,
      title: s.name,
      artist: s.artistName,
      cover: s.artworkUrl100?.replace('100x100', '300x300'),
      sources: [{ source: 'apple' as const, rank: i + 1 }],
    }));
  return { entries, asOf: updated?.toLocaleDateString() };
}

async function deezer(_g: Genre, got: Got): Promise<Chart> {
  // Global chart (the genre charts are frozen on Deezer's side). No date in the API, but it's live.
  const r = await pageJson(`https://api.deezer.com/chart/0/tracks?${qs({ limit: 100 })}`, got);
  const entries = (r.data ?? []).map((t: any, i: number) => ({
    rank: i + 1,
    title: t.title,
    artist: t.artist?.name ?? '',
    cover: t.album?.cover_medium,
    deezerLink: t.link,
    preview: t.preview || undefined,
    explicit: typeof t.explicit_lyrics === 'boolean' ? t.explicit_lyrics : undefined,
    sources: [{ source: 'deezer' as const, rank: i + 1 }],
  }));
  return { entries, asOf: 'Global, live' };
}

/** A Deezer editors' playlist as a chart; fresh = an editor added tracks in the last 3 weeks. */
function deezerPlaylist(source: ChartSource) {
  return async (_g: Genre, got: Got): Promise<Chart> => {
    const p = await pageJson(`https://api.deezer.com/playlist/${DEEZER_PLAYLISTS[source]}`, got);
    const tracks: any[] = p.tracks?.data ?? [];
    const newest = Math.max(0, ...tracks.map((t) => t.time_add ?? 0));
    assertFresh(source, newest ? new Date(newest * 1000) : undefined);
    const entries = tracks.map((t, i) => ({
      rank: i + 1,
      title: t.title,
      artist: t.artist?.name ?? '',
      cover: t.album?.cover_medium,
      deezerLink: t.link,
      preview: t.preview || undefined,
      explicit: typeof t.explicit_lyrics === 'boolean' ? t.explicit_lyrics : undefined,
      sources: [{ source, rank: i + 1 }],
    }));
    return { entries, asOf: `Deezer editors · updated ${new Date(newest * 1000).toLocaleDateString()}` };
  };
}

/**
 * A Spotify editorial playlist (New Music Friday). The embed page has no dates, but Spotify replaces the
 * list every Friday, so it's treated as live like the Deezer chart.
 */
function spotifyPlaylist(source: ChartSource) {
  return async (_g: Genre, got: Got): Promise<Chart> => {
    const res = await page(`https://open.spotify.com/embed/playlist/${SPOTIFY_PLAYLISTS[source]}`, got);
    if (!res.ok) throw new Error(`Spotify ${res.status}`);
    const { songs } = readSpotifyEmbed(await res.text());
    if (!songs.length) throw new Error("Spotify's page layout changed — no songs found");
    const entries = songs.map((t, i) => ({ rank: i + 1, title: t.title, artist: t.artist, sources: [{ source, rank: i + 1 }] }));
    return { entries, asOf: 'Spotify editors · new every Friday' };
  };
}

const FETCHERS: Record<ChartSource, (g: Genre, got: Got) => Promise<Chart>> = {
  billboard,
  apple,
  deezer,
  spNewMusicFriday: spotifyPlaylist('spNewMusicFriday'),
  dzRadarWeekly: deezerPlaylist('dzRadarWeekly'),
  dzFreshRap: deezerPlaylist('dzFreshRap'),
  dzFreshPop: deezerPlaylist('dzFreshPop'),
  dzFreshRnb: deezerPlaylist('dzFreshRnb'),
  dzMetalRadar: deezerPlaylist('dzMetalRadar'),
  dzElectronic: deezerPlaylist('dzElectronic'),
  dzNewDance: deezerPlaylist('dzNewDance'),
  dzDanceHits: deezerPlaylist('dzDanceHits'),
  rwRhythmic: radiowave('rwRhythmic'),
  rwPop: radiowave('rwPop'),
  rwCountry: radiowave('rwCountry'),
  rwAltRock: radiowave('rwAltRock'),
  rwBigRock: radiowave('rwBigRock'),
  ihHitsNow: iheart('ihHitsNow'),
  ihPopPulse: iheart('ihPopPulse'),
  ihRapRising: iheart('ihRapRising'),
  ihBreakingCountry: iheart('ihBreakingCountry'),
  ihNewlyReleased: iheart('ihNewlyReleased'),
  ihFreshPicks: iheart('ihFreshPicks'),
  ihEverydayGroove: iheart('ihEverydayGroove'),
  ihPopTop40: iheart('ihPopTop40'),
  ihCountryTop40: iheart('ihCountryTop40'),
  ihHotAcTop40: iheart('ihHotAcTop40'),
  ihHipHopRnbTop40: iheart('ihHipHopRnbTop40'),
  ihRockTop40: iheart('ihRockTop40'),
  ihDanceTop40: iheart('ihDanceTop40'),
  ihRnbHits: iheart('ihRnbHits'),
};

/** The same song on any chart: main artist plus title without "(feat. …)" or "[Remix]" (like getMix merges them). */
export const songKey = (e: { title: string; artist: string }) => `${norm(primaryArtist(e.artist))}|${norm(e.title.replace(/\(.*?\)|\[.*?\]/g, ''))}`;

/**
 * A name for one chart's history (chart movement, lib/chartMoves.ts). Billboard and Apple differ by genre; the playlist
 * charts are the same list under every genre. A Mix is named by its genre and the charts in it.
 */
export function chartKey(view: ChartSource | 'mix', g: Genre, sources: ChartSource[] = []): string {
  if (view === 'mix') return `mix:${g}:${[...sources].sort().join(',')}`;
  return view === 'billboard' || view === 'apple' ? `${view}:${g}` : view;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Deezer allows about 50 requests per 5 seconds from one address. Lookups start at most one per GAP so a burst
 * (a kid profile checking a whole chart, quick clicks down the preview buttons) stays under it.
 */
const LOOKUP_GAP_MS = 120;
let nextLookupAt = 0;
function paced<T>(fn: () => Promise<T>, urgent = false): Promise<T> {
  // the song you pressed play on doesn't wait behind a page's worth of lookups (Discover Weekly looks up 50)
  if (urgent) return fn();
  const now = Date.now();
  const at = Math.max(now, nextLookupAt);
  nextLookupAt = at + LOOKUP_GAP_MS;
  return sleep(at - now).then(fn);
}

/**
 * One Deezer API call, paced (see LOOKUP_GAP_MS). Deezer answers its rate limit ("Quota limit exceeded", code 4)
 * with a 200 and an `error` object instead of results; that is waited out and tried again, and any other failure
 * throws, so it is never read as "Deezer doesn't have this song".
 */
async function deezerGet(path: string, urgent = false): Promise<any> {
  for (let attempt = 0; ; attempt++) {
    const r = await paced(() => getJson(`https://api.deezer.com/${path}`), urgent);
    if (!r?.error) return r;
    if (r.error.code === 4 && attempt < 3) {
      await sleep(2_000 * (attempt + 1));
      continue;
    }
    throw new Error(r.error.code === 4 ? 'Deezer is busy, try again in a moment' : `Deezer: ${r.error.message ?? 'error'}`);
  }
}

/** One Deezer song search (see deezerGet for errors). */
async function deezerSearch(q: string, urgent = false): Promise<any[]> {
  return (await deezerGet(`search?${qs({ q, limit: 10 })}`, urgent))?.data ?? [];
}

/**
 * Whether a Deezer clip link has run out. Preview links are signed (`hdnea=exp=<unix seconds>~…`) and stop working
 * after a while, so one kept with a chart (the app and the Hub hold charts for up to hours) has to be looked up again.
 * A link with no expiry in it is taken as good.
 */
export function previewExpired(url: string, now = Date.now()): boolean {
  const m = /[?&~=]exp=(\d+)/.exec(url);
  return !!m && Number(m[1]) * 1000 < now + 60_000;
}

/** What a Deezer lookup found: link for deemix, 30s clip, explicit flag and the album's cover art. */
export interface DeezerFound {
  link?: string;
  preview?: string;
  explicit?: boolean;
  cover?: string;
}

/** How many of the artist's own releases (newest first) the catalog fallback opens, at most. */
const CATALOG_ALBUMS = 4;

/**
 * Look a song up on Deezer: link for deemix, 30s preview clip and explicit flag.
 *
 * 1. Deezer's song search, "Artist Title". Among the hits by the right artist, the same title wins, and one with a
 *    clip wins over one without. Only the same song counts: another song by the artist would send deemix the
 *    wrong song.
 * 2. When that has no song with the same title, the artist's catalog: Deezer's song search lags behind its catalog,
 *    so a release from the last few weeks (exactly what Discover lists) is often on Deezer, with a clip, but not in
 *    search yet (checked Nov 2026: "Don Toliver Party With The Boys" found nothing, the single was there). The
 *    artist's releases named like the song come first, then the newest few, and their track lists are searched.
 *
 * The strict `artist:"…" track:"…"` search isn't used: by Nov 2026 it found nothing for 40 of 40 chart songs.
 * Returns `{}` when Deezer doesn't have it; throws when Deezer couldn't be asked (offline, rate limited), so callers
 * can tell the two apart. `urgent` (a clip about to play) skips the pacing queue.
 */
export async function deezerLookup(e: { title: string; artist: string }, urgent = false): Promise<DeezerFound> {
  const artist = primaryArtist(e.artist);
  const title = e.title.replace(/\(.*?\)|\[.*?\]/g, '').trim();
  const wantTitle = norm(title);
  const wantArtist = norm(artist);
  const sameArtist = (t: any) => {
    const got = norm(t.artist?.name ?? '');
    return !!got && !!wantArtist && (got.includes(wantArtist) || wantArtist.includes(got));
  };
  const sameTitle = (t: any) => {
    const got = norm(String(t.title ?? '').replace(/\(.*?\)|\[.*?\]/g, ''));
    return !!got && !!wantTitle && (got === wantTitle || got.startsWith(wantTitle) || wantTitle.startsWith(got));
  };
  const score = (t: any) => (sameTitle(t) ? 2 : 0) + (t.preview ? 1 : 0);
  const result = (t: any) => ({
    link: t.link ?? (t.id ? `https://www.deezer.com/track/${t.id}` : undefined),
    preview: t.preview || undefined,
    explicit: typeof t.explicit_lyrics === 'boolean' ? t.explicit_lyrics : undefined,
    cover: t.album?.cover_medium || undefined,
  });

  let best: any;
  for (const t of (await deezerSearch(`${artist} ${title}`, urgent)).filter(sameArtist)) {
    if (!best || score(t) > score(best)) best = t;
  }
  if (best && sameTitle(best) && best.preview) return result(best);

  // not in search (yet), or only without a clip: look through the artist's own releases
  const found = await deezerCatalogLookup(artist, wantArtist, wantTitle, sameTitle, urgent);
  if (found && (found.preview || !best || !sameTitle(best))) return result(found);
  // another song by the artist is not this one: deemix would get the wrong song
  return best && sameTitle(best) ? result(best) : {};
}

async function deezerCatalogLookup(artist: string, wantArtist: string, wantTitle: string, sameTitle: (t: any) => boolean, urgent = false): Promise<any | undefined> {
  if (!wantArtist || !wantTitle) return undefined;
  const artists = ((await deezerGet(`search/artist?${qs({ q: artist, limit: 10 })}`, urgent))?.data ?? [])
    .filter((a: any) => typeof a?.id === 'number' && norm(a.name) === wantArtist)
    // Deezer has several artists with some names; the one with the most fans is nearly always the one on the charts
    .sort((a: any, b: any) => (Number(b.nb_fan) || 0) - (Number(a.nb_fan) || 0));
  const who = artists[0];
  if (!who) return undefined;
  const albums: any[] = (await deezerGet(`artist/${who.id}/albums?${qs({ limit: 50 })}`, urgent))?.data ?? [];
  const newest = [...albums].sort((a, b) => String(b.release_date ?? '').localeCompare(String(a.release_date ?? '')));
  const named = newest.filter((a) => sameTitle(a));
  const order = [...named, ...newest.filter((a) => !named.includes(a))].slice(0, Math.max(CATALOG_ALBUMS, named.length));
  let fallback: any;
  for (const a of order) {
    const tracks: any[] = (await deezerGet(`album/${a.id}/tracks?${qs({ limit: 100 })}`, urgent))?.data ?? [];
    const hit = tracks.filter((t) => sameTitle(t)).sort((x, y) => (y.preview ? 1 : 0) - (x.preview ? 1 : 0))[0];
    if (!hit) continue;
    // album track lists name the track's own artist; the album's artist is the one asked for
    const t = { ...hit, artist: hit.artist ?? { name: who.name }, album: hit.album ?? a };
    if (t.preview) return t;
    fallback ??= t;
  }
  return fallback;
}

/** Lookups for chart rows, kept 30 minutes by song (clip links run out, see previewExpired) so tabs share them. */
const lookups = new Map<string, { at: number; data: Promise<DeezerFound> }>();

/**
 * deezerLookup for a chart row that came without cover art or an explicit flag (Spotify's New Music Friday,
 * RadioWave, some Billboard rows). The same song on another tab, or opened again, reuses the answer; a failed
 * lookup is dropped so it can be tried again.
 */
export function chartLookup(e: { title: string; artist: string }): Promise<DeezerFound> {
  const key = songKey(e);
  const hit = lookups.get(key);
  if (hit && Date.now() - hit.at < 30 * 60_000) return hit.data;
  const data = deezerLookup(e);
  data.catch(() => lookups.delete(key));
  lookups.set(key, { at: Date.now(), data });
  return data;
}

const cache = new Map<string, { at: number; data: Promise<Chart> }>();
/** The last copy of each chart that loaded, shown (marked as older) when fetching it again fails. */
const lastGood = new Map<string, Chart>();

const shortTime = (d: Date) => d.toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });

/** One chart, kept for 30 minutes. `fresh` skips this app's copy (the Hub still answers from its own). */
export function getChart(source: ChartSource, g: Genre, fresh = false): Promise<Chart> {
  const key = `${source}:${g}`;
  const hit = cache.get(key);
  if (hit && !fresh && Date.now() - hit.at < 30 * 60_000) return hit.data;
  const got: Got = {};
  // a slow chart service shouldn't stall the whole Mix — give each 20s
  const data = Promise.race([
    FETCHERS[source](g, got),
    new Promise<never>((_, rej) => setTimeout(() => rej(new Error(`${CHART_LABELS[source]} timed out`)), 20_000)),
  ]).then(
    (c): Chart => {
      lastGood.set(key, c);
      return got.stale ? { ...c, asOf: `${c.asOf ? `${c.asOf} · ` : ''}couldn't refresh, showing the Hub's copy from ${shortTime(got.stale)}` } : c;
    },
    (err) => {
      cache.delete(key);
      const old = lastGood.get(key);
      if (!old) throw err;
      return { ...old, asOf: `${old.asOf ? `${old.asOf} · ` : ''}couldn't refresh (${String((err as Error)?.message ?? err)}), showing the last copy` };
    },
  );
  cache.set(key, { at: Date.now(), data });
  return data;
}

/**
 * Aggregate every live chart for a genre: songs score higher the more charts they're on and
 * the higher they rank there (Borda-style), so cross-platform hits float to the top.
 */
export async function getMix(g: Genre, sources: ChartSource[] = sourcesFor(g), fresh = false): Promise<{ entries: ChartEntry[]; failed: { source: ChartSource; reason: string }[]; used: ChartSource[] }> {
  const results = await Promise.allSettled(sources.map((s) => getChart(s, g, fresh)));
  const map = new Map<string, ChartEntry & { score: number }>();
  const failed: { source: ChartSource; reason: string }[] = [];
  const used: ChartSource[] = [];
  results.forEach((r, i) => {
    if (r.status === 'rejected') return failed.push({ source: sources[i], reason: String(r.reason?.message ?? r.reason) });
    if (!r.value.entries.length) return;
    used.push(sources[i]);
    const n = Math.min(r.value.entries.length, 100);
    for (const e of r.value.entries.slice(0, 100)) {
      const key = songKey(e);
      const pts = 1 + (n - e.rank + 1) / n;
      const cur = map.get(key);
      if (cur) {
        cur.score += pts;
        cur.sources.push(...e.sources);
        cur.cover ??= e.cover;
        cur.deezerLink ??= e.deezerLink;
        cur.preview ??= e.preview;
        cur.explicit ??= e.explicit;
      } else map.set(key, { ...e, sources: [...e.sources], score: pts });
    }
  });
  const entries = [...map.values()].sort((a, b) => b.score - a.score).slice(0, 100).map((e, i) => ({ ...e, rank: i + 1 }));
  return { entries, failed, used };
}
