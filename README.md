<p align="center">
  <img src="docs/brand/hero.png" alt="Wavelength — Every source. One signal." width="100%">
</p>

<p align="center">
  <b>Your own music server and the player for it.</b><br>
  The Wavelength Hub serves your music folder; Plex, Audiobookshelf, SUB/WAVE and internet radio join in if you have them — with deemix &amp; yt-dlp downloads,<br>
  live charts, offline playback and 62 skins. Windows, macOS, Linux, Android phones/tablets, Android TV, and iPhone/iPad (TestFlight).
</p>

<p align="center">
  <a href="../../releases/latest"><b>Download the latest release</b></a> ·
  <a href="docs/README.md">Documentation</a> ·
  <a href="docs/BRAND.md">Brand</a> ·
  <a href="CHANGELOG.md">Changelog</a>
</p>

---

<p align="center">
  <img src="docs/screenshots/now-playing-hero.png" alt="Now Playing: a fox critter singing at the mic under spotlights, next to the song's lyrics lighting up word by word" width="88%">
</p>

## Why Wavelength

Wavelength is its own music server. Point the **Wavelength Hub** (one Docker container) at your music folder and
it scans it, streams it to every device, and keeps everyone's profiles, hearts, play counts and playlists. You don't
need Navidrome or any other music server. The app puts it behind one player with a Plexamp-style library and a
Winamp soul — the LCD, the spectrum bars, the skins.

Already run Plex, Audiobookshelf, SUB/WAVE or Navidrome? Bring them in too, and their albums, books and stations
join the same catalog. They're optional extras, never required.

