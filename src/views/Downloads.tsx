import { everyVisible } from '../lib/everyVisible';
import { useEffect, useState } from 'react';
import { useHubRuns } from '../lib/hubServices';
import { requestMusic, requestStatus, useMustRequest } from '../lib/inbox';
import type { HubRequest } from '../sources/hub';
import { hubClient } from '../store/hub';
import { searchDeezer, type DeezerResult } from '../sources/deemix';
import type { YtResult } from '../sources/ytdlp';
import { sourceFor } from '../sources/registry';
import { useSettings } from '../store/settings';
import { useCatalog } from '../store/catalog';
import { refreshHub, useDownloads, watchHub, ytSearch } from '../store/downloads';
import { scrollMainTop, useUi } from '../store/ui';
import { useCan } from '../store/hub';
import { Spinner, fmtTime } from '../components/common';
import { DeemixQueuePanel } from '../components/DeemixQueue';
import { IconDownload, IconRefresh } from '../components/Icons';
import { isMobileApp } from '../lib/platform';
import { SoulseekTab } from './SoulseekTab';
import { BrowseBar, CleanChips, DeezerAlbum, DeezerArtist, DeezerPlaylist, DzRow, statusKey, useDeezerBrowse } from './DeezerBrowse';
import { cleanOnly, withVersions } from '../lib/deezerVersions';
import { useTabStrip } from '../components/TabStrip';
import { libraryServer } from '../lib/serverName';

type Tab = 'deezer' | 'ytdlp' | 'slskd';

export function Downloads({ soulseek }: { soulseek?: { q: string; requestId?: number } } = {}) {
  const tabsRef = useTabStrip();
  const sources = useSettings((s) => s.sources);
  const [tab, setTab] = useState<Tab>(soulseek ? 'slskd' : 'deezer');
  const hubSl = useHubRuns('slskd');
  const [q, setQ] = useState('');
  // signed in to a Hub: only admins and people with Autodownload get the download logins
  const canDownload = useCan('downloads.run');
  // no Autodownload: search the same way, but each Get becomes a request the admin approves
  const ask = useMustRequest();
  // the Hub runs yt-dlp for every device, Android included; otherwise it needs the desktop app
  const hubYt = useHubRuns('ytdlp');
  const ytHere = hubYt || !isMobileApp;

  const rescan = async () => {
    await Promise.all(sources.filter((s) => s.enabled).map((cfg) => sourceFor(cfg).rescan?.().catch(() => {})));
    window.setTimeout(() => useCatalog.getState().load(), 8000);
  };

  return (
    <div className="page">
      <header className="page-head">
        <h1>Downloads</h1>
        <button className="btn" onClick={rescan} title={`Ask ${libraryServer()} to rescan, then reload the catalog`}><IconRefresh /> Rescan library</button>
      </header>
      {ask ? <>
        <p className="muted">Your Hub admin looks after downloads, so <b>Request</b> sends them what you'd like. You'll see their answer in your <button className="link" onClick={() => useUi.getState().go({ view: 'inbox' })}>Inbox</button>.</p>
        <input className="search-big" autoFocus placeholder="Search Deezer for music to request…" value={q} onChange={(e) => setQ(e.target.value)} />
        <DeezerTab q={q} request />
      </> : !canDownload ? <p className="muted">Your Hub admin looks after downloads. Ask them to turn on <b>Autodownload</b> for you to download music yourself.</p> : <>
      <div className="tabs" ref={tabsRef}>
        <button className={tab === 'deezer' ? 'on' : ''} onClick={() => setTab('deezer')}>Deezer <small>via deemix</small></button>
        {ytHere && <button className={tab === 'ytdlp' ? 'on' : ''} onClick={() => setTab('ytdlp')}>YouTube &amp; more <small>via yt-dlp</small></button>}
        {hubSl && <button className={tab === 'slskd' ? 'on' : ''} onClick={() => setTab('slskd')}>Soulseek <small>via slskd</small></button>}
      </div>
      {tab === 'slskd' ? <SoulseekTab initial={soulseek?.q} requestId={soulseek?.requestId} /> : <>
      <input className="search-big" autoFocus
        placeholder={tab === 'deezer' ? 'Search Deezer to download into your library…' : 'Search YouTube, or paste a YouTube / SoundCloud / Bandcamp URL…'}
        value={q} onChange={(e) => setQ(e.target.value)} />
      {tab === 'deezer' ? <DeezerTab q={q} onFallback={ytHere ? () => setTab('ytdlp') : undefined} /> : <YtTab q={q} />}
      </>}
      </>}
    </div>
  );
}

