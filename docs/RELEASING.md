# Releasing

## Versioning

- Semantic-ish: `MAJOR.MINOR.PATCH`. Bump **MINOR** for features, **PATCH** for fixes.
- The version lives in **two places** — keep them equal:
  - `src-tauri/tauri.conf.json` → `"version"` (drives the installer name and Android `versionCode`)
  - `package.json` → `"version"`
- Android `versionCode` is derived from it (`0.4.1` → `4001`). It must always go **up**, or the APK
  won't install as an update.

## Automated builds (GitHub Actions)

`.github/workflows/release.yml` builds and attaches the binaries whenever a release is **published**
on GitHub, so creating the release in the web UI is enough:

| Job | Runner | Attaches |
| --- | --- | --- |
| `windows` | `windows-latest` | `Wavelength_X.Y.Z_x64-setup.exe`, `Wavelength.exe` (signed when the Azure signing secrets are set, see [WINDOWS-SIGNING.md](WINDOWS-SIGNING.md)) |
| `android` | `ubuntu-latest` | `Wavelength-X.Y.Z-android.apk` (arm64 + armv7, signed) |
| `linux` | `ubuntu-22.04` | `Wavelength_X.Y.Z_amd64.AppImage`, `Wavelength_X.Y.Z_amd64.deb` |
| `macos` | `macos-latest` | `Wavelength_X.Y.Z_universal.dmg` (Apple silicon + Intel; signed and notarised when the Apple secrets are set), and `Wavelength_X.Y.Z_universal.app.tar.gz` for in-app updates |

- The version is taken from the **tag** (`v0.7.0` → `0.7.0`) and written into `package.json` and
  `tauri.conf.json` before building, so the file names and Android `versionCode` always match the tag.
  Still bump both files in the repo so local builds agree.
- The Android job **fails rather than publish** an unsigned APK or one signed with a different
  certificate (it checks the SHA-256 below).
- Binaries appear on the release about 15–25 minutes after publishing (watch the **Actions** tab).
- To build or rebuild an existing release (e.g. one published before the workflow existed):
  **Actions → Release builds → Run workflow**, enter the tag (e.g. `v0.7.0`). Existing assets with the
  same name are replaced.

## In-app updates

