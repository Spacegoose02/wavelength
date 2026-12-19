# Sources & integrations

Every external system Wavelength talks to, how, and what bites. All HTTP goes through
`lib/http.ts` → Rust (`tauri-plugin-http`), so CORS never matters inside the app.

## Library servers

The household's library is the **Wavelength Hub** (`hub/`, [HUB.md](HUB.md#your-music-server)): it serves the music
folder itself and speaks Subsonic, so the app reaches it with the same adapter as Navidrome (`navidrome.ts`, a source
marked `hubServed`, shown as **Hub**). Everything else in this section is optional: servers a household may already
run and bring in.

### Navidrome (optional) and the Hub's library — `src/sources/navidrome.ts`
- **Protocol**: Subsonic REST (`/rest/<method>?u=&t=&s=&v=1.16.1&c=Wavelength&f=json`). Token auth: `t = md5(password + salt)`, fresh salt per URL.
- **Also uses Navidrome's native API** for per-track play history: `POST /auth/login` → JWT, then `GET /api/song?_sort=play_date&_order=DESC` with header `x-nd-authorization: Bearer …`. Subsonic has no track-level history.
- Albums (`getAlbumList2`, paged by 500), artists, search (`search3`), internet radio, stars (`star`/`unstar`/`getStarred2`), playlists (`getPlaylists`, `createPlaylist`, `updatePlaylist` with repeated `songIdToAdd`/`songIndexToRemove`), scrobble, `startScan`.
- `prepare()` regenerates the stream URL (the token is salted per URL) — saved playlists depend on this.
- Cover art: `getCoverArt?id=<albumId or songId>`.

### Plex (and Plexamp) — `src/sources/plex.ts`
- Auth: `X-Plex-Token` header + a persistent `X-Plex-Client-Identifier` (`tonearm.plexClientId`). JSON via `Accept: application/json`.
- Music libraries = sections with `type === 'artist'`. Albums `type=9`, artists `type=8`, tracks via `/library/metadata/<id>/children`.
- Streams play the original file: `<server><Media[0].Part[0].key>?X-Plex-Token=…`.
- Playlists (what Plexamp shows): `GET /playlists?playlistType=audio`; create/add need a URI
  `server://<machineIdentifier>/com.plexapp.plugins.library/library/metadata/<ids,comma>`. Removing an
  entry needs its `playlistItemID`, not the track id.
- Artwork: `/photo/:/transcode?width=500&height=500&url=<thumb>`.

### Audiobookshelf — `src/sources/audiobookshelf.ts`
- Auth: `Authorization: Bearer <API key>`. Book and podcast libraries are kept separate (`mediaType`).
- Playback opens a **session**: `POST /api/items/<id>/play` (books) or `/play/<episodeId>` (podcasts) with `forceDirectPlay`. Audio files come back in `audioTracks[]` (`contentUrl` + `?token=`), multi-file books carry `startOffset`.
- Progress: `POST /api/session/<id>/sync { currentTime, timeListened }` every 15 s. Resume point = session `currentTime`.
- Progress per item/episode: `GET /api/me` → `mediaProgress[]`. When a book file or an episode plays to the end, one last sync at its full length makes the server mark it finished.
- Podcasts → Latest episodes: `GET /api/libraries/<podcast lib>/recent-episodes?limit=200` (each episode carries `libraryItemId` and `podcast.metadata.title`). Continue listening: `GET /api/me/items-in-progress` → podcast items with `recentEpisode`.
- Played / unplayed and book finished: `PATCH /api/me/progress/<itemId>[/<episodeId>]` with `{ isFinished: true }`, or `{ isFinished: false, progress: 0, currentTime: 0 }` to go back to the start; several at once with `PATCH /api/me/progress/batch/update` and an array of `{ libraryItemId, episodeId, … }`.
- A book's page: `GET /api/items/<id>?expanded=1` → `media.metadata.description`, `genres`, `publisher` and `media.chapters`.

## SUB/WAVE AI radio — `src/sources/subwave.ts`, `views/SubWave*.tsx`
Project: <https://github.com/perminder-klair/subwave>. Ports: web `:7700` (API mounted at `/api` behind Caddy), controller `:7701`, Icecast `:7702`.

