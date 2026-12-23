# Wavelength Hub

The server half of Wavelength (see the root `CLAUDE.md` for the app and the shared house rules). Node 22.18+ runs the
TypeScript directly, Fastify serves it, and the database is Node's built-in `node:sqlite`.

## Commands

| Command | What it does |
|---|---|
| `npm test` | Every `test/*.test.ts` with Node's own test runner (not Vitest), about 2 minutes |
| `node --disable-warning=ExperimentalWarning --test test/dj.test.ts` | One test file |
| `npm run typecheck` | `tsc` |
| `npm run dev` | The Hub on http://localhost:7780, data in `hub/data/` |

Lint runs from the repo root (`npm run lint` covers `hub/src` and `hub/test`). `npm run check` in the root runs all of it.

## Rules that bite

- **No build step**, so only erasable TypeScript: imports end in `.ts`, no `enum`, no constructor parameter
  properties, no namespaces (`erasableSyntaxOnly`).
- **Schema changes are new migrations** appended to `MIGRATIONS` in `src/db.ts`. Never edit a shipped one.
- **Every route checks who's asking.** `req.auth` is set by the `preHandler` hook in `src/app.ts` from the device
  token. Admin routes start with `need(req, '<permission>')` (`src/roles.ts`); `test/admin.test.ts` checks that
  members, kids and anonymous callers are refused on every `/api/admin/*` route. Kids get kid-safe answers
  (`src/kidSafe.ts`).
- **Don't fetch arbitrary addresses for a non-admin.** Outgoing requests to a user-supplied URL go through
  `src/netGuard.ts`, which refuses the home network.
- **Secrets never reach the log.** The request serializer in `src/app.ts` redacts tokens and passwords in URLs
  (`redactUrl` in `src/http.ts`); add any new query parameter that carries a secret to `SECRET_PARAMS` there.
- Tests build a whole Hub in memory with `makeHub()` from `test/helpers.ts` and call it with `app.inject(…)`.
  Outside services (Deezer, Anthropic, Plex…) are passed in as fakes through `makeHub`'s options; tests never
  touch the network.

## Where things are

- `src/app.ts` builds the server and registers every route file in `src/routes/`.
- `src/catalog.ts` and `src/subsonicCatalog.ts`: the music catalog, served to the app as a Subsonic API.
- `src/dj/`: the AI DJ (`agent.ts` the loop, `provider.ts` the Anthropic call, `tools.ts` its tools,
  `settings.ts` models and prices). Docs: `docs/AI-DJ.md`.
- `src/routes/mcp.ts`: the MCP server, so Claude and other assistants can use the Hub. Docs: `docs/HUB.md#mcp-server`.
- Admin and API docs: `docs/HUB.md` (the API section lists every route; add new ones there).