| | |
|---|---|
| **Your own server** | The Hub reads your music folder, plays the songs (converting them on the fly for phones), and keeps hearts, plays, ratings, playlists, lyrics from your files and radio stations. Other Subsonic apps (Symfonium, Feishin…) can use it too. |
| **One catalog** | Your Hub's library, plus Plex or another server if you add one, merged into one library. The same album on two servers shows once, with source dots. Search covers every source at once. |
| **Everything that plays** | Music, audiobooks (with resume + progress sync), podcasts, internet radio (50k-station directory), and [SUB/WAVE](https://github.com/perminder-klair/subwave) AI radio. |
| **Discover** | Live charts per genre from Billboard, Apple Music, Deezer, RadioWave and iHeartRadio, combined into a "Mix" — and you pick which charts each genre uses. **Release Radar** finds new albums from the artists *you* play, and with a Hub you can **follow artists** (get notified of their new releases) and get suggestions of who else to follow. 30-second previews; one-click **Get** sends songs to deemix (yt-dlp as backup). |
| **Browse Deezer** | Search Deezer by artist, album, playlist or song, open an artist's full discography or an album's or playlist's tracklist, preview, and send a song, an album, a playlist or a whole discography to deemix. |
| **Playlists everywhere** | Playlists on your Hub, mixed-source playlists, and two-way sync with Plex (Plexamp) playlists if you add Plex. |
| **SUB/WAVE station control** | Run the whole station from Wavelength: on-air view, song requests, likes, queue/cancel songs, DJ controls, a paint-the-hours schedule editor, shows, DJs (personas), skills, the AI and voice settings, a health check, the hourly archive, station profiles and stats. |
| **Listening** | Lyrics that light up word by word as they're sung, a 10-band EQ with headphone correction for your model, a ♥ in Now Playing and the player bar, sleep timer, wake-up alarm, crossfade, AutoMix and volume levelling, "What's this song?", and keyboard shortcuts (press **?**). |
| **Everyone at home** | With a Wavelength Hub, each person gets a profile with their own settings, playlists and history. Families share a device through **Who's listening?** with switching PINs, and kid profiles get clean music and limits. |
| **Offline** | Download albums and playlists to the device and play with no connection. |
| **Built for every screen** | Desktop, phone (tab bar + mini player), tablets/car head units, and Android TV (D-pad navigation). Native Android media session: steering-wheel, Bluetooth and lock-screen controls. |
| **62 skins** | Neon synth (default), Winamp, Plexamp, Windows 95, MS-DOS, Game Boy Color, C64, CRTs, iPod, Aqua, Walkman, and the Omarchy palettes (Tokyo Night, Catppuccin, Gruvbox, Nord, …), Dracula, Monokai, Solarized, OLED black, High contrast, Sakura, Cyberpunk, neon skins (Outrun, Acid rave, Miami nights, Blacklight UV, Electric, Neon diner, Neon lime, Neon ice), ten laser skins (Laser grid in cyan, magenta, amber, green and violet, Laser show, Red laser, Green laser, Laser harp, Laser tag), eight nuclear skins (Reactor core, Meltdown, Radiation hazard, Fallout shelter, Uranium glass, Nuclear, Radium, Isotope), and holiday skins (Halloween, Thanksgiving, Christmas, July 4th, Valentine's Day) that can switch on by themselves each season. Critter visualizers (36 of them: a raccoon, shark, alien, grey alien, black or brown bear, moose, turtle, elephant, tiger, lion, panda, owl, T. rex, monkey, flamingo, gorilla, penguin, fox, axolotl, sloth, octopus, dragon, frog, bunny, red panda, turkey, opossum, capybara, crocodile, dolphin, goat, peacock, pangolin, bat or polar bear, as a boy or a girl, playing any of 21 acts: DJ, country, rapper, rocker, drums, theremin, synth, accordion, driver, coast driver, night driver, reactor, bongo, pianist, marimba, violinist, acoustic, surf rock, singer, taiko or disco) sing along, wear the skin's colours and dress for it: hazmat suits on Nuclear skins, laser visors, glow sticks, 8-bit shades, coder glasses and holiday hats. |

<p align="center">
  <img src="docs/screenshots/subwave.png" alt="SUB/WAVE on-air view" width="64%">
  &nbsp;
  <img src="docs/screenshots/phone.png" alt="Phone layout" width="22%">
</p>

<p align="center">
  <img src="docs/screenshots/discover.png" alt="Discover: live charts mixed across Billboard, Apple Music, Deezer and iHeartRadio" width="64%">
</p>

<p align="center">
  <img src="docs/screenshots/lyrics-word-by-word.png" alt="Lyrics lighting up word by word in Now Playing" width="64%">
</p>

<p align="center">
  <img src="docs/screenshots/deezer-artist.png" alt="Browsing an artist on Deezer: top songs and Get discography" width="64%">
</p>

<p align="center">
  <img src="docs/screenshots/skins.png" alt="Skin picker" width="64%">
</p>

## Install

Grab the files from the [latest release](../../releases/latest):

| Platform | File | Notes |
|---|---|---|
| Windows 10/11 | `Wavelength_x.y.z_x64-setup.exe` | Installer (recommended). A portable `Wavelength.exe` is attached too. If it's unsigned, Windows says "Windows protected your PC": click **More info → Run anyway**. |
| macOS 11+ | `Wavelength_x.y.z_universal.dmg` | Apple silicon and Intel. If it's unsigned, right-click → **Open** the first time. |
| Linux | `Wavelength_x.y.z_amd64.AppImage` or `.deb` | AppImage: `chmod +x` and run. Needs WebKitGTK 4.1 (Ubuntu 22.04+, Fedora 38+). |
| Android phone / tablet / TV | `Wavelength-x.y.z-android.apk` | One APK for arm64 + armv7. Allow "install unknown apps" for your file manager. On Android 17+ tap **Allow** for local-network access, or it can't reach your servers. |
| iPhone / iPad | TestFlight invite | Built and sent to TestFlight by each release once the Apple developer secrets are set; see [docs/IOS.md](docs/IOS.md). |

Then set up the Hub ([docs/HUB.md](docs/HUB.md): one Docker container with your music folder mapped to `/music`)
and sign in to it from the app. That's your music server; there's nothing else to install. If you also run Plex,
Audiobookshelf, SUB/WAVE or Navidrome, add them under **Settings → Sources** (each has a **Test connection** button).

After that, Wavelength tells you when a new version is out and installs it for you (**Settings → Updates**).

## Build it yourself

```bash
npm install
npm run tauri dev      # desktop app with hot reload
npm run tauri build    # Windows installer → src-tauri/target/release/bundle/nsis/
```

Android, prerequisites and every known build gotcha are in **[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)**.

## Documentation

Start at **[docs/README.md](docs/README.md)** — it's a map of the codebase written for whoever picks this up next:

- [Architecture](docs/ARCHITECTURE.md) — how the pieces fit, data flow, where state lives
- [Development](docs/DEVELOPMENT.md) — setup, run, build (desktop + Android), signing
- [iPhone app](docs/IOS.md) — Apple account, secrets, TestFlight
- [Sources & integrations](docs/SOURCES.md) — every server/API Wavelength talks to, and its quirks
- [Home Assistant](docs/HOME-ASSISTANT.md) — see and control what your devices play from Home Assistant
- [Car Thing](docs/CAR-THING.md) — turn a Spotify Car Thing into a screen and remote for Wavelength
- [User guide](docs/USER-GUIDE.md) — every feature as a listener sees it, with screenshots: lyrics, the EQ, critters, skins, podcasts and audiobooks, families and profiles, keyboard shortcuts and more
- [Adding features](docs/CONTRIBUTING.md) — step-by-step recipes (new source, chart, page, skin…)
- [Troubleshooting](docs/TROUBLESHOOTING.md) — symptoms → causes → fixes we've already hit
- [Releasing](docs/RELEASING.md) — versioning, building, signing, publishing
- [Brand](docs/BRAND.md) — name, logo, colours, type, voice

## License

[MIT](LICENSE). Wavelength is an independent project and isn't affiliated with Navidrome, Plex,
Audiobookshelf, SUB/WAVE, deemix, Deezer, Billboard, Apple, iHeartRadio or RadioWave. Use the download
features only for music you're entitled to.
