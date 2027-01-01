# Wavelength

One music player for every self-hosted audio source. Two main packages in one repo, and a small one:

- **The app** (`src/`, React 19 + TypeScript 7 + Vite, wrapped by Tauri 2 in `src-tauri/`): Windows desktop and an
  Android APK (phone, tablet, TV). Almost every feature lives here.
- **The Hub** (`hub/`, Node 22.18+ + Fastify + SQLite, shipped as a Docker image): accounts, families, the music
  catalog and library, the AI DJ, sharing. It has its own `package.json` and `CLAUDE.md`.
- **The Car Thing app** (`deskthing/`, plain TypeScript built by esbuild): a DeskThing app that shows and controls
  your players through the Hub. Its own `package.json`; run `npm run check` in it. See `docs/CAR-THING.md`.

## Commands

Run `npm run check` before saying a change is done. It runs everything CI runs except the browser tests:

| Command | What it does |
|---|---|
| `npm run check` | App typecheck, lint, app tests, then the Hub's typecheck and tests (about 2 minutes, mostly the Hub) |
| `npm run typecheck` | `tsc`, strict mode, app only |
| `npm run lint` | Biome (`biome.json`) over the app **and** the Hub. Must have no errors and no warnings |
| `npm test` | Vitest, app tests in `src/test/` (about 10 s). One file: `npx vitest run src/test/player.test.ts` |
| `npm run e2e` | Builds, then the Playwright smoke tests in `e2e/` |
| `cd hub && npm test` | The Hub's `node:test` suite in `hub/test/` (not Vitest). One file: `node --test test/dj.test.ts` |

Install with `npm ci` in the root and in `hub/`. There is no ESLint and no formatter: TypeScript 7 isn't supported by
`typescript-eslint`, and the code is formatted by hand (two spaces, single quotes, lines up to about 120 characters).

## Where things are

- `docs/README.md` lists every doc. Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the model and
  [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md#where-to-look-when) for "where to look when…".
- Recipes for adding a source, chart, page, skin, visualizer, critter or Rust command: [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md).
- Before debugging, read [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md): most problems have been met once.
- Playback: `src/store/player.ts` (`loadCurrent`) and `src/player/engine.ts`. Live radio: `src/player/liveStream.ts`.
- Pages are `src/views/<Page>.tsx`; the router is `src/store/ui.ts` (no router library).
- Pages never call servers directly: they go through a `MusicSource` in `src/sources/`.

## House rules

- **Every change that a listener or admin would notice gets a `CHANGELOG.md` entry and a docs update in the same
  change.** The listener-facing docs are `docs/USER-GUIDE.md`; Hub admin docs are `docs/HUB.md`; the AI DJ is
  `docs/AI-DJ.md`. New entries go at the top under `## Unreleased` (create it if it isn't there).
- **The voice** (changelog, docs, UI text): plain words a listener understands, what changed for them first, then the
  code path in backticks. Short, friendly, and errors say what to do next ("Couldn't reach deemix. Check its URL in
  Settings"). See [docs/BRAND.md](docs/BRAND.md).
- **Straight apostrophes in code strings** (`don't`, never `don’t`); `src/test/wording.test.ts` fails otherwise. A
  string with an apostrophe uses double quotes: `"The stream didn't start"`.
- **Zustand selectors must return something stable.** A selector that builds a new array or object every render
  loops forever in zustand 5: use `useShallow`, or select the raw value and derive it with `useMemo`.
- **Call every hook on its own line.** `useA() && useB()` breaks React when the first value changes.
- Hook dependency lists are checked (`useExhaustiveDependencies` is an error). When leaving a dependency out on
  purpose, say why: `// biome-ignore lint/correctness/useExhaustiveDependencies: <reason>`.
- A comment says *why* when it isn't obvious; small functions; match the code around you.
- Nothing personal in code, comments, tests or screenshots: no real server addresses, tokens or names.
- Pages opened only now and then are lazy-loaded in `src/App.tsx` (`page(() => import(…), 'Name')`).
- Android: anything called only from JS needs a keep rule in `app/proguard-wavelength.pro`.

## Releases

Version lives in `package.json` and `src-tauri/tauri.conf.json` (keep them equal; MINOR for features, PATCH for
fixes). The steps and the release notes template are in [docs/RELEASING.md](docs/RELEASING.md).
