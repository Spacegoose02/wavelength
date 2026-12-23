import { ask } from '../lib/dialogs';
import { useState } from 'react';
import { ytdlp as ytdlpApi } from '../sources/ytdlp';
import { isMobileApp } from '../lib/platform';
import { useSettings } from '../store/settings';
import { hubClient, useCan, useHub } from '../store/hub';
import { deemixClient, loadHubServices, saveDownloaderToHub, useHubRuns } from '../lib/hubServices';
import { libraryServers } from '../lib/serverName';

/** Settings → Downloads: deemix, yt-dlp and Soulseek, on this device or through the Hub. */

/** Where a downloader's settings come from when signed in to a Hub, and the admin's Save/Move button. */
function HubDownloader({ kind, onMsg }: { kind: 'deemix' | 'ytdlp'; onMsg(m: string): void }) {
  const canKeys = useHub((s) => !!s.token && s.permissions.includes('keys.manage'));
  const onHub = useHubRuns(kind);
  if (!useHub((s) => !!s.token)) return null;
  const save = async () => {
    onMsg('Saving to your Hub…');
    try {
      await saveDownloaderToHub(kind);
      onMsg('✓ Saved on your Hub');
    } catch (e) {
      onMsg(String((e as Error).message ?? e));
    }
  };
  const what = kind === 'deemix'
    ? 'Your Hub runs deemix with the ARL it keeps; no device is sent it.'
    : "Your Hub runs yt-dlp and saves into its music folder, from any device (Android too). No share login needed.";
  return (
    <div className="row gap">
      {canKeys && <button className="btn" onClick={save}>{onHub ? 'Save to Hub' : 'Move to Hub'}</button>}
      <span className="muted small">
        {onHub
          ? `${what} Admins and people with Autodownload can use it.${canKeys ? ' Change it here, then Save to Hub.' : ' Your admin changes the settings.'}`
          : canKeys ? `Only on this device. Move to Hub so you and people with Autodownload can use it on every device. ${what}` : ''}
      </span>
    </div>
  );
}

const YT_FORMATS = (
  <>
    <option value="opus">Opus (best quality from YouTube)</option>
    <option value="m4a">M4A / AAC</option>
    <option value="mp3">MP3 (most compatible)</option>
    <option value="flac">FLAC (lossless container, not lossless source)</option>
  </>
);

export function DownloadsTab() {
  const { deemix, setDeemix, ytdlp, setYtdlp } = useSettings();
  const [dmTest, setDmTest] = useState<string>();
  const [ytTest, setYtTest] = useState<string>();
  const signedIn = useHub((s) => !!s.token);
  const canDownload = useCan('downloads.run');
  const hubDm = useHubRuns('deemix');
  const hubYt = useHubRuns('ytdlp');
  // a downloader who isn't an admin uses the Hub's settings as they are
  const locked = useHub((s) => !!s.token && !s.permissions.includes('keys.manage'));
  if (signedIn && !canDownload) {
    return (
      <section>
        <h2>Downloads</h2>
        <p className="muted">Your Hub admin looks after downloads. Ask them to turn on <b>Autodownload</b> for you to download music yourself.</p>
      </section>
    );
  }
  return (
    <>
      <section>
        <h2>deemix</h2>
        <div className="editor">
          <fieldset className="plain" disabled={hubDm && locked}>
          <div className="editor-grid">
            <label className="span2">deemix server URL{hubDm ? ' (as the Hub reaches it)' : ''}<input value={deemix.url} onChange={(e) => setDeemix({ url: e.target.value })} placeholder="http://192.168.1.10:6595" /></label>
            {!(hubDm && locked) && (
              <label>ARL (only if deemix asks to log in)
                <input type="password" value={deemix.arl} onChange={(e) => setDeemix({ arl: e.target.value })} placeholder={hubDm ? 'Kept on the Hub; type a new one to replace it' : ''} autoComplete="new-password" />
              </label>
            )}
            <label>Quality
              <select value={deemix.bitrate} onChange={(e) => setDeemix({ bitrate: Number(e.target.value) })}>
                <option value={9}>FLAC</option>
                <option value={3}>MP3 320</option>
                <option value={1}>MP3 128</option>
              </select>
            </label>
          </div>
          </fieldset>
          <div className="row gap">
            <button className="btn" onClick={async () => {
              setDmTest('Testing…');
              try {
                setDmTest(await deemixClient().test());
              } catch (e) {
                setDmTest(String((e as Error).message ?? e));
              }
            }}>Test deemix</button>
            {dmTest && <span className="muted">{dmTest}</span>}
          </div>
          <HubDownloader kind="deemix" onMsg={setDmTest} />
        </div>
      </section>

      {(hubYt || !isMobileApp) && <section>
        <h2>yt-dlp <small className="muted">backup downloader</small></h2>
        <div className="editor">
          {hubYt ? (
            <>
              <p className="muted small">For anything deemix can't find: YouTube, YouTube Music, SoundCloud, Bandcamp and more. Your Hub downloads into a folder inside its music folder, so new songs show up after {libraryServers()} next scan.</p>
              <fieldset className="plain" disabled={locked}>
                <div className="editor-grid">
                  <label>Folder inside the Hub's music folder<input value={ytdlp.hubFolder} onChange={(e) => setYtdlp({ hubFolder: e.target.value })} placeholder="yt-dlp" /></label>
                  <label>Audio format<select value={ytdlp.format} onChange={(e) => setYtdlp({ format: e.target.value })}>{YT_FORMATS}</select></label>
                </div>
              </fieldset>
            </>
          ) : (
            <>
              <p className="muted small">For anything deemix can't find: YouTube, YouTube Music, SoundCloud, Bandcamp and more. Point the folder at your music library (a mapped drive or <code>\\server\music</code> share works) so downloads show up after the next library scan.</p>
              <div className="editor-grid">
                <label className="span2">Download folder<input value={ytdlp.outDir} onChange={(e) => setYtdlp({ outDir: e.target.value })} placeholder="\\nas\music\yt-dlp  or  D:\Music\yt-dlp" /></label>
                <label>Audio format<select value={ytdlp.format} onChange={(e) => setYtdlp({ format: e.target.value })}>{YT_FORMATS}</select></label>
                <label>yt-dlp.exe path (optional)<input value={ytdlp.bin} onChange={(e) => setYtdlp({ bin: e.target.value })} placeholder="auto-detect" /></label>
                {/^(\\\\|\/\/)/.test(ytdlp.outDir) && (
                  <>
                    <label>Network share username<input value={ytdlp.shareUser} onChange={(e) => setYtdlp({ shareUser: e.target.value })} placeholder={'NAS\\user or user'} autoComplete="off" /></label>
                    <label>Network share password<input type="password" value={ytdlp.sharePass} onChange={(e) => setYtdlp({ sharePass: e.target.value })} autoComplete="new-password" /></label>
                  </>
                )}
              </div>
              <div className="row gap">
                <button className="btn" onClick={async () => {
                  setYtTest('Testing…');
                  try {
                    setYtTest(await ytdlpApi.version(ytdlp.bin));
                  } catch (e) {
                    setYtTest(`${e} — install with: winget install yt-dlp.yt-dlp`);
                  }
                }}>Test yt-dlp</button>
                <button className="btn" disabled={!ytdlp.outDir} onClick={async () => {
                  setYtTest('Checking folder…');
                  try {
                    setYtTest(`✓ ${await ytdlpApi.connectShare(ytdlp.outDir, ytdlp.shareUser, ytdlp.sharePass)}`);
                  } catch (e) {
                    setYtTest(`Folder problem: ${e}`);
                  }
                }}>Test folder</button>
              </div>
            </>
          )}
          {ytTest && <p className="muted small">{ytTest}</p>}
          <HubDownloader kind="ytdlp" onMsg={setYtTest} />
        </div>
      </section>}

      {signedIn && <SlskdSettings />}
    </>
  );
}

