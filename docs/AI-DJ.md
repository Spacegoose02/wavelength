# AI DJ

A chat in Wavelength that knows your library. Ask it for a playlist, a mood, "more like this", or the albums you're
missing, and it searches, plays, queues and saves for you. It runs on the **Wavelength Hub** with your AI provider's
API key; the app never sees the key.

- [Setting it up (admins)](#setting-it-up-admins)
- [Using it](#using-it)
- [Web search](#web-search)
- [Costs and limits](#costs-and-limits)
- [Kids](#kids)
- [How it works](#how-it-works)
- [API](#api)
- [Adding a provider](#adding-a-provider)
- [Not yet](#not-yet)
- [The talking DJ](#the-talking-dj) and its [voices](#voices)
- [DJ mode](#dj-mode)
- [Ollama](#ollama): run the DJ on your own server

## Setting it up (admins)

Everything about the DJ is kept on the Hub and changed in the app under **Settings → AI DJ** (Hub admins only).

1. **Get an API key.** Sign in at [console.anthropic.com](https://console.anthropic.com), open **API keys**, and
   create one. Set a monthly spend limit there too: it's a backstop to the limits in Wavelength.
2. **Save the key.** In Wavelength, open **Settings → AI DJ**, paste it under **Provider and key** and press
   **Save key**. The key goes to the Hub, which keeps it sealed (AES-256-GCM, like the other server logins) and
   never sends it to a device. The page only shows its last four characters. Press **Test** to check the key and
   the model work; it doesn't use any tokens.
3. **Pick a model.** The default is **Claude Opus 5.6** (best picks). **Claude Sonnet 5.6** is about
   half the price and nearly as good; **Claude Haiku 5.5** is very cheap and fine for simple asks. **Claude Fable
   5.2** is Anthropic's most capable model, at twice Opus's price, which a DJ rarely needs. Opus 5.6 and Fable 5.2
   need your Anthropic organization to keep data for 30 days (the default); with zero data retention, pick
   **Claude Opus 5.5** instead. **How hard it
   thinks** (effort) trades quality for cost and speed; *medium* is a good start. **Other model id…** takes any
   model id; enter its prices so costs are counted.
4. **Set limits.** A **household limit** per month, and the **limit for each person** that people get when you turn
   them on (default $5). Leave a box empty for no limit.
5. **Turn it on.** Tick **Turn on the AI DJ for this Hub**, then switch it on for each person under **Who can use
   it** (or **Turn on for all grown-ups**). Each person's monthly limit can be changed there.

The DJ shows up in the app's menu (**AI DJ**, under Library on phones) for the people it's on for, within half an
hour, or straight away after reopening the app.

Turning the Hub switch off stops it for everyone at once; removing the key does too.

**Behind a reverse proxy** (Nginx Proxy Manager and friends): one message can take a minute or more while the DJ
works, and many proxies cut a request off after 60 seconds. Give the Hub's proxy host a longer read timeout, e.g.
in NPM → the Hub's proxy host → **Advanced**: `proxy_read_timeout 300s;`

### Advanced

- **When the model declines an answer, let Anthropic try another model.** On Claude Opus, Sonnet and Fable 5 and later (not
  Haiku) the Hub asks Anthropic to retry a declined answer on another model (`fallbacks: "default"`). On by default.
- **API address.** For a gateway or proxy that speaks the Anthropic API. Empty = Anthropic's own. Server-side
  fallback is off when an address is set.

## Using it

The DJ is **DJ Trash Panda**, a rave raccoon in headphones and shades (`src/components/TrashPanda.tsx`) whose
face sits next to each reply and bops while he works. Open **AI DJ** and type, or tap one of the ideas. Things it's good at:

- "Make me a 25-song road trip playlist" (it picks songs, checks which you have, and saves a playlist that follows
  you to every device: **Open the playlist** jumps to it).
- "Play something like what I listened to this week" / "Queue up some chill music for dinner".
- "Play the new Fontaines D.C. album next" (play now, next, or at the end of the queue).
- "Which Radiohead albums am I missing?" then "Get OK Computer": it compares Deezer's discography with your library,
  and asks the Hub for the albums you choose. With Autodownload they download straight away; otherwise they wait in
  the requests queue for an admin, as always.

With [web search](#web-search) on:

- "What are the top EDM hits right now? Play the ones I have."
- "Build me a new EDM mix from this setlist: https://…" (paste a festival, DJ set or tracklist page; it reads the
  songs off the page, finds the ones you have and plays or saves them, and can request the rest).

Chats are kept on the Hub per person: pick an earlier one from the list at the top, or **New chat**. A chat holds 40
messages; then start a new one. **This month** under the box shows what you've used of your allowance.

## Web search

Off until an admin turns on **AI DJ web search** under **Settings → Features** (feature `djWeb`; kids have their
own switch there, off by default). Then the DJ can use Anthropic's own **web search**
and **web fetch** tools: they run on Anthropic's side, so nothing extra runs on the Hub, and the Hub only adds them
to its request. Use it for what Deezer and the library don't know: today's charts and top hits, a festival or DJ
setlist, a playlist page someone pasted, news about an artist. Web fetch only opens links already in the chat (the
listener's own, or from a search).

- **Searches per step, at most** (default 3, under **Settings → AI DJ → Web**): `max_uses` on the search tool for each model call; web fetch gets the
  same number (at least 2). Each page read is capped at 20,000 tokens.
- **Price per 1,000 searches** (also under **Settings → AI DJ → Web**): $10 at Anthropic. Searches are counted from each call's usage
  (`server_tool_use.web_search_requests`) and added to the cost, so they count toward every limit. Pages read cost
  only their tokens.
- Models: every Claude model from 4.6 on (Opus, Sonnet, Haiku, Fable, Mythos, custom ids included) gets the newer
  tools (`web_search_20260318`, `web_fetch_20260318`); older ones and other names get the basic ones
  (`web_search_20250305`, `web_fetch_20250910`). It goes by the model's family and version (`claudeModel` in
  `hub/src/dj/provider.ts`), so a model that comes out later gets them without a Hub update.
- Your Anthropic organisation must allow web search and web fetch (Console → Settings → Privacy / Feature
  settings); if it doesn't, turn the switch off here.

## Costs and limits

The Hub counts the tokens of every call and works out the cost from the prices in the settings (US$ per million
tokens: input, output, cache read, cache write). These are estimates; your provider's bill is the real number.
List prices built in (December 2026):

| Model | Input | Output | Cache read | Cache write |
|---|---|---|---|---|
| Claude Opus 5.6 | $4 | $20 | $0.20 | $5 |
| Claude Sonnet 5.6 | $2 | $10 | $0.10 | $2.50 |
| Claude Haiku 5.5 | $0.10 | $0.50 | $0.01 | $0.125 |
| Claude Fable 5.2 | $8 | $40 | $0.20 | $10 |
| Claude Opus 5.5 | $4 | $20 | $0.20 | $5 |
| Claude Sonnet 5.5 | $2 | $10 | $0.10 | $2.50 |

Change a price in **Settings → AI DJ → Model** when your provider's prices change.

A message usually takes 2 to 6 model calls (the DJ searches, checks songs, then answers). The system prompt,
tools and earlier turns are cached, so later steps of a chat read most of it at the cache price. Sonnet 5.6 costs
about half of Opus 5.6 for the same chat, and a lower effort uses fewer tokens. After a few chats, **Settings →
AI DJ → Spending** shows what your household's use really costs, by model.

Limits are checked before every call, per calendar month (the Hub's time zone):

- **Each person's limit**: when it's used up, the DJ says so and stops for them until the 1st.
- **Household limit**: stops it for everyone.

A call already running finishes, so a limit can be passed by one call.

## Kids

Kid profiles are off unless an admin turns them on. When on, the DJ is told the listener is a child and keeps to
family-friendly music; the app also drops anything the kid filters hide (explicit songs, flags) from what the DJ
sees and plays, and the Hub leaves explicit releases out of Deezer results. A kid's download requests go to their
parents and the admins, as with the Request button.

## How it works

```
App (views/DJ.tsx, lib/dj.ts)            Hub (hub/src/dj/, routes/dj.ts)             Anthropic
  message ───────────────────────────▶  POST /api/dj/chat
                                         agent loop: call the model ───────────────▶  Messages API
                                         Hub tools run here          ◀───────────────  tool calls
  ◀── { status: 'tools', calls } ──────  app tools are handed back
  run them (search, play, save)
  results ───────────────────────────▶  POST /api/dj/chats/:id/tools
                                         …until the model answers
  ◀── { status: 'done', reply } ───────
```

- **Why split the tools.** The music lives with the app: each device reaches Navidrome and Plex with its own
  logins (or the Hub's relay), plays the songs and keeps the person's playlists. So **app tools** run in the app:
  `search_library`, `find_songs`, `library_albums`, `now_playing`, `play`, `save_playlist`, and `list_playlists` /
  `playlist_songs` (the person's Wavelength playlists plus the ones on their Navidrome / Plex). **Hub tools** run on
  the Hub: `listening_stats` (the plays table Rewind uses), `deezer_search`, `artist_discography`,
  `similar_artists`, `artist_top_songs` and `request_download` (the same code as `POST /api/requests`, at most 10
  per message).
- **Refs.** Songs, albums and playlists the app finds are given short refs (`t4`, `a2`, `p3`) that the model passes back to `play` and
  `save_playlist`. The app keeps them per chat while it's open; after a restart the DJ searches again.
- **The loop** (`hub/src/dj/agent.ts`): up to 12 model calls per message; the last one must answer without tools.
  Messages are stored exactly as the provider returned them and only appended to, so thinking blocks and the prompt
  cache stay valid. A declined answer (`refusal`) or a cut-off tool call is never run. If the provider fails, the
  chat is saved as it was and the next message carries on from there. If the app is closed while the Hub waits for
  it, reopening the chat finishes the calls.
- **Model calls** (`hub/src/dj/provider.ts`): the official `@anthropic-ai/sdk`, Messages API, adaptive thinking with
  the chosen effort, automatic prompt caching, `max_tokens` 16000, and server-side refusal fallback on the models
  that support it.
- **Storage** (`hub/src/db.ts` migration): `dj_access` (switch and limit per person), `dj_usage` (every call:
  model, tokens, cost), `dj_conversations` (the chats). Settings and the sealed key are in `hub_settings` under
  `dj.settings`. All of it is in Hub backups.

## API

All need a device token. Listener routes answer 403 with the reason when the DJ is off for the caller.

| Method | Path | |
|---|---|---|
| GET | `/api/dj` | `{ available, reason, model, web, spent, limit }`, for anyone signed in |
| GET | `/api/dj/chats` | your chats, newest first |
| GET | `/api/dj/chats/:id` | `{ chat, messages: [{ role, text, tools? }], calls, full }`; `calls` = tool calls waiting for the app |
| DELETE | `/api/dj/chats/:id` | delete a chat |
| POST | `/api/dj/chat` | `{ chatId?, message }` → `{ chat, status: 'done' \| 'tools', reply, calls?, full?, spent, limit }`; 402 when a limit is used up |
| POST | `/api/dj/patter` | Talking DJ: `{ previous?, next, name?, style? }` → `{ text, spent, limit }`, one or two sentences to read between songs. Needs the **Talking AI DJ** or **DJ mode** feature switch; low effort, counted against the allowance |
| POST | `/api/dj/station` | DJ mode: `{ kind?, ask?, previous?, recent?, name?, style?, talk? }` → `{ kind, title, songs, intro, spent, limit }`, the next segment. Needs the **DJ mode** feature switch |
| GET | `/api/dj/voice` | Talking DJ: `{ engine: 'device' \| 'kokoro' \| 'openai', voices, default, error? }` |
| POST | `/api/dj/speak` | Talking DJ: `{ text, voice?, speed?, style? }` → `audio/mpeg`; 409 while the voice is each device's own. OpenAI is counted against the allowance |
| POST | `/api/dj/chats/:id/tools` | `{ results: [{ id, content, isError? }] }` → same as above |
| GET | `/api/admin/dj` | settings (never the key, only `key: { set, hint }`), models and prices, people with their switch, limit and spend, this month's spend by model and day |
| PUT | `/api/admin/dj` | `{ enabled?, provider?, model?, effort?, baseUrl?, fallback?, prices?, householdLimit?, defaultUserLimit?, webMaxSearches?, webSearchPrice?, ollamaUrl?, ollamaModel?, ollamaContext?, quickProvider?: 'same' \| 'ollama', voice?: { engine?, kokoroUrl?, kokoroVoice?, openaiModel?, openaiVoice?, openaiPrice? }, apiKey?, openaiKey?, ollamaKey? }`; `''` removes a key |
| PUT | `/api/admin/dj/users/:userId` | `{ enabled?, monthlyLimit? }` (`null` = no limit) |
| POST | `/api/admin/dj/test` | `{ which?: 'chat' \| 'quick' }`: checks the chat's provider (or the one writing the short lines), no tokens used |
| GET | `/api/admin/dj/ollama` | `{ models: [{ name, tools, size }], error }`, the models on the saved Ollama server |
| GET | `/api/admin/dj/voice` | the voice list, as `/api/dj/voice` |
| POST | `/api/admin/dj/voice/test` | `{ voice?, text? }` → `audio/mpeg` in the saved voice; not counted against anyone |

Admin routes need `keys.manage` (admins). Changes are in the audit log (`dj.settings`, `dj.access`).

## Adding a provider

1. Write a `ProviderFactory` (see `anthropicProvider` in `hub/src/dj/provider.ts` and `ollamaProvider` in
   `hub/src/dj/ollama.ts`): `create()` takes the system prompt, tools and messages and returns the content, stop
   reason, model and token usage; `test()` checks the setup without spending.
2. Chats are stored in Anthropic's message format. A provider with its own format translates on the way out and
   back (as `toOllama` / `fromOllama` do), so chats carry on when an admin switches provider.
3. Add its name to `PROVIDERS` in `hub/src/dj/settings.ts` (and its models and prices to `MODELS` when it costs
   money), and pick the factory in `DjAgent.provider()` (`hub/src/dj/agent.ts`).

## Not yet

Ideas for later, roughly in order:

- Stream the reply word by word (the reply arrives whole now, with a progress line while it works).
- Let the DJ add songs to an existing playlist and to household playlists.
- Remember what each person likes between chats.
- A daily cost chart on the admin page (the API already returns `month.byDay`).
- Long chats: summarise older turns (compaction) instead of closing the chat at 40 messages.

## The talking DJ

With **Talking AI DJ** on in **Settings → Features**, people can turn on **Settings → Playback → Talking DJ**.
Every few songs (they choose how often, and a laid back, hype or trivia style) the app asks the Hub for a line
about the song that just played and the one coming up, a few seconds before it starts, then reads it while the
music dips. It only talks before songs the DJ itself queued (the AI DJ chat's **play**, and DJ mode's own
station, see below), never over music you picked yourself: see [Who's in charge](#whos-in-charge). Each line is one small, low-effort call (a fraction of a cent on the default model) counted against the
same monthly allowance as the chat.

**What the DJ calls you** (in the same section, shown even with talking off, and in the DJ mode panel) is the name
the lines and DJ mode's intros use; empty means no name. It's saved with your other settings, so it follows you
to your other devices.

### Voices

**Settings → AI DJ → Talking DJ voice** picks who reads the lines:

| Voice | Cost | Setup |
|---|---|---|
| **Each device's own voice** (default) | free | none. Windows, Android and the rest read it with their built-in text-to-speech voices |
| **Kokoro on your Hub** | free | run the Kokoro container next to the Hub (below). Natural-sounding voices; nothing leaves your server |
| **OpenAI** | about $15 per million characters, so a fraction of a cent a line | paste an OpenAI API key (platform.openai.com → API keys). The most expressive; with `gpt-4o-mini-tts` it acts out the laid back, hype or trivia style |

With Kokoro or OpenAI, the app sends each line to the Hub (`POST /api/dj/speak`) along with the next song's words,
and gets back an MP3 to play over the ducked music. The OpenAI key is sealed on the Hub like the Anthropic one and
never sent to a device. OpenAI audio is recorded with the DJ's other costs (model `openai:<model>`) and counts toward
every limit. Pick a **Default voice** and press **Hear it**; each person can choose another voice under **Settings →
Playback → Talking DJ → Voice**, or keep their device's own. If the Hub's voice fails (Kokoro stopped, OpenAI said
no), the device's voice reads that line instead, when the device has one.

The app asks the Hub which voice it has as soon as it starts (and again when you open DJ mode), and a line always
waits for that answer, so the very first intro is already in the Hub's voice. On phones the Android WebView only
plays sound that starts from a tap, so the DJ button and the panel's buttons unlock the DJ's audio when you press
them, and the DJ's MP3 plays through the player's own audio while music is playing. Android's WebView usually has
no working text-to-speech voice of its own, so on a phone the DJ needs Kokoro or OpenAI to be heard reliably.

**Running Kokoro.** [Kokoro-FastAPI](https://github.com/remsky/Kokoro-FastAPI) serves the open Kokoro-82M voice
model with an OpenAI-style API on port 8880. The CPU image is fine: a line takes a second or two.

- Docker Compose: uncomment the `kokoro` service in `hub/docker-compose.example.yml`. On the same network, the
  Hub's default address `http://kokoro:8880` just works.
- Unraid: **Docker → Add Container** with repository
  `ghcr.io/remsky/kokoro-fastapi-cpu:latest` and port 8880. Then set **Kokoro's address** to
  `http://<your server's IP>:8880`.
- Have an NVIDIA card? `ghcr.io/remsky/kokoro-fastapi-gpu:latest` with the GPU passed through is faster.
- Add `kokoro` to `WAVELENGTH_DOCKER_CONTAINERS` to start and stop it from **Settings → Server → Containers**.

Voices are named like `am_michael`: the first letter is the accent (a = American, b = British, …), the second
f or m, then the name. The pickers show them as "Michael (American, male)".

**New voices.** Kokoro mixes its voices: in **Settings → AI DJ → Voice**, type a blend into **Or blend voices**,
like `af_bella+af_sky` (half and half) or `af_bella(2)+af_sky(1)` (two parts Bella to one of Sky), and press
**Hear it**. A blend saved there becomes the default and shows up in everyone's voice picker as "Bella + Sky
(blend)". Kokoro can also load extra voice files (`.pt`): mount a folder of them over the container's voices folder
(`/app/api/src/voices/v1_0` in Kokoro-FastAPI) and restart it; they appear in the pickers by their file name.

## Ask out loud

A microphone sits next to the DJ chat's **Send** and DJ mode's **Go**. Press it, say what you want ("something for
a road trip", "more like this but slower"), and press it again (or wait: it stops after 15 seconds). The words go
to the DJ as if you'd typed them.

Who understands them is set under **Settings → AI DJ → Voice requests**:

| Choice | How | Cost |
|---|---|---|
| **Each device's own** (default) | The browser's speech recognition: Chrome, Edge and Safari have one; the Android app and some desktop builds don't, and say so | Free |
| **Whisper on your Hub** | The app records and sends it to `POST /api/dj/listen`; the Hub passes it to a Whisper server that speaks OpenAI's API | Free, nothing leaves your server |
| **OpenAI** | The same, to OpenAI's `gpt-4o-mini-transcribe`, with the OpenAI key from the voice settings | About $0.003 a minute, counted toward the AI DJ limits |

Whisper runs in its own container next to the Hub, for example speaches:

```yaml
  whisper:
    image: ghcr.io/speaches-ai/speaches:latest-cpu
    restart: unless-stopped
    volumes:
      - ./whisper-cache:/home/ubuntu/.cache/huggingface/hub
```

Set its address (`http://whisper:8000`) and a model (`Systran/faster-whisper-small` is a good start on a CPU; the
first request downloads it). The app asks for the microphone the first time you press it.

## DJ mode

With **DJ mode** on in **Settings → Features** (off by default, kids separately), people the AI DJ is on for get a
DJ Trash Panda button in the player (next to the other player buttons on a computer, in the mini player on phones,
and in Now Playing). On a phone with nothing playing yet, a **DJ mode** bar above the tabs starts it. On a computer
the panel floats above the player bar; on a phone it's a sheet over the bottom of the screen, on top of Now Playing
too, and **–** folds it into a pill above the mini player. Press it and the panel asks what to play first: **Mix it up**, a segment, one of your
playlists, or anything you type. Nothing plays until you choose. **Mix it up** starts the rotation at a random
segment. While the DJ picks songs and writes its intro (a few seconds, longer with a slow local model) the panel
says so and the buttons wait. From there DJ Trash Panda runs a station that keeps
going: a segment of about 12 songs, then the next, each introduced in the [DJ's voice](#voices) over the start of its
first song. **DJ loudness** in the panel (also in **Settings → Playback → Talking DJ**) sets how loud the DJ is next
to the music, up to 250%; the music dips under the voice more the louder it is.

| Segment | Where the songs come from |
|---|---|
| **Your favorites** | On Repeat and your own songs in the Daily Mixes |
| **New for you** | Songs in your library you've never played: first Discover Weekly's and the Daily Mixes' picks you have, then other songs by those artists (artists like your favorites), then artists you've never played, then deep cuts by artists you do play. At most two per artist. Discover's picks you don't have come after, to get. Without the Hub's list of the library (no scan login), just Discover Weekly and the Daily Mixes' songs from artists like yours |
| **Throwbacks** | Forgotten favorites and Time Capsule. Those need months of listening; until then, pressing Throwbacks has the AI pick older songs (10 to 30 years old) that fit what you play |
| **Top hits** | Deezer's worldwide chart (kid profiles: no explicit songs) |
| **Your playlist** | pick one of your playlists (Wavelength's or your server's): the AI picks some of its songs plus up to 12 it knows that fit its mood and artists, then the rest of the playlist. Every segment after builds on it, until you pick something else |
| **Your request** | type anything ("90s house", "something chill for cooking", "build me an EDM set"): the AI picks songs from the 250 you play most, plus up to 10 it knows that fit |

The station goes round favourites → new for you → throwbacks → top hits; tap a segment to jump straight to it (it plays that segment, or says why it can't), or type
in the box to change course. In the rotation, a segment whose songs aren't in your library (or that has nothing new) is skipped,
and the next one is asked for with three songs to go. When no segment has anything you have (or the AI DJ's
allowance is used up), the station keeps going with **More like <artist>**: songs from your library like the one
playing (song radio, `src/lib/songRadio.ts`), so it never just stops when the queue runs out.
The app finds a segment's songs the way Discover does (`src/lib/discoverMatch.ts`): songs that carry a track this
device can play go straight through, the Hub matches the rest at once against its list of the library
(`POST /api/discover/match`), and only songs it can't answer for are searched on your music servers one by one.
Songs a segment wanted that aren't in your library are listed under **N songs on <segment> you don't have** in
the panel (Top hits checks the chart's top 50), each with **Get** (deemix, or yt-dlp as a backup) or **Request**
for people without Autodownload, plus **Get all**. After Get, a row follows the download in deemix's queue
(**Waiting**, **Downloading 40%**, **Adding to library**, or **Failed · try again**, which sends it again) and
remembers it when the panel is folded or closed (`useSongSends`, `src/lib/radioGet.ts`). Get sends the Deezer link the
Hub suggested. A library file titled "50 - The Clash - Should I Stay or Should I Go" counts as The Clash's song (the
leading number and the song's own artist are dropped when matching). Songs DJ mode already played since you opened the app (up to 300) aren't repeated. Playing something else (a song in your library, an album, a playlist) stops DJ mode, even when that list
holds songs the station played (see [Who's in charge](#whos-in-charge)). A song you put in front
of the station's with **Play next** or **Add to queue** just plays and the station carries on after it. Songs are matched by
title and artist as well as their id, so a source handing back a copy of a song doesn't stop it. If nothing at all can
be found, not even songs like the one playing, the station replays its own earlier songs (**Encore**) rather than
let the music stop. There's no cap on how many songs a mix plays: it runs until you stop it. Asking for the next
segment never gives up while DJ mode is on: one that finds nothing tries again every 30 seconds, one that hangs (a
slow Hub or music server) is dropped after two minutes and asked again, and when the next songs arrive after the
queue already ran out they start playing (the player's `ranOut` flag; they used to sit behind a stopped player, so
the mix went quiet after its first dozen songs or so). **×** stops it
too, and **–** folds the panel into a small pill.

### Who's in charge

DJ Trash Panda only plays, and only talks, when you ask it to:

- **DJ mode** starts only from the raccoon button (the DJ Trash Panda station panel) once you pick a segment,
  **Mix it up**, a playlist or type a request. Nothing else starts it.
- **The AI DJ chat** plays music when you ask it for some; the Talking DJ may then talk between those songs.
- **Your own music wins.** Starting a queue yourself, anywhere (a song, album or playlist in your Library, Search,
  a mix, Radio, a remote or party), ends DJ mode, stops the DJ mid-sentence and brings the music back up, even when
  that list holds songs the station or the chat played. The Talking DJ never talks over a queue you started.
  **Play next** and **Add to queue** add to the DJ's queue instead, so the DJ carries on after them.

How: the player counts new queues (`queueId`, bumped by every `playTracks`) and records who started each one
(`queueBy`: `you`, `dj` for the chat, `station` for DJ mode; `src/store/player.ts`). DJ mode stops on any new queue
it didn't start (`startDjStation` in `src/lib/djStation.ts`); the Talking DJ only writes a line for a song DJ mode
queued or one in `djQueued`, the chat's songs, which a queue of yours empties (`src/lib/djVoice.ts`), and `hush()`
cancels a line being read. Until this change the station matched the new queue against its own upcoming songs, so an
album from your library holding songs it had queued kept it going, and the Talking DJ talked over any music.
Tested in `src/test/djTakeover.test.ts`.

**Cost.** Picking songs costs nothing: they come from the Made for you mixes (made once a day) and the chart.
Each segment's intro is one short, low-effort AI call (a fraction of a cent), and a request is one call that
also picks the songs. With **The DJ talks between songs** on (the default), DJ Trash Panda also
says a short line before every few songs inside a segment (**Every** in **Settings → Playback → Talking DJ**, 3 by
default), even with the Talking DJ setting itself off: one more short call per line. The line is written 75 seconds
before the song ends, so a slow local model has time; one still not ready 30 seconds into the song is dropped. At a
segment change the segment's intro takes its place. Turn the switch off for no AI calls at all except requests.

Code: `hub/src/dj/station.ts` (segments), `src/lib/djStation.ts` (finding the songs, queueing the next segment,
the intros), `src/components/DjStation.tsx` (button and panel).

## Ollama

The DJ can run on your own [Ollama](https://ollama.com) server instead of Claude: free, and nothing leaves your house
except web searches. Set it up under **Settings → AI DJ → Ollama**:

1. **Ollama's address**, as the Hub reaches it, e.g. `http://192.168.1.20:11434`. Ollama only listens on its own
   machine unless you set `OLLAMA_HOST=0.0.0.0` (`systemctl edit ollama` → `Environment="OLLAMA_HOST=0.0.0.0"`).
2. **Model**: the list comes from the server. Pick one that can use tools for the chat (qwen3.5:9b, qwen2.5:14b,
   llama3.1:8b…). Models that can't are marked: fine for the short lines, not for the chat.
3. Then either:
   - **Run the whole DJ on Ollama**: the chat, the talking DJ and DJ mode. No Anthropic key needed.
   - **Use Ollama for the talking DJ and DJ mode**: the chat stays on Claude (better at searching and building
     playlists), and the many short lines (between songs, segment intros, requests) cost nothing.
4. **Test** checks the server answers and has the model.

**Hardware.** A GPU with 8 GB runs a 9B model (Q4, about 6.5 GB) in a second or two per answer; a 14B model needs
about 9 GB and spills onto the CPU on an 8 GB card. On the CPU alone, short lines are fine but the chat is slow.
If other apps use the same Ollama with a different model, the first answer after a swap takes a few seconds longer.

**Context** (default 16,384 tokens) is how much of the chat the model reads (`num_ctx`). More uses more GPU memory.

**How it talks to Ollama** (`hub/src/dj/ollama.ts`): `POST /api/chat` with `stream: false`, the DJ's tools as
functions, `think: true` for the chat (dropped for models that can't think) and `false` for the short lines. Chats
are kept in the same format as with Claude, so switching provider carries on the same chats. Calls are recorded as
`ollama:<model>` at no cost.

**Web search.** Ollama can't search by itself. With **AI DJ web search** on (Settings → Features) and a key from a
free ollama.com account (ollama.com/settings/keys) saved under **Ollama → Web search key**, the Hub gives the model
`web_search` and `web_fetch` tools and runs them with ollama.com's web search API (`/api/web_search`,
`/api/web_fetch`). The key box is always in the Ollama section; the key is used while the whole DJ runs on Ollama. Only the Hub needs internet for that, not the Ollama server. At most three times **Searches per
step** per message. The key is sealed on the Hub like the others.
