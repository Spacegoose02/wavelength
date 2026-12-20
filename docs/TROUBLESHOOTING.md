# Troubleshooting

Real problems we've hit, what caused them, and the fix. Search this page for the error text first.

## Development

| Symptom | Cause | Fix |
|---|---|---|
| `tauri dev` crashes: `EBUSY: resource busy or locked, watch '…\target\…\tonearm_lib.dll'` | Vite's file watcher scanned `src-tauri/target` while Rust held a lock | Already fixed: `vite.config.ts` ignores `**/src-tauri/**`. If it returns, check that setting. |
| Blank/black window, or "This page hit an error: X is not defined" right after editing | Hot reload loaded a file mid-edit (e.g. a component used before its import was saved) | **Ctrl+R** / the **Reload app** button. Not a code bug if a fresh load works. |
| `Port 1420 is already in use` | Another `tauri dev` (or a stale Vite) is running | Close it, or find the process on port 1420. |
| `cargo` error: `failed searching for potential workspace … invalid potential workspace manifest C:\code\Cargo.toml` | A stray (empty) `Cargo.toml` in a parent folder | Delete it. Cargo walks up the tree looking for workspaces. |
| Rust build: `link.exe not found` / MSVC errors | Visual Studio C++ Build Tools missing | Install the VCTools workload (see DEVELOPMENT.md). |
| A request works in the app but not in the browser preview | CORS — the browser can't call that server | Expected. Test server features in the app. |
| "Audiobookshelf: NetworkError when attempting to fetch resource" (or "Failed to fetch") on Home in a browser | The page called Audiobookshelf itself and the browser blocked it: the Hub's address wasn't in Audiobookshelf's **Allowed CORS Origins**, Audiobookshelf is `http://` under an `https://` Hub, or its address only works from the Hub's network | Fixed (unreleased): an Audiobookshelf kept on the Hub goes through the Hub in a browser (`hub/src/routes/absRelay.ts`), and Home only shows a small line when it fails. Update the Hub too. For an Audiobookshelf added only on the device, **Save to Hub**, or add the Hub's address under Allowed CORS Origins |

## Android build

| Symptom | Cause | Fix |
|---|---|---|
| `Failed to create a symbolic link from …libtonearm_lib.so` | Windows Developer Mode off | Settings → System → For developers → Developer Mode on |
| Gradle: `java.io.IOException: Unable to establish loopback connection` | Java's Unix-socket pipe fails under an 8.3 short TEMP path (`C:\Users\ABCDEF~1\…`) | Set `TEMP`, `TMP` and `JAVA_TOOL_OPTIONS=-Djdk.net.unixdomain.tmpdir=C:\gradletmp` (see DEVELOPMENT.md) |
| `sdkmanager --licenses` ignores piped "y" | Newer sdkmanager reads the console directly | Run it interactively, or write the license hash files in `$ANDROID_HOME/licenses/` |
| APK won't install over the old one ("package conflicts") | Signed with a different key, or `versionCode` not higher | Sign with the original `wavelength-release.jks`; bump `version` in `tauri.conf.json` |
| Feature works in debug but not release | R8 stripped something called from JS/reflection | Add a keep rule in `app/proguard-wavelength.pro`; inspect with `apkanalyzer dex packages` |

### Visualizers stutter on an Android TV box

