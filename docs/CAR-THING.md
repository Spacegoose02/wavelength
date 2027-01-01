# Car Thing

Spotify switched its Car Thing off, but the hardware still works. With [DeskThing](https://deskthing.app) on it and the
Wavelength app in `deskthing/`, it's a screen and remote for Wavelength: the cover, song and progress of whatever your
devices are playing, with a real dial for the volume.

<img src="screenshots/car-thing.png" alt="The Car Thing showing a cover, the song, a progress bar and the buttons" width="600">

The music doesn't play on the Car Thing. It keeps playing on your PC, phone or TV, and the Car Thing controls it.

## What you need

- A Car Thing, connected by USB to a computer (Windows, Mac or Linux) that runs DeskThing. It has no Wi-Fi, so it only
  works while it's plugged in to that computer.
- A [Wavelength Hub](HUB.md#install-on-unraid), and Wavelength signed in to it on the devices you play on. The Hub is how the
  Car Thing knows what's playing. Covers for songs in your own library need a Hub from this release or later.

## Set it up

1. **Put DeskThing on the Car Thing.** Install DeskThing on your computer, then follow its
   [flashing guide](https://wiki-astro.pages.dev/first-steps/flashing). This replaces Spotify's software. We haven't
   found steps for putting that back, and it no longer works anyway.
2. **Get the Wavelength app**, `wavelength-deskthing-v….zip`: build it (below), or download `wavelength-deskthing` from
   the newest [Car Thing run on GitHub](https://github.com/Spacegoose02/wavelength/actions/workflows/deskthing.yml).
   GitHub wraps downloads in a zip of their own, so unpack that one first; DeskThing wants the one inside.
3. **Install it:** in DeskThing, **Downloads → Upload App**, and pick the zip.
4. **Enter your Hub's address:** in DeskThing, **Apps → Wavelength → Settings → Hub address**, such as
   `https://hub.example.com` or `192.168.1.10:7780`.
5. **Sign in:** open Wavelength on the Car Thing. Scan the code with your phone and sign in as yourself (not with a
   family sign-in).
6. Play something in Wavelength on any device. It shows up within a couple of seconds.

A device shows up while Wavelength is open on it with **Settings → Account → Devices → Let my other devices see and
control this one** on.

## Buttons

| On the Car Thing | What it does |
|---|---|
| Dial | Volume of the device that's playing |
| Press the dial | Play or pause |
| Top buttons 1, 2, 3 | Previous, play or pause, next |
| Top button 4, or tap the device's name | Pick which device to show. Turn the dial to move, press it to pick |
| Tap the progress bar | Jump there |
| Back, and the small button on top | DeskThing's own: leave the app, or open its menu |

It follows whichever device is playing, unless you pick one. To use DeskThing's own music buttons with Wavelength too,
choose Wavelength as the audio source in DeskThing.

## When something's wrong

| You see | Do this |
|---|---|
| **Almost there** | Enter the Hub address in DeskThing's settings for Wavelength |
| **Couldn't reach your Hub** | Open the address in a browser on the computer that runs DeskThing. If that fails too, the Hub is off or the address is wrong |
| **That address answered with a web page** | It isn't the Hub, or a login page is in front of it: `/api/` and `/auth/` must skip tinyauth ([HUB.md](HUB.md)) |
| **No players open** | Open Wavelength on a device, signed in as the same person, with the switch above on |
| A waveform instead of the cover | Library covers need an updated Hub. Otherwise the song has no cover |
| The dial or buttons do something else | Tap the screen once, so the app gets the buttons |

To sign the Car Thing out, remove **Car Thing** under **Settings → Account → Your devices**. It then shows a new
code.

## Developer notes

`deskthing/` is a package of its own: `npm ci`, then `npm run check` typechecks, tests and builds
`dist/wavelength-deskthing-v<version>.zip`. Its version is in `package.json` and `deskthing/manifest.json` (the build
stops if they differ), apart from Wavelength's own.

- **`server/`** runs on the computer, inside DeskThing. `bridge.ts` pairs with the Hub (`POST /auth/device`, platform
  `deskthing`), asks `GET /api/ha/players` every 2 seconds and passes commands on; `index.ts` connects it to DeskThing.
  The sign-in is kept in DeskThing's data for the app, and is only ever sent to the Hub that gave it.
- **`client/`** is the page on the Car Thing. Everything it shows, covers included, comes through DeskThing, because the
  Car Thing has no network of its own. Its browser is **Chrome 69** (2018): esbuild converts the syntax, but newer
  browser features don't exist there. No flex `gap`, `inset`, `aspect-ratio`, `clamp()` or `structuredClone`.
- **On the Hub**, `deskthing` devices are controllers, like Home Assistant: never players themselves
  (`hub/src/routes/remote.ts`). Players don't send links to library covers, since those carry a login, so
  `GET /api/ha/players/:id/cover` finds the picture (`hub/src/playerCover.ts`).
- `build.mjs` packs the zip the way DeskThing's own packager does, without its dependencies.
