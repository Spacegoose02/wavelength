# Wavelength Hub

The Hub is **Wavelength's own music server**. It runs as one Docker container: map your music folder to `/music`
and it scans it, plays the songs to every device (and to other Subsonic apps), and keeps each person's profile,
hearts, play counts, ratings and playlists. It also gives Wavelength **user accounts, roles and admin-only
controls**. You don't need Navidrome or any other music server.

Plex, Audiobookshelf, SUB/WAVE and Navidrome are optional extras: if you already run one, the Hub can keep its login
and hand it to everyone's devices, and its music joins the same catalog. Why the Hub exists:
[USERS-AND-ADMIN.md](USERS-AND-ADMIN.md).

- [Your music server](#your-music-server)
- [Install on Unraid](#install-on-unraid)
- [Other Docker hosts](#other-docker-hosts)
- [First admin](#first-admin)
- [Single sign-on (tinyauth)](#single-sign-on-tinyauth)
- [Settings (environment variables)](#settings-environment-variables)
- [How signing in works](#how-signing-in-works)
- [Roles and permissions](#roles-and-permissions)
- [API](#api)
- [Security notes](#security-notes)
- [Backups](#backups)
- [Developing the Hub](#developing-the-hub)

## Your music server

A new Hub with a music folder is the music server from its first start (`ensureHubLibrary` in `hub/src/services.ts`,
called from `main.ts`). It adds a library named **Hub** that everyone's devices sign in to (they talk Subsonic to it,
so it's stored with kind `navidrome`, at the Hub's own address), turns on everything under
[Music catalog](#music-catalog) at once (`catalog.standalone`, the same switch as [Moving from
Navidrome](#without-navidrome)), and scans the folder 30 seconds later. Every song gets the Hub's own id. From then on:

- devices signed in to the Hub get the library under Settings → Sources as **Hub** ("Wavelength Hub"), with a login
  made for that device,
- the Hub plays the songs (converting them for phones and slow connections), answers browsing, search and covers,
  and keeps hearts, plays, ratings, playlists, play queues, bookmarks, radio stations and the lyrics in your files,
- rescans after downloads, tag edits and deletes are its own scans,
- **Settings → Server → Music catalog** shows what it found, and there's no Navidrome section to fill in.

Nothing else is needed. A Hub that was set up next to a Navidrome before this keeps using it until an admin turns
Navidrome off (see [Moving from Navidrome](#without-navidrome)); a Hub where an admin turned Navidrome back on stays
that way. A Hub without a music folder (`WAVELENGTH_MUSIC_DIR` empty) serves no music. Audited as
`catalog.hub_library`.

**Bringing in other servers.** Plex, Audiobookshelf and SUB/WAVE are added under Settings → Sources (an admin can
**Move to Hub** so everyone's devices get them) and join the same catalog. Navidrome or another Subsonic server can be
added on a device under Settings → Sources too. None of them are needed for the Hub to work.

## Install on Unraid

1. **Get the template.** Open Unraid's terminal (the `>_` icon, top right) and run:

   ```bash
   wget -O /boot/config/plugins/dockerMan/templates-user/my-wavelength-hub.xml \
     https://raw.githubusercontent.com/Spacegoose02/wavelength/main/hub/unraid/wavelength-hub.xml
   ```

2. **Docker → Add Container**, open the **Template** dropdown and pick **wavelength-hub** (under user templates).
3. Fill in:
   - **Appdata**: `/mnt/user/appdata/wavelength-hub` (the database and the secret key live here).
   - **Public URL**: the address people open in a browser, e.g. `https://hub.example.com`, the host
     you'll create in Nginx Proxy Manager.
   - **Single sign-on** can stay empty: you can turn it on in the app later
     ([Single sign-on](#single-sign-on-tinyauth)). Filling it in here (`true`, a **Proxy secret** from
     `openssl rand -hex 32` and your tinyauth username under **SSO admins**) works too, and locks those settings.
   - **Music share** can stay as is; the Hub doesn't use it until Phase 3 (downloads, tag editing).
   - **PUID/PGID** default to Unraid's `99`/`100` (nobody:users); the container fixes appdata ownership on start.
4. Apply. The log says `No accounts yet. Open …/setup` on a fresh Hub.

The image is `ghcr.io/spacegoose02/wavelength-hub:latest`, built by the **Hub** GitHub workflow from `main`.
After its first publish, make the package public (GitHub → profile → Packages → wavelength-hub →
Package settings → Change visibility) so Unraid can pull it without a registry login.

## Other Docker hosts

`hub/docker-compose.example.yml` has the same settings for docker compose. Or build it yourself from the
repo root (the image includes the app's web build): `docker build -f hub/Dockerfile -t wavelength-hub .`.

## In a browser

The Hub serves Wavelength itself: open `https://hub.example.com` in any browser. It asks you to sign in to
that Hub (password, or **Sign in with a code** for single sign-on: open the link it shows in another tab).
Everything works as in the app except downloading songs for offline play and running yt-dlp on the device.

- Deezer, the charts in Discover and Release Radar can't be called from a browser directly, so the Hub
  fetches them for signed-in people (`GET /api/fetch`, limited to those few public sites). Discover's charts
  come from the Hub's own copy (`GET /api/discover/fetch`) in the browser and the apps alike.
- Radio song titles sent inside a station's stream can't be read by a browser either, so the Hub reads them
  (`GET /api/radio/now-playing`).
- Music servers you add under **Settings → Sources** are reached from the browser, so give them addresses
  the browser can reach. When the Hub is on `https://`, they need `https://` addresses too (for example
  through Nginx Proxy Manager), because browsers block `http://` content on a secure page. Navidrome and Plex
  allow requests from other sites.
- **Audiobookshelf through the Hub.** An Audiobookshelf kept on the Hub (Settings → Sources, **Save to Hub**) is
  reached through the Hub in a browser: `/api/abs/<server id>/<Audiobookshelf path>` (`hub/src/routes/absRelay.ts`).
  The Hub makes the call with the person's API key (their own, or the shared one), so the page never talks to
  Audiobookshelf and its address only has to work from the Hub (a Docker name like `http://audiobookshelf:80` is
  fine). API calls sign in with the Hub token; covers and audio, which `<img>` and `<audio>` load without headers,
  carry a per-device key as `?k=` (sent with the server in `GET /api/me/services` as `relayKey`; signing the
  device out ends it). Only Audiobookshelf's `api/` and `s/` paths are passed on, and Range requests are, so
  seeking works. The desktop and Android apps call Audiobookshelf directly.
- An Audiobookshelf added only on this device (not on the Hub) is still called from the browser. Audiobookshelf
  only answers its own pages by default: in Audiobookshelf, open **Settings** and add the Hub's address (for
  example `https://hub.example.com`, no trailing slash) under **Allowed CORS Origins**. Until then it fails with
  "NetworkError when attempting to fetch resource" (Firefox) or "Failed to fetch" (Chrome). Saving it to the Hub
  avoids this.
- With single sign-on on, the page signs you in by itself when tinyauth already knows you (proxy sign-in), and
  otherwise offers **Sign in with tinyauth** next to the password. With OIDC, the button goes through tinyauth's
  login and comes back signed in. Put the whole page behind tinyauth or only its sign-in
  page, as you like ([Single sign-on](#single-sign-on-tinyauth)).

## First admin

Pick one:

- **Hub password:** open `https://hub.example.com/setup` and create the admin. This only works while the
  Hub has no accounts.
- **tinyauth:** put your tinyauth username in `WAVELENGTH_ADMINS` (or your admin group in
  `WAVELENGTH_ADMIN_GROUP`) with either OIDC (`WAVELENGTH_OIDC=true` and the `WAVELENGTH_OIDC_*` settings below) or
  proxy sign-in (`WAVELENGTH_SSO=true`, a `WAVELENGTH_PROXY_SECRET` and the proxy setup), then
  open `https://hub.example.com/auth/sso/link` once. tinyauth signs you in and the Hub creates your admin
  account. (On a Hub that already has an admin, do this in the app instead.)

Both can be used together; local passwords stay useful for kids without a tinyauth account and as a way
in if the proxy is down.

## Single sign-on (tinyauth)

Wavelength signs people in two ways, and every device offers both: **Sign in with tinyauth** (single sign-on) or a
**username and password**. The Hub can reach tinyauth in two ways. Use either, or both:

- **OIDC** (OpenID Connect): the Hub is a client of tinyauth's OIDC server, with a client ID and secret. Nothing to
  change in your proxy. The simplest. See [Sign in with OIDC](#sign-in-with-oidc).
- **Proxy sign-in** (forward-auth): Nginx Proxy Manager asks tinyauth who you are and passes it to the Hub in
  headers. Needs the proxy config below. Its upside: with the whole site behind tinyauth, the web page signs in
  without a click.

Either way the rest is the same: who's an admin, **Make a profile for anyone tinyauth knows**, linking a tinyauth
name to a profile or a family ([Who signs in as whom](#who-signs-in-as-whom)), the "Who's listening?" picker,
switching PINs and **Stay signed in on this device**. Both match people by their **tinyauth username**, so someone
linked through proxy sign-in signs in with OIDC as the same person, and the other way round.

### Sign in with OIDC

You need tinyauth with its OIDC server turned on (tinyauth v4 or later; see tinyauth's own
[OIDC guide](https://tinyauth.app/docs/guides/oidc/)), and the Hub on a public `https://` address
(`WAVELENGTH_PUBLIC_URL`).

**1. Make a client in tinyauth.** Run tinyauth's `oidc create` command with a client name, for example
`docker run -i -t --rm ghcr.io/tinyauthapp/tinyauth:v5 oidc create wavelength`. It prints a client ID and a client
secret. Keep the secret somewhere safe: anyone with it can pose as the Hub to tinyauth. Then give the client the
Hub's redirect URI in tinyauth's settings (the client name in upper case in the variable names):

```
TINYAUTH_OIDC_CLIENTS_WAVELENGTH_CLIENTID=your-client-id
TINYAUTH_OIDC_CLIENTS_WAVELENGTH_CLIENTSECRET=your-client-secret
TINYAUTH_OIDC_CLIENTS_WAVELENGTH_TRUSTEDREDIRECTURIS=https://hub.example.com/auth/oidc/callback
TINYAUTH_OIDC_CLIENTS_WAVELENGTH_NAME=Wavelength
```

The redirect URI is always your `WAVELENGTH_PUBLIC_URL` followed by `/auth/oidc/callback`. The app shows it, ready
to copy. Restart tinyauth.

**2. In the app: Settings → Hub admin → Users → Single sign-on → Sign in with OIDC.**

- **Issuer URL**: tinyauth's address, e.g. `https://auth.example.com`. **Check the issuer** reads its
  `/.well-known/openid-configuration` from the Hub, so you know the Hub can reach it.
- **Client ID** and **Client secret**: from step 1. The secret is kept encrypted with the Hub's secret key and is
  never shown again, not in the app, the API or the audit log. To change it, type a new one; **Remove saved
  secret** clears it (and turns OIDC off).
- **Scopes** (default `openid profile email groups`) and **Username claim** (default `preferred_username`): leave
  them, unless you use another OIDC provider.
- **OIDC sign-in**: on, then **Save**. The Hub won't save it on until the issuer, client ID and secret are all set.
- **Who signs in** (button name, always-admins, admin group, making profiles) is shared with proxy sign-in.

Or set it in the container instead: `WAVELENGTH_OIDC=true`, `WAVELENGTH_OIDC_ISSUER`,
`WAVELENGTH_OIDC_CLIENT_ID` and `WAVELENGTH_OIDC_CLIENT_SECRET` (or `WAVELENGTH_OIDC_CLIENT_SECRET_FILE` for a
Docker secret). See [Settings](#settings-environment-variables). Ones set there are locked in the app.

**Check it:** open `https://hub.example.com/auth/sso/link?code=TEST-CODE`. You should be sent to tinyauth's login,
then back to "That code is wrong or has expired" or "There's no Wavelength account for … yet" (both good: the Hub
knew who you were).

**How it works.** The Hub uses the authorization code flow with PKCE (S256), `state` tied to the browser with a
cookie, and a `nonce`. It sends the client secret only to tinyauth's token endpoint, checks the ID token's
signature against tinyauth's published keys, and checks its issuer, audience, expiry and nonce. It reads groups
from the userinfo endpoint when the ID token leaves them out. The person is matched by `preferred_username`, not
`sub`, because tinyauth's `sub` changes if the client ID does. But the first OIDC sign-in into a profile or family
sign-in also keeps the provider's own id for that account (issuer, client ID and `sub`, `sso_oidc_pin`), and from
then on only that account gets in under the name: someone who later takes the same username at the provider is
refused ("isn't the account that was linked before"). A new issuer or client ID keeps the next account instead, and
changing or clearing the profile's SSO name in People starts over (`checkOidcPin` in `hub/src/sso.ts`). With a
provider where people pick their own usernames, still give admins by group rather than by name. The result is kept for 15 minutes in a signed,
HttpOnly cookie (`wl_sso`, only for `/auth/`), which the single sign-on pages read just as they read the proxy's
headers:

- **Apps** (desktop, Android, TV): **Sign in with tinyauth** pairs the device with a code, and opens
  `/auth/sso/link?code=…` in your system browser (a TV shows it as a QR code for your phone). That page sends the
  browser through tinyauth's login and back, and you press **Allow**. The app never sees your tinyauth password or
  any token from tinyauth; it gets its own device token, as with every other sign-in.
- **The web page**: **Sign in with tinyauth** goes to `/auth/sso/web`, through tinyauth's login, and back to the
  page signed in. The `wl_sso` cookie is used up then, so signing out doesn't sign you straight back in.
- **Linking tinyauth to a password profile** (Settings → Account → Link single sign-on) opens
  `/auth/sso/connect`, which also goes through tinyauth's login first.

If tinyauth uses a self-signed certificate, give the Hub its CA with `NODE_EXTRA_CA_CERTS=/path/to/ca.pem` (mount
the file into the container). "Couldn't reach the sign-in provider" means the Hub can't reach the issuer
address; "invalid_client" a wrong client ID or secret; "invalid_grant" usually a redirect URI that doesn't match.

### Proxy sign-in, 1. In the app: Settings → Hub admin → Users → Single sign-on

- **Sign in through the proxy's headers**: on.
- **Proxy secret**: press **Generate**, then **Save**. The proxy sends it as `X-Wavelength-Proxy-Secret` with
  tinyauth's identity headers. The Hub's port is also reachable on your LAN, and without the secret anyone there
  could talk to port 7780 directly and claim `Remote-User: admin`. Single sign-on stays off until there's a secret
  (or trusted proxy addresses).
- **Always admins**: your tinyauth username (comma separated for more). **Admin group**: a tinyauth group whose
  members are admins (optional).
- **Trusted proxy addresses** (optional): Nginx Proxy Manager's IP as the Hub sees it, an extra lock.
- **Make a profile for anyone tinyauth knows** (optional): off, you add people first (below) and strangers are
  turned away.
- **Button name**: what the sign-in button says, "tinyauth" unless you change it.

The same settings can come from the container's environment instead ([Settings](#settings-environment-variables)).
One set there wins and shows as locked in the app; an empty one leaves it to the app.

**Proxy setup** under the settings shows the proxy config below, with your secret and Hub address filled in, ready
to copy.

### Proxy sign-in, 2. In your proxy: pick a layout

In Nginx Proxy Manager: **Hosts → Proxy Hosts → Add**, domain `hub.example.com`, forward to your Unraid IP,
port `7780`, scheme `http`. On **SSL**, request a certificate and turn on Force SSL. Then **Advanced** → Custom
Nginx Configuration, with one of these. Replace the Hub's address (`192.168.1.10:7780`), tinyauth's
(`192.168.1.10:3000`), your auth domain and the secret.

Either way some paths must **not** go through tinyauth: the apps call `/api/`, `/auth/` and `/nd/` with their own
device token, and can't follow tinyauth's login page (they would get HTML instead of JSON). Share links (`/s/`),
Listen together guests (`/jam/`), invite links (`/invite/`) and the password pages (`/link`, `/setup`) are for
people who may have no tinyauth account. That is why the Hub differs from browser-only apps you put wholly behind
tinyauth.

**Whole site behind tinyauth** (like your other apps): the Wavelength page opens only through tinyauth and signs
you in by itself. Everything the apps and guests use skips it.

```nginx
# the Wavelength page and everything not listed below: tinyauth first
location / {
    auth_request /tinyauth;
    error_page 401 = @tinyauth_login;
    # who tinyauth signed in, passed to the Hub (these replace anything the browser sent)
    auth_request_set $tinyauth_user   $upstream_http_remote_user;
    auth_request_set $tinyauth_name   $upstream_http_remote_name;
    auth_request_set $tinyauth_email  $upstream_http_remote_email;
    auth_request_set $tinyauth_groups $upstream_http_remote_groups;
    proxy_set_header Remote-User   $tinyauth_user;
    proxy_set_header Remote-Name   $tinyauth_name;
    proxy_set_header Remote-Email  $tinyauth_email;
    proxy_set_header Remote-Groups $tinyauth_groups;
    proxy_set_header X-Wavelength-Proxy-Secret "paste-the-proxy-secret-here";
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_pass http://192.168.1.10:7780;   # the Hub
}

# the apps, share links, invites and password pages sign in their own way: no tinyauth
location ~ ^/(api|auth|nd|s|jam|invite)/|^/(link|setup)$ {
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_pass http://192.168.1.10:7780;   # the Hub
}

# ...except the single sign-on pages, which are tinyauth's
location ^~ /auth/sso/ {
    # the same lines as in "location /" above
    auth_request /tinyauth;
    error_page 401 = @tinyauth_login;
    auth_request_set $tinyauth_user   $upstream_http_remote_user;
    auth_request_set $tinyauth_name   $upstream_http_remote_name;
    auth_request_set $tinyauth_email  $upstream_http_remote_email;
    auth_request_set $tinyauth_groups $upstream_http_remote_groups;
    proxy_set_header Remote-User   $tinyauth_user;
    proxy_set_header Remote-Name   $tinyauth_name;
    proxy_set_header Remote-Email  $tinyauth_email;
    proxy_set_header Remote-Groups $tinyauth_groups;
    proxy_set_header X-Wavelength-Proxy-Secret "paste-the-proxy-secret-here";
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_pass http://192.168.1.10:7780;   # the Hub
}

location = /tinyauth {
    internal;
    proxy_pass http://192.168.1.10:3000/api/auth/nginx;   # tinyauth
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-Host $http_host;
    proxy_set_header X-Forwarded-Uri $request_uri;
}

location @tinyauth_login {
    return 302 https://auth.example.com/login?redirect_uri=$scheme://$http_host$request_uri;
}
```

Nginx Proxy Manager leaves out its own `location /` when the Advanced config has one, so this replaces it.

**Only the sign-in page behind tinyauth**: the Wavelength page opens without tinyauth and shows both sign-ins;
**Sign in with tinyauth** goes through tinyauth's login and comes back signed in. Use the `location ^~ /auth/sso/`,
`location = /tinyauth` and `location @tinyauth_login` blocks above, without the other two (NPM's own `location /`
does the rest).

If your existing tinyauth blocks differ (another tinyauth version, other paths), keep yours and only add the
`auth_request_set`/`proxy_set_header Remote-*` lines and the proxy secret header to the Wavelength locations.
Other proxies (Caddy `forward_auth`, Traefik `forwardAuth`) work the same way: forward auth on `/auth/sso/` (and,
for the whole site, on everything except the paths above), copy `Remote-User`, `Remote-Name`, `Remote-Email` and
`Remote-Groups` from tinyauth's answer, and add `X-Wavelength-Proxy-Secret`.

**Check it:** open `https://hub.example.com/auth/sso/link?code=TEST-CODE`. You should be sent to the tinyauth
login, then see "That code is wrong or has expired" or "There's no Wavelength account for … yet" (both good: the
Hub knew who you were). "Single sign-on did not identify you" means the headers or the secret aren't arriving.

### Who signs in as whom

A tinyauth name (or a username and password) belongs either to **one profile** or to **a whole family**:

- **One profile**: Settings → Users → People → **SSO** sets someone's tinyauth name; **Set password** their Hub
  password. Signing in with either goes straight into that profile. People can also link tinyauth to their own
  password profile (below).
- **A family** ([Family sign-ins](#family-sign-ins)): one sign-in for the household that asks "Who's listening?".

If tinyauth already made a second profile for someone (with **Make a profile for anyone tinyauth knows** on),
**Merge** it into their real one under People. A named admin whose tinyauth name matches an existing admin
profile's username signs into that profile instead of getting a new one.

## Settings (environment variables)

| Variable | Default | What it does |
|---|---|---|
| `WAVELENGTH_PUBLIC_URL` | `http://localhost:7780` | Base URL in pairing links and QR codes. Set it to your NPM host. |
| `PORT` | `7780` | Port inside the container. |
| `WAVELENGTH_DATA_DIR` | `/data` (image) | Database (`hub.db`) and `secret.key`. |
| `WAVELENGTH_SECRET_KEY` | generated into `secret.key` | 32 bytes (64 hex chars or base64). Signs pairing forms; encrypts the saved server logins. |
| `WAVELENGTH_MUSIC_DIR` | `/music` (image) | The music library. yt-dlp downloads go into a folder inside it, and the tag editor writes the files in it. |
| `WAVELENGTH_NAVIDROME_MUSIC_DIR` | `/music` | Only with a Navidrome next to the Hub: where Navidrome's container sees the same music. The tag editor maps Navidrome's file paths from here onto `WAVELENGTH_MUSIC_DIR`. |
| `WAVELENGTH_YTDLP` | `yt-dlp` | The yt-dlp command (the image includes it). |
| `WAVELENGTH_WEB_DIR` | `/app/web` (image) | The app's web build, served at `/`. Without one, `/` goes to the sign-in page. |
| `WAVELENGTH_FANART_KEY` | — | A [fanart.tv](https://fanart.tv/get-an-api-key/) API key (free). Adds fanart.tv artist pictures and album covers to the cover art picker. Without it the picker uses Deezer, Apple Music and the Cover Art Archive. Can also be saved in the app instead ([Shared keys](#families)), which wins. |
| `WAVELENGTH_LASTFM_KEY` | — | A [Last.fm API account](https://www.last.fm/api/account/create)'s API key. With the secret below, people can connect Last.fm for scrobbling. ListenBrainz needs nothing here. Can also be saved in the app instead ([Shared keys](#families)), which wins. |
| `WAVELENGTH_LASTFM_SECRET` | — | That API account's shared secret. |
| `WAVELENGTH_DOCKER_URL` | — | A Docker socket proxy, e.g. `http://docker-socket-proxy:2375`. Turns on Docker control (below). Never the Docker socket itself. |
| `WAVELENGTH_DOCKER_CONTAINERS` | — | Comma-separated container names admins may see, start, stop and restart, e.g. `slskd,kokoro`. Others stay invisible. |
| `WAVELENGTH_BACKUP_DIR` | `<data>/backups` | Where the nightly database copies go ([Backups](#backups)). Point it at a folder on another disk (a second volume in Docker) so a failed disk doesn't take the copies with it. |
| `WAVELENGTH_SSO` | `false` | Accept tinyauth identity headers on `/auth/sso/`. This and the SSO settings below can be set in the app instead (Settings → Users → Single sign-on); one set here wins and is locked there. |
| `WAVELENGTH_PROXY_SECRET` | — | Value the proxy sends as `X-Wavelength-Proxy-Secret`. |
| `WAVELENGTH_TRUSTED_PROXIES` | — | Comma-separated IPs allowed to send identity headers. Single sign-on stays off (with a warning in the log and the app) unless this or the secret is set. |
| `WAVELENGTH_ADMINS` | — | tinyauth usernames that are always admins. |
| `WAVELENGTH_ADMIN_GROUP` | — | tinyauth group whose members are admins. |
| `WAVELENGTH_SSO_AUTO_CREATE` | `false` | Create a member account for any tinyauth user on first sign-in. Off: an admin adds people first (with their SSO username). |
| `WAVELENGTH_SSO_NAME` | `tinyauth` | What the sign-in button calls single sign-on ("Sign in with tinyauth"). |
| `WAVELENGTH_OIDC` | `false` | Sign in with OpenID Connect ([Sign in with OIDC](#sign-in-with-oidc)). Needs the issuer, client ID and secret below. Works next to `WAVELENGTH_SSO`. Like the SSO settings, these can be set in the app instead. |
| `WAVELENGTH_OIDC_ISSUER` | — | The provider's issuer URL, e.g. `https://auth.example.com` (tinyauth's address). |
| `WAVELENGTH_OIDC_CLIENT_ID` | — | The client ID tinyauth's `oidc create` printed. |
| `WAVELENGTH_OIDC_CLIENT_SECRET` | — | That client's secret. Never shown in the app. |
| `WAVELENGTH_OIDC_CLIENT_SECRET_FILE` | — | Or a file holding the secret (a Docker secret). |
| `WAVELENGTH_OIDC_SCOPES` | `openid profile email groups` | Scopes to ask for. Must include `openid`. |
| `WAVELENGTH_OIDC_USERNAME_CLAIM` | `preferred_username` | The claim that names the person, matched against tinyauth names on profiles and family sign-ins. |
| `PUID` / `PGID` | `1000` (Unraid template: `99`/`100`) | User the Hub runs as. |

## How signing in works

**Connecting.** A fresh app opens on one box for the Hub's address (`src/components/FirstRun.tsx`, skippable). The
address can be typed without `http://` or the port: `findHub()` (`src/lib/hubAddress.ts`) asks `GET /api/health` on
every likely spelling at once (for a LAN name or IP `http://host`, `http://host:7780`, `https://host`; for a public
name `https://` first) and takes the likeliest that answers `{ ok: true }`. A link to `/link`, `/setup`, `/auth/…`
or `/invite/<code>` finds the Hub in front of it (an invite also fills the invite in).

In the app, nobody has to type even that: with no Hub address saved yet, the sign-in screen looks for one
(`scanForHubs()` in `src/lib/hubScan.ts`). The Rust side (`hub_scan` in `src-tauri/src/hubscan.rs`) finds the
device's own address, and only on a private network (10/8, 172.16/12, 192.168.0.0/16) tries a TCP connection to
port 7780 on every address of its /24, 32 at a time with a 350 ms timeout (about 3 seconds). Each that answers is
asked `GET /api/health`, and only Hubs are listed; a single one is used straight away. This works with Docker's
port mapping, where mDNS from inside the container wouldn't. A Hub on another port or network still needs its address
typed.

Every device shows the same choices: **Sign in with tinyauth** (while single sign-on is on), **Sign in with a
code**, **Sign in with a password** and **I have an invite**. One shows up front, single sign-on when it's on and
otherwise the password, and on a TV (`isTV` in `src/lib/tvNav.ts`) always the code; the others are under **Other
ways to sign in**. The code's QR link is the Hub's `WAVELENGTH_PUBLIC_URL`; when that was never set the Hub says
`http://localhost:7780`, so the app shows the address it reached the Hub at instead (`phoneLink()` in
`src/lib/hubScan.ts`). An expired code (410 from `/auth/device/token`) is replaced with a new one. A family sign-in, whichever way, ends at the profile
picker ([Family sign-ins](#family-sign-ins)).

**Sign in with tinyauth**: in the apps, this pairs the device (below) with a link that goes straight to
`/auth/sso/link`, so tinyauth signs you in in the browser and you only press Allow; a TV shows it as a QR code.
With OIDC on, `/auth/sso/link`, `/auth/sso/web` and `/auth/sso/connect` send a browser that tinyauth hasn't
identified yet to `/auth/oidc/start` first, and come back after `/auth/oidc/callback`. On
the Hub's own web page it calls `POST /auth/sso/session` (JSON, with an `X-Wavelength-Web: 1` header that another
site can't send, so another site can't sign you in): when tinyauth is in front of the page, that answers with a
session straight away, and the page does it by itself on opening. When tinyauth only guards `/auth/sso/`, the button
goes to `/auth/sso/web`, which goes through tinyauth's login and back to the page signed in. Signing out stops the
automatic sign-in for that browser tab.

**Device pairing** (TVs, phones, anything): the app asks the Hub for a code and shows it with a QR code.
You open `https://hub.example.com/link` on any phone or computer, type the code (the QR fills it in), and
sign in there, with tinyauth or a Hub password. You see "Sign in *Living room TV* as *you*?" and allow it.
The app was polling the Hub and now receives its own **device token**. Codes last 10 minutes and work once.

**Linking tinyauth to a password account**: someone with a Hub password can attach their tinyauth identity,
so single sign-on works for them from then on:

- from the app (Settings → Account → Link single sign-on): the app gets a one-time link
  (`POST /api/me/sso-link`, 10 minutes, single use) to `/auth/sso/connect`; opened in a browser, tinyauth
  identifies them and they press **Link**;
- from the browser: when tinyauth knows someone but no account is linked, `/auth/sso/link` asks for their
  Wavelength username and Hub password once (`POST /auth/sso/connect`), links them and continues the pairing.

An identity can only be linked to one account, and an account to one identity. Unlinking
(`DELETE /api/me/sso`) is refused for accounts without a Hub password, so nobody locks themselves out.
Admins can also set or clear anyone's tinyauth username in Settings → Users.

**Direct password sign-in**: the app can also send a Hub username and password straight to
`POST /auth/login`, handy for kids' accounts.

**Two-step sign-in** (`hub/src/totp.ts`): anyone with a Hub password can add an authenticator app (RFC 6238
TOTP: SHA-1, 6 digits, 30 s, one step of clock drift either way). Once it's on, every password sign-in
(`/auth/login`, the `/link` page, `/auth/sso/connect`) also needs `otp`: the current code, or one of 10
single-use recovery codes. A password that's right without a code answers `401 { twoFactor: true }`. A code
can't be used twice. The secret is sealed with the Hub's secret key, recovery codes are kept as SHA-256 hashes.
Sign-in through tinyauth is tinyauth's to protect.

Every device has its own token. Tokens are stored hashed on the Hub, so a database leak doesn't leak
working tokens. Signing a device out (from the device, from your profile, or by an admin) revokes just
that token; disabling a user signs out all their devices at once.

## Server logins

The Hub keeps the household's server logins so they don't have to be typed into, or stored on, every
device: **Plex**, **Audiobookshelf**, **SUB/WAVE**, **deemix** and **yt-dlp**, and, only on a Hub that still uses a
Navidrome, each person's own **Navidrome** login (Settings → Server → Navidrome accounts; the Navidrome admin login
stays on the Hub). When the Hub is the music server there are no Navidrome logins: everyone's devices get a login for
the Hub's own library, and the Navidrome parts below don't apply.

- **Adding them:** in the app, an admin uses **Move to Hub** on a server in Settings → Sources, or on deemix /
  yt-dlp in Settings → Downloads. New Plex, Audiobookshelf and SUB/WAVE servers an admin adds while signed in
  go straight to the Hub.
- **Who gets what** (decided by the Hub, in `servicesFor` in `hub/src/services.ts`):

  | | Admin | Member | Kid |
  |---|---|---|---|
  | Plex, Audiobookshelf, SUB/WAVE listening (login sent to the device) | per the server's **Access**: Everyone, Admins only, or People I choose (admins always) | same | same |
  | SUB/WAVE admin controls (**the Hub** calls SUB/WAVE with the admin login) | ✓ | – | – |
  | deemix and yt-dlp downloads (**the Hub** runs them; the ARL stays on the Hub) | ✓ | only with **Autodownload** | – |
  | Their own Navidrome login | sent to the device, or relayed if **Send everyone through the Hub** is on | same | always relayed |

- **Navidrome through the Hub (relay):** kids' devices, and everyone's when an admin turns on **Send everyone
  through the Hub** (Settings → Server → Navidrome accounts), never get a Navidrome password. They get a
  login for the Hub's relay at `/nd/<server id>/rest/…` instead: the username is `<hub username>~<device id>`
  and the password is derived from the Hub's secret key and the device, so signing a device out ends its
  access at once. The Hub checks it, puts the person's real Navidrome login in its place and passes the call
  on (`hub/src/routes/relay.ts`), streams included, with seeking. Account and server calls (`changePassword`,
  user admin, `startScan`, shares, podcast and radio admin) are refused. For kids the Hub also refuses to
  stream or download a song that Navidrome tags as explicit, that the library check rated explicit (not on a
  "(Clean)" album), or that an admin flagged as not for kids (a flag on a song or album only covers the version
  it was set on, `hub/src/kidSafe.ts`), so another Subsonic app with the relay login gets no further than
  Wavelength would. The Hub must be able to reach the Navidrome address.
  Navidrome gzips bigger replies and the Hub's fetch unzips them, so the relay passes them on unzipped and
  without Navidrome's `content-length` (that's the zipped size; passing it on cut replies short).
  In Settings → Sources a Navidrome source from the Hub shows no login fields and its address can't be changed:
  the Hub's login comes back on every sync, and a person's own Navidrome login typed over the relay one is
  refused. The relay says so in its error ("…use the login the Hub gave this device, not your Navidrome one")
  when the username has no `~<device id>`. To use your own Navidrome login on a device again, an admin turns
  **Send everyone through the Hub** off.

- **Logins that never leave the Hub:** the SUB/WAVE admin user and password and the deemix ARL aren't sent
  to any device, admins' included. The app sends those calls to the Hub (`/api/admin/subwave/…`,
  `/api/downloads/…`, in `hub/src/routes/proxy.ts`), which checks the permission and adds the login. SUB/WAVE
  changes and every download are written to the audit log, so admins see who queued what.
- **yt-dlp on the Hub:** the image ships yt-dlp (fetched fresh on each image build) and ffmpeg. It downloads
  into a folder inside the music folder (`/music`, set in Settings → Downloads; `yt-dlp` by default) as
  Artist / Album / Title, from any device, Android included. No network-share login is needed. Map your
  music share to `/music` read-write (the Unraid template does). When the app knows what the song is (`tags` on
  `POST /api/downloads/ytdlp/jobs`, sent by Discover's and playlist import's yt-dlp backup), the file is saved as
  Artist / Title / Title and its tags are set with ffmpeg afterwards: artist, title, album (the title) and album
  artist. The cover link, https only, is saved as `cover.jpg` next to it. Otherwise the uploader and the video
  title name it.
  The image also installs yt-dlp's optional Python modules that Alpine packages: **mutagen** (puts the cover inside
  .opus, .m4a and .flac files; `--embed-thumbnail` fails without it), **pycryptodomex** (AES-encrypted HLS),
  **websockets**, **brotli**, **certifi** and **requests**. `curl_cffi` (browser impersonation) isn't packaged for
  Alpine, so sites that need it may refuse. If yt-dlp reports a missing module anyway (an image older than 0.66,
  or your own yt-dlp set with `WAVELENGTH_YTDLP`), the Hub downloads the song again without the cover inside it,
  marks it **Done** and says on the job which module is missing; with known tags `cover.jpg` is still saved next to it.
- **Per-person switches:** every listening server (not the downloaders, which **Autodownload** decides) has a switch
  for each person: `PUT /api/admin/services/:id/users/:userId/access { on }` (`keys.manage`, audited
  `service.user_on` / `service.user_off`). Off is a `service_users` row with `allowed = 0`, which wins over the
  server's access and keeps the person's own login, so on gives them the same Navidrome account or Plex token back.
  On for an **Admins only** server turns it into **People I choose** with them added. Admins can't be switched off.
  `GET /api/admin/users/:id/services` lists one person's servers with `on`, `locked` (an admin), `otherFamilies`
  (limited to families they aren't in) and `needsAccount` (Navidrome on, no account of theirs yet). In the app:
  Settings → Hub admin → Users → **Services** on their row, and **Who can use it** on each server.
- **New people:** `GET`/`PUT /api/admin/new-people` (`keys.manage`, `hub/src/newPeople.ts`):
  `{ navidromeAccount: boolean, services: { [server id]: boolean } }`. Whenever a profile is made (an admin adding
  someone, an invite, a family manager, tinyauth making one; not the first admin), the Hub switches each listed server
  on or off for them (one not listed follows its access) and, with Navidrome on, makes them a Navidrome account with
  the admin login on every Navidrome that's on for them and has one, as **Make account** does. With Navidrome off
  (`catalog.standalone`) no account is made: the Hub serves the music and checks the Music switch itself.
  `navidromeAccount: false` (API only; the app shows no separate switch) stops the accounts while Navidrome is on.
  `GET` also answers `navidromeOff`.
  A Navidrome that's down or already has that name doesn't stop the profile: it's logged as
  `navidrome.account_failed`.
- **Own logins:** for Plex and Audiobookshelf an admin can give someone their own token or API key (Settings
  → Sources → Edit → **Own login**), so their listening progress and history are their own. They get that
  instead of the shared one.
- **At rest:** secrets are encrypted with AES-256-GCM using a key derived from `secret.key` /
  `WAVELENGTH_SECRET_KEY`, and bound to their row. Admins see which fields are set, never the values. The
  audit log names changed fields only.
- **On devices:** a signed-in device fetches its logins at start, on focus and every few minutes. Turning
  Autodownload off, changing Access or removing a server takes it away on the next check, and signing out
  removes everything that came from the Hub. ARLs and share logins typed into a device before are wiped
  from it once the Hub runs that downloader (and for anyone signed in without Autodownload).

## Your playlists and history

Wavelength's own playlists (Playlists in the sidebar) and its play history belong to the person, not the
device. They're kept on the Hub per profile (`hub/src/routes/mine.ts`, migration 10) and follow the person
to every device they sign in on (`src/lib/librarySync.ts`). On a shared device each profile keeps its own
copy, so whoever signs in sees only theirs. Playlists sync whole and the newest change to each one wins; a
deleted playlist is kept as a tombstone so the other devices drop it too. The Hub keeps the newest 1000
plays per person. Navidrome stream and cover links carry a device's login, so they're left out and each
device rebuilds them; tracks from servers added by hand on one device only play where that server is set up.
The first time a device signs in after this update, the playlists already on it become that person's.

**Rewind** (History → Rewind) adds up a person's year or month from the same plays: minutes, top artists,
songs and albums, new artists, busiest day, longest streak, and time of day (`hub/src/rewind.ts`). Every
song play is also kept in a `plays` table for three years (migration 13 copies the existing history in).
Only music counts, not radio, audiobooks or podcasts; a song counts once half of it was heard, and its
minutes are the song's length (capped at 30).

Navidrome's own playlists, favorites and play counts are separate: they're per person once everyone has
their own Navidrome account (Server logins above).

## Your devices: remote control and handoff

Each signed-in device waits on the Hub for commands (`GET /api/me/remote/wait`, a long poll of up to 25
seconds, well inside Nginx Proxy Manager's 60 second timeout) and reports what it's playing (`PUT
/api/me/remote/state`). The **Devices** button in the player shows the person's other open devices, with
play/pause, next, previous and volume, **Play here** (bring that device's queue and place to this one and
pause it there) and **Continue there** (send this device's queue and place there and pause here). Only a
person's own devices see each other. It's all kept in memory (`hub/src/routes/remote.ts`); nothing is
stored. **Settings → Account → Let my other devices see and control this one** turns it off per device.

## Listen together

**Listen together** (the party button by the volume, and on Now Playing) starts a party on one device, the
host, which keeps playing as usual and reports its queue and position (`hub/src/routes/together.ts`, in
memory only). Anyone signed in to the Hub sees it and can join; their devices play the same song at the same
spot and stay within a couple of seconds of the host. Guests' **+ Queue** and **Next** on a song send it to
the host's queue (the host can turn that off), and if the host allows it, their skip, pause and seek go to
the host too. Songs travel without their stream links: each guest plays them with their own login for that
server, found by the Hub's id for it, or by title and artist when they don't have that server. Kids skip
anything not for kids. The party ends when the host ends it or their device goes away for a minute.

## Docker control

Optional, and off unless you set it up. **Settings → Server → Containers** lists the containers you name,
with their state, and lets admins start, stop or restart them and read the last 200 lines of their logs
(`hub/src/routes/docker.ts`). Every start, stop and restart goes in the activity log.

The Hub never gets the Docker socket: mounting `/var/run/docker.sock` into a container gives it root on the
host. Instead, run a socket proxy that only lets container calls through, keep it off your LAN, and point the
Hub at it. Only containers named in `WAVELENGTH_DOCKER_CONTAINERS` are shown or touched, even though the
proxy could reach others.

```yaml
services:
  docker-socket-proxy:
    image: tecnativa/docker-socket-proxy:latest
    container_name: docker-socket-proxy
    restart: unless-stopped
    environment:
      CONTAINERS: "1" # list containers and read logs
      POST: "1"       # start, stop, restart
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock:ro
    # no ports: only the Hub reaches it, on the shared network
  wavelength-hub:
    environment:
      WAVELENGTH_DOCKER_URL: http://docker-socket-proxy:2375
      WAVELENGTH_DOCKER_CONTAINERS: slskd,kokoro
```

On Unraid, install **docker-socket-proxy** from Community Apps with `CONTAINERS=1` and `POST=1`, put it and the
Hub on the same custom network (e.g. `proxynet`), and fill in **Docker URL** and **Docker containers** in the
Hub's template. Leave the Hub's own container off the list: stopping it from the app would leave nothing to
start it again.

## Tag editor

Admins fix an album's tags from its page (**Edit tags**, on Navidrome albums). The Hub asks Navidrome for the
album's files (with the Navidrome admin login), reads their tags with ffprobe, and writes changes with ffmpeg:
the file is copied with the new tags (the audio is copied as is, never re-encoded) and swapped in, so a failed
write leaves the original untouched. **Find on Deezer and MusicBrainz** looks the album up on both and fills in
title, artist, track and disc numbers, album artist, year and genre for the admin to check before saving.
Every save is kept in an undo log (migration 11, `tag_edits`): **Undo** on the page, or under **Settings →
Server → Tag edits**, puts those tags back. After a save or an undo the Hub asks Navidrome to rescan.

It needs the music mounted read-write at `/music` (as for yt-dlp). With a Navidrome next to the Hub it also needs the Navidrome admin login; when the Hub is the music server it doesn't.
The Hub signs in to Navidrome's own API once and keeps that session for 10 minutes (`hub/src/routes/navidrome.ts`):
Navidrome lets only a few sign-ins through per address in a short window (`AuthRequestLimit`, 5 per 20 s by default)
and answers the rest with 429, so signing in per request cut long Library care scans off.
If Navidrome sees the music somewhere other than `/music`, set `WAVELENGTH_NAVIDROME_MUSIC_DIR` to that path.
Code: `hub/src/tags.ts`, `hub/src/routes/tags.ts`, `src/views/TagEditor.tsx`.

**Edit artist** (on artist pages, `src/views/ArtistTagEditor.tsx`) loads the songs of all the artist's Navidrome
albums at once and renames the artist in their Artist and Album artist tags, also inside credits like "A feat.
B" if asked, with an optional genre; it saves through the same `PUT /api/admin/tags`, so it's undone the same
way. The editors suggest artist and genre names from Navidrome (`GET /api/admin/tags/values`).

**Edit song** (`src/views/SongEditor.tsx`, from a song's menu or its row's Edit button) reads one song's file with
`GET /api/admin/tags/song/:id?album=` (the catalog's file for that Navidrome song id, else the song among its
album's songs) and saves only the tags that changed with the same `PUT /api/admin/tags`, so it's one entry under
**Tag edits**. The credit is a main artist plus featured artists, written as "Main feat. A; B"
(`src/lib/songCredit.ts`), the shape `tidyCredit` writes, which Navidrome splits on " feat. " and "; ".

**Edit album** (`src/views/AlbumEditor.tsx`) and **Edit artist** (`src/views/ArtistEditor.tsx`) are the same kind of
dialog (`src/components/EditDialog.tsx`). Edit album writes album-wide tags into every song of the album through
`PUT /api/admin/tags` in parts (`src/lib/tagSave.ts`): album, album artist, year, genre, and the tags added for it,
**albumSort**, **label**, **releaseType** and **mood**. Edit artist renames (the song-by-song page's `renameArtist`),
writes **artistSort** / **albumArtistSort** and genres into their songs, and keeps what has no tag (the biography and
how their page orders albums) on the Hub in `artist_meta` (migration 32, `hub/src/routes/artistMeta.ts`). A group's
**Members** live there too (`artist_meta.members`, migration 44): a JSON list of artist names in order, `NULL` when not
set (the app then shows MusicBrainz's "member of band" relations, `src/lib/artistMembers.ts`). `GET /api/artist-meta`
also answers `memberOf`, the groups whose list has that artist, matched loosely (case, accents and punctuation
ignored, `$` read as `s`). A rename in Edit artist calls `PUT /api/admin/artist-meta/member-rename` so groups follow
the new name; the artist page shows both as shelves of artist cards (`src/components/ArtistMembers.tsx`).

An artist **matched by hand** (Edit artist → Match, migration 46) keeps `artist_meta.mb_match` (a MusicBrainz artist
id), `artist_meta.deezer_match` (a Deezer artist id) and `artist_meta.facts` (a JSON object of `type`, `area`,
`began`, `ended` and `links`, filled in by hand). A match is `NULL` to look the artist up by name as before, or
`'none'` when they aren't on that site, so the app looks nothing up there. `GET /api/artist-matches` lists every match
so the app can use it wherever it looks artists up by name (`src/lib/artistMatches.ts`). Saving one is audited as
`artist.edited` with `musicbrainz`, `deezer` and `facts` in the detail.

## Explicit or clean set by hand

Admins can say an album or a song is explicit or clean when the file's tag and the library check get it wrong
(table `rating_overrides`, migration 47, `hub/src/routes/ratings.ts`): from **Edit album → General**, **Edit song →
General**, or **Mark as explicit** / **Mark as clean** in a song's menu (`src/components/ExplicitOverride.tsx`). An
override is one row per album (`title` '') or song, matched by primary artist, title without "(feat. …)" and the
like, and the album's version ("(Clean)" in its name). It's apart from the library check's `ratings`, so **Check
everything again** (`DELETE /api/admin/ratings`) keeps it. Every device reads them with the ratings and uses them for
the E / C badge, the Explicit / Clean switch and kid profiles; the Hub's own kid checks (`songNotForKids` in
`hub/src/kidSafe.ts`: the relay, Listen together, activity) use them too. Precedence: kid-safe flag, song override,
file tagged explicit, album override, file tagged clean, "(Clean)" in the album name, library check.

Migration 47 also drops every album the library check had saved as `clean`: it used to save Deezer's
`explicit_lyrics: false`, which for unrated albums (most mixtapes) means "unknown". The app now only saves clean when
Deezer rated the album and all its songs not explicit or edited (`ratingOfDeezerAlbum` in
`src/lib/explicitCheck.ts`).

## AI-generated artists

Admins can mark an artist as AI-generated (`hub/src/aiArtists.ts`, table `ai_artists`, migration 45): from **Edit
artist → General → AI-generated artist**, the **✦ Mark as AI** button on an artist's Deezer page (or the library
page of an artist with no Edit artist), or **Mark *artist* as AI** in a song's menu. A mark is kept by name, keyed
the same way as styles and collections (`tagKey`: no case, accents or punctuation), so it covers artists who are only
on the charts as well as the library, and Edit artist moves it when it renames someone. Every signed-in person reads
the whole list (`GET /api/ai-artists`); the app keeps a copy on the device (`src/lib/aiArtists.ts`), shows a
**✦ AI** badge on those artists, and lists them all under **Browse → AI artists**. Marks are audited as
`artist.aiMarked` and `artist.aiUnmarked`.

What a mark does is up to each person, in **Settings → Playback → AI artists** (the synced setting
`settings.aiArtists`, `{ hideInDiscover, outOfPicks }`, both off to start):

- **Hide AI artists from Discover** is done by the app: Discover's charts, Release Radar, the Weekly Mix and Artists
  you might like leave them out, with a "Show N by AI artists" link on the charts.
- **Keep AI artists out of my picks** makes every marked artist count as one of that person's Don't play artists
  (`dontPlayOf` in `hub/src/dontPlay.ts`), so the Hub leaves them out of their Made for you mixes and DJ mode, and the
  app out of song radio, Sounds like this and Smart Shuffle. Playing them yourself still works.

The extra tags are written under the names Navidrome reads (`hub/src/tags.ts`): in an mp3, TSOA / TSOP for the sort
names, TPUB for the label, and TXXX frames for ALBUMARTISTSORT, RELEASETYPE and MOOD; in FLAC, Ogg and Opus, Vorbis
comments of those names. ffmpeg's Ogg muxer can't write a picture stream, so an .opus / .ogg / .oga file is copied with
its audio only and its cover (yt-dlp's `--embed-thumbnail` puts one there) goes back in as a METADATA_BLOCK_PICTURE
comment, by way of an ffmetadata file since the comment is too big for a command line (`oggCover`). A date written run
together (20260921, as yt-dlp does) reads as its year. ffmpeg keeps only a fixed set of MP4 atoms, so an .m4a gets none of them: a Save leaves
them out for such files (`canWrite`). The artist page puts albums on **Albums**, **Singles & EPs**,
**Compilations**, **Soundtracks** and **Leaks & Mixtapes** shelves by the album's `releaseTypes` (from RELEASETYPE /
MusicBrainz Album Type: `mixtape`, `mixtape/street`, `demo` → mixtape; `leak`, `bootleg`, `unreleased` → leak;
`soundtrack`), else words in its title or genre ("(Leaks)", "Mixtape", "Demo Tapes", "DatPiff", "Hosted by", "No DJ",
"Soundtrack", "Original Score", "OST"; these also beat a plain `album` tag, which Picard writes for nearly everything),
else its compilation flag, else the song count (up to 3 a single, 4 to 6 an EP) (`src/lib/releaseKind.ts`). Edit
album writes `mixtape`, `leak` and `soundtrack` as they are. When the Hub serves the music itself
(`subsonicCatalog.ts`), it reads RELEASETYPE / MusicBrainz Album Type into `catalog_songs.release_type` (migration
43, which reads every file once more) and answers each album's OpenSubsonic `releaseTypes` from it, split on ";".


**Merging** (Albums or Artists → **Select → Merge**, or **Merge into…** on an artist or album page; `src/lib/merge.ts`) uses the same endpoints: it reads the
ticked albums' files with `GET /api/admin/tags/albums`, works out the new tags in the app, and writes them with one
`PUT /api/admin/tags`, labelled "Merge … into …". So a merge shows up under **Tag edits**, is undone in one go, and
is audited as `tags.edited`.

## Genres

The Hub keeps one genre per kind of music, with its sub-genres next to it. "Hip Hop" and Deezer's "Rap/Hip Hop"
become **Rap; Hip-Hop**, "Trap" becomes **Rap; Hip-Hop; Trap**, "EDM" becomes **Electronic**, "Deep House"
**Electronic; Deep House** and "Synthpop" **Pop; Synth-Pop**. Navidrome splits tags on ";", so a song shows under the
genre and the sub-genre, and the app's Browse page puts sub-genres inside their genre (see "Browse" in
docs/USER-GUIDE.md).

A list of rules decides: `{ from, to }` makes `from` the genre `to` (another spelling), and `{ from, to, sub }` also
keeps the sub-genre `sub` (a kind of music within it; a sub-genre's own name always counts as known). The defaults
are `DEFAULT_GENRES` (genre → spellings) and `DEFAULT_SUBGENRES` (genre → sub-genre → spellings) in
`hub/src/genres.ts`, and admins change them under **Settings → Server → Genres** (kept in `hub_settings` as
`genres`, no migration). Rules saved before sub-genres existed get them once when read (`withSubgenres`): a saved rule
that matches a default sub-genre rule takes its `sub`, and the default sub-genres of genres in use are added; rules an
admin made stay as they are. Names are compared without case, spaces or punctuation, so "hip-hop", "Hip Hop" and
"HipHop" are one rule; "&" and "and" count as the same. A tag with several genres ("Christmas; Dance Pop") takes
the genre of the first one a rule knows, plus every sub-genre of that genre the tag names ("Deep House; Techno" →
"Electronic; Deep House; Techno"); sub-genres of other genres are dropped. Genres for a time of year rather than a
kind of music (`isOccasion`: any genre with the word Christmas, Xmas, Holiday, Halloween, Hanukkah, Easter,
Valentine or Thanksgiving, such as "Christmas Country") are kept as spelled, after the tidy genre ("Christmas; Dance
Pop" → "Pop; Dance Pop; Christmas"), so smart playlists that leave Christmas out keep working; a tag with only an
occasion is left alone. Tidying a tidy tag changes nothing. An album counts as tidy only when its genres are spelled
exactly so: "Rap;Hip-Hop" is a different genre to Navidrome (it splits only on "; "), so the review proposes
"Rap; Hip-Hop".

**Christmas put back.** Tidies before occasions were kept dropped them. Once, 30 seconds after the Hub starts
(`genres.occasionsRestored` in `hub_settings`), `restoreOccasions` reads the undo log of genre tidies ("Genre: …",
"Genres of …"; hand edits are left as chosen) and adds each file's lost occasion genres after its genre now, as one
undoable save, "Put Christmas genres back".

**New downloads.** When a download finishes (deemix, Soulseek or yt-dlp), the Hub looks for music files in the
music folder that changed since it last looked (`genres.since` in `hub_settings`, set when the Hub first starts with
this feature, so the library already there isn't touched), gives each the tidy genre, and only then asks Navidrome
to scan. Genres no rule knows are left for the review. Files an admin edited by hand since are left alone. The
changes are one save in the tag editor's undo log ("Genres of new downloads"), so **Settings → Server → Tag edits**
undoes them. It can be turned off there (on by default). Code: `Library.onNewMusic` in `hub/src/library.ts`, set by
`hub/src/routes/genres.ts`.

**Review.** **Review library genres** asks Navidrome for every album and its genres and lists the albums whose
genre isn't the tidy one, with what it would become (editable). **Apply**, **Apply selected** or **Apply all** write
the genre into every song of those albums through the same save as the tag editor, so **Undo** (there, or under Tag
edits) puts them back; Navidrome rescans afterwards. **Keep** leaves an album as it is and stops suggesting it.
**Genres without a rule** lists the genres no rule knows, with how many albums have each: pick what one becomes
(**Save rule**), or **Keep** it as a genre of its own. Code: `src/views/GenreReview.tsx`.

It needs what the tag editor needs: the music read-write at `/music` (and the Navidrome admin login only on a Hub that still uses Navidrome).

## Styles, moods and collections

Plex-style metadata that has no place in the music files is kept on the Hub (`hub/src/itemTags.ts`, table
`item_tags`, migration 36):

- **Styles:** the narrow kinds of music within a genre ("Southern Rap", "Christmas Pop", "Teen Pop").
- **Moods:** how it feels ("Laid-Back/Mellow", "Energetic"). The files' MOOD tag is no longer written by Edit album;
  a mood the files already have is the starting value until the Hub has one for that album.
- **Collections:** groups an admin makes ("Christmas", "Turning Red").
- **Artist genres:** an artist's own genres, apart from their albums', so an album can have genres of its own. An
  album's genres stay in its files (the genre rules and the tag editor look after them).

Albums have styles, moods and collections; artists have those and genres. Albums are keyed by album artist and title,
artists by name, both compared without case, accents, apostrophes or punctuation ("*NSYNC" = "NSYNC", "It’s" =
"Its"; `tagKey`, the same rule as the app's `src/lib/itemTags.ts`), so a row doesn't depend on Navidrome's ids and
survives rescans. Edit album and Edit artist rename the rows when they rename an album or artist (an artist's albums
move with them); renaming onto a name that has tags puts the two lists together. Each row records who set it: an
admin (`edit`) or an import (`plex`); an import never overwrites what an admin set. Changes are audited as
`itemTags.edited` and `itemTags.renamed`.

The app reads the whole list once per session (`GET /api/item-tags`, one row per album or artist that has any) and
shows them as chips under the title on album and artist pages (`src/components/TagChips.tsx`).

**Songs** have styles and moods of their own too (`hub/src/trackTags.ts`, table `track_tags`, migration 37), like
Plex's track moods: an album can be Energetic while one song on it is Melancholy. A song is keyed by album artist,
album and title, compared the same way. They're set in Edit song's Tags tab and by the Plex import, follow renames
of the artist, the album (both through `POST /api/admin/item-tags/rename`) and the song (Edit song calls
`POST /api/admin/track-tags/rename`), and an import never changes an admin's. A library has tens of thousands of
songs, so they're a separate list the app loads only when it needs them (`GET /api/item-tags/tracks`): Browse on a
mood or style (an album shows under a mood any of its songs has, and playing it plays just those songs, or the whole
album when the album has the mood), and smart playlist rules **Track mood** and **Track style**. The shared
suggestions (`values`) count songs too (`tracks`).

An album that's only on Plex (no Navidrome copy, so no files to edit) gets an **Edit album** with just its styles,
moods and collections, since those go by album artist and title and apply to every copy.

### Importing from Plex

**Settings → Server → Import from Plex** (`hub/src/plexImport.ts`, `hub/src/routes/plexImport.ts`,
`src/views/PlexImport.tsx`) fills these in from a Plex server, whose music agent usually has them better filled than
the files. It uses the first Plex server under Server logins (or the one picked) with its shared token.

1. **Read Plex** (in the background): the music sections, every album (type 9), artist (type 8) and song (type 10),
   500 per page, then their full details (`/library/metadata/<id>,<id>,…`, 50 albums or artists or 100 songs at a
   time), which is where styles, moods, collections and labels are; a song listing that already carries its moods is
   used as it is. A big library takes a few minutes for the songs. Nothing is written yet.
2. **Matching** is against the Hub's catalog of the music folder (Music catalog above): the same album artist and
   title without case, accents, apostrophes or punctuation, else the same title without edition words ("(Deluxe)",
   "[Remastered]") when that pairs exactly one album on each side. Artists match by name against the catalog's album
   artists. The preview shows how many matched, what a few albums and artists would get, and up to 100 Plex albums
   with no match. Songs match by album artist, album and title (the album without edition words when that names one
   song), and the preview counts how many have moods or styles of their own.
3. **Import** writes styles, moods, collections (Plex's collections and its labels both become collections) and
   artist genres onto the Hub, and songs' moods and styles onto the song tags, marked `plex`. Tick boxes pick which kinds. What an admin set by hand is never
   changed, and importing again updates what came from Plex. Audited as `itemTags.imported`.
4. **Album genres** stay in the files, so Plex's genre is only suggested for albums with none, tidied by the genre
   rules. **Write genres** sends them through `POST /api/admin/genres/apply`, the genre review's Save, so they show
   under Tag edits and can be undone.

Needs the music catalog (the music folder mapped) and a Plex token the Hub can use.

## Joined artist credits

Navidrome splits a single Artist or Album artist tag into several artists only on its own separators: `" / "`,
`" feat. "`, `" feat "`, `" ft. "`, `" ft "` and `"; "` (`resources/mappings.yaml` in Navidrome). A semicolon with no
space after it, which many taggers and downloaders write ("Lil Wayne;Drake"), isn't one of them, so Navidrome lists
"Lil Wayne;Drake" as one artist with no albums. Such a credit means the first artist featuring the rest, so
`tidyCredit()` in `hub/src/credits.ts` writes the **Artist** tag as the main artist "feat." the others ("Lil
Wayne;Drake" → "Lil Wayne feat. Drake", "A ; B;C" → "A feat. B; C") and the **Album artist** tag as just the main
artist ("Lil Wayne"). Navidrome splits on " feat. " and "; ", so the song is Lil Wayne's with Drake featured, shows as
"Lil Wayne feat. Drake", and the album is filed under Lil Wayne. A credit already split with "; " ("Lil Wayne;
Drake") is rewritten the same way. Any semicolon counts, with any spacing (the full-width "；" too). The app shows a
joined credit it gets from Navidrome the same way before the tag is fixed (`src/sources/navidrome.ts`). Empty parts ("Drake;") are dropped, and so is an artist named twice ("Lil Durk;Lil Durk" → "Lil Durk"). A name of
two or more words written twice with only a space between ("Lil Durk Lil Durk") becomes the name once; a one-word
name twice ("Duran Duran", "Talk Talk") is a real band and stays. Nothing else is changed: commas and slashes are left, since "Tyler, The Creator"
and "AC/DC" are one artist.

**New downloads.** Like genres, `hub/src/routes/credits.ts` adds a `Library.onNewMusic` step: music files changed
since it last looked (`credits.since` in `hub_settings`) get their Artist and Album artist tidied before Navidrome
scans them. Files an admin edited by hand since are left alone. The change is one save in the undo log ("Artist
credits of new downloads"), audited as `credits.tidied`. On by default; `PUT /api/admin/credits { auto: false }`
(the tick box on Library care → Unmatched songs) turns it off, kept in `hub_settings` as `credits`.

**The library already there** is fixed from the app: **Library care → Unmatched songs** (`src/views/UnmatchedSongs.tsx`,
`src/lib/songIssues.ts`, same rule) reads every Navidrome album's tags with `GET /api/admin/tags/albums`, lists the
songs with joined credits or missing tags, and saves fixes through `PUT /api/admin/tags`, so they show under **Tag
edits** and can be undone. It reads 25 albums per request, three requests at once.

**Big saves go in parts.** `saveTagChanges()` rewrites each file with ffmpeg (a full copy of the file), four at a
time. A Save of 1000 songs in one request ran for minutes, long enough for a reverse proxy to answer "504" while the
Hub carried on, so the app couldn't tell how far it got. The app (`src/lib/tagSave.ts`) now sends 25 songs per
request with the same `batch` id, retries a failed part once (writing the same tags again is a no-op), and stops
with a count if it fails twice. Library care → Numbered titles finds its songs from Navidrome's song list
(`GET /api/admin/tags/numbered`, `hub/src/trackTitles.ts`, the app's rule from `src/lib/trackTitles.ts`) instead of
reading every file; the Save still reads each file before writing it, so a title that is already clean is skipped.

The places that pick the main artist out of a credit (`primaryArtist()` in `hub/src/radar.ts`, `hub/src/kidSafe.ts`
and `src/lib/match.ts`, `creditedArtists()` in `hub/src/forYou.ts`) split on `;` with or without spaces and on
`" / "` too, so "Lil Wayne;Drake" and "Lil Wayne; Drake" both read as Lil Wayne.

## Following deemix downloads

deemix only keeps a list of downloads; it never says one is stuck. The Hub reads that list
(`hub/src/deemixQueue.ts`) and turns it into something you can follow:

- **Every download** with its place in line ("Waiting · 3 in line"), songs done and failed ("Downloading · 5 of
  12 songs · 1 failed"), and deemix's reason for each song that failed, in words ("Not available in your Deezer
  country or account" rather than `notAvailable`).
- **Stuck downloads.** The Hub remembers when each download last moved. When deemix has had work to do and nothing
  has moved for 15 minutes, the one at the front is marked **stuck**. That's usually a download deemix hung on, or
  a deemix restart that left old items "in queue" without starting them.
- **Cancel, Retry, Clear finished** (the routes above). deemix refuses a link it still lists, even a failed one, so
  Retry and approving a failed request again take the old one off first.
- **Requests** carry a `progress` object while deemix has them (`label`, `percent`, `done`, `total`, `failed`,
  `stuck`, `errors`), so the Inbox shows a bar and reasons. A request deemix has no trace of an hour after it was
  handed over (its list was cleared, or deemix restarted and forgot it) becomes **failed** with that reason instead
  of saying "Downloading" for ever; approving it again retries.
- **Clean versions** (§6.5 in USERS-AND-ADMIN.md) wait until deemix's queue is empty, one at a time, because the
  Hub changes deemix's folder name for them. Their line is now kept in the database, so a Hub restart carries on
  where it left off. While one waits, it says what for ("3 downloads ahead in deemix"). If deemix is stuck, it
  says so and **keeps waiting**: going ahead would swap the folder name in under someone else's album. Cancel the
  stuck download (or restart deemix) and the line moves again. Each one still gives up after 12 hours.

The Hub reads deemix's queue every 30 seconds while a request is downloading (and for 6 hours after anyone starts
a download), and whenever someone has Downloads open.

**Unsticking things by hand.** Open deemix's own page and look at its queue panel: cancel anything that isn't
moving or clear the queue, or restart the deemix container. Clean versions marked "Waiting for deemix" start
within seconds of the queue being empty.

> **Not tested against a real deemix.** The routes for cancelling (`/api/removeFromQueue`) and clearing
> (`/api/removeFinishedDownloads`) are deemix-gui's, but versions differ on where they read the id, so the Hub
> sends it in both the query string and the body. The tests use a stand-in deemix. If Cancel does nothing on
> your deemix, use deemix's own page, and please report the version.

## Soulseek

The Hub can search and download from Soulseek through [slskd](https://github.com/slskd/slskd)
(`hub/src/slskd.ts`, `hub/src/routes/slskd.ts`). An admin adds it under **Settings → Downloads → Soulseek**
with slskd's address (as the Hub reaches it) and an API key from slskd's config:

```yaml
# slskd.yml
web:
  authentication:
    api_keys:
      wavelength:
        key: <a long random value>   # openssl rand -hex 24
directories:
  downloads: /music/slskd             # inside the music library Navidrome reads
```

The key stays on the Hub. Searches come back grouped into folders (one per album, usually) and ranked: the
words searched for, a free upload slot, speed, lossless, more songs. Downloads go to slskd's downloads folder;
the Hub follows slskd's transfers and asks Navidrome to scan when a download finishes, and an approved
request (Inbox → **Soulseek…** → **Use this**) shows *Ready* once its files are in.

## Deleting albums

**Delete album** (admins, on Navidrome albums) moves the album's files into `.wavelength-trash/<id>/` in the
music folder, keeping their paths: the album's whole folder when it holds nothing else (cover included),
otherwise just its songs. Empty folders left behind are removed. Navidrome skips hidden folders, and the Hub
puts a `.ndignore` there too. **Settings → Server → Deleted albums** puts an album back where it was, or removes
it at once; otherwise it's removed for good after 30 days. Every delete, restore and removal is audited.
Code: `hub/src/routes/trash.ts` (migration 14, `trash`).

## Cover art

Admins can change the picture of any album or artist for the whole household. The picture is kept on the
Hub and shows on every device and in the browser, in place of the one Navidrome or Plex sends.

- **Where:** open an album or artist in the app and press **Change cover** / **Change picture** (admins,
  `library.edit`).
- **Lookup:** the Hub searches **Deezer** (albums and artists), **Apple Music** (albums, up to 1200×1200),
  **MusicBrainz's Cover Art Archive** (albums) and, with `WAVELENGTH_FANART_KEY`, **fanart.tv** (artists and
  albums). The searches run on the Hub, so they work the same in the browser and on Android. A service that's
  down or slow is skipped and named under the results. The artist and album boxes can be edited to search
  for another spelling; the picture is still saved for the album you opened.
- **Your own picture:** **Upload a picture** (JPEG, PNG or WebP, 15 MB at most), or paste any image link.
- **Undo:** **Use the server's picture** removes the Hub's picture.
- **Storage:** the Hub downloads the picture once and keeps it in the data folder (`/data/artwork`), so it
  keeps working if the original link goes away. **Nothing is written to your music files or folders**, and
  Navidrome and Plex keep their own art (other apps such as Plexamp or Feishin still show that).
- **Matching:** like the kid-safe flags, pictures match by artist and album name on each device (ignoring
  case, "feat." and "(Remastered)"-style suffixes), because every device reaches the music through its own
  logins and ids differ between servers. Songs show their album's picture, in lists, the player, Now Playing
  and the lock screen / media controls. A song on a compilation (song artist ≠ album artist) still gets the
  album's picture when only one album has that title.
- **On devices:** each device fetches the list at start, when the profile changes and every ten minutes, and
  keeps it, so pictures still show offline once loaded. The images themselves (`/api/art/<file>`) load
  without the device token, because an `<img>` can't send one: their names are 128 random bits, only listed
  to signed-in people, and every new picture gets a new name.
- Every change is in the audit log (`artwork.set`, `artwork.reset`).

## Playlist covers

Anyone can give a playlist a picture with **Change cover** on the playlist's page (see the
[user guide](USER-GUIDE.md#playlist-covers)). The app crops it square, makes it 600×600 and uploads it; the
Hub keeps it next to the album art (`/data/artwork`) and serves it from the same `/api/art/<file>` route.

- **Which playlist** is a key: `wavelength:<id>` (someone's own Wavelength playlist), `household:<id>`,
  `navidrome:<id>` or `plex:<id>` (the playlist's id on that server).
- **Who sees it:** covers of Wavelength playlists only their owner; the rest everyone signed in.
- **Who changes it:** your own Wavelength playlists, anyone (kids included). A household playlist, whoever
  started it or an admin (`users.manage`). A Navidrome or Plex playlist, any grown-up; once someone has set a
  cover, only they or an admin can replace or remove it.
- Nothing is written to Navidrome or Plex, so other apps keep the server's cover.
- Changes to shared playlists' covers are in the audit log (`playlistCover.set`, `playlistCover.reset`).
- With no cover, the app shows a mosaic of the playlist's first four albums (Wavelength and household
  playlists) or the server's own cover (Navidrome and Plex).

## Roles and permissions

| Role | Permissions today |
|---|---|
| **admin** | `users.manage`, `audit.view`, `keys.manage` (server logins), `subwave.control`, `downloads.run`, `requests.approve`, and the ones later phases use (`library.edit`, `server.view`). |
| **member** | `requests.create`; plus `downloads.run` while the admin has their **Autodownload** switch on. |
| **kid** | `requests.create`. Kids can never be given Autodownload. |

A family's **Getting music** rule ([Families](#families)) can change that for the members and kids in it: everyone
downloads straight away (members only), everyone requests, or nobody gets music (no `requests.create` either).
Admins keep theirs whatever their family's rule (`permissionsFor` in `hub/src/roles.ts`).

The Hub checks the permission on **every** request (`need(req, …)` in `hub/src/http.ts`); the app uses
the list from `GET /api/me` only to decide what to show. A role change applies on the user's next request,
no re-login. The Hub refuses to demote, disable or delete the last admin.

## Families

For a Hub shared by more than one household (say yours, your parents' and your sister's). Families are optional:
a Hub without any works exactly as before. **Only the Hub admin sees or changes family settings** (Settings →
Users → Families); everyone else's calls to them get `403`, and the app never shows them. Code:
`hub/src/families.ts`, `hub/src/routes/families.ts`, migration 28; app: `src/views/Families.tsx`,
`src/components/WhosListening.tsx`.

- **Families and people.** The admin makes families and puts each person in one (or none). A family can have a
  **most people** limit. Each family's card lists its people, with **+ Add someone…**, a drop-down on each row to
  move them to another family (or out of any), and their **Manager** switch; people in no family are under
  **No family**. Moving someone to another family takes their manager switch off (`PUT /api/admin/users/:id/family`).
- **Getting music** (per family, `downloads`): **Each person's own setting** (`person`, the default: Autodownload
  or requesting, as without families), **Download straight away** (`auto`: every grown-up member downloads without
  asking; kids still request), **Request only** (`request`: everyone requests, even with Autodownload) or **Off**
  (`off`: nobody in the family requests or downloads). Admins aren't held by their family's rule. Migration 41.
- **Managers.** The admin ticks **Manager** on a grown-up in a family. A manager gets **Settings → My family**, and
  can only do what the admin switched on for that family:

  | Switch | What the family's managers may do |
  |---|---|
  | **Can register people** | Add members and kids to their family, make invite links into it (`POST /api/admin/invites` makes them for their family only), rename, change between member and kid, set passwords, turn off. Never admins or other managers. |
  | **Kid controls** | Each kid's **Parents** (grown-ups in the family, who approve the kid's requests and get their weekly report), bedtimes and daily limits for their family's kids (`/api/admin/kids`, only those kids), and a **grown-up PIN for their family** that their kids' devices ask for instead of the Hub's. |
  | **Own keys** | Set the family's own shared keys (below). |
  | **Approve requests** | Approve, turn down or mark "already have" music requests from people in their family (not admins'), in **Inbox → To approve**, and get notified of new ones. Picking Soulseek files and clearing the list stay with admins. `GET /api/me` says `approvesFamily: true`. |

  The Hub admin is above every family: they see everyone, every family's kids and keys, and every Hub setting.
- **Shared keys** (Settings → Users → Families → Shared keys). Keys the Hub keeps so nobody types them into a
  device: the AI DJ's Anthropic, OpenAI voice and ollama.com search keys, the tour dates key, the AudD token for "What's this song?", Last.fm's API key and
  shared secret, fanart.tv's key, the Discord application ID and the Spotify sign-in app's Client ID and secret
  ([Spotify sign-in](#spotify-sign-in)). Each can have a value for the whole Hub and one per
  family; a family's own **wins** for the people in it, the whole Hub's comes next, and `WAVELENGTH_LASTFM_*` /
  `WAVELENGTH_FANART_KEY` are only used when neither is saved. The AI DJ's, tour dates' and AudD's whole-Hub keys stay on
  their own pages (Settings → AI DJ, Settings → Features). Last.fm's key and secret are always taken as a pair from
  the same place, since a Last.fm login only works with the API account it was made with (after changing a family's,
  its people connect Last.fm again). Secret keys never leave the Hub and are sealed like server logins (bound to
  family and name). The Discord application ID isn't secret: it reaches devices in `GET /api/me` (`shared`) and
  **wins over one typed on a device**.
- **Servers per family.** A Hub server (Plex, Audiobookshelf, SUB/WAVE, Navidrome…) can be kept to some families:
  tick them under its **Who can use it** (none ticked = every family). Admins always get every server; the
  Navidrome relay checks the same rule. A kid who isn't in a family counts as being in their parents' families
  (`familiesOf` in `hub/src/services.ts`), so a kid an admin made and gave parents gets the family's servers
  without also being put in the family by hand.
- **Switching profiles.** See below.

### Switching profiles

The button with your initial at the top of the sidebar (on phones, top right of Library) opens **Who's listening?**:
everyone in your family, plus anyone else signed in on this device. Tap someone:

- already on this device: switch at once (with their PIN on this device, if they set one; leaving a kid profile
  takes the grown-up PIN, as before);
- in your family but not on this device: type their **switching PIN** and the Hub signs them in here
  (`POST /api/me/switch` makes a device token for them, named after this device). No pairing, no password.
- **your own kid** (you're one of their **Parents**, Settings → Users → People): no PIN, even if the kid set one,
  and even on a Hub **without families**: the picker lists a parent's kids either way (`GET /api/me/family` marks
  them `parent: true`, `noPinNeeded: true`). A parent and kid in different families aren't switched between.

**Getting back from a kid profile.** Leaving a kid profile (switching to someone already on the device, **Sign
out** on the kid's **Me** page, or unlocking bedtime) asks for a PIN, checked by `POST /api/kid/unlock`: the
**grown-up PIN** (the family's, else the Hub's), or **the switching PIN of any of the kid's parents** who isn't
turned off. A kid's own switching PIN never counts. So a parent who set their switching PIN can hand a TV to their
kid without an admin setting a household PIN, and the kid can't get back into the parent's profile. A parent with
neither set is asked to set their switching PIN (typed twice) right before the first switch to their kid, so the
device never ends up stuck in the kid's profile with no way out. `GET /api/me/kid` says `pinSet: true` when any of
these PINs exists. Unlocks are rate limited and audited (`kid.unlocked` with `by: grown-up | parent`).

Everyone sets their switching PIN under **Settings → Account → Switching PIN** (4 to 8 digits, kept as a scrypt
hash). Without one, nobody can switch to them. A grown-up can switch to a kid in their family without a PIN (unless the kid set one), and a
parent to their own kid always; a kid
always needs the other person's PIN, so a kid can't step into a grown-up's profile. Switching never crosses
families: the Hub refuses it, the picker only shows your own family, a profile from another family that's still
signed in on the device can't be switched to (`sameFamily` in `src/store/hub.ts`), and **Add someone to this device**
refuses a person from another family. Wrong PINs are rate limited and audited; the admin can **Clear PIN** for someone who forgot theirs.

### Family sign-ins

A **family sign-in** (`hub/src/familyLogins.ts`) belongs to a whole family instead of one profile: a username and
password, a tinyauth name, or both. Settings → Users → Families → *the family* → **Family sign-ins**. Signing in
with one, on any device and any way (password, **Sign in with tinyauth**, a pairing code, or the web page through
tinyauth), shows **Who's listening?** with the family's profiles, Netflix-style:

- a profile with a switching PIN asks for it; one without opens straight away (kids usually);
- **in a family with kids, grown-ups only open once they have a switching PIN** (shown greyed out until then), so
  a kid on the shared device can't step into a parent's profile, the same rule as switching profiles;
- **admin profiles only show once they have a switching PIN**, so a shared family password never opens an admin
  profile by itself;
- **Stay signed in on this device** (on by default): the device opens straight into that profile until someone
  signs out. Off: next time the app opens it asks who's listening again (its session for that profile is signed out).
  Signing out of a profile goes back to the picker; **Use a different sign-in** forgets the family sign-in.

The device keeps a signed **family token** (`wlf_…`, in the keychain), not a password. It ends 90 days after it was
handed out; each time the device shows the picker it gets a new one, so only a device left unopened that long has to
sign in again (older tokens, without a date, work until 1 April 2027 and are swapped on use). **Set password**, a new
tinyauth name or **Sign out devices** on the family sign-in ends every family token handed out before; profiles
already picked stay signed in (sign them out under Signed-in devices). Usernames and tinyauth names are unique
across profiles and family sign-ins, so every sign-in means one thing. A profile's own sign-in (People → **SSO** or
**Set password**) still goes straight into that profile.

### Merging profiles

Settings → Users → People → **Merge** folds one profile into another, for a duplicate tinyauth made or someone who
ended up with two (`POST /api/admin/users/:id/merge`, `mergeUsers` in `hub/src/users.ts`). Everything the merged
profile had moves to the kept one: devices (they stay signed in, as the kept profile), synced settings, playlists,
history, ratings, requests, shares, follows and the rest; every table that points at a user is followed, read from
the schema. Where both have something that can exist only once (a setting, a rating of the same song), the kept
profile's wins. Its tinyauth name moves over, and its password and switching PIN too when the kept profile has
none. The kept profile keeps its username, name and role. Merging the last admin into a non-admin, or the profile
you're signed in as, is refused. It can't be undone, so make a backup first if in doubt.

## Feature switches

**Settings → Features** (admins) turns each newer feature on or off for the whole household, and separately for
kid profiles: Home and Made for you mixes, Blend, smart offline, sound-alike analysis, AutoMix, casting, the
talking AI DJ, AI DJ web search, DJ mode, artist bios and credits, tour dates, "What's this song?", Sing mode, music videos, share links for anyone, Discord
status, the critter mouth tuner and bit-perfect output. The switches are kept in `hub_settings` (`features`,
see `hub/src/features.ts`); each device gets what's on for its person with `GET /api/me` and hides the rest, and
Hub routes that serve a feature refuse with `403 { feature }` while it's off. Features that cost money or need
an outside service (talking DJ, DJ web search, DJ mode, tour dates, "What's this song?", sound-alike analysis, share links, bit-perfect output) start off.

## Made for you mixes

The Hub makes each person's mixes once a day (`hub/src/mixes.ts`), the first time their app asks for them that
day, from their plays (the same table Rewind uses) and Deezer's related artists and top songs (cached for a day):
On Repeat, Daily Mix 1–4, Discover Weekly, Forgotten favorites and Time Capsule. Songs are sent by title and
artist (plus the track that played, for songs the person played), and each app finds them in its own library.
Deezer suggestions (Discover Weekly, and the new songs in Daily Mixes) also carry `deezer: { link, preview,
explicit }`, so the app can show Discover Weekly's songs the library doesn't have as previews to Get or Request.
Blends mix two to six people who have all said yes (`blend_optin`).

The **daylist** isn't stored: it's made on every `GET /api/mixes?tz=<minutes>` (the device's
`getTimezoneOffset()`) from the person's plays in the same part of the day over the last six months, same kind of
day (weekday or weekend) counting double, and put first. Its name takes the most common mood among its songs when
sound-alike analysis knows them. Requests without `tz` (older apps) get no daylist.


**Don't play this.** Artists and songs a person set to "Don't play" in the app (a synced setting,
`settings.dontPlay` in their prefs) are left out of every mix and DJ station segment, cached ones included
(`hub/src/dontPlay.ts`; the app matches the same way in `src/lib/dontPlay.ts`).
## Discover

Besides keeping a copy of the charts (`hub/src/discover.ts`, `GET /api/discover/fetch`), the Hub helps Discover
three ways:

- **Library check** (`hub/src/libraryIndex.ts`): the Hub keeps the list of every song in its Navidrome in memory
  (listed with the Navidrome admin login under Library updates, 500 songs a call; listed again when the copy is an
  hour old or Navidrome finished a scan since) and matches a whole chart against it in one request. The match is
  the app's: the same title without "(feat. …)"/"(Remastered)" extras (or one that starts with it), then the same
  main artist, or one name containing the other. Songs come back in Navidrome's own fields; an app turns them
  into tracks when it plays from that same Navidrome (same URL, or the only Navidrome login the Hub gave it), and
  checks the rest itself (no scan login, other servers, Plex). Nothing is written to the database.
- **Chart movement** (`hub/src/chartHistory.ts`, table `chart_history`): an app that opens a chart sends what it
  says (titles and artists in rank order); the Hub keeps one snapshot per chart per day for the whole house
  (180 days), and answers with each song's rank on the newest snapshot at least a week old (in the first week,
  the oldest one) and how many weeks in a row it's been on. A week no one opened the chart isn't a gap.
- **For you** (`hub/src/forYou.ts`): scores a chart's songs for the caller from their plays in the last 180 days
  (artists they play), their Release Radar follows, and Deezer's related artists of their 10 most played artists
  (the Made for you lookups, cached a day), with a reason for each.

## Music catalog

How the Hub serves the music itself. A new Hub has all of this on from the start ([Your music server](#your-music-server)).
The phases below are how a household that ran Navidrome moved over, one switch at a time, and they still apply to a
Hub that has a Navidrome next to it (plan and phases: `reviews/wavelength-own-music-server-2026-11-08.md` in the
project files). The Hub reads the music folder itself
(`hub/src/catalog.ts`, table `catalog_songs`, migration 30) and keeps one row per music file: title, artist, album,
album artist, track and disc, year, genre as tagged, explicit / clean (`ITUNESADVISORY`), length, bit rate, format,
MusicBrainz ids, and which Navidrome song it is. **Nothing devices play changes yet:** Navidrome still scans, streams
and hands out ids.

- **Scanning.** A scan walks the folder and only stats files; a file is read with ffprobe (four at a time, lowest CPU
  priority) when it is new or its size or change time moved. The first scan of 26,000 songs takes roughly 15 to 35
  minutes on a NAS; after that a scan takes seconds plus whatever changed. It runs 30 seconds after the Hub starts,
  every hour, after every Navidrome scan (so after downloads, tag edits and deletes), and on **Scan now**.
- **Skipped:** hidden folders (`.wavelength-trash` …) and folders with a `.ndignore`, like Navidrome. Files ffprobe
  can't read are kept with the reason and listed.
- **An empty-looking folder drops nothing.** When a scan finds less than half the files the catalog has (a share
  that isn't mounted), nothing is removed and the scan says so.
- **Matching to Navidrome** is by path. Subsonic's `path` is made up ("Artist/Album/01 - Title.flac") unless a
  player has Report Real Path on, so the real paths come from Navidrome's own API (5000 songs a page, the admin login
  under Library updates). They are mapped onto the music folder (absolute under `WAVELENGTH_NAVIDROME_MUSIC_DIR`, or
  relative to Navidrome's library). When Navidrome's music folder sits above or below the Hub's (`/music/Music` vs
  `/music`), the last three parts (artist folder, album folder, file) match instead, when only one file has them.
  `nd_id`, `nd_album_id` and `nd_artist_id` are saved; files Navidrome doesn't list stay unmatched. Sound-alike
  analysis reads files by these real paths too.
- **One listing of Navidrome.** The library index (Search, Discover's library check, Guest Jam) used to list Navidrome
  every hour, and sound-alike analysis listed it again on its own. Now the library index lists it once
  (`LibraryIndex.navidromeSongs()`), and the catalog's matching and sound-alike analysis both take that copy.
- **Library care reads the catalog** (phase 2, `hub/src/libraryAdmin.ts`). Once a scan has matched at least 95% of
  Navidrome's songs to files, the tag editor, Edit artist, Merge, Library care (Numbered titles, Unmatched songs), the
  genre review and suggestions, and Delete album take their album and song lists from the catalog instead of signing
  in to Navidrome's API. No Navidrome sign-ins means no 429s, and big lists come from SQLite instead of paged HTTP.
  Ids are still Navidrome's. Until the catalog matches (right after the Hub starts, or when Navidrome sees the music
  at other paths), they ask Navidrome as before; an album the catalog doesn't know yet is asked of Navidrome too.
  Every tag save and undo updates the catalog row at once (`catalogWrote()`) and marks the file to be read again on
  the next scan, and Delete album drops its files from the catalog, so the lists don't wait for a rescan.
- **Settings → Server → Music catalog** shows songs, albums, artists and hours, how many match Navidrome, formats,
  top genres, files missing tags, files that couldn't be read, and (up to 100) songs Navidrome lists that no file
  matched (`missing`), with their paths.
- **The Hub answers browsing** (phase 3, `hub/src/subsonicCatalog.ts`, `hub/src/routes/relay.ts`), when an admin
  turns on **Hub answers browsing, search and covers** on that card (`catalog.serve` in `hub_settings`, off by
  default) and the catalog matches (`serving`). For devices that reach Navidrome through the Hub (`/nd/<id>/rest`:
  kids, or everyone with "Send everyone through the Hub"), these Subsonic calls are answered from the catalog
  instead of Navidrome: `getArtists`, `getArtist`, `getAlbum`, `getSong`, `getGenres`, `getSongsByGenre`,
  `getRandomSongs`, `search3`, `getAlbumList2` (alphabetical, newest, random, by year, by genre) and `getCoverArt`
  for albums and songs. Answers use Navidrome's ids, so `stream`, stars, playlists and scrobbles still go to
  Navidrome unchanged; hearts come from the person's `getStarred2` (kept a minute, cleared when they star). Albums
  are grouped by Navidrome's album id and listed under the album artist's id (`nd_album_artist_id`, from Navidrome's
  own API). An artist who is only ever a song's artist (featured, or a joined credit) and no album's is kept too:
  `getArtist` answers for them with no albums, as Navidrome does, and so do `getArtistInfo2`, `getMusicDirectory` and
  their picture (the newest album they're on), but `getArtists` and search list only album artists. Genres split on ";" like Navidrome's; "newest" goes by when a file first turned up (`created`).
  Loudness (`replayGain`) comes from the files' `REPLAYGAIN_*` tags; migration 31 adds these columns and reads every
  file once more to fill them. Covers: the album folder's `cover.*`, `folder.*` or `front.*`, else the picture in the
  file (a song's own, then its album's other songs', so a song without a picture still gets the album's), resized
  with ffmpeg to the size asked and kept in `<data>/covers`. A song or album with no picture anywhere is remembered
  for 10 minutes, and the same cover asked for by several rows at once is made once: a browser opens only 6
  connections to the Hub, so slow covers on a long playlist used to hold up the song starting to play. Navidrome still answers the lists that
  need a person's plays or stars (`recent`, `frequent`, `starred`, `highest`), every other call, ids the catalog
  doesn't know yet (a download before the catalog's next look), artist pictures, and callers that ask for XML.
  Answers from the Hub carry `x-wavelength-answered-by: hub`.
- **The Hub plays the songs** (phase 4, `hub/src/catalogStream.ts`), when an admin turns on **Hub plays the songs**
  on the same card (`catalog.stream` in `hub_settings`, off by default, separate from browsing) and the catalog
  matches (`streaming`). For devices that go through the Hub, `stream` and `download` of a song the catalog knows are
  sent from the music folder instead of fetched from Navidrome: the file as it is (no `format`, `format=raw`, or a
  `maxBitRate` the file is already under) with Range requests for seeking, an ETag and a length; `download` as an
  attachment. A lower `maxBitRate` or another `format` (`mp3`, `opus`, `aac`; mp3 when only a bitrate is asked) is
  converted with ffmpeg as it plays (32 to 320 kbps, `timeOffset` honoured, no seeking inside it, stopped when the
  player goes away). Songs the catalog doesn't know, files that have gone and other formats play from Navidrome.
  Scrobbles, stars and playlists still go to Navidrome, and kids' songs are still checked before they play.
  Navidrome support stays: every Hub phase is a switch, and a Navidrome hosted on its own works without a Hub.
  **Settings → Server → Listening now** shows who sent each song (`playedBy`, `hub/src/playedBy.ts`, kept in memory
  for 30 minutes): "played by the Hub", "Navidrome via the Hub" (switch off or a song the catalog doesn't know), or
  "Navidrome directly" for a device that doesn't go through the Hub at all.
- **Radio stations live on the Hub** (phase 5, `hub/src/radioStations.ts`, table `radio_stations`, migration 33).
  A minute after the Hub starts (then every 10 minutes until it has the Navidrome admin login) it copies Navidrome's
  internet radio stations once, keeping their ids, so each device's station order and hidden stations still match
  (`radio.imported` in `hub_settings`). From then on the app reads and deletes the Hub's Navidrome stations through
  `GET /api/radio/stations` (`src/sources/navidrome.ts`, only for the Navidrome the Hub hands out, `hubId`), and
  devices going through the relay get `getInternetRadioStations` and the create / update / delete calls answered
  from the same list (admins only, as on Navidrome). Navidrome's own list is left as it was; a Navidrome hosted on
  its own keeps its stations. Admins add stations for everyone from the app (Radio → **Add for everyone**, or
  **+ Everyone** on a directory station), and each station can have a logo (`logo_url`, migration 38) that the app
  finds in the radio directory when none is given, and genres (`genre`, comma separated, migration 39) that
  decide its card colour and **By genre** group. Admins can change every field after adding (**Edit station**,
  `PUT /api/admin/radio/stations/:id`). Stations added in Navidrome's own web page after the first copy
  don't show up: add them in Wavelength, or run `POST /api/admin/radio/import` again.
- **Hearts, play counts and ratings live on the Hub** (phase 5, `hub/src/userData.ts`, tables `user_stars` and
  `user_song_plays`, migration 34), when an admin turns on **Hub keeps hearts and play counts** on the Music catalog
  card (`catalog.userData`, off by default). The first time a person's device calls the relay after that, the Hub
  copies their hearts (`getStarred2`) and their plays, last plays and ratings (Navidrome's own API, as them) once
  (`userdata.imported.<user id>`); if Navidrome can't be asked, that call goes to Navidrome and the copy is tried
  again next time. From then on `star`, `unstar`, `scrobble` (finished plays) and `setRating` are recorded on the
  Hub and answered by it, and sent on to Navidrome in the background so Navidrome stays complete for devices that
  talk to it directly. While the Hub answers browsing, songs and albums carry the Hub's `starred`, `playCount`,
  `played` and `userRating`, `getStarred` / `getStarred2` come from the Hub, and so do the Starred, Most played,
  Recently played and Top rated album lists. Changes made on a device that talks to Navidrome directly aren't seen
  by the Hub, so send everyone through the Hub before relying on it.
- **Playlists live on the Hub too** (phase 5, `hub/src/playlists.ts`, tables `server_playlists` and
  `server_playlist_songs`, migration 35), with the same switch. At the same first call the Hub copies the playlists
  the person owns on Navidrome, with Navidrome's ids (`playlists.imported.<user id>`); smart playlists (those with
  rules) stay on Navidrome, which keeps filling them. From then on `getPlaylists` is Navidrome's list with the Hub's
  copies in place of its own (so smart playlists and other people's still show; the person's own carry their relay
  login as `owner`, so the app lets them change them), and `getPlaylist` comes from the Hub when the catalog knows
  every song in it (otherwise Navidrome answers). `createPlaylist` goes to Navidrome first so the new playlist gets
  the same id in both (the Hub makes its own id if Navidrome is away), and `updatePlaylist` and `deletePlaylist` are
  made on the Hub and sent on to Navidrome in the background. Only the owner may change a playlist. Covers (`pl-`
  ids) still come from Navidrome.

### Without Navidrome

Moving from Navidrome. (A new Hub starts here, with no Navidrome at all: [Your music server](#your-music-server). It
answers `409` to turning Navidrome back on, since there's none behind it, and the app hides the Navidrome part of the
card, `hubOnly` in the catalog status.)

Phase 6: **Turn Navidrome off** on the Music catalog card (`PUT /api/admin/catalog/navidrome { off: true }`,
`catalog.standalone`, audited `catalog.navidrome_off`). Navidrome support stays for anyone who hosts their own; this is
one household's switch, and `{ off: false }` lets Navidrome answer again.

- **Before it flips**, while Navidrome can still be asked, the Hub copies what it doesn't have yet: every person's
  hearts, plays, ratings and playlists (with their own Navidrome login, `navidromeLogins`) and the radio stations.
  Anyone whose copy fails is listed (`notCopied`) and Navidrome stays on, unless the admin sends `force: true` ("Turn
  it off anyway"). The catalog must be usable (scanned and matched to Navidrome's ids) first.
- **Ids.** Navidrome's ids stay. A file Navidrome never saw gets a song id made from its path (`h` + 20 hex digits).
  Songs are grouped into albums by album artist, title and year and into artists by name, as Navidrome's scan did,
  and each group keeps the id most of its songs already have (`Catalog.giveIds`, after every scan): renaming an
  album keeps its id, Merge (same title, album artist and year) folds the smaller album into the bigger one, two
  releases with the same title but different years stay apart, and a new song on a known album lands on it. Albums
  Navidrome split for another reason (same title, artist and year) become one.
- **Every device goes through the Hub** (`navidromeOff` in services.ts): `/api/me/services` hands each device a relay
  login whether or not the person has a Navidrome account, and nobody needs one any more (creating one is refused).
- **Labelled as the Hub.** The login the Hub hands out carries `hubServed: true`, and the app shows that server as
  **Hub** (when it has the default name "Navidrome") and says "the Hub" instead of "Navidrome" in its messages
  (`src/lib/serverName.ts`). With Navidrome back on the mark is gone, so the app says Navidrome again and a Hub-served
  library is never mistaken for Navidrome's.
- **The relay answers everything itself** and never calls Navidrome: browsing, search, covers (a playlist's is its
  first song's; an artist's, see the next point), streaming, hearts, plays, ratings, playlists (new ones get a UUID; one with a song the catalog doesn't know answers with the songs it does, and `songIndexToRemove` counts only those),
  radio stations, play history (Navidrome's native `/api/song` shape, from the Hub's plays), plus `ping`,
  `getLicense`, `getMusicFolders`, `getOpenSubsonicExtensions`, `getScanStatus`, `startScan` (a catalog scan),
  `getUser`, `getNowPlaying` (from scrobbles without submission), `getIndexes`, `getMusicDirectory`, `getAlbumList`,
  `search2`, `getTopSongs` (the artist's songs this person played most), `getArtistInfo2` (artists sharing the most
  genres, no biography), `getAlbumInfo2`, `getSimilarSongs2` (sound-alike analysis), lyrics from the files
  (`getLyricsBySongId`, `getLyrics`; see [Lyrics](#lyrics)), and each person's play queue and bookmarks
  (`savePlayQueue`, `getPlayQueue`, the OpenSubsonic `…ByIndex` pair, `createBookmark`, `getBookmarks`,
  `deleteBookmark`; tables `play_queues` and `bookmarks`, `hub/src/playQueue.ts`), so Symfonium, Feishin and the like
  pick up where they or another of the person's devices left off. Songs in a saved queue whose files have gone are left
  out when it's read back, and the playing song is found again by its place. Anything else is error 70. Answers are
  JSON whatever `f` asks for.
- **Artist pictures** (`hub/src/artistPictures.ts`), which Navidrome used to find, best first:
  1. A picture in the artist's own folder: `artist.*` in the folder above their albums (`Artist/Album/…`), or
     `folder.*` / `cover.*` there when the folder has the artist's name (deemix saves one as `folder.jpg`), then
     `artist.*` in one of their album folders. The top of the music folder is never used, so a flat layout
     (`Artist - Album/`) doesn't give everyone the same picture.
  2. Their **Deezer** picture: the Deezer artist set in Edit artist → **Match**, else the one with exactly their name
     and the most fans (Deezer's grey placeholder doesn't count). It's downloaded once and kept in
     `<data>/artist-pictures`, so each artist is looked up once. Deezer having nobody is remembered for 30 days (a
     `.none` file), and a failed lookup (offline, rate limited) for 10 minutes. Matching them to "Not on Deezer" skips
     this step. Changing the match looks them up again.
  3. Their newest album's cover (someone only featured: the newest album they're on), as before.

  The Artists page asks for every picture at once, so Deezer is asked 3 at a time and at most 8 times a second. A
  picture still being looked up after 6 seconds, or one Deezer couldn't be asked for, gets the album cover for now with
  `cache-control: no-store`, so the device asks again next time and gets the real picture; everything else is cached
  for a day. A picture an admin set with **Change picture** ([Cover art](#cover-art)) still wins on every device. With
  Navidrome on, artist pictures are Navidrome's, as before.
- **The Hub's own jobs** read the catalog instead: the library index (Search, Discover, Jam) lists it, sound-alike
  analysis needs no Navidrome login, Library care and the editors use only the catalog, and rescans after downloads,
  tag edits and deletes are catalog scans (`Library.ownScan`).

- **Other music apps** (SUB/WAVE, Symfonium, Feishin…) get a login of their own under Settings → Hub → Other music
  apps (`GET`/`POST /api/me/app-logins`, audited `device.app_login`): the Hub's own address (`<hub>`, which answers `/rest/…` itself; `<hub>/nd/<id>` works too)
  and a relay login. Each is a device with platform `subsonic-app`, so its password (made from the device id) can be
  shown again and Remove signs it out. For SUB/WAVE they go in `NAVIDROME_URL`, `NAVIDROME_USER` and
  `NAVIDROME_PASSWORD`. Available whenever the person's devices go through the Hub (Navidrome off, or "Send everyone
  through the Hub").

Going back to Navidrome: it never saw what changed while it was off (hearts, plays, playlists, new songs' ids).

**Keeping it quick.** The Hub zips JSON answers over 1 KB for clients that ask (`hub/src/compress.ts`, Brotli at a fast
level, else gzip, off the main thread); the app asks through its HTTP plugin's `gzip` feature. A page of 500 albums is
about 155 KB plain and a tenth of that zipped. The in-memory copy of the catalog behind the Hub's answers is updated
song by song after a tag edit or a scan that read a few files (`catalogChanged(paths)`, `View.patch`), and built again
only when songs come, go or change album (about a quarter of a second for 30,000 songs). A scan that finds nothing new
leaves it alone. Each person's hearts and plays are kept in memory until they change, and the list of playlists adds up
lengths without building every song.

Needs the music folder mapped (`WAVELENGTH_MUSIC_DIR`, `/music` in the image). Matching also needs the Navidrome login
under Library updates; without it the catalog still scans.

## Search

With the Navidrome admin login set under Library updates, the app's Search page asks the Hub instead of searching
Navidrome song by song (`hub/src/librarySearch.ts`, `GET /api/library/search`). It uses the same in-memory list of
every song as Discover's library check, indexed by every word of each title, artist and album, and:

- **forgives typos** (one letter off from 4 letters, two from 8, letters swapped: "kendirck", "beyonse") and finds
  words by their start ("kend lam"); when a word only matched with a typo, the answer has `didYouMean` and the app
  shows *Showing results for …*,
- ignores case, accents, punctuation, "&" vs "and" and apostrophes, and finds names run together ("acdc", "gods plan"),
- puts the exact title first, then artists the person searching played in the last year (`plays` table).

Albums and artists are put together from the matching songs. **Artists are the people in each credit, one by
one** (`creditNames` in `hub/src/credits.ts`): "Lil Durk • J. Cole", "Calboy;Meek Mill;Lil Durk" and "DJ Khaled
feat. Lil Baby & Lil Durk" give Lil Durk once, plus J. Cole, Calboy, Meek Mill, DJ Khaled and Lil Baby. Credits
always split on feat./ft./featuring, "•", "·", ";" and " / "; on "&", "and", "x", "with" and commas only when one of
the names is credited on its own somewhere in the library, so "Simon & Garfunkel" and "Tyler, The Creator" stay one
artist. The exact name comes first. Each artist gets Navidrome's id (from the songs' OpenSubsonic `artists`, or a
song credited to just them) and picture (`ar-<id>`); one Navidrome has no id for comes back as `name:…`, which the
app leaves out because it can't open it. The catalog's `search3` (Music catalog, phase 3) likewise replaces a joined
album artist with the artists in it that have albums of their own, exact name first. The app uses the answer only when the Hub's Navidrome
is one of its own servers (as for Discover); other servers (Plex, Audiobookshelf, a second Navidrome) and the radio
directory are still searched by the app at the same time. With an older Hub, or before the first listing, the app
searches as before. Recent searches are kept on each device.

A search of three words or more also looks through the **lyrics** the house has found (below) and lists matching
songs from the library under *In the lyrics*, with the line that matched (kid profiles see it masked).

## Lyrics

The apps still find lyrics themselves (the music server's own, then LRCLIB, then lyrics.ovh: `src/lib/lyrics.ts`), but
share them through the Hub (`hub/src/lyricsCache.ts`, tables `lyrics_cache` and `lyrics_fts`):

- Before asking LRCLIB, an app asks `GET /api/lyrics?key=` with the song's key (cleaned-up artist and title and its
  length to 10 seconds, since synced times differ between takes). Another device's find comes back in one call.
- What an app finds (including Navidrome's own lyrics) it sends with `PUT /api/lyrics`, so LRCLIB is asked once per
  song for the whole house. Kept 180 days, then looked up again. At most 400 lines of 500 characters.
- The words are indexed with SQLite FTS5 for search by lyrics.
- Word times (below) are kept too, when every word in the line has one.

An older Hub answers 404 and the app stops asking until it restarts.

### Lyrics in your files (Navidrome off)

With Navidrome off the Hub serves the lyrics kept with the music, as Navidrome did (`hub/src/fileLyrics.ts`), to the
app and to other Subsonic apps (OpenSubsonic `getLyricsBySongId`, and the old `getLyrics` by artist and title):

- a **`.lrc` file next to the song** with the same name (`01 Song.flac` → `01 Song.lrc`, any case), and
- the **lyrics tag** in the file: ID3 `USLT` (`lyrics-eng`), Vorbis / FLAC / Opus `LYRICS` or `UNSYNCEDLYRICS`, MP4
  `©lyr`. A tag that holds LRC with times counts as synced.

Synced ones come first, then the `.lrc` before the tag. `[offset:±ms]` is sent as OpenSubsonic's `offset`, and
`[la:eng]` as the language. Files are read when a song's lyrics are asked for (not in the catalog scan) and kept in
memory for 10 minutes, so a new or edited `.lrc` shows within that time.

**Word times.** Enhanced LRC (`[00:12.00]<00:12.00>Some <00:12.40>words`, or `[mm:ss]` stamps inside the line) is
taken apart: other apps get the plain line, and each line also carries Wavelength's own `words` list (`start` in ms,
the word, and `end` in ms when a stamp with no word after it closes the word). Words before a line's first word time
start with the line. A line with several line stamps (sung more than once) keeps no word times. The app lights the
line up word by word, and the critters' mouths stop with the last word and stay shut through long pauses inside a
line. LRCLIB entries with word timing (its Lyricsfile) and `.lrc` files from other tools that have word times work
the same in the app. The shared lyrics cache keeps each word's `end` too.

In the app these show as "Lyrics from your music files". Plain lyrics from the files still get one LRCLIB lookup
for a synced version, as before.

## Sound-alike analysis

Off until an admin turns on **Sound-alike analysis** in Settings → Features. Then the Hub lists the Navidrome
library every hour (it needs the Navidrome admin login under Library updates, and the music folder mapped to
`/music` like the tag editor) and analyses each song once, one at a time at low priority: ffmpeg decodes a
minute from about a third of the way in, and `hub/src/sonic/analyse.ts` measures its tempo and beat, key,
loudness, energy, brightness, and the timbre and harmony numbers "sounds like" compares. No AI model and no
extra container; about 1–2 seconds a song on a NAS, so a big library takes a night the first time. Progress
shows under the switch. Results are in the `sonic_songs` table; a song whose file changes is analysed again.

## AI DJ

The Hub runs the AI DJ chat and keeps its API key, model choice, prices, per-account switch and spending limits.
Setup guide, costs, how it works and its API: [AI-DJ.md](AI-DJ.md).

## MCP server

The Hub is an [MCP](https://modelcontextprotocol.io) server, so an AI assistant such as Claude can use your music as
you: search the library, see your open players, play songs, albums and playlists on them, pause, skip and turn them
down, and read what you listen to. Ask it "play some Fleetwood Mac on the kitchen speaker", "what have I played most
this month?" or "put my Road trip playlist on my phone, shuffled".

**Set it up**

1. In Wavelength, **Settings → Account → AI assistants**: give it a name ("Claude") and press **Make an assistant
   token**. Copy the token (it's shown once) and the server address, `https://<your hub>/mcp`.
2. Add the Hub to your assistant as a remote MCP server that sends the token as `Authorization: Bearer <token>`:
   - **Claude Code:** `claude mcp add --transport http wavelength https://<your hub>/mcp --header "Authorization: Bearer <token>"`
   - **Claude Desktop** and other apps that take a JSON config: use `mcp-remote` with the same header:
     ```json
     { "mcpServers": { "wavelength": { "command": "npx", "args": ["mcp-remote", "https://<your hub>/mcp", "--header", "Authorization: Bearer <token>"] } } }
     ```
   The Hub must be reachable from where the assistant runs (your reverse proxy's address, not `localhost`, unless
   they're on the same machine).
3. To stop it, remove the device with the assistant's name under **Settings → Account → Your devices**.

Kid profiles can't make an assistant token. Everything the assistant does is as the person who made it: only their
players, playlists and listening, with their permissions.

**Tools**

| Tool | What it does |
|---|---|
| `search_library` | Songs, albums and artists in the library (typo-tolerant, ranked by what you play), and songs whose lyrics match |
| `album_songs` | An album's songs in order |
| `list_players` | Your open devices, what each plays, position, volume and how many songs are queued |
| `play` | Songs (`song_ids`) or an album (`album_id`) on a player: `mode` `now`, `next` or `end`, optional `shuffle` |
| `control_player` | `toggle`, `play`, `pause`, `next`, `prev`, `seek` (seconds) or `volume` (0–1, or 0–100) |
| `list_playlists`, `playlist_songs`, `play_playlist` | Your Wavelength playlists, their songs, and playing one on a player |
| `listening_stats` | Your top artists and songs for a week, month, year or all time, and what you played last |
| `similar_artists`, `artist_top_songs` | From Deezer, like the AI DJ's (outside the library) |

A player is a device with Wavelength open and **Let my other devices see and control this one** on (Settings → Account → Devices). It
plays the songs from its own copy of the Hub's library, so the device needs that server added (as every device with
the Hub as its music server has).

> **Developer notes.** `hub/src/routes/mcp.ts`: MCP's Streamable HTTP transport without sessions or an event stream;
> each `POST /mcp` is one JSON-RPC request (`initialize`, `ping`, `tools/list`, `tools/call`) answered with JSON, and
> notifications get `202`. Protocol versions `2025-11-25`, `2025-06-18` and `2025-03-26`. A tool's error is a result
> with `isError: true`, so the assistant reads it and can try again. Playing goes through remote control
> (`RemoteControl` from `routes/remote.ts`); the `songs` command is turned into tracks by `playSongs` in
> `src/lib/remote.ts`. Assistant devices have the platform `assistant` and, like Home Assistant, are never players.
> Tests: `hub/test/mcp.test.ts`.

## API

The AI DJ's routes (`/api/dj…`, `/api/admin/dj…`) are listed in [AI-DJ.md](AI-DJ.md#api).

JSON in and out. Authenticated calls send `Authorization: Bearer wlh_…`. Errors are `{ "error": "…" }`
with a 4xx status.

| Method & path | Who | What |
|---|---|---|
| `GET /api/health` | anyone | `{ ok, version, setupNeeded, sso }` |
| `POST /auth/setup` | anyone, empty Hub only | `{ username, password, displayName?, deviceName?, platform? }` → session |
| `POST /auth/login` | anyone | `{ username, password, deviceName?, platform? }` → session, or `{ pick: { familyToken, family, profiles } }` for a family sign-in |
| `POST /auth/family` | a family token | `{ familyToken }` → `{ pick }` again (the picker on a device that didn't stay signed in) |
| `POST /auth/pick` | a family token | `{ familyToken, userId, pin?, deviceName?, platform? }` → session for that profile; `401 { pin: true }` when its PIN is needed or wrong; `403 { needsPinSetup: true }` for a grown-up without a PIN in a family with kids. PIN tries: 10 an hour and 25 a day per profile, shared with switching |
| `POST /auth/sso/session` | tinyauth, `X-Wavelength-Web: 1` | the web page's own sign-in: session or `{ pick }`; `403 { notLinked }` when tinyauth's name isn't linked |
| `GET /auth/sso/web` | tinyauth | through tinyauth's login, then back to `/?sso=1` |
| `POST /auth/device` | anyone | `{ deviceName?, platform? }` → `{ deviceCode, userCode, verificationUrl, verificationUrlComplete, expiresIn, interval }` |
| `POST /auth/device/token` | the pairing device | `{ deviceCode }` → `202 {status:'pending'}`, `403 denied`, `410 expired`, or `200` session (`{ pick }` when approved with a family sign-in) |
| `POST /auth/logout` | signed in | signs this device out |
| `GET /api/me` | signed in | `{ user, device, permissions, twoFactor, kids, features, shared }` (`kids`: the kids this person is a parent of; `features`: `{ homeMixes: true, … }`, which feature switches are on for this person; `shared`: `{ discordAppId }` from their family or the whole Hub). `user` has `familyId`, `familyManager`, `hasSwitchPin` |
| `GET /api/me/family` | signed in | `{ name, people: [{ id, displayName, role, hasSwitchPin }] }`: your family, for Who's listening? (no family settings) |
| `PUT /api/me/switch-pin` | signed in | `{ pin }` (4–8 digits) or `{ pin: null }`: the PIN your family switches to you with |
| `POST /api/me/switch` | signed in | `{ userId, pin?, deviceName?, platform? }` → session for someone in your family; `403` wrong PIN, `409` they have no PIN (a grown-up may switch to a kid without one), `404` not in your family |
| `GET`/`POST /api/admin/families`, `PATCH`/`DELETE …/:id` | `users.manage` | families `{ id, name, canRegister, ownKeys, kidControls, approveRequests, downloads, maxPeople, people }` (`downloads`: `person`, `auto`, `request` or `off`); deleting one keeps its people (without a family) and drops its keys |
| `PUT /api/admin/users/:id/family` | `users.manage` | `{ familyId \| null, manager? }` |
| `DELETE /api/admin/users/:id/switch-pin` | `users.manage` | takes a forgotten switching PIN off |
| `GET /api/admin/keys?familyId=`, `PUT /api/admin/keys` | `users.manage` | shared keys of the whole Hub (`familyId` 0) or a family: `[{ name, label, secret, hubWide, set, hint }]`, plus `env`; `PUT { familyId, values: { name: value \| '' } }` |
| `PUT /api/admin/services/:id/families` | `keys.manage` | `{ ids }`: only these families get the server; `[]` = every family |
| `GET /api/family` | a family's manager | `{ family, people, keys? }` (keys with **Own keys**) |
| `POST /api/family/users`, `PATCH /api/family/users/:id` | manager, **Can register people** | add a member or kid to their family `{ username, displayName?, role, password }` / change one `{ displayName?, role?, password?, disabled? }` |
| `PUT /api/family/users/:id/guardians` | manager, **Kid controls** | `{ ids }`: a kid's parents, grown-ups in the family |
| `PUT /api/family/keys` | manager, **Own keys** | `{ values }`: the family's own shared keys |
| `GET /api/mixes[?fresh=1]` | signed in, `homeMixes` on | `{ mixes: [{ id, name, description, kind, songs: [{ title, artist, album?, duration?, coverUrl?, track?, because? }] }], builtAt }`; made once a day (or now with `fresh=1`) |
| `GET /api/blend/people` | signed in, `blend` on | `{ optedIn, people: [{ id, displayName, optedIn }] }`: who you may blend with (grown-ups with grown-ups and their own kids; kids with their parents) |
| `PUT /api/blend/optin` | signed in, `blend` on | `{ on }`: let others make Blends with you |
| `GET /api/blend?with=<id,id>` | signed in, `blend` on | `{ mix }`; `409` until you and each of them opted in |
| `GET /api/tours?artist=` | signed in, `tourDates` on | `{ events: [{ date, time?, venue, city, country?, url? }] }`: upcoming, this artist only, kept 6 hours; `409` until an admin saves a key |
| `GET /api/videos?artist=&title=[&duration=]` | signed in, `musicVideos` on | `{ video: { id, title, channel, duration? } \| null }`: the official video's YouTube id, found with yt-dlp, kept a month |
| `GET /api/videos/episode?show=&title=[&duration=]` | signed in, `musicVideos` on | Same shape: a podcast episode's video, when the show posted it. The title has to match, the length has to be within about a third, and clips, trailers and reactions don't count (`pickEpisodeVideo`) |
| `GET /api/tours/status` | signed in | `{ available }`: the feature is on for you and a key is saved |
| `GET /api/song-id` | signed in | `{ available }`: "What's this song?" is on for you and the service's key is saved |
| `POST /api/song-id` | signed in, `songId` on | a clip as raw audio (`content-type: audio/…`, 3 MB at most) → `{ match: { title, artist, album?, released?, label?, isrc?, cover?, deezerLink?, spotifyId?, songLink?, explicit?, offset? } \| null, hidden? }`. `hidden`: a kid asked and the song isn't for kids. `409` until a key is saved, `429` at the monthly limit, `502` when the service refuses the key |
| `GET`/`PUT /api/admin/song-id` | `users.manage` | `{ provider: 'audd'\|'acrcloud', host?, monthlyLimit?, key?, secret? }` (`''` removes a key) → `{ provider, host, monthlyLimit, keySet, hint, secretSet, unreadable, used }`; keys never leave the Hub. See [USER-GUIDE.md](USER-GUIDE.md#whats-this-song) |
| `GET`/`PUT /api/admin/tours` | `users.manage` | `{ provider: 'ticketmaster'\|'bandsintown', key? }` (`''` removes it) → `{ provider, keySet, hint }`; the key is sealed and never sent back |
| `GET /api/sonic/similar?id=\|artist=&title=[&limit=]` | signed in, `sonic` on | `{ song, songs: [{ id, title, artist, album, duration, bpm, key, energy, mood, match }] }`: closest first, at most 3 per artist; `404` until that song is analysed |
| `GET /api/sonic/journey?from=&to=[&steps=]` | signed in, `sonic` on | `{ songs }` from one song to another (ids, or `fromArtist`/`fromTitle`, `toArtist`/`toTitle`) |
| `GET /api/sonic/search?q=` | signed in, `sonic` on | analysed songs whose title and artist contain the words |
| `POST /api/sonic/lookup` | signed in, `sonic` on | `{ songs: [{ id? , artist?, title? }] }` (500 at most) → `{ features: [… or null] }` with `beatStrength`, `beatPhase`, `offset`, `loudness` too |
| `GET /api/admin/sonic`, `POST /api/admin/sonic/rescan` | `server.view` | progress `{ on, blocked, total, analysed, failed, running, current, lastListAt, lastError }` / list the library again now |
| `GET/PUT /api/admin/sso` | `users.manage` | single sign-on settings `{ sso: { enabled, proxySecret, trustedProxies, admins, adminGroup, autoCreate, name } }`; ones the environment sets are listed in `locked` and refused (409); audited without the secret |
| `POST /api/admin/sso/secret` | `users.manage` | `{ secret }`: a fresh random proxy secret (not saved) |
| `GET/POST /api/admin/family-logins` | `users.manage` | list / `{ familyId, username?, password?, ssoSubject? }` add a family sign-in |
| `PATCH/DELETE /api/admin/family-logins/:id` | `users.manage` | change `{ username, password, ssoSubject, signOutEverywhere }` (a new password or tinyauth name ends its family tokens) / delete |
| `POST /api/admin/users/:id/merge` | `users.manage` | `{ into }`: move everything of this profile into `into`, then delete it |
| `GET /api/admin/features` | `users.manage` | `{ features: { homeMixes: { on, kids }, … } }` (see "Feature switches") |
| `PUT /api/admin/features` | `users.manage` | `{ features: { blend: { on: false }, musicVideos: { kids: true } } }`: only what's sent changes; audited |
| `GET /api/me/2fa` | signed in | `{ enabled, recoveryLeft }` |
| `POST /api/me/2fa/setup` | signed in, Hub-password users | `{ password }` → `{ secret, uri }` (`otpauth://`, for a QR code) |
| `POST /api/me/2fa/enable` | signed in | `{ code }` → `{ recovery: [10 codes] }`, shown once |
| `DELETE /api/me/2fa` | signed in | `{ password, otp }` turns it off |
| `DELETE /api/admin/users/:id/2fa` | `users.manage` | turn off someone's two-step sign-in |
| `PUT /api/admin/users/:id/guardians` | `users.manage` | `{ ids }`: a kid's parents (grown-up accounts) |
| `GET /api/household/playlists`, `POST …` | signed in, not kids | household playlists / start one `{ name, tracks? }` (everyone else is notified, kind `share`) |
| `GET /api/household/playlists/:id` | signed in, not kids | `{ playlist, tracks: [{ id, track: { title, artist, album?, duration?, coverUrl? }, addedBy, addedAt }] }` |
| `PATCH …/:id`, `DELETE …/:id` | its owner or `users.manage` | `{ name }` / delete it |
| `POST …/:id/tracks` | signed in, not kids | `{ tracks }` (up to 500 at a time, 2000 in all) → `{ added }` |
| `DELETE …/:id/tracks/:entry` | whoever added it, the owner, or `users.manage` | take a song off |
| `PUT …/:id/order` | signed in, not kids | `{ ids }`: entries in their new order; ones not listed follow |
| `PATCH /api/me` | signed in | `{ displayName }` |
| `PUT /api/me/password` | signed in, Hub-password users | `{ currentPassword, newPassword }` |
| `GET /api/me/devices`, `DELETE /api/me/devices/:id` | signed in | your devices |
| `POST /api/me/sso-link` | signed in, SSO on | `{ url, expiresIn }`: one-time link to attach a tinyauth identity |
| `DELETE /api/me/sso` | signed in, with a Hub password | unlink single sign-on |
| `GET /api/me/prefs` | signed in | `{ prefs: { key: { value, updatedAt } } }` |
| `GET /api/me/playlists`, `PUT …` | signed in | your own Wavelength playlists (`{ playlists: [{ id, name, tracks, createdAt, updatedAt, deleted? }] }`); a PUT keeps each one only if it's newer and answers with them all |
| `GET /api/me/history`, `POST …` | signed in | your play history, newest first (`?limit=`, up to 1000) / add plays `{ plays: [{ playedAt, track }] }` |
| `GET /api/me/remote/wait?timeout=` | signed in | wait (up to 25 s) for commands from your other devices: `{ commands: [{ id, action, value?, queue?, index?, position?, play?, from, at }] }` |
| `PUT /api/me/remote/state` | signed in | what this device is playing: `{ queue (up to 300), index, position, duration, playing, volume }` |
| `GET /api/me/remote/devices` | signed in | your devices that are open, each with `current`, `listening` and its `state` (position worked out to now) |
| `POST /api/me/remote/command` | signed in | `{ deviceId, action: toggle/play/pause/next/prev/seek/volume/jump/load, value?, index?, queue?, position?, play? }` to one of your own devices. Devices also get `songs` commands from the MCP server: `{ songs, server, mode: now/next/end }`, library songs they turn into their own tracks |
| `DELETE /api/me/remote` | signed in | this device stops showing up |
| `GET /api/together`, `POST …` | signed in | parties going on now / start one with this device as host (`{ name?, guestsAdd?, guestsControl? }`) |
| `POST /api/together/:id/join`, `…/leave` | signed in | join / leave (the host leaving ends it) |
| `PATCH /api/together/:id` | host | `{ guestsAdd?, guestsControl? }` |
| `PUT /api/together/:id/state` | host | `{ queue, index, position, duration, playing }`, which guests follow |
| `POST /api/together/:id/request` | member | `{ action: add/playNext/next/prev/toggle/seek/jump, tracks?, value?, index? }`, applied by the host's device |
| `GET /api/together/:id/wait?version=` | member | waits (up to 25 s) for a newer version; the host also gets requests. `{ party: null }` once it's over |
| `POST /api/me/homeassistant`, `GET /api/ha/players`, `POST /api/ha/players/:id` | signed in | Home Assistant: its own token, your players by name, commands to them ([HOME-ASSISTANT.md](HOME-ASSISTANT.md)) |
| `GET /api/ha/players/:id/cover` | signed in | the picture of the library song one of your players is on, for the [Car Thing](CAR-THING.md) |
| `POST /api/me/assistant` | signed in, not kids | `{ name? }` → `{ token, url, deviceId }`: a token of its own for an AI assistant, for the MCP server below |
| `POST /mcp` | signed in | The [MCP server](#mcp-server): one JSON-RPC request per POST (`GET` and `DELETE` answer 405) |
| `PUT /api/me/activity`, `DELETE …` | signed in | house activity: `{ title, artist, album?, playing }` for the song playing now (dropped unless the person shares, `settings.shareListening`: grown-ups by default, kids only when they turn it on) / stopped |
| `GET /api/activity` | signed in | `{ listeners: [{ userId, displayName, title, artist, album?, playing, device, at }] }` from the last 5 minutes: not yourself, kids only to their guardians, nothing not-for-kids to kids |
| `POST /api/together/:id/jam` | host, not kids | `{ on }`: turns the Guest Jam link on (a new code each time) or off; the host's party view carries `jam` (the link, or `null`) |
| `GET /jam/:code` | anyone | the Guest Jam page; `404` once the link is off or the party ended |
| `GET /api/jam/:code`, `…/search?q=` | anyone with the link | what's playing and the next 10, by name only / up to 25 songs from the library index (explicit ones left out while a kid is in the party) |
| `POST /api/jam/:code/add` | anyone with the link | `{ id, name }`: a song from the library index goes to the host as an `add` request from "<name> (guest)"; 12 per address per 10 minutes, `403` while guests can't add |
| `GET /api/me/rewind?year=&month=&tz=` | signed in | your Rewind for a year (or one month of it); `tz` is the device's `getTimezoneOffset()` so days and hours are local |
| `GET /api/me/rewind/periods?tz=` | signed in | `{ periods: [{ year, month, plays }] }`, newest first |
| `PUT /api/me/prefs` | signed in | `{ changes: { key: { value, updatedAt } } }` → `{ applied, stale, prefs }`. Newest `updatedAt` wins per key. |
| `GET/POST /api/admin/users` | `users.manage` | list / create `{ username, role, password?, ssoSubject?, displayName?, autodownload? }` |
| `PATCH/DELETE /api/admin/users/:id` | `users.manage` | change `{ displayName, role, password, ssoSubject, autodownload, disabled }` / delete |
| `GET /api/admin/devices`, `DELETE /api/admin/devices/:id` | `users.manage` | every signed-in device / sign one out |
| `GET /api/me/services` | signed in | `{ services: [{ id, kind, name, url, config, secrets, ownLogin }] }`: the server logins this user may use |
| `GET/POST /api/admin/services` | `keys.manage` | list (secrets shown as `secretsSet`, never values) / add `{ kind, name, url, access?, config?, secrets? }` |
| `PATCH/DELETE /api/admin/services/:id` | `keys.manage` | change (a secret set to `''` or `null` is cleared, a missing one kept) / remove |
| `PUT/DELETE /api/admin/services/:id/users/:userId` | `keys.manage` | let someone use a "chosen" server, with an optional own login `{ secrets: { token } }` / take it away |
| `GET/POST/PUT/DELETE /api/admin/subwave/:id/<path>` | `subwave.control` | a SUB/WAVE admin call, made by the Hub with its saved admin login (`<path>` is relative to SUB/WAVE's `/api`) |
| `GET /api/downloads/deemix` | `downloads.run` | `{ user }`: who deemix is logged in as (the Hub logs in with its ARL) |
| `GET/POST /api/downloads/deemix/queue` | `downloads.run` | deemix's queue / add `{ link, bitrate? }` (a Deezer link). A link deemix still lists as finished or failed is taken off and queued again; one still waiting or downloading is left alone |
| `GET /api/downloads/deemix/progress` | `downloads.run` | `{ items, clean }`: deemix's queue made readable (see "Following deemix downloads") and the clean versions the Hub is holding |
| `POST /api/downloads/deemix/queue/:uuid/cancel` | `downloads.run` | Cancel a download, or take a finished one off deemix's list |
| `POST /api/downloads/deemix/queue/:uuid/retry` | `downloads.run` | Take it off deemix's list and queue it again (a clean version goes back through the clean folder) |
| `POST /api/downloads/deemix/queue/clear` | `downloads.run` | Clear finished and failed downloads off deemix's list |
| `DELETE /api/downloads/deemix/clean` | `downloads.run` | `{ link }`: take a clean version out of the Hub's line before deemix gets it (409 once it's being handed over) |
| `POST /api/downloads/ytdlp/search` | `downloads.run` | `{ query }` → `{ results }` (YouTube search, or a link's contents) |
| `GET/POST/DELETE /api/downloads/ytdlp/jobs` | `downloads.run` | downloads (your own; admins see everyone's) / start `{ url, title?, channel? }` / clear finished |
| `POST /api/requests` | `requests.create` | ask for music `{ link, kind?, title, artist?, cover?, note? }` → `{ request }`. With `downloads.run` it is approved (downloaded) straight away |
| `GET /api/requests` | signed in | your requests, newest first; approved ones carry `downloadedAt` and `readyAt` (scanned into the library) |
| `GET /api/requests/counts` | signed in | `{ unseen, pending }`: your decided requests you haven't looked at, and (with `requests.approve`) how many wait |
| `POST /api/requests/seen`, `DELETE /api/requests/:id` | signed in | mark yours as seen / cancel one still waiting |
| `GET /api/admin/requests?status=` | `requests.approve` (or a parent / a family manager with **Approve requests**: only those people's) | everyone's requests, waiting ones first |
| `POST /api/admin/requests/:id/approve` | `requests.approve` | `{ bitrate? }`: the Hub downloads it (Deezer links with deemix, anything else with yt-dlp), or `{ slskd: { username, files: [{ filename, size }] } }` downloads a Soulseek folder for it; `failed` with the reason if that didn't work, and approving again retries |
| `POST /api/slskd/test` | `downloads.run` | `{ message }`: whether slskd is signed in to Soulseek |
| `POST /api/slskd/searches` | `downloads.run` | `{ query }` → `{ id }` |
| `GET /api/slskd/searches/:id` | `downloads.run` | `{ done, responses, folders: [{ username, folder, name, files, size, format, lossless, bitRate, freeSlot, speed, queue }] }`, best first |
| `POST /api/slskd/downloads` | `downloads.run` | `{ username, files: [{ filename, size }], label? }`, audited |
| `GET /api/slskd/downloads` | `downloads.run` | slskd's downloads by folder: `{ downloads: [{ username, name, files, done, failed, progress, state }] }` |
| `POST /api/admin/requests/:id/reject`, `/have`, `DELETE …/:id` | `requests.approve` | reject `{ reason? }` / "already in the library" / remove |
| `GET /api/people` | signed in | who you can share with: `{ people: [{ id, username, displayName, kid }] }` |
| `POST /api/shares` | signed in | `{ to: userId \| null (everyone), kind, title, subtitle?, cover?, note?, payload }`; `kind` is playlist, album, track, artist, station or favorites; `payload` is `{ tracks: [{ title, artist, album?, duration?, coverUrl? }] }`, `{ station: { name, streamUrl, … } }` or `{ artist }` (512 KB at most) |
| `POST /api/public-links` | signed in, `publicShares` on, not kids | `{ kind: playlist\|album\|track\|artist, title, subtitle?, cover?, note?, payload, days? }` → `{ link, url }`; only names are kept (500 songs at most), a cover with a login in it is dropped |
| `GET /api/public-links` | signed in | your links with `views`, `songs` and `url` |
| `DELETE /api/public-links/:token` | the owner, or `users.manage` | takes it down |
| `GET /s/:token` | anyone | the public page; `404` when expired, taken down, its owner disabled or the feature off |
| `GET /api/shares?sent=1` | signed in | shared with you (or `sent=1`: what you shared), newest first |
| `GET /api/shares/counts`, `POST /api/shares/seen` | signed in | `{ unseen }` / mark `{ ids? }` (or all) as seen |
| `POST /api/shares/:id/hide`, `DELETE /api/shares/:id` | signed in | take one off your list / unshare (the sender, or an admin) |
| `GET /api/me/push`, `POST …`, `DELETE …` | signed in | push through ntfy: `{ available, server, topic, subscribeUrl, webUrl }` / turn on (a new topic each time) / off |
| `POST /api/me/push/test` | signed in | send yourself a test push (`502` with ntfy's answer when it fails) |
| `GET /api/admin/push`, `PUT …` | `keys.manage` | the ntfy server: `{ server, hasToken }` / `{ server, token? }` (`server: ''` turns push off; `token: null` removes it) |
| `GET /api/notifications?after=<id>` | signed in | yours after `after`, oldest first (20 at most): `{ notifications: [{ id, kind, title, body, createdAt }], last }`; `kind` is request.new (admins), request.ready, request.rejected, request.have, request.failed, share or radar (a new release from an artist you follow). Without `after`: none, only `last` to start from. Kept 30 days |
| `GET /api/flags` | signed in | `{ flags: [{ id, kind, artist, title, version, verdict, setBy, createdAt }] }`: kid-safe flags. `version` is which version of the song or album it's for: `''` (the song or album, whatever its tags), `clean` ("(Clean)" in the album's or song's name) or `any` (artists, "every version"); `explicit`, from 0.17.2, counts as `''`; see `hub/src/kidSafe.ts` |
| `POST /api/admin/flags`, `DELETE /api/admin/flags/:id` | `library.edit` | set `{ kind: track/album/artist, artist, title?, version?, verdict: block/allow }` (the same item and version again replaces its verdict; without `version`, a title with "(Clean)" is the clean version and anything else `''`) / remove |
| `GET /api/ratings` | signed in | `{ ratings: [{ kind: album/track, artist, album, title, rating: explicit/clean/unknown, cleanLink, checkedAt }], overrides: [{ kind, artist, album, title, rating: explicit/clean, setBy, setAt }] }`: the library check's results, and explicit or clean set by hand |
| `PUT /api/admin/rating-overrides` | `library.edit` | set `{ kind: album/track, artist, album, title?, rating: explicit/clean/'' }` by hand (`''` = back to automatic). `album` is the album's own title, so "Loud (Clean)" has its own. Audited as `rating.explicit`, `rating.clean` or `rating.automatic` |
| `POST /api/admin/ratings`, `DELETE /api/admin/ratings` | `library.edit` | save `{ albums: [{ artist, album, rating, cleanLink?, explicitTracks? }] }` (up to 200; an album sent again replaces its songs) / forget them all |
| `GET /api/artwork` | signed in | `{ artwork: [{ id, kind: album/artist, artist, album, url, source, setBy, updatedAt }] }`: the Hub's cover art (`album` is `''` for an artist, `url` is a path on the Hub) |
| `GET /api/art/:file` | anyone | one picture (see "Cover art" for why it needs no token) |
| `GET /api/admin/artwork/search?kind=&artist=&album=` | `library.edit` | `{ candidates: [{ source, title, subtitle?, thumb, url }], failed: [service names] }` from Deezer, Apple Music, the Cover Art Archive and fanart.tv |
| `PUT /api/admin/artwork` | `library.edit` | `{ kind, artist, album?, url, source? }` (the Hub downloads it) or `{ kind, artist, album?, image }` (base64 upload, 15 MB at most); JPEG, PNG or WebP. The same album or artist again replaces its picture |
| `DELETE /api/admin/artwork/:id` | `library.edit` | back to the server's own picture |
| `GET /api/playlist-covers` | signed in | `{ covers: [{ key, url, updatedAt }] }`: playlist covers (your own Wavelength playlists' and every shared one); `url` is a path on the Hub |
| `PUT /api/playlist-covers` | signed in | `{ key, image }` (base64 JPEG, PNG or WebP, 15 MB at most). `key` is `wavelength:<id>`, `household:<id>`, `navidrome:<id>` or `plex:<id>`; who may set which is in "Playlist covers". The same key again replaces the picture |
| `DELETE /api/playlist-covers/:key` | signed in | back to the mosaic or the server's cover (same rules) |
| `GET /api/admin/server` | `server.view` | the server page: version, uptime, disks, yt-dlp version, counts |
| `GET /api/admin/backup` | `server.view` | a copy of the database (`wavelength-hub-YYYY-MM-DD.db`), audited |
| `GET /api/admin/backups` | `server.view` | nightly backups: `{ on, keep, dir, dirFromEnv, files: [{ name, bytes, at }], lastAt, lastError, running }` |
| `PUT /api/admin/backups` | `server.view` | `{ on?, keep? }` (keep 1–60), audited `hub.backups` |
| `POST /api/admin/backups/run` | `server.view` | make a nightly-style copy now, audited `hub.backup` |
| `GET /api/admin/backups/<name>` | `server.view` | download one of the kept copies |
| `GET /api/admin/docker` | `server.view` | `{ enabled, containers: [{ name, image, state, status, created }] }` for the containers in `WAVELENGTH_DOCKER_CONTAINERS`; `state` is `missing` for a name Docker doesn't have |
| `POST /api/admin/docker/:name/start\|stop\|restart` | `server.view` | audited; `404` for a container not on the list, `501` when Docker control is off, `502` when Docker can't be reached |
| `GET /api/admin/docker/:name/logs?lines=` | `server.view` | `{ logs }`: the last `lines` (10–2000, default 200) of output, with timestamps |
| `POST /api/admin/restore[?force=1]` | `server.view` | body: a backup (`application/vnd.sqlite3`, 256 MB at most). Checked, staged, then the Hub restarts to swap it in (see "Backups"); `409` when its server logins were sealed with another secret key, unless `force=1` |
| `POST /api/admin/invites` | `users.manage` | `{ role, displayName?, autodownload?, days? (1–30, default 7) }` → `{ id, url, code, expiresAt }`; the code is only shown here |
| `GET /api/admin/invites`, `DELETE /api/admin/invites/:id` | `users.manage` | open invites and ones used in the last 30 days / cancel an unused one |
| `GET`, `POST /invite/:code` | anyone with the link | the invite page: pick a username and password; each link works once |
| `POST /auth/invite` | anyone with the link | `{ code (or the whole link), username, password, displayName?, deviceName, platform }` → a session, like `/auth/login` |
| `GET /api/admin/library` | `server.view` | rescans: `{ navidrome: { url, username } \| null, scanning, lastScanAt, lastError, scanQueued }` |
| `PUT /api/admin/library/navidrome`, `DELETE …` | `keys.manage` | the Navidrome admin login the Hub scans with (`{ url, username, password? }`, checked first, kept sealed) / remove |
| `POST /api/admin/library/scan` | `server.view` | start a Navidrome scan now |
| `POST /api/admin/services/:id/users/:userId/navidrome-account` | `keys.manage` | make a Navidrome account (their Hub username, random password) with the Navidrome server's admin login, saved as their own login |
| `POST /api/me/playing` | signed in | what this device is playing (`{ title, artist?, album?, source? }`, or `{ stopped: true }`); memory only |
| `GET /api/admin/listening` | `users.manage` | who is playing what right now, per device |
| `GET /nd/:id/rest/:method` | relay login | Navidrome through the Hub (Subsonic, `t`+`s` or `p`); see "Navidrome through the Hub" |
| `POST /nd/:id/auth/login`, `GET /nd/:id/api/song` | relay login | Navidrome's own API through the Hub, for play history only |
| `GET /api/fetch?url=` | signed in | for the browser: fetches a page from Deezer's API, iHeart, Billboard, Apple's charts feed, RadioWave Monitor or Spotify's public pages (https only, nothing else) |
| `GET /api/radio/now-playing?url=` | signed in | for the browser: the song title a radio station sends inside its stream (ICY metadata) → `{ icy, title }`; `icy: false` when the station sends none. Reads one metadata block (at most ~260 KB) and hangs up; one read per station is shared for 10 s. Only the title comes back, never the stream. Addresses on the Hub's own network (loopback, private, link-local) are for admins only (`403`), unless the station is on the Hub's radio list, so the Hub can't be used to look around the home network (`hub/src/netGuard.ts`; yt-dlp links follow the same rule) |
| `GET /api/discover/fetch?url=` | signed in | Discover's charts from the Hub's copy (same sites as `/api/fetch`). Kept in memory, fetched again every 30 minutes while anyone opened it in the last 3 days; a copy over 30 minutes old is sent at once and refreshed behind the scenes, and when the site fails the last good copy is sent. Headers: `x-wavelength-fetched-at` (ISO time), `x-wavelength-stale: 1` when the site failed or the copy is being refreshed |
| `GET /api/admin/catalog` | `server.view` | the music catalog: `{ blocked, files, failed, linked, navidromeSongs, scanning, progress: { step: walking\|reading, done, total } \| null, lastScanAt, lastScanMs, lastChanges: { added, changed, removed }, lastLinkAt, lastError, serve, serving, stream, streaming, missing: [{ title, artist, album, path }], summary: { albums, artists, hours, untagged, unlinked, formats, genres, failed } }` |
| `GET /api/radio/stations` | signed in | internet radio stations on the Hub: `{ imported, importedAt, stations: [{ id, name, streamUrl, homePageUrl, logoUrl }] }` (`logoUrl` '' for none) |
| `POST /api/admin/radio/stations` · `PUT /api/admin/radio/stations/:id` · `DELETE /api/admin/radio/stations/:id` | `library.edit` | add, change (`{ name?, streamUrl?, homePageUrl?, logoUrl? }`, http(s) links only) or delete a station (audited `radio.*`) |
| `POST /api/admin/radio/import` | `library.edit` | copy Navidrome's stations again; ones the Hub has (same id or stream link) are left alone |
| `GET /api/me/app-logins`, `POST /api/me/app-logins` | signed in | Logins for other Subsonic apps on the Hub's relay (`{ name }` to add); remove with `DELETE /api/me/devices/:id` |
| `PUT /api/admin/catalog/navidrome` | `server.view` | `{ off, force? }`: turn Navidrome off for this household after copying everyone's data from it (see "Without Navidrome"), or back on; answers with the status plus `copied` and `notCopied` |
| `PUT /api/admin/catalog` | `server.view` | `{ serve?, stream?, userData? }`: the Hub answers browsing, search and covers, and plays songs, for devices that go through it (audited `catalog.serve`, `catalog.stream`); answers with the status |
| `POST /api/admin/catalog/scan` | `server.view` | scan the music folder now (answers at once with the status; audited `catalog.scan`) |
| `GET /api/library/search?q=` | signed in | `{ ready, server, songs, albums, artists, didYouMean? }` in Subsonic fields (`hub/src/api/library.ts`); empty for `q` under 2 letters, `ready: false` without a Navidrome scan login |
| `POST /api/lyrics/translate` | signed in, `lyricsTranslate` on, the AI DJ allowed | `{ key, lines, mode: translate\|romanize, to }` → `{ lines, cached, …allowance }`: one line out for each line in, through the AI DJ's quick model; kept in memory for the house (500 songs) |
| `GET /api/lyrics?key=` | signed in | `{ lyrics }`: what an app in the house found for that song, or null (`hub/src/api/lyrics.ts`) |
| `PUT /api/lyrics` | signed in | `{ key, artist, title, lyrics }`: keep lyrics for everyone; 400 when `lyrics` isn't the app's shape |
| `POST /api/discover/match` | signed in | `{ songs: [{ title, artist }] }` (up to 300) → `{ ready, server, total, songs }`: the Hub's Navidrome song for each (Subsonic fields `id, title, artist, album, albumId, duration, track, discNumber, coverArt, explicitStatus`) or null. `ready: false` without a Navidrome scan login (every song null) |
| `POST /api/discover/positions` | signed in | `{ chart, songs }` (songs in rank order, up to 300; `chart` names it, e.g. `billboard:all`, `ihHitsNow`, `mix:pop:<charts>`) → keeps today's snapshot and answers `{ since, moves: [{ prev, weeks }] }`: rank on the snapshot from `since` (null = wasn't on it) and weeks in a row. `since` is null on a chart's first day |
| `POST /api/discover/foryou` | signed in | `{ songs }` (up to 300) → `{ basis, scores: [{ score, because? }] }`: how close each song is to what you play (0 = not at all) and why ("You play Drake", "You follow SZA", "Like Drake"); `basis` is how many plays it went on |
| `GET /api/radar` | signed in | Release Radar: who you follow and their releases from the last 42 days, `{ follows, releases, windowDays, checkedAt, pending, failed }`. See [RELEASE-RADAR.md](RELEASE-RADAR.md) |
| `POST /api/radar/follows`, `DELETE /api/radar/follows/:id` | signed in | follow a Deezer artist (`{ id, name, picture? }`, or `{ name }` and the Hub finds them; 404 if Deezer has nobody by that name) / stop following |
| `POST /api/radar/check` | signed in | look your followed artists up now (ones looked at in the last 10 minutes are skipped) |
| `GET /api/radar/suggestions[?fresh=1]`, `POST /api/radar/suggestions/:id/hide` | signed in | artists you might like (`{ id, name, picture, fans, because, plays? }`) / never suggest this one again |
| `GET /api/admin/tags/album/:id` | `library.edit` | a Navidrome album's files (`path` relative to the music folder) and their tags |
| `GET /api/admin/tags/song/:id?album=` | `library.edit` | one Navidrome song's file and its tags (`{ id, path, tags }`), for Edit song. `album` (the song's Navidrome album id) finds it when the catalog hasn't matched it yet |
| `GET /api/artist-meta?name=` | signed in | an artist's `bio`, `albumSort` and `members` set in Edit artist (`''` / `null` when none), `memberOf`: the groups that list them, `match`: `{ musicbrainz, deezer }` (an id, `'none'`, or `null` for looked up by name; Deezer's id is a number) and `facts`: `{ type, area, began, ended, links: [{ label, url }] }` or `null` |
| `PUT /api/admin/artist-meta` | `library.edit` | `{ name, bio?, albumSort?, members?, musicbrainz?, deezer?, facts? }` (`albumSort`: `''`, `newest`, `oldest` or `title`; `members`: a list of names, `[]` for none, or `null` for not set; `musicbrainz`: a MusicBrainz artist id, `'none'` or `null`; `deezer`: a Deezer artist id, `'none'` or `null`; `facts`: `type` one of `''`, Person, Group, Orchestra, Choir, Character, Other, dates as YYYY, YYYY-MM or YYYY-MM-DD, up to 20 http(s) links, or `null`); only what's sent changes, and an artist with nothing set is forgotten |
| `GET /api/artist-matches` | signed in | every artist matched by hand: `{ matches: [{ name, musicbrainz, deezer }] }`, A to Z |
| `PUT /api/admin/artist-meta/member-rename` | `library.edit` | `{ from, to }`: every group listing `from` as a member lists `to` instead; answers `{ groups }` |
| `GET /api/ai-artists` | signed in | every artist marked as AI-generated: `{ artists: [{ name, setBy, setAt }] }`, A to Z (`setBy` is the admin's display name, `null` once their account is gone) |
| `PUT /api/admin/ai-artists` | `library.edit` | `{ name, ai }`: mark (`true`) or unmark (`false`) an artist, matched without case, accents or punctuation; answers `{ artist }`, `null` when unmarked |
| `POST /api/admin/ai-artists/rename` | `library.edit` | `{ from, to }`: an artist was renamed, so their mark follows; answers `{ moved }` |
| `GET /api/item-tags` | signed in | every album's and artist's tags kept on the Hub: `{ artists, albums, values }`; each item is `{ kind, artist, title, facets: { genre?, style?, mood?, collection? }, sources, updatedAt }`, and `values` lists every name per facet with how many albums and artists have it |
| `GET /api/item-tags/one?kind=&artist=&title=` | signed in | one album (`kind=album`, its album artist and title) or artist (`kind=artist`) |
| `PUT /api/admin/item-tags` | `library.edit` | `{ kind, artist, title?, genres?, styles?, moods?, collections? }`: each list sent replaces what was there, an empty one clears it; albums take no `genres` (theirs are in the files) |
| `GET /api/admin/plex-import` | `library.edit` | the Plex import: `{ state, step?, error?, preview?, imported?, servers }` (`state`: idle, reading, ready, importing, done or error) |
| `POST /api/admin/plex-import/read` | `library.edit` | `{ serviceId? }`: read Plex in the background and match it to the library (202); nothing is written |
| `POST /api/admin/plex-import/apply` | `library.edit` | `{ facets? }` (any of genre, style, mood, collection; all by default): write what the last read found |
| `GET /api/item-tags/tracks` | signed in | every song with a style or mood: `{ tracks: [{ artist, album, title, facets: { style?, mood? }, sources }] }` (artist is the album artist) |
| `GET /api/item-tags/track?artist=&album=&title=` | signed in | one song's styles and moods |
| `PUT /api/admin/track-tags` | `library.edit` | `{ artist, album, title, styles?, moods? }`: a song's own styles and moods; each list sent replaces what was there |
| `POST /api/admin/track-tags/rename` | `library.edit` | `{ from: { artist, album, title }, to: { … } }`: a song's styles and moods follow an edit of its title, album or album artist; answers `{ moved }` |
| `POST /api/admin/item-tags/rename` | `library.edit` | `{ kind, from: { artist, title? }, to: { artist, title? } }`: the tags follow a rename (an artist's albums too); answers `{ moved }` |
| `GET /api/admin/tags/match?artist=&album=` | `library.edit` | matching albums on Deezer and MusicBrainz, with their songs |
| `PUT /api/admin/tags` | `library.edit` | `{ label, changes: [{ path, tags }], batch? }` writes tags (only those given), four files at a time → `{ batch, changed, failed }`. Pass the same 16-hex `batch` with each part of a big Save to keep it one Save (`src/lib/tagSave.ts` sends 25 songs per part) |
| `GET /api/admin/tags/numbered?offset=&limit=` | `library.edit` | Library care → Numbered titles: one page (`limit` ≤ 5000, default 2000) of Navidrome's songs → `{ fixes: [{ path, albumId, artist, album, from, to }], scanned, total }`. Reads Navidrome's list only, no files |
| `GET /api/admin/tags/history`, `POST /api/admin/tags/undo/:batch` | `library.edit` | saved edits / put a save's files back |
| `GET /api/admin/tags/albums?ids=a,b` | `library.edit` | up to 200 Navidrome albums' files and tags at once, each with `albumId` (for Edit artist) → `{ songs, missing }` |
| `GET /api/admin/tags/values` | `library.edit` | `{ artists, genres }`: names in Navidrome and in recent edits, for suggestions |
| `GET /api/admin/genres`, `PUT /api/admin/genres` | `library.edit` | genre rules: `{ auto, rules: [{ from, to, sub? }], defaults, kept, genres, subgenres: { genre: [sub-genre] } }`; `PUT` takes `{ auto?, rules? }` (`rules: null` = the defaults) |
| `GET /api/admin/credits`, `PUT /api/admin/credits` | `library.edit` | joined artist credits: `{ auto }`, whether new downloads' "A;B" credits become "A; B" before the scan |
| `GET /api/admin/genres/review` | `library.edit` | `{ albums: [{ id, name, artist, songs, current, proposed }], unknown: [{ genre, albums, examples }], total, kept, genres }` |
| `POST /api/admin/genres/apply` | `library.edit` | `{ albums: [{ id, genre }] }` (up to 500) sets the genre in every song, as one undoable save → `{ batch, label, changed, failed, missing }` |
| `POST /api/admin/genres/keep` | `library.edit` | `{ ids, keep? }`: leave albums out of the review (`keep: false` puts them back) |
| `POST /api/admin/genres/check` | `library.edit` | run the weekly look now → `{ albums, unknown, notified }`; notifies `library.edit` people (kind `library`) only about albums and genres not told about before |
| `DELETE /api/admin/library/album/:id` | `library.edit` | move a Navidrome album's files to the trash → `{ batch, label, files, failed }` |
| `GET /api/admin/trash` | `library.edit` | deleted albums of the last 60 days: `{ albums: [{ batch, label, at, files, by, restoredAt, purgedAt, purgeAt }] }` |
| `POST /api/admin/trash/:batch/restore`, `DELETE /api/admin/trash/:batch` | `library.edit` | put a deleted album back / remove it for good now |
| `GET /api/spotify` | signed in | `{ configured, redirectUri, redirectOk, setUp }` for [Spotify sign-in](#spotify-sign-in): whether this person's family (or the whole Hub) has a Spotify app, the Redirect URI to give Spotify, whether the public URL is one Spotify accepts (https, or 127.0.0.1), and whether they may set it up (`'hub'` for an admin, `'family'` for a manager whose family may have its own keys, else `null`) |
| `POST /api/spotify/connect` | signed in | `{ url }`: Spotify's sign-in page, with a one-time `state` good for 15 minutes. 400 when no Spotify app is set up or the public URL isn't https |
| `GET /auth/spotify/callback` | public | Where Spotify sends the browser back (`?code&state` or `?error&state`). Swaps the code for a token, starts reading, and shows a page that says to go back to Wavelength |
| `GET /api/spotify/import` | signed in | `{ job }`: `null`, `{ state: 'working', read }` (items read so far), `{ state: 'ready', data: { account, playlists: [{ name, songs: [{ title, artist, album? }] }], liked, artists, skipped: [{ name, url }] } }` or `{ state: 'error', error }`. Kept in memory for an hour. `DELETE` forgets it |
| `POST /api/import/youtube` | signed in | `{ url }` of a YouTube / YouTube Music playlist → `{ tracks: [{ title, artist, duration? }] }`, read with the Hub's yt-dlp (titles only, nothing downloaded) |
| `GET /*` | — | the app's web build (`WAVELENGTH_WEB_DIR`); unknown paths get `index.html` |
| `GET /api/me/kid?day=YYYY-MM-DD` | signed in | `{ kid, rules: { bedtimeFrom, bedtimeTo, dailyMinutes }, usedSeconds, pinSet }` |
| `POST /api/me/listened` | signed in | `{ day, seconds }` (5 minutes at most per call) → `{ usedSeconds }`, the total across devices |
| `POST /api/kid/unlock` | signed in | `{ pin }`: checks the grown-up PIN (rate limited, audited) |
| `GET /api/admin/kids?day=` | `users.manage` | `{ pinSet, kids: [{ userId, displayName, rules, usedSeconds }] }` |
| `PUT /api/admin/kids/:userId` | `users.manage` | `{ bedtimeFrom?, bedtimeTo?, dailyMinutes? }` ('HH:MM' device time; null clears) |
| `PUT /api/admin/kid-pin` | `users.manage` | `{ pin }` (4 to 8 digits, stored hashed) or `{ pin: null }` |
| `GET /api/admin/audit?limit=&before=` | `audit.view` | newest first |

**Parents** (`hub/src/family.ts`): a kid's requests notify the admins and the kid's parents. `GET
/api/admin/requests` and the approve / reject / already-have routes also answer a parent, for their own kids'
requests only (another request is a 404); picking Soulseek files and `DELETE` stay with `requests.approve`.

**Digests** (`hub/src/digests.ts`) run hourly: on Monday from 08:00 UTC each kid's last week (songs, minutes,
days, top artists) goes to their parents, or the admins when they have none (kind `report`); on the 1st everyone
who listened gets last month's summary (kind `rewind`). The first run only notes the date, so a new Hub doesn't
report a week it wasn't watching.

A **session** is `{ token, user, permissions, device }`. Browser pages: `/setup`, `/link`, `/auth/sso/link`,
`/auth/sso/connect` (the last two sit behind tinyauth).

## Spotify sign-in

**Move from Spotify** in the app (USER-GUIDE.md "Move from Spotify") can read someone's Spotify by signing in, as
well as from Spotify's data export file, which needs nothing on the Hub. Since 2025 Spotify only lets an app that
isn't a large business sign in **5 people it was told about by email**, and the app's owner needs **Premium**. So a
Hub can't ship one Spotify app for everyone: each household makes its own, once, and the Hub uses it for that
household (`hub/src/spotify.ts`, `hub/src/routes/spotify.ts`).

- **Who sets it up.** Whoever has Premium; on a Spotify Family plan that's the plan manager, and the plan's members
  are the people to add. Admins do it from **Playlists → Move from Spotify → Set up Spotify for your family**
  (saved for the whole Hub), or a family's manager does it for their family when the family may have **Own keys**.
  It's two [shared keys](#families), `spotifyClientId` and `spotifyClientSecret`, so a family's own app wins for
  the people in it and two households on one Hub can each have their own five.
- **On developer.spotify.com/dashboard:** Create app, Redirect URI `https://<public URL>/auth/spotify/callback`
  (the app shows it with a Copy button), tick Web API, then Settings → **User Management** → add each person's
  name and Spotify email. Whether the owner's own account uses one of the 5 places isn't documented by Spotify, so
  add them too if they want to bring theirs over.
- **The public URL must be https** (`WAVELENGTH_PUBLIC_URL`): Spotify won't send people back to a plain http
  address other than 127.0.0.1. A Hub only reachable on the LAN over http can still use the data file.
- **What's read**, with the scopes `playlist-read-private playlist-read-collaborative user-library-read
  user-follow-read`, once, right after signing in: the person's own and collaborative playlists with their songs,
  liked songs and followed artists. Playlists someone else made (Discover Weekly, ones you follow) come back by
  name and link only, since Spotify's 2026 API rules for these apps only hand over the songs of playlists you own
  or collaborate on; the app offers to import those by link. The token isn't stored and nothing is written to
  Spotify. A Spotify account that isn't on the app's list gets a 403, which the app explains.
- `show_dialog=true` makes Spotify ask which account to use every time, so family members on a shared phone or
  computer don't bring over whoever signed in to Spotify last.

## Push notifications

The Hub can post every notification it writes (`notify.ts`) to **ntfy** too, so it reaches a phone while Wavelength
is closed (`hub/src/push.ts`). Nothing is sent until an admin sets the ntfy server (Settings → Server → Push
notifications): `https://ntfy.sh` or your own, with an optional access token (sealed with the Hub's key). Each
person who turns it on gets a random topic (`wl-` and 20 letters); they subscribe to it in the ntfy app through
the `ntfy://` link or QR code the app shows. What's posted is the notification's title and text, with a tag and a
link to the Hub's web app. On ntfy.sh the topic is the only secret, and ntfy.sh can read the messages; use your
own server to keep them in the house. The person's topic list is kept in `hub_settings` (`push.topics`).

## Security notes

- Passwords are hashed with scrypt (N=2¹⁶); device tokens and pairing codes are stored as SHA-256 hashes.
- Sign-in endpoints are rate limited per IP (and per username for passwords).
- Identity headers are only trusted on `/auth/sso/` and only with the proxy secret / from a trusted IP.
- The SSO approve form carries a value signed with the Hub's secret key, so another site can't approve a
  pairing on your behalf.
- Every sign-in, failed sign-in and admin change is written to the audit log (never passwords).
- Only allow a pairing you just started yourself: the confirmation page names the device for that reason.
- In the app, the device token and server logins are kept in the OS keychain (Windows Credential Manager,
  Android Keystore), not in the app's own storage. A Wavelength opened in a browser keeps them in the browser.

## Load

Settings → Server shows how hard the Hub's machine is working (`load` in `GET /api/admin/server`): CPU over the last
minute against the number of cores, memory used (and the Hub's own share), the **answer delay** (how long the
Hub's main thread was stuck since the page last looked, p99 and worst; over about 100 ms every device waits for the
Hub), and how many songs and lyrics the Hub keeps a copy of.

Sound-alike analysis runs in its own worker thread (`hub/src/sonic/thread.ts`), so the first analysis of a big
library no longer slows every other request. If the delay is still high, look at the other containers on the same
machine (Kokoro, Ollama, Navidrome scans).

## Backups

**Nightly backups** (`hub/src/autoBackup.ts`, on by default). Each night at about 3 AM in the Hub's time zone (`TZ`),
or when it next starts if it was off then, the Hub copies its database into `WAVELENGTH_BACKUP_DIR` (default
`backups` in the data folder) as `wavelength-hub-YYYY-MM-DD-HHMM.db` and keeps the newest 7. With Navidrome off,
hearts, plays, playlists, play queues and the catalog's ids live only here, so this matters more than before.
**Settings → Server → Nightly backups** turns them off, keeps 3, 7, 14 or 30, makes one now, lists them and downloads
any of them (`GET`/`PUT /api/admin/backups`, `POST /api/admin/backups/run`, `GET /api/admin/backups/<name>`; admins
with `server.view`). A failed night shows its error there and is tried again 15 minutes later. Each copy is the same
file as Download backup and restores the same way. Other files in the folder are left alone. Keep `secret.key`
somewhere safe too: it isn't in any backup.

In Docker, mount a second disk for them:

```yaml
    environment:
      WAVELENGTH_BACKUP_DIR: /backups
    volumes:
      - /mnt/disk2/wavelength-backups:/backups
```

**Settings → Server → Download backup** (admins) saves a copy of the database. Keep `secret.key` from the
data folder next to it.

**Restore a backup…** on the same page sends a backup back. The Hub checks it (a Hub database, not damaged,
not from a newer Hub, with at least one admin, and server logins that open with this Hub's `secret.key`;
it asks before going on if they don't), stages it as `hub.db.restore`, and exits with code 75 so Docker
starts it again (`restart: unless-stopped` or `on-failure` both do). On start it swaps the backup in and
keeps the database it replaced as `hub.db.before-restore-<time>`. Devices signed in after the backup was
made have to sign in again.

By hand: stop the Hub, put the backup in the data folder as `hub.db` (deleting any `hub.db-wal` and
`hub.db-shm`), and start it again.

The backup doesn't hold the cover art pictures: those are files in the data folder's `artwork` folder.

Or back up the appdata folder (`hub.db*`, `secret.key` and `artwork/`). Keep `secret.key` with the database: it decrypts
the stored server logins. With a different key the Hub still starts, but shows those logins as unreadable
until an admin enters them again.

## Developing the Hub

```bash
cd hub
npm install
npm run dev          # http://localhost:7780, data in hub/data/
npm test             # node:test, in-memory database
npm run typecheck
```

- Node 22.18+ runs the TypeScript directly (type stripping), so there's no build step. That's why imports
  end in `.ts` and the code avoids enums and parameter properties (`erasableSyntaxOnly`).
- SQLite is Node's built-in `node:sqlite`; schema changes are appended to `MIGRATIONS` in `src/db.ts`.
- Layout: `src/app.ts` (server, auth hook), `src/routes/` (auth, me, admin), `src/roles.ts`
  (permissions), `src/pairing.ts`, `src/sso.ts`, `src/prefs.ts`, `src/pages.ts` (the HTML pages).
- New admin route? Start the handler with `need(req, '<permission>')`. `test/admin.test.ts` automatically
  checks that members, kids and anonymous callers are refused on every `/api/admin/*` route.