function DeezerTab({ q, onFallback, request }: { q: string; onFallback?: () => void; request?: boolean }) {
  const deemix = useSettings((s) => s.deemix);
  const [results, setResults] = useState<DeezerResult[]>([]);
  const [busy, setBusy] = useState(false);
  const [searched, setSearched] = useState(false);
  // artist/album pages opened from the results; a new search starts back at the results
  const { stack, setStack, browse } = useDeezerBrowse({ request });
  const { clean, setClean } = browse;
  // biome-ignore lint/correctness/useExhaustiveDependencies: Runs only when its listed values change, not whenever `setStack` changes; `q` listed so it runs again when they change
  useEffect(() => {
    setStack([]);
  }, [q]);

  useEffect(() => {
    if (q.trim().length < 2) {
      setResults([]);
      setSearched(false);
      return;
    }
    let alive = true;
    const h = window.setTimeout(async () => {
      setBusy(true);
      try {
        const r = await searchDeezer(q.trim());
        if (alive) setResults(withVersions(r));
      } catch {
        if (alive) setResults([]);
      } finally {
        if (alive) {
          setBusy(false);
          setSearched(true);
        }
      }
    }, 400);
    return () => {
      alive = false;
      window.clearTimeout(h);
    };
  }, [q]);

  const current = stack[stack.length - 1];
  const shown = clean ? cleanOnly(results) : results;

  if (!deemix.url && !request) return <p className="muted">Set your deemix server URL in Settings — or use the yt-dlp tab.</p>;

  return (
    <div className="dl-layout">
      {current ? (
        <div>
          <BrowseBar stack={stack} back={() => { setStack((st) => st.slice(0, -1)); scrollMainTop(); }} home={() => { setStack([]); scrollMainTop(); }} />
          {current.type === 'artist'
            ? <DeezerArtist key={current.id} id={current.id} {...browse} />
            : current.type === 'album'
            ? <DeezerAlbum key={current.id} id={current.id} {...browse} />
            : <DeezerPlaylist key={current.id} id={current.id} {...browse} />}
        </div>
      ) : <div>
        {!searched && !busy && <p className="muted">Search for an artist, album, playlist or song. Open an artist to see their whole discography, or an album or playlist to pick single tracks.</p>}
        {busy && <Spinner />}
        {request && <RequestLink />}
        {searched && onFallback && (
          <div className="fallback">
            {results.length ? 'Not the right one?' : 'Nothing on Deezer.'}{' '}
            <button className="link" onClick={onFallback}>Search with yt-dlp instead →</button>
          </div>
        )}
        {results.length > 0 && <CleanChips clean={clean} setClean={setClean} hidden={results.length - shown.length} />}
        {shown.map((r) => <DzRow key={statusKey(r)} r={r} {...browse} />)}
      </div>}
      {request ? <MyRequestsAside /> : <DeemixQueuePanel />}
    </div>
  );
}