Cheap boxes (onn, Fire TV stick) draw the visualizers on their CPU. The app picks **Low** visualizer quality on a TV
automatically; if it still stutters, check **Settings → Themes & critters → Visualizer → Quality** isn't set to
Medium or High, try a lighter scene (Mirror spectrum or Pulse rings rather than Starfield or the critters), or set
**Motion** to **Less motion**. See [Visualizer quality](USER-GUIDE.md#visualizer-quality).

## Connecting to servers

| Symptom | Cause | Fix |
|---|---|---|
| Android: **"error sending request for url"** on every source; works on another phone | Android 17+ blocks local-network access without `ACCESS_LOCAL_NETWORK`; this also hits HTTPS domains that resolve to a LAN IP (split DNS) | Allow Wavelength's **Nearby devices / Local network** permission. Also check the device's **Private DNS** isn't bypassing your router's DNS. |
| Android: `http://` server unreachable | Cleartext blocked | Already allowed (`usesCleartextTraffic` true in `build.gradle.kts`) — check that wasn't reverted |
| Plex: works then 401s | Token changed / signed out | Copy a new X-Plex-Token |
| Audiobookshelf podcasts won't play | Podcasts need an episode play session (`/play/<episodeId>`) | Handled in `prepare()`; check ABS logs for the session error |
| Album page: **"Expected ':' after property name in JSON"** (or "Failed to execute 'close' on 'ReadableStreamDefaultController'"); an artist page with no albums; albums that come and go | Navidrome through the Hub's relay, Hub older than 0.17.4: the Hub passed on Navidrome's size for a gzipped reply but sent it unzipped, so the app read only that many bytes | Update the Hub. `hub/src/routes/relay.ts` leaves `content-length` off replies fetch() unzipped |
| SUB/WAVE tab: blank or errors | API URL wrong (no `/api` behind Caddy, or controller on `:7701`) | Settings → SUB/WAVE → set "API URL" explicitly; admin tabs need ADMIN_USER/ADMIN_PASS |
| SUB/WAVE: no song time | now-playing has `timestamp` (seconds), not `startedAt` | Handled by `swTrack()`; if SUB/WAVE renames fields, update it there |
| SUB/WAVE: DJ shows initials, not their picture | `/now-playing`'s `dj.avatar` is a path under the API (`/persona-avatar/<id>`); resolving it against the site root drops `/api` | Resolved with `sw.apiAbs()`. A DJ with no picture gets SUB/WAVE's 1×1 placeholder, which `Cover` treats as missing and shows initials |
| SUB/WAVE: co-host shows initials | An older SUB/WAVE sends `activeShow.guests` as names only, with no `id` or `avatar` | `sw.guestAvatar()` uses the guest's `avatar`, else `/persona-avatar/<id>`; with neither there is no picture to show |
| SUB/WAVE: Shows list has initials, not the hosts' pictures | `/schedule` gives each persona's `avatar` as `/persona-avatar/<id>` (under the API), unlike `/settings`, which gives the file name | `sw.avatarFor()` takes both. A host with no picture still shows initials: click the circle on the show (or DJs → Edit → Change picture) to upload one |
| SUB/WAVE: editing a DJ crashes the page (`object is not iterable … at new Set`) | Newer SUB/WAVE sends `/settings` → `tts.available` as an object (`{ kokoro: true, … }`), not a list | Read through `availableEngines()` in `sources/subwave.ts`, which takes either |
| SUB/WAVE: "Too late — already on its way to air" on cancel | The song was already handed to Liquidsoap and is playing | Expected; only songs still in the queue can be cancelled |
| SUB/WAVE: every LLM call fails (red ✗) after 10–20 s with thinking on | The **Longest answer** (`llm.maxOutputTokens`) is too small: the thinking counts toward it, so the reply is cut off and SUB/WAVE refuses it ("reply truncated at the output-token cap"). Open a failed call to see its error | Empty the **Longest answer** (SUB/WAVE then allows 4000 for talk, 8000 for picks). If the error is about memory or the runner stopping instead, `OLLAMA_NUM_PARALLEL` is too high for the GPU |
| SUB/WAVE: DJ latency far over the red line on Ollama, calls failing | A thinking model (Qwen 3.5) thinking before every line, agentic routes making several calls each, and several stations queueing on one Ollama | Station → **AI & voice** → **How fast the DJ answers** → **Make it fast**, then the Ollama settings in the user guide's "A slow DJ on Ollama" |
| TV: "No Hub found on this network" | The TV is on another network (guest Wi-Fi, a VLAN) or the Hub isn't on port 7780 | Put the TV on the same network, or type the address. The search only tries port 7780 on the TV's own /24 (`src-tauri/src/hubscan.rs`) |
| Phone can't open the QR code from **Sign in with a code** | The Hub's public address points somewhere the phone can't reach | Set `WAVELENGTH_PUBLIC_URL` to the address phones use. A Hub without it already gets the address the TV connected with (`phoneLink()`) |

## Playback

| Symptom | Cause | Fix |
|---|---|---|
| Visualiser flat / idle animation for one server | That host doesn't send CORS headers, so Web Audio can't read it | Expected fallback (`engine.ts` switches to the plain `<audio>`); audio still plays |
| Browse, a genre page (e.g. Christmas) or Albums: covers and artist pictures stay blank for up to half a minute, every time the app starts | Navidrome cover addresses carried the login with a new random salt each time the library loaded, so every cover had a new address on every launch and the webview's image cache never matched: each one was fetched (and, through the Hub, sized) again, six at a time | Fixed (unreleased): cover addresses use a fixed salt per source and login (not made from the password), so a cover keeps one address and loads from the cache after the first time (`src/sources/navidrome.ts` `cover`). The very first look at a page still fetches each cover once |
| A song shows BUF for a long time when started from a long playlist (Hub with Navidrome off), some rows without covers | The page asks the Hub for a cover per row, a browser opens only 6 connections to one host, and the song's stream waited behind covers the Hub was still making with ffmpeg (or failing to find, again on every look) | Fixed (unreleased): covers are made once per burst, misses are remembered, songs without a picture get their album's, and synced playlist songs ask for the album cover (`hub/src/subsonicCatalog.ts` `cover`, `src/lib/librarySync.ts` `fromHub`). Songs through the Hub relay also send CORS now, so they play on the Web Audio decks (EQ, visualiser, crossfade) instead of falling back to the plain `<audio>` |
| Up next (and the queue) shows initials ("IL", "BP") instead of covers for many songs, and credits like "BigXthaPlug;Loe Shimmy" | Songs from **Sounds like this**, sonic journeys and dead-zone saving (smart offline) that the name lookup missed were rebuilt from the Hub's bare fields: no cover, the raw artist tag, no stream until played | Fixed (unreleased): those songs are built like Navidrome's own (cover by song id, `A;B` shown as "A feat. B") (`src/lib/sonic.ts` `fromHit`). Songs already saved in a queue without a cover show their library album's (`src/lib/artwork.ts` `libraryAlbumArt`), and any leftover `A;B` credit is tidied on screen (`ArtistCredit`) |
| Downloaded songs won't play (`403` from `asset.localhost`, MediaError 4) | Asset-protocol scope didn't match the offline folder | Fixed by granting the folder at startup (`offline::allow_offline_dir`) and native path separators in `safe_rel` |
| Downloaded songs play for a moment then stop (Android only) | Tauri's asset protocol answers each Range request with at most ~1 MB (`206 Partial Content`), and Android's WebView never asks for the next range of an intercepted response | Fixed (unreleased): on Android, `offlinePlaybackUrl` (`store/offline.ts`) reads the whole file with one non-range request and plays it from a `blob:` URL. Desktop still streams from `asset.localhost`. |
| Every radio station (SUB/WAVE too) shows **BUF** for 30–45 s in the Windows app, while songs and the station's own web player start at once | Chromium 159 (WebView2, Edge) probes a live MP3 given to `<audio src>` until it holds about 1.45 MB before it plays (measured: `FFmpegDemuxer: created audio stream` at 39.7 s, after 1.45 MB). A 192 kbps station sends a burst of about 650 KB, then real time, so that's about 40 s. Not the network, not CORS: the plain element waits as long as a deck | Fixed (unreleased): radio plays through MediaSource (`src/player/liveStream.ts`, `openLiveFeed`): the app fetches the stream (through Rust in the app, so no CORS needed) and appends it to an `audio/mpeg` or `audio/aac` SourceBuffer, which starts with the first chunk and keeps only 30 s behind the playhead. Ogg, HLS and stations that won't answer fall back to `<audio src>`. 0.73.0's 4 s deck limit (`LIVE_DECK_WAIT_MS`) stays for that fallback |
| Equalizer has no effect on one server or radio station | That host doesn't send CORS headers, so the app plays it through the plain `<audio>` element, which bypasses Web Audio | Expected. The EQ panel shows a note while such a stream plays. Enabling CORS on the server (e.g. a reverse-proxy `Access-Control-Allow-Origin` header) makes the EQ and visualiser work on it |
| Radio shows only the station name, no song | The station sends no now-playing page and no ICY title in its stream (common for DJ mix / "sessions" stations); or, in a browser, no Hub is signed in | Sign in to a Hub in the browser. Check the stream: `curl -s -H 'Icy-MetaData: 1' -D - -o /dev/null --max-time 3 <stream>` should list `icy-metaint`; no header means no titles to read |
| Steering wheel / Bluetooth buttons do nothing (Android) | No native media session | Fixed in 0.4.1 (`MediaBridge.kt`). If a head unit still ignores it, check its own key-mapping settings and that something has played once (sessions become active on play) |
| Music stops as soon as the screen locks (Android) | Wry pauses the WebView when the activity pauses, and Android tells it the window is hidden; a paused / hidden WebView suspends `<audio>` | Fixed (unreleased): `MainActivity` keeps the WebView awake while a track is loaded (`PlaybackHost`, `onPause`). If it comes back after a Tauri/wry upgrade, check that wry still calls `setContentView(webView)` and that `MainActivity.setContentView` still wraps it |
| Music stops at the end of a song with the screen off, or a few minutes in (Android) | The phone's battery saver froze or killed the app, or the foreground service dropped out between tracks | `MediaPlaybackService` now stays in the foreground through track changes and holds wake + Wi-Fi locks. On Samsung, Xiaomi, Huawei, OnePlus and similar, also set Wavelength's battery use to **Unrestricted** (Settings → Apps → Wavelength → Battery) and remove it from "Sleeping apps" / "Deep sleeping apps"; see [dontkillmyapp.com](https://dontkillmyapp.com). Make sure the playback notification is allowed; swiping it away pauses the music |
| Lyrics belong to another song | LRCLIB (user-submitted) has a wrong or mislabelled entry, the file's tags or `.lrc` hold the wrong words (credit says "Navidrome"), or a wrong match was saved to the Hub's shared copy | **Wrong lyrics?** above the lyrics: pick another entry, search, paste, or mark "no lyrics". The pick wins over every source and replaces the Hub's copy. For Navidrome, also fix the tags / `.lrc` and rescan |
| Lyrics light up a line at a time, not word by word | Nobody has published word timing for that song: LRCLIB only has it for songs uploaded with a Lyricsfile, and most `.lrc` files have line times only. A copy of the lyrics the house's Hub saved before then also keeps winning | **Wrong lyrics?** lists LRCLIB's uploads and marks any "synced word by word": pick one and the Hub's copy is replaced too. Or save an enhanced LRC (`<00:12.40>word`) next to the song |

## Discover / downloads

| Symptom | Cause | Fix |
|---|---|---|
| Old songs in a genre chart | Source stopped updating (Deezer genre charts, several Billboard genre pages) | Freshness guard drops stale charts; if one slips through, check its date and remove it from `BY_GENRE` |
| A genre shows different charts than expected | It was customised in Settings → Discover (genre chip has a •) | **Reset to defaults** for that genre |
| Deezer artist/album page says "no such artist/album" | Deezer removed or merged the id | Search again; Deezer answers 200 with `{ error }` for dead ids |
| Discover preview buttons grey out ("No preview available") for songs Deezer does have | Older versions read Deezer's rate limit (`200 {"error": "Quota limit exceeded"}`) or a network blip as "no clip", and took the first hit by the artist even when it had no clip | Update. Lookups are paced, wait out the rate limit, and a failed one leaves the button to try again (its tooltip says why) |
| A preview fails with "Playback failed (code 4)" | Deezer's clip links are signed and run out; the charts, the Weekly Mix and Release Radar keep them for hours or days | Update: an expired link is swapped for a fresh one when it plays (`previewExpired()` in `charts.ts`, `freshPreview()` in `store/player.ts`) |
| A Discover / Discover Weekly preview sits on **BUF**, its clock past 0:30 (e.g. 0:34 of 0:30) | Playing a clip whose saved link had run out waited for a fresh one from Deezer behind every other lookup the page was making (Discover Weekly looks up 50), while the last song kept playing under the clip's title, its clock running on. A clip that stalled was also never given up on: the stall watch only ran with the dead zone cushion on, and then it kept waiting because the music server answered | Fixed (unreleased): the song playing stops as soon as you pick another; the clip's link lookup skips the queue and gives up after 8 s; a clip that waits at its end, or runs past its length, counts as ended; a clip stuck loading for 12 s is skipped (`isClip`, `clipOver`, `freshPreview`, `armStallWatch` in `src/store/player.ts`). The dead zone cushion no longer saves clips |
| "Skipped: Apple Music timed out / 504" | Apple's RSS service is down | Nothing to do; Mix uses the rest |
| "Skipped: 403 … rss.applemarketingtools.com" | Apple moved the feed to `rss.marketingtools.apple.com`; an older app or Hub refuses the redirect | Update both the app and the Hub |
| A chart shows 0 rows / "layout changed" | Site HTML changed (Billboard, RadioWave scrapers) | Update the parser in `charts.ts`; test against the live page |
| Downloads stuck at "Waiting" or "Downloading", or Downloads says **deemix has stopped moving** | deemix hung on one download, or restarted and left old items "in queue" | Downloads → deemix queue → **Cancel** the stuck one (or **Retry** it); or clear the queue on deemix's own page, or restart the deemix container (`docs/HUB.md`, "Following deemix downloads") |
| Clean versions stay at "Waiting for deemix" | They wait until deemix's queue is empty, and something in it is stuck or still downloading | As above. Each row says what it's waiting for; **Cancel** takes one out of the line |
| Clean versions say "Sent to deemix" and never change | Sent before this update, then the Hub restarted or deemix's list was cleared, so nothing has it any more | Update; they then say **Not in deemix's queue any more** and can be sent again (**Retry**, or **Download all**) |
| A request says "Download failed: deemix no longer has it in its queue" | deemix's list was cleared or deemix restarted before it finished | **Retry** in Inbox → To approve |
| Everything goes to yt-dlp instead of deemix | deemix not logged in (per-session login) | Settings → Downloads → deemix → ARL; **Test deemix** reports whether it's logged in |
| yt-dlp: "ffmpeg not found" | ffmpeg not on PATH for the running app | `ytdlp.rs::find_ffmpeg_dir` checks winget's Packages folder; install with `winget install yt-dlp.FFmpeg` |
| yt-dlp on the Hub: "module mutagen was not found" (or **Done · Saved without the cover inside the file**) | The Hub's yt-dlp runs on a Python without mutagen: an image from before 0.66, or your own `WAVELENGTH_YTDLP` | Pull the latest Hub image (it installs `py3-mutagen` and yt-dlp's other extras). For your own yt-dlp, `python3 -m pip install mutagen` where it runs. Until then the Hub saves the song without the embedded cover (`hub/src/ytdlp.ts::missingModule`) |
| yt-dlp to a NAS share fails | Not logged into the SMB share | Settings → Downloads → yt-dlp → network share username/password → **Test folder** |

## Merging albums and artists

| Symptom | Cause | Fix |
|---|---|---|
| **Merge** isn't in the select bar | Merging is for Hub admins (`library.edit`), and needs two or more ticked | Sign in to the Hub as an admin; tick at least two |
| "…isn't on a Navidrome server, so the Hub can't merge into it" | The first album ticked is only on Plex (or another server) | Tick a Navidrome album first; it's the target |
| Merged, but the albums still show separately after the rescan | Navidrome also tells albums apart by their MusicBrainz album id (and release date), and the files have different ones. The merge sets the year, but can't write MusicBrainz ids | Open the album, **Edit tags**, and fix it there; or clear the MusicBrainz album id with a tagger like MusicBrainz Picard. Check Navidrome's `PID.Album` setting |
| **Merge into…** isn't on an artist or album page | It's for Hub admins (`library.edit`), and only for artists and albums on Navidrome | Sign in to the Hub as an admin |
| **Merge into…** suggests nothing | Nothing else in the library has a name close enough | Type part of the other name in the box |
| An artist still shows after merging it | Before this fix, songs where they were only featured on someone else's album weren't retagged | Merge again: it now reads their appears-on albums too |
| Merge says *Nothing to change* but the artist is still listed | Their files carry a second, older copy of the artist tag (ALBUM ARTIST, ALBUMARTIST, ARTISTS) that the editor didn't read before this fix | Merge again: the editor now reads that copy and clears it |
| The same artist name shows twice side by side | One spelling uses a look-alike character, like the ordinal sign º for a degree sign ° in "98º" | They're joined now; to fix the tags for good, use **Merge into…** |
| Merged the wrong way round | The first one ticked is the target (with **Merge into…**, the one you picked is kept) | **Settings → Server → Tag edits → Undo**, then tick the right one first |
| "The Hub can't find …'s files in its music folder" | The Hub's music folder isn't the one Navidrome reads, or is read-only | See the tag editor's setup in `docs/HUB.md` (`WAVELENGTH_MUSIC_DIR`, `WAVELENGTH_NAVIDROME_MUSIC_DIR`) |

## Artist credits and unmatched songs

| Symptom | Cause | Fix |
|---|---|---|
| An artist shows as "Lil Wayne;Drake" instead of Lil Wayne feat. Drake | Navidrome splits artists on "; " with a space, not on ";" alone | **Library care → Unmatched songs → Split joined artists** writes Artist "Lil Wayne feat. Drake" and Album artist "Lil Wayne". New downloads are fixed by the Hub before the scan unless the tick box there is off |
| An artist shows as "Lil Durk;Lil Durk" or "Lil Durk Lil Durk" | The file names the same artist twice in one tag (some downloaders write the main artist again) | **Library care → Unmatched songs → Split joined artists** writes just "Lil Durk". New downloads are fixed by the Hub before the scan unless the tick box there is off |
| "Lil Wayne,Drake" or "Lil Wayne/Drake" isn't split | Commas and slashes can be part of a name ("AC/DC"), so they're only listed as **Maybe joined** | Filter **Maybe joined**, tick the wrong ones and set the Artist, or **Edit tags** one by one. Write "Lil Wayne feat. Drake" so Navidrome splits it with Lil Wayne as the main artist |
| "504 error" in Library care after **Fix titles** or **Split joined artists** (before 0.26.1) | The whole fix went to the Hub as one long request and the proxy in front of it gave up; the Hub usually kept writing | Update the app and Hub, then **Check again**: titles already fixed are skipped. Settings → Server → Tag edits shows what was saved and can undo it |
| **Unmatched songs** isn't in Library care | It's for Hub admins (`library.edit`) | Sign in to the Hub as an admin |
| Fixed songs still look the same | Navidrome shows new tags after its rescan, about a minute later | Wait for the rescan, then **Check again** |

## In-app updates

| Symptom | Cause | Fix |
|---|---|---|
| No Updates check in a dev build | `update_target` returns `none` for debug builds, so `npm run tauri dev` never offers updates | Test with a release build (Actions → Test builds) |
| "GitHub returned 403" on Check now | GitHub's API limit (60 requests an hour per IP, shared by everything on that network) | Wait an hour; automatic checks are every 6 hours so they rarely hit it |
| A new release isn't offered | Files not attached yet (Actions takes 15–25 min), it's a pre-release, or the tag isn't plain `vX.Y.Z` | Wait for the builds, tick **Include pre-releases**, or fix the tag |
| Android: "App not installed" after the prompt | APK signed with a different key than the installed app | Only release-signed APKs update; see RELEASING.md → signing |
| Android: button stays on "Allow installs from Wavelength" | **Install unknown apps** not switched on for Wavelength (some TVs hide it) | Turn it on in Android settings → Apps → Special access, or install the APK by hand |
| Portable exe: "can't replace …\\Wavelength.exe" | The exe sits in a folder you can't write to (e.g. Program Files) | Move it to a writable folder, or use the setup exe |