/**
 * Soulseek through slskd, run by the Hub (hub/src/slskd.ts): admins give it slskd's address and API key, which
 * stays on the Hub. slskd should save into a folder inside the music library so Navidrome finds the downloads.
 */
function SlskdSettings() {
  const canKeys = useHub((s) => s.permissions.includes('keys.manage'));
  const svc = useHub((s) => s.services.find((x) => x.kind === 'slskd'));
  const [url, setUrl] = useState(svc?.url ?? '');
  const [apiKey, setApiKey] = useState('');
  const [msg, setMsg] = useState('');
  if (!canKeys && !svc) return null;
  const save = async () => {
    setMsg('Saving…');
    try {
      const c = hubClient()!;
      const body = { name: 'slskd', url: url.trim(), ...(apiKey && { secrets: { apiKey } }) };
      if (svc) await c.updateService(svc.id, body);
      else await c.createService({ kind: 'slskd', ...body });
      await loadHubServices();
      setApiKey('');
      setMsg(`Saved. ${(await c.slskdTest()).message}`);
    } catch (e) {
      setMsg(String((e as Error).message ?? e));
    }
  };
  return (
    <section>
      <h2>Soulseek <small className="muted">via slskd</small></h2>
      <div className="editor">
        <p className="muted small">
          Find albums people share on Soulseek, often in FLAC, from the <b>Soulseek</b> tab in Downloads and from requests in the Inbox.
          Your Hub talks to slskd for you; its API key stays on the Hub. Set slskd to save downloads into a folder inside your music
          library (e.g. <code>/music/slskd</code>), so the next library scan picks them up.
        </p>
        {canKeys ? (
          <div className="editor-grid">
            <label>slskd address (as the Hub reaches it)<input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="http://192.168.1.10:5030" /></label>
            <label>API key<input type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder={svc ? 'Kept on the Hub; type a new one to replace it' : 'From slskd.yml, web → authentication → api_keys'} autoComplete="new-password" /></label>
          </div>
        ) : <p className="small">Set up on your Hub. Admins and people with Autodownload can use it.</p>}
        <div className="row gap">
          {canKeys && <button className="btn primary" onClick={save} disabled={!url.trim() || (!svc && !apiKey)}>{svc ? 'Save' : 'Add to Hub'}</button>}
          {svc && <button className="btn" onClick={async () => {
            setMsg('Testing…');
            try {
              setMsg((await hubClient()!.slskdTest()).message);
            } catch (e) {
              setMsg(String((e as Error).message ?? e));
            }
          }}>Test slskd</button>}
          {canKeys && svc && <button className="btn ghost" onClick={async () => {
            if (!(await ask('Remove slskd from your Hub?'))) return;
            await hubClient()!.deleteService(svc.id).catch(() => undefined);
            await loadHubServices();
            setMsg('Removed');
          }}>Remove</button>}
          {msg && <span className="small">{msg}</span>}
        </div>
      </div>
    </section>
  );
}