- Public: `GET /now-playing`, `/state` (current/upcoming/history), `/schedule`, `/personas`, `POST /request` + `GET /request/:id`, `POST /like`, `/cover/:id`.
- Admin (HTTP Basic `ADMIN_USER`/`ADMIN_PASS`): `/dj/skip`, `/dj/say`, `/dj/skill`, `/dj/search`, `/dj/queue-track`, `/dj/queue-block`, `DELETE /dj/queue/:trackId`, `DELETE /dj/queue/block/:blockId`, `/jingles`, `/sfx`, `PUT /schedule`, `POST/DELETE /shows`, `POST/DELETE /schedule/override`, `GET /settings` (full show objects), `/stats`, `/listeners/connections`, `/likes`, `/likes/index`.
- Station admin (`views/SubWaveStation.tsx`): `GET /settings` and partial `POST /settings` (`personas` is the whole roster, `activePersonaId`, and `llm` / `tts`, which SUB/WAVE merges field by field; the speed panel sends `llm.reasoning`, `trackSelection`, `requestMatching`, `segmentRuntime`, `agentTimeoutMs`, `maxOutputTokens` and `numCtx`, clamped to SUB/WAVE's own bounds), `POST /settings/secrets` (keys by env name, blank = keep), `GET /settings/llm/models?provider=`, `DELETE /personas/:id`, `POST/DELETE /personas/:id/avatar` (`{ dataUrl }`, PNG/JPEG/WebP ≤ 300 KB: the app crops to a square JPEG), `GET /personas/community` + `POST /personas/community/:slug/install`, `GET /persona-avatar/:id` (public), `GET /dj/skills` + `POST /dj/skill-toggle { name, on }`, `GET /doctor/last`, `GET /doctor` (all checks, slow), the doctor's fixes (`SW_FIXES`), `POST /restart-mixer`, `GET/DELETE /archives`, `GET /archives/file/:date/:hour` (MP3), `GET/POST /stations`, `PATCH/DELETE /stations/:id`, `POST /stations/:id/activate` (202, then SUB/WAVE restarts to switch).
- **Personas are saved whole.** `savePersona()` loads the roster from `GET /settings` and merges the edit into its stored copy (`mergePersona`), so fields the app doesn't show (skills, music leanings, voice gain and speed…) survive. A new persona has no id; SUB/WAVE gives it one.
- **Through the Hub** (`/api/admin/subwave/<id>/…`): PATCH is passed on too, audio and zip answers are streamed back as they are (`subwaveAdmin` in `hub/src/upstream.ts`), and the doctor, model lists and archive files get a longer timeout (`subwaveTimeout`).
- **Copy from another SUB/WAVE** (`copyFrom`, Hub `POST /api/admin/subwave-copy/:from/:to` → `subwaveCopyStation`): `GET /backup/export` on one, `POST /backup/import` (the raw zip) on the other, then `POST /settings` with the target's own `station` and `stationDescription` again. A backup holds no API keys and no music server login (those live in `secrets.env` and `setup-config.json`), so the target keeps its own. It does hold `library.db`, which is keyed by song id, so both should use the same music (the Hub keeps Navidrome's ids). Audited as `subwave.copy`. If the restore is refused as too large (413, from SUB/WAVE's upload cap or a proxy in front of it), the Hub sends the backup again as several smaller ones (`restoreInParts`, `hub/src/zipSplit.ts`: members copied byte for byte, each piece with the manifest). A restore only writes what its zip holds, so the pieces add up: media first, then `settings.json`, then `library.db` alone. A piece still too big is halved, and a single file too big on its own is listed in `skipped`. The device-only path can't split, so it asks to move the logins to the Hub.
- **One station on air per SUB/WAVE.** Station profiles share one mixer and one Icecast, so only one is live; switching restarts SUB/WAVE. Several at once means several SUB/WAVE containers, each its own source.
- **Quirks** (all handled):
  - now-playing has `timestamp` (unix *seconds*) and `duration` but no `startedAt`; `/state` items have ISO `startedAt`. `swTrack()` normalises both.
  - Queue items are identified by `subsonic_id` (the `trackId` the cancel route expects). Block members carry `block: { id, label, index, size }`.
  - Saving a show **replaces** it — `upsertShow()` first loads the full object from `GET /settings` and merges, so fields the UI doesn't show (genres, playlists…) survive.
  - Titles often include track numbers (`"06 - Song"`); stripped for display.
  - Fields sometimes arrive as objects (`{ name }`) where text is expected — `txt()` copes.
- When something looks wrong, read the routes in the SUB/WAVE repo (`controller/src/routes/*.ts`, `broadcast/queue.ts`) rather than guessing.

## Radio — `src/sources/radio.ts`
- Directory: radio-browser.info (`/json/stations/search`, `/topclick`). Free, no key.
- Now playing, every 15 s (`watchNowPlaying` in `store/player.ts`): first the station's now-playing page (Icecast `/status-json.xsl` is guessed; understands AzuraCast and simple `{title, artist}` shapes; SUB/WAVE has its own endpoint), then the **ICY title inside the stream** (`streamTitle()`): request with `Icy-MetaData: 1`, skip `icy-metaint` bytes of audio, read one metadata block (`StreamTitle='…';`), hang up. Parser in `lib/icy.ts`; iHeartRadio streams pack tags into the title (`Artist - text="Song" song_spot="M" MediaBaseId=…`), which is cut to `Artist - Song`, or just the show name when the "artist" is the station code (`zc2485`). The apps read the stream directly through the Rust HTTP client; a browser can't (no CORS, `icy-metaint` not exposed), so it asks the signed-in Hub (`GET /api/radio/now-playing?url=`, `hub/src/radio.ts`). The Hub also covers old Shoutcast v1 servers that answer `ICY 200 OK`, which reqwest refuses. Whichever source gives a title first is kept for that play.
- Stations that send no titles (DJ mixes, many "sessions" streams) can only be named by audio fingerprinting; not built in.

## Downloads

### deemix — `src/sources/deemix.ts`
- Talks to the deemix web server (default `:6595`). `POST /api/addToQueue { url, bitrate }` (9 = FLAC, 3 = MP3 320, 1 = MP3 128), `GET /api/getQueue`, `GET /api/connect`.
- **deemix keeps login per session** — a fresh Wavelength connection is logged out. If `addToQueue` returns `NotLoggedIn`, Wavelength calls `POST /api/loginArl { arl }` with the ARL from Settings and retries.
- deemix answers HTTP 200 with `{ result: false, errid }` on failure — always check `result`.
- Search and browsing use Deezer's public API, no login: `/search/artist`, `/search/album`, `/search/playlist`, `/search` for results;
  `/artist/<id>` + `/top` + `/albums` + `/related` + `/playlists` for artist pages (`getDeezerArtist`); `/album/<id>` for album pages
  (`getDeezerAlbum`); `/playlist/<id>` for playlist pages (`getDeezerPlaylist`) — its embedded tracklist is cut short on big
  playlists, so the rest is paged from `/playlist/<id>/tracks?index=&limit=` (capped at 2,000). Private playlists return `{ error }`. Unknown ids come back as HTTP 200 with `{ error }` — check it. The album endpoint's embedded
  tracklist has no `album` object or `track_position`, so both are filled in from the album.
- Any deezer.com link works in `addToQueue`: song, album, playlist, or **artist** (deemix queues the whole discography).
- Explicit / clean: `lib/deezerVersions.ts` sets `version` on results from `explicit_lyrics`, `explicit_content_lyrics` (3 = edited) and the name, and pairs same-name releases in one list; **Clean only** filters on it.
- UI: `views/DeezerBrowse.tsx` (pages) inside the Deezer tab of `views/Downloads.tsx`. User-facing walkthrough: [USER-GUIDE.md](USER-GUIDE.md).

### yt-dlp (desktop only) — `src-tauri/src/ytdlp.rs`, `src/sources/ytdlp.ts`
- Backup when a song isn't on Deezer. Search = `yt-dlp -J --flat-playlist ytsearch25:<q>`; also accepts any URL yt-dlp supports.
- Download: `-x --audio-format <opus|m4a|mp3|flac> --embed-metadata --embed-thumbnail`, saved as `Artist/Album/Title.ext` (album defaults to "Singles") so Navidrome files it properly.
- Finds `yt-dlp.exe` in winget's Links folder and **ffmpeg in winget's Packages folder** (it isn't on PATH until a new login).
- SMB shares: `connect_share` logs in with the stored username/password before downloading.

## Discover charts — `src/sources/charts.ts`
Each source returns `Chart { entries, asOf }`. `getMix(genre, sources)` combines sources with Borda-style scoring
(songs on more charts, ranked higher, float up). **Every chart passes a freshness check** — if a source
can't prove it updated recently (21 days by default; RadioWave 35, iHeart R&B Hits 45), it's dropped.

| Source | How | Genres | Notes |
|---|---|---|---|
| Billboard | Scrape `billboard.com/charts/<slug>/` (DOMParser, `h3#title-of-a-story`), "Week of" date | Hot 100, Pop, Country, Rock | Rap, R&B/Hip-Hop, Dance and Latin pages are stale — not used |
| Apple Music | RSS `rss.marketingtools.apple.com/.../most-played/100/songs.json` (moved from `rss.applemarketingtools.com` in Oct 2026), filtered by genre name | all but EDM (Alternative = alternative or indie) | One shared fetch for all genres; the service has outages (504) |
| Deezer | `api.deezer.com/chart/0/tracks` | Top overall | Deezer's **genre** charts are frozen — don't use them |
| Deezer editors | `api.deezer.com/playlist/<id>`; fresh = newest `time_add`. Ids in `DEEZER_PLAYLISTS`: Radar Weekly `1282495565` (new releases, Fridays), Fresh Rap `6682665064` (daily), Fresh Pop `2228601362`, Fresh R&B `2021225582`, Metal Radar `1050179021`, Electronic Hits `1902101402`, New Dance `2249258602`, Global Dance Hits `706093725` | New, Rap, Pop, R&B, Rock, EDM | Includes 30 s `preview` URLs. To add one: the number at the end of a deezer.com playlist link, owned by a "Deezer … Editor" account |
| Spotify editors | Spotify's public embed page `open.spotify.com/embed/playlist/<id>` (`__NEXT_DATA__`, read by `src/lib/spotifyEmbed.ts`, shared with playlist import). New Music Friday `37i9dQZF1DX4JAvHpjipBk` | New | No dates on the page, so it's treated as live (Spotify replaces it every Friday). Spotify's Web API stopped serving its own editorial playlists to new apps in Nov 2024, so the API isn't an option; the embed page needs no login |
| RadioWave Monitor | Scrape `radiowavemonitor.com/pub_charts/r100_<n>.aspx` (1 Alt Rock, 4 Pop/Top 40, 6 Hot Country, 8 Big Rock, 9 Rhythmic) | several (Alt Rock is the Alternative genre's main chart) | ~2-week publishing lag; titles are UPPERCASE → title-cased |
| iHeartRadio editors | `us.api.iheart.com/api/v3/collection/user/312064750/collection/<id>` + `api/v3/catalog/tracks/<ids>`; freshness = `lastUpdated` | many | Playlist ids are in the `IHEART` map. To add one: take the id at the end of an iheart.com playlist URL |
| ~~Shazam~~ | — | — | Removed |
| Beatport, Traxsource | — | — | Cloudflare / 403 — apps can't read them. Don't scrape around bot checks. |

**Which charts a genre uses** is the user's choice: Settings → Discover stores `discoverCharts` (genre → ids)
in the settings store. `sourcesFor(genre, custom)` returns that pick, or the built-in `BY_GENRE` list. `chartsFor(genre)`
is what the picker offers: everything, except Billboard/Apple under genres they don't publish (`BILLBOARD`, `APPLE`).

**Where the pages come from.** Every chart page is read through `chartFetch()` (`src/lib/http.ts`). Signed in
to a Hub, that asks the Hub's chart cache (`GET /api/discover/fetch`, `hub/src/discover.ts`): one copy for
every device, refreshed by the Hub every 30 minutes while people use it, and the last good copy when the
source fails (Deezer's `200 {"error": "Quota limit exceeded"}` counts as a failure). Without a Hub, or with a
Hub older than this, it fetches directly as before. On top of that the app keeps each chart for 30 minutes
(**Refresh** skips that) and keeps the last copy that loaded, shown with a note when fetching again fails.

Previews: Deezer 30 s clips (`preview` on Deezer entries, or `deezerLookup()` on demand for others). Lookups
are paced (one starts every 120 ms, under Deezer's 50 per 5 s), wait out `Quota limit exceeded` and try again, and
throw when Deezer couldn't be asked, so only a real "not on Deezer" greys a button out. A lookup is a plain
"Artist Title" search (Deezer's strict `artist:"…" track:"…"` search found nothing for 40 of 40 chart songs by
Nov 2026); among hits by the right artist the same title wins, then one with a clip. Another song by the artist
doesn't count, since deemix would get the wrong song. Deezer's song search lags its catalog by weeks, so a new
release (most of Discover) often isn't found. When search has no same-titled song with a clip, the lookup asks for the
artist (most fans among exact-name matches), then their releases, and reads the track lists of releases named
like the song, then the newest few (`CATALOG_ALBUMS`). Clip links are signed (`hdnea=exp=<unix>`) and run out, so a
kept one past its time is looked up again: by Discover before playing, and by the player for any `preview` track
(`freshPreview()` in `src/store/player.ts`).

**Cover art**: Deezer, Apple and iHeartRadio send it with each song, Billboard for most rows. Spotify's embed page
(New Music Friday) and RadioWave send none, so Discover looks those rows up with `chartLookup()` (the same Deezer
lookup, plus the album's `cover_medium`; a release found through the catalog fallback brings its album's cover).
It runs two at a time, top of the chart first, skips rows the library check found with their own art, and stops
when the chart is left. Answers are kept 30 minutes by `songKey()`, so the Mix and the single charts share them, and
a kid profile's explicit check reuses the same answer. A song Deezer doesn't have keeps its initials.

**Around the charts** (`src/views/Discover.tsx`): `songKey()` names a song the same on every chart (main artist
plus title without brackets); `getMix` merges on it, and Not interested (`discoverHidden`) and Get all missing
(`src/lib/chartGets.ts`) keep songs by it. `chartKey()` names a chart for its movement history
(`src/lib/chartMoves.ts`; the Hub's `chart_history`, or localStorage without a Hub). "In your library?" goes
through `src/lib/discoverMatch.ts`: the Hub's whole-chart match first (`POST /api/discover/match`), then
`findInLibrary()` for whatever is left. See HUB.md "Discover".

### Release Radar — `src/sources/releaseRadar.ts`, `hub/src/radar.ts`
**Artists you play** (any device, no Hub): your top ~60 artists (Navidrome play counts + stars + local
history) → Deezer artist search → albums released in the last 42 days. Cached per day (`tonearm.releaseRadar`).

**Following** (Hub): the Hub calls `GET /artist/:id/albums?limit=50` for each followed artist every 12 hours,
one at a time, and `GET /artist/:id/related?limit=20` + `GET /search/artist?q=` for suggestions. Deezer's
`200 {"error": …}` answers count as failures. Details in [RELEASE-RADAR.md](RELEASE-RADAR.md).

## Discovery: Deezer, then ListenBrainz — `src/lib/listenBrainz.ts`, `hub/src/listenbrainz.ts`
Related artists and an artist's best-known songs (Song radio, Popular, Made for you, For you, the DJ's tools)
come from Deezer's keyless public API first. When Deezer throws or returns nothing for an artist, ListenBrainz
answers instead, also keyless:
- **Who**: MusicBrainz `GET /ws/2/artist/?query=artist:"…"`, exact normalised name (or the artist's hand-made
  match). One request a second, queued; a 503 "busy" is tried once more on the Hub.
- **Similar**: `GET https://labs.api.listenbrainz.org/similar-artists/json?artist_mbids=…&algorithm=session_based_days_7500_session_300_contribution_5_threshold_10_limit_100_filter_True_skip_30`
  → `[{ artist_mbid, name, score }]`. No CORS, so it's on the Hub's `/api/fetch` list.
- **Top songs**: `GET https://api.listenbrainz.org/1/popularity/top-recordings-for-artist/{mbid}` →
  `[{ recording_name, artist_name, release_name, length, caa_release_mbid, caa_id }]`.

Cached a day (Hub) or per session (app). No clips and no explicit flag: kids get no ListenBrainz songs.
Release Radar, charts and downloads stay on Deezer. See USER-GUIDE.md "When Deezer can't answer".

## Matching the same song across services — `src/lib/match.ts`
`findTrackOnSource()` searches a library for `artist + title`, compares normalised titles (dropping
`(feat…)`, `[Remaster]`, track numbers) and the **primary** artist (`"A Featuring B & C"` → `A`). Used for
"in your library?" in Discover, exporting playlists between servers, and queueing Plex tracks to SUB/WAVE.