function YtTab({ q }: { q: string }) {
  const settings = useSettings((s) => s.ytdlp);
  const hubYt = useHubRuns('ytdlp');
  const { jobs, start, clearFinished } = useDownloads();
  // show downloads already running on the Hub (from any device)
  useEffect(() => {
    if (hubYt) refreshHub().then((busy) => busy && watchHub()).catch(() => undefined);
  }, [hubYt]);
  const [results, setResults] = useState<YtResult[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (q.trim().length < 2) {
      setResults([]);
      return;
    }
    let alive = true;
    const h = window.setTimeout(async () => {
      setBusy(true);
      setError(undefined);
      try {
        const r = await ytSearch(q.trim());
        if (alive) setResults(r);
      } catch (e) {
        if (alive) setError(String((e as Error).message ?? e));
      } finally {
        if (alive) setBusy(false);
      }
    }, 700);
    return () => {
      alive = false;
      window.clearTimeout(h);
    };
  }, [q]);

  const jobFor = (r: YtResult) => jobs.find((j) => j.url === r.url);

  return (
    <div className="dl-layout">
      <div>
        {!hubYt && !settings.outDir && (
          <div className="errors">
            Choose where yt-dlp saves files in <button className="link" onClick={() => useUi.getState().go({ view: 'settings', tab: 'downloads' })}>Settings</button> — ideally your {libraryServer() === 'the Hub' ? 'Hub' : 'Navidrome'} music folder (e.g. a network share).
          </div>
        )}
        {busy && <Spinner />}
        {error && <div className="errors">{error}</div>}
        {results.map((r) => {
          const job = jobFor(r);
          return (
            <div key={r.id} className="station-row">
              <div className="yt-thumb">{r.thumbnail ? <img src={r.thumbnail} alt="" loading="lazy" /> : null}</div>
              <div className="track-main">
                <div className="track-title">{r.title}</div>
                <div className="track-sub">{r.channel}{r.duration ? ` · ${fmtTime(r.duration)}` : ''}</div>
              </div>
              <button className="btn" disabled={!!job && job.status !== 'error'} onClick={() => start(r)}>
                <IconDownload /> {job ? labelFor(job.status) : 'Get'}
              </button>
            </div>
          );
        })}
      </div>
      <aside className="dl-queue">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h3>yt-dlp downloads</h3>
          {jobs.some((j) => j.status === 'done' || j.status === 'error') && <button className="link small" onClick={clearFinished}>Clear</button>}
        </div>
        {!jobs.length && <p className="muted">Nothing yet. Files are saved as Artist / Album / Title with cover art embedded{hubYt ? ', by your Hub, straight into the music folder' : ''}.</p>}
        {jobs.map((j) => (
          <div key={j.jobId} className="dl-item">
            <div className="track-title">{j.title}</div>
            <div className="track-sub">{j.channel}{j.username ? ` · ${j.username}` : ''}</div>
            <div className="progress"><i style={{ width: `${j.status === 'done' ? 100 : Math.round(j.percent)}%` }} /></div>
            <small className={j.status === 'error' ? 'card-err' : 'muted'}>{j.status === 'error' ? j.message : j.status === 'done' && j.message ? `Done · ${j.message}` : labelFor(j.status)}</small>
          </div>
        ))}
      </aside>
    </div>
  );
}

function labelFor(s: string) {
  return { queued: 'Starting…', downloading: 'Downloading', processing: 'Converting', done: 'Done', error: 'Retry' }[s] ?? s;
}

/** Not on Deezer? Request a YouTube, SoundCloud or Bandcamp link instead. */
function RequestLink() {
  const [link, setLink] = useState('');
  const [title, setTitle] = useState('');
  const [msg, setMsg] = useState<string>();
  return (
    <form className="request-link" onSubmit={async (e) => {
      e.preventDefault();
      setMsg('…');
      try {
        await requestMusic({ link: link.trim(), kind: '', title: title.trim() || link.trim(), artist: '' });
        setLink('');
        setTitle('');
        setMsg('Requested');
      } catch (err) {
        setMsg(String((err as Error).message ?? err));
      }
    }}>
      <small className="muted">Not on Deezer? Paste a YouTube, SoundCloud or Bandcamp link:</small>
      <div className="row gap">
        <input placeholder="https://…" value={link} onChange={(e) => setLink(e.target.value)} />
        <input placeholder="What is it? (optional)" value={title} onChange={(e) => setTitle(e.target.value)} />
        <button className="btn small" disabled={!/^https?:\/\/\S+$/i.test(link.trim())}>Request</button>
      </div>
      {msg && <small className="muted">{msg}</small>}
    </form>
  );
}

function MyRequestsAside() {
  const [list, setList] = useState<HubRequest[]>();
  useEffect(() => {
    const load = () => hubClient()?.myRequests().then((r) => setList(r.requests)).catch(() => setList([]));
    load();
    return everyVisible(load, 10_000);
  }, []);
  return (
    <aside className="dl-queue">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h3>Your requests</h3>
        <button className="link small" onClick={() => useUi.getState().go({ view: 'inbox' })}>All</button>
      </div>
      {list && !list.length && <p className="muted">Nothing yet. Press Request on anything you'd like in the library.</p>}
      {list?.slice(0, 20).map((r) => (
        <div key={r.id} className="dl-item">
          <div className="track-title">{r.title}</div>
          <div className="track-sub">{r.artist}</div>
          <small className={`req-status ${r.status}`}>{requestStatus(r)}{r.reason ? ` · ${r.reason}` : ''}</small>
        </div>
      ))}
    </aside>
  );
}