Since in-app updates, installed apps find new releases on their own (Settings → Updates, see
[USER-GUIDE.md](USER-GUIDE.md#updates)). That relies on the release looking the way the workflow makes it:

- Tag `vX.Y.Z` (plain numbers; the app compares it with its own version) and **published**, not a draft.
- The file names stay as they are: `Wavelength_X.Y.Z_x64-setup.exe`, `Wavelength.exe`,
  `Wavelength_X.Y.Z_amd64.AppImage`, `Wavelength_X.Y.Z_universal.app.tar.gz` and `Wavelength-X.Y.Z-android.apk`.
  The app looks for `_x64-setup.exe`, `Wavelength.exe`, `_amd64.AppImage`, `_universal.app.tar.gz` and
  `-android.apk`. The .dmg and .deb are for installing by hand.
- Mac and Linux apps update themselves from the release after the one that added it (the AppImage and the
  .app.tar.gz get a `.sig` like the Windows files). Earlier Mac and Linux installs have to be updated by hand once.
- Apps only offer a release once its file for them is attached, so nobody gets an update in the 15–25 minutes
  before the builds finish.
- **Pre-releases** are only offered to people who ticked **Include pre-releases**. Untick pre-release on the
  release and everyone gets it on their next check.
- The APK must be signed with the release key (the workflow checks this). Android rejects an update signed with
  another key, so a test APK from option A can't be pushed through the updater.
- The version that introduced the updater (and anything older) has to be installed by hand once. Say so in
  that release's notes.
- **Every update is checked before it installs** (`src-tauri/src/update.rs`). The app looks the file up in
  GitHub's releases list and compares its SHA-256 with the `digest` GitHub publishes for it, so a download
  that was corrupted or swapped on the way is refused. Don't re-upload a file by hand after publishing unless
  it's the same build: GitHub recomputes the digest, which is fine, but a different file is a different build.

### Update signing

The checksum proves the file is the one on the release, not that you made the release. For that, sign
updates with a key that never sits in the repo:

1. On your PC: `npx tauri signer generate -w %USERPROFILE%\.wavelength\update.key` (pick a password).
   Back up the `.key` file and the password somewhere safe: losing them means a key rotation, below.
2. Add two repository secrets: `TAURI_SIGNING_PRIVATE_KEY` (the contents of `update.key`) and
   `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. From then on `release.yml` attaches a `.sig` next to every file.
3. Put the contents of `update.key.pub` into `src-tauri/update-key.pub` and release. Apps from **that
   release on** refuse any update without a valid `.sig`; older apps keep checking only the SHA-256.

Order matters: add the secrets (step 2) before the release that ships the key (step 3), or that release has no
signatures and its successors can't be installed by the updater. An empty `update-key.pub` turns signature
checks off. To rotate the key, release one version signed with the old key that ships the new public key.

## Test builds (before a release)

Two ways to get an installer and APK to try out before shipping. Both use the signing secrets below,
so the test APK installs over the released app and keeps its settings.

### Option A: Actions artifacts (no release, works on unmerged branches)

`.github/workflows/test-build.yml` builds any branch, tag or commit and attaches the files to the run.
Nothing is published and the version isn't changed.

1. **Actions → Test builds → Run workflow.**
2. Pick the branch in **Use workflow from** (e.g. `main`, or a PR's branch), or type a branch, tag or
   commit SHA in **ref**. **Run workflow.**
3. When the run is green (about 15–25 minutes), open it and download from **Artifacts** at the bottom:
   - `wavelength-windows-<sha>`: the setup exe and the portable `Wavelength.exe`
   - `wavelength-android-<sha>`: `Wavelength-test-<sha>-android.apk`
4. The downloads are zip files; unzip, then install as usual. Artifacts are deleted after 14 days.

Notes:
- The workflow file must exist on the branch you build. Branches made before it was added: type the
  branch name in **ref** and run it from `main`.
- The APK keeps the repo's version (same Android `versionCode` as the last release), so it installs over
  that release, and the next real release installs over the test build.
- Downloading artifacts needs a GitHub login with access to the repo, so this is for you, not testers
  without an account. Use option B to share with others.

### Option B: GitHub pre-release (shareable link)

The normal release workflow also runs for pre-releases.

1. **Releases → Draft a new release**, create the tag `vX.Y.Z` on `main` (or another branch in
   **Target**), tick **Set as a pre-release**, **Publish**.
2. The exe and APK are attached as for a normal release. Pre-releases aren't shown as "Latest".
3. When it's good, edit the release, untick **pre-release** and tick **Set as the latest release**.

Notes:
- The tag must be plain `vX.Y.Z`; suffixes like `v0.9.0-beta.1` are rejected (the version feeds the
  Android `versionCode`). A pre-release uses up that version number: if testing finds bugs, fix them
  and publish `vX.Y.(Z+1)` rather than reusing the tag.

## One-time setup: signing secrets

Add these under **Settings → Secrets and variables → Actions → New repository secret**, using the
values from your local `src-tauri/gen/android/keystore.properties`:

| Secret | Value |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | the keystore file, base64-encoded (see below) |
| `ANDROID_KEYSTORE_PASSWORD` | `storePassword` |
| `ANDROID_KEY_ALIAS` | `keyAlias` (normally `wavelength`) |
| `ANDROID_KEY_PASSWORD` | `keyPassword` |

Encode the keystore on Windows (copies it to the clipboard):
```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes('src-tauri\gen\android\wavelength-release.jks')) | Set-Clipboard
```
(macOS/Linux: `base64 -w0 wavelength-release.jks`.) The Windows job needs no secrets. Optional ones sign updates
([Update signing](#update-signing)) and sign the installer so SmartScreen stops calling it unknown
([WINDOWS-SIGNING.md](WINDOWS-SIGNING.md)).

### Mac

Without the Apple secrets the Mac build still works, but it's **unsigned**: the first time, people right-click
Wavelength in Applications and choose **Open** (or allow it in System Settings → Privacy & Security). To sign
and notarise, join the Apple Developer Program ($99 a year) and add:

| Secret | Value |
| --- | --- |
| `APPLE_CERTIFICATE` | a *Developer ID Application* certificate exported from Keychain Access as .p12, base64-encoded |
| `APPLE_CERTIFICATE_PASSWORD` | the .p12's password |
| `APPLE_SIGNING_IDENTITY` | the certificate's name, e.g. `Developer ID Application: Your Name (TEAMID)` |
| `APPLE_ID`, `APPLE_PASSWORD`, `APPLE_TEAM_ID` | your Apple ID, an app-specific password from appleid.apple.com, and your team ID |

Tauri signs and notarises by itself when they're set. The Mac and Linux apps keep passwords in the macOS Keychain
and the Secret Service (GNOME Keyring or KWallet). They don't update themselves yet: Settings → Updates points to
the releases page.

## Dependencies

- **`app.yml`** checks every pull request and push to main: TypeScript, a web build, Rust tests and
  `clippy`, and known vulnerabilities (`npm audit` for what ships, `cargo audit` for the Rust shell). It also
  runs every Monday, so a newly published advisory turns it red even when nothing changed.
- **Dependabot** (`.github/dependabot.yml`) opens one grouped pull request a week per ecosystem (app npm,
  Hub npm, Cargo, the Hub's Docker base image, GitHub Actions); security fixes arrive straight away. Major
  versions come as separate PRs because they usually need code changes.
- Before a release, run `cargo audit` in `src-tauri` and `npm audit` in the root and `hub/`.
- **Tauri plugins come in pairs.** Each plugin has a Rust crate (`tauri-plugin-http`) and an npm package
  (`@tauri-apps/plugin-http`), and `tauri build` / `tauri android build` refuse to run when their major.minor
  versions differ. Dependabot bumps them in separate PRs (Cargo and npm), so the Cargo PR fails the Android
  check on its own. Bump the npm side in the same PR (`npm install @tauri-apps/plugin-http@^X.Y.0`), or merge
  the two PRs together. `npx tauri info` lists both sides.
- **Windows-only crates aren't built by PR checks.** `wasapi` and `windows-sys` sit under
  `[target.'cfg(windows)']`, and `app.yml` runs on Linux, so a Dependabot PR for them stays green even when it
  breaks the Windows build. Run **Test builds** on the PR's branch before merging one (it also gives you an exe
  to try).

### When a workflow stalls

Every job has a `timeout-minutes` (15–90, instead of GitHub's 6-hour default), and every `apt-get` step uses short
network timeouts, retries three times and has its own 15-minute limit. A flaky Ubuntu mirror (e.g. "Temporary
failure resolving 'security.ubuntu.com'") then either recovers on a retry or fails the job within minutes. If it
fails, re-run the failed jobs from the run's page (**Re-run jobs → Re-run failed jobs**); a release can also be
rebuilt with **Actions → Release builds → Run workflow** and its tag.

## Checklist

1. Update `CHANGELOG.md` (rename **Unreleased** to the new version).
2. Bump the version (both files).
3. `npx tsc` clean.
4. Commit and push to `main`.
5. On GitHub: **Releases → Draft a new release**, create tag `vX.Y.Z` on `main`, title
   `Wavelength X.Y.Z`, paste notes (template below), **Publish**. The workflow attaches the exe and APK.
6. When the Actions run is green, check the release shows the three files.

## Manual builds (fallback)

Use these if Actions is unavailable, or to test a release build locally.

1. **Use a neutral Cargo home for release builds.** Rust embeds the paths of dependency sources in
   the binary (panic messages), and the default Cargo home is inside your user folder
   (`C:\Users\<you>\.cargo`) — that would publish your username. In the same terminal as the builds:
   ```powershell
   $env:CARGO_HOME = 'C:\cargo-home'   # any folder without your name in it
   ```
   Then build Windows:
   ```bash
   npm run tauri build
   ```
2. Build Android (see DEVELOPMENT.md for the TEMP workaround on Windows):
   ```bash
   npx tauri android build --apk --target aarch64 --target armv7
   ```
3. Verify the APK is signed with the **same certificate** as the last release:
   ```bash
   apksigner verify --print-certs app-universal-release.apk
   ```
   Release certificate SHA-256: `22530aa081ae26e241d328bd4e97dfe919f2a86c995e9e4e4dcb96610c985a31`
4. Commit, tag and publish (or upload to an existing release with `gh release upload vX.Y.Z … --clobber`):
   ```bash
   git commit -am "vX.Y.Z"
   git tag vX.Y.Z && git push && git push --tags
   gh release create vX.Y.Z \
     "src-tauri/target/release/bundle/nsis/Wavelength_X.Y.Z_x64-setup.exe" \
     "src-tauri/target/release/Wavelength.exe" \
     "Wavelength-X.Y.Z-android.apk" \
     --title "Wavelength X.Y.Z" --notes-file release-notes.md
   ```
   (Rename the APK from `app-universal-release.apk` to `Wavelength-X.Y.Z-android.apk` first.)

## Release notes template

```markdown
## What's new
- …

## Fixes
- …

## Install
- **Already have Wavelength?** Settings → Updates → **Install update** (or the bar at the top).
- **Windows:** download `Wavelength_X.Y.Z_x64-setup.exe` and run it (installs over older versions).
- **Android (phone, tablet, TV):** download `Wavelength-X.Y.Z-android.apk`, allow installs from your
  file manager, open it. Installs over older versions and keeps your settings.
```

## If the signing key is lost

Android identifies an app by **package id + signing certificate**. Without
`wavelength-release.jks`, a new build can't update existing installs. Options:

- Keep the package id and sign with a new key → users must **uninstall** first (losing local settings,
  downloads and local playlists — server data is unaffected).
- Or change the package id (e.g. `com.wavelength.app`) and treat it as a new app that installs alongside.

Either way, publish a note in the release explaining what users need to do.

## Personal data check

Before publishing a release or pushing to a public repo, scan for anything personal:

```bash
git grep -n -i -E "gmail|password=|token=|192\.168\.[0-9]+\.[0-9]+[^0-9x]|C:\\\\Users\\\\"
```

`192.168.1.10` in Settings placeholders is a generic example and fine.

Check the built binaries too (should print 0):
```powershell
$t = [Text.Encoding]::ASCII.GetString([IO.File]::ReadAllBytes('src-tauri\target\release\Wavelength.exe'))
[regex]::Matches($t, '(?i)C:\\Users\\').Count
``` Never commit
`keystore.properties`, `*.jks`, `release/`, or `src-tauri/gen/android/tauri.settings.gradle`
(it contains local paths) — all are in `.gitignore`.
