import { AlarmSettings } from '../components/AlarmSettings';
import { StreamingSettings } from '../components/StreamingSettings';
import { DesktopSettings } from '../components/DesktopSettings';
import { DontPlaySettings } from '../components/DontPlaySettings';
import { AiArtistSettings } from '../components/AiArtistSettings';
import { useEffect, useState } from 'react';
import { Equalizer } from '../components/Equalizer';
import { useIsKid } from '../lib/kids';
import { useSettings } from '../store/settings';
import type { SettingsTab } from '../store/ui';
import { useHub } from '../store/hub';
import { AccountTab, UsersTab } from './HubSettings';
import { FamilyTab } from './Families';
import { ServerTab } from './ServerTab';
import { DjAdminTab } from './DjAdmin';
import { FeaturesAdminTab } from './FeaturesAdmin';
import { SmartOfflineSettings } from '../components/SmartOfflineSettings';
import { DeadZoneSettings } from '../components/DeadZoneSettings';
import { useFeature } from '../lib/features';
import { DjVoiceSettings } from '../components/DjVoiceSettings';
import { DiscordSettings } from '../components/DiscordSettings';
import { HifiSettings } from '../components/HifiSettings';
import { UpdatesTab } from '../components/Updates';
import {
  CHART_LABELS, GENRES, chartProvider, chartsFor, defaultSourcesFor, sourcesFor, type ChartSource, type Genre,
} from '../sources/charts';
import { useTabStrip } from '../components/TabStrip';
import { hubServesLibrary } from '../lib/serverName';
import { DownloadsTab } from './SettingsDownloads';
import { LookMovedNote, LookTab, type LookSub } from './SettingsLook';
import { SourcesTab } from './SettingsSources';



/** Settings → Discover charts: tick which charts feed each genre's tabs and Mix. */
function DiscoverCharts() {
  const custom = useSettings((s) => s.discoverCharts);
  const setCharts = useSettings((s) => s.setDiscoverCharts);
  const [genre, setGenre] = useState<Genre>('all');
  const using = sourcesFor(genre, custom);
  const defaults = defaultSourcesFor(genre);
  const isCustom = !!custom[genre]?.length;
  // group by publisher so the 14 iHeartRadio playlists don't drown out the rest
  const groups = new Map<string, ChartSource[]>();
  for (const s of chartsFor(genre)) groups.set(chartProvider(s), [...(groups.get(chartProvider(s)) ?? []), s]);
  const toggle = (s: ChartSource, on: boolean) => {
    // keep the order charts are listed in, so tabs don't jump around
    const next = chartsFor(genre).filter((c) => (c === s ? on : using.includes(c)));
    if (!next.length) return;
    setCharts(genre, next.length === defaults.length && next.every((c) => defaults.includes(c)) ? undefined : next);
  };
  return (
    <section id="discover-charts">
      <h2>Discover charts</h2>
      <p className="muted small">Pick which charts show up as tabs for each genre and get combined into its Mix. Charts that work for any genre (iHeartRadio, RadioWave and Deezer playlists) can be added anywhere; Billboard and Apple Music only offer the genres they publish.</p>
      <div className="chips">
        {GENRES.map((g) => (
          <button key={g.id} className={`chip ${genre === g.id ? 'on' : ''}`} onClick={() => setGenre(g.id)}>
            {g.label}{custom[g.id]?.length ? ' •' : ''}
          </button>
        ))}
      </div>
      <div className="editor">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span className="muted small">{using.length} chart{using.length === 1 ? '' : 's'} in {GENRES.find((g) => g.id === genre)!.label} · {isCustom ? 'customized' : 'defaults'}</span>
          <button className="btn small ghost" disabled={!isCustom} onClick={() => setCharts(genre, undefined)}>Reset to defaults</button>
        </div>
        <div className="chart-picker">
          {[...groups].map(([provider, list]) => (
            <div key={provider}>
              <div className="kicker">{provider}</div>
              {list.map((s) => (
                <label key={s} className="check">
                  <input type="checkbox" checked={using.includes(s)} disabled={using.length === 1 && using.includes(s)} onChange={(e) => toggle(s, e.target.checked)} />
                  {CHART_LABELS[s]}{defaults.includes(s) ? <small className="muted"> default</small> : null}
                </label>
              ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/**
 * Personal settings first, then the Hub's. A family manager gets one more tab (My family); a Hub admin gets one
 * "Hub admin" tab whose own row of sub-tabs holds Users, Server, AI DJ and Features, so the bar never overflows.
 */
const TABS: { id: SettingsTab; label: string; admin?: boolean; manager?: boolean }[] = [
  { id: 'account', label: 'Account' },
  { id: 'sources', label: 'Sources' },
  { id: 'playback', label: 'Playback' },
  { id: 'themes', label: 'Themes & critters' },
  { id: 'downloads', label: 'Downloads' },
  { id: 'discover', label: 'Discover' },
  { id: 'updates', label: 'Updates' },
  { id: 'family', label: 'My family', manager: true },
  { id: 'users', label: 'Users', admin: true },
  { id: 'server', label: 'Server', admin: true },
  { id: 'dj', label: 'AI DJ', admin: true },
  { id: 'features', label: 'Features', admin: true },
];

/**
 * What the settings search finds: each section's heading on its tab (plus a few other words people search for).
 * Picking one opens the tab and scrolls to the heading. Keep in step with the <h2>s when adding a section.
 */
const SEARCH_INDEX: { tab: SettingsTab; heading: string; also?: string; sub?: LookSub; navidromeOnly?: boolean }[] = [
  { tab: 'account', heading: 'Wavelength Hub', also: 'sign in sign out password two-step 2fa pin profile' },
  { tab: 'account', heading: 'Signed-in devices', also: 'devices sessions' },
  { tab: 'account', heading: 'Devices', also: 'listening now house activity share what i play privacy remote control' },
  { tab: 'account', heading: 'Home Assistant', also: 'home assistant smart home automation hass token' },
  { tab: 'account', heading: 'Other music apps', also: 'sub/wave subwave symfonium feishin subsonic app login hub' },
  { tab: 'sources', heading: 'Sources', also: 'servers navidrome plex audiobookshelf login add server' },
  { tab: 'themes', sub: 'theme', heading: 'Motion', also: 'reduce motion animation accessibility vestibular calm still' },
  { tab: 'themes', sub: 'visualizer', heading: 'Now Playing visualizer', also: 'scene halo oscilloscope starfield spectrum rings artwork' },
  { tab: 'themes', sub: 'critters', heading: 'Critters', also: 'critter animal boy girl species' },
  { tab: 'themes', sub: 'scenes', heading: 'Scenes', also: 'scene act instrument boy girl' },
  { tab: 'themes', sub: 'critters', heading: 'Critter mouths', also: 'mouth tuner singing' },
  { tab: 'playback', heading: 'Volume levelling and crossfade', also: 'replaygain loudness crossfade gapless automix' },
  { tab: 'playback', heading: 'Streaming quality', also: 'mobile data cellular bitrate data saver flac opus transcode wifi' },
  { tab: 'playback', heading: 'Wake-up alarm', also: 'alarm clock wake morning snooze' },
  { tab: 'playback', heading: 'Pick up where you left off', also: 'resume restore queue restart continue' },
  { tab: 'playback', heading: 'Talking DJ', also: 'voice dj name' },
  { tab: 'playback', heading: 'Mini player, tray and hotkeys', also: 'mini player tray menu bar hotkey shortcut keyboard global always on top close minimize' },
  { tab: 'playback', heading: 'Discord status' },
  { tab: 'playback', heading: 'Bit-perfect output', also: 'wasapi exclusive hi-res' },
  { tab: 'playback', heading: 'Explicit and clean versions', also: 'explicit clean' },
  { tab: 'playback', heading: "Don't play", also: 'block hide ban skip artist song never dislike' },
  { tab: 'playback', heading: 'AI artists', also: 'ai generated artificial intelligence suno udio fake bot badge hide discover' },
  { tab: 'playback', heading: 'Equalizer', also: 'eq bass treble headphones autoeq correction' },
  { tab: 'downloads', heading: 'Dead zones', also: 'offline signal tunnel' },
  { tab: 'downloads', heading: 'Smart offline', also: 'offline favorites mixes storage' },
  { tab: 'downloads', heading: 'Downloads', also: 'folder' },
  { tab: 'downloads', heading: 'deemix' },
  { tab: 'downloads', heading: 'yt-dlp', also: 'youtube' },
  { tab: 'downloads', heading: 'Soulseek', also: 'slskd' },
  { tab: 'themes', sub: 'theme', heading: 'Theme', also: 'skin dark light seasonal colors' },
  { tab: 'discover', heading: 'Discover charts', also: 'charts billboard apple deezer genres' },
  { tab: 'updates', heading: 'Updates', also: 'version install' },
  { tab: 'users', heading: 'People', also: 'users accounts roles admin kid' },
  { tab: 'users', heading: 'Invite someone', also: 'invite link' },
  { tab: 'users', heading: 'Kid-safe music', also: 'kids parental' },
  { tab: 'users', heading: 'Single sign-on', also: 'tinyauth sso proxy secret login nginx' },
  { tab: 'users', heading: 'Families', also: 'family managers family sign-ins login profile picker' },
  { tab: 'server', heading: 'Load', also: 'cpu memory slow' },
  { tab: 'server', heading: 'Storage', also: 'disk space' },
  { tab: 'server', heading: 'Library updates', also: 'scan rescan navidrome login', navidromeOnly: true },
  { tab: 'server', heading: 'Navidrome accounts', navidromeOnly: true },
  { tab: 'server', heading: 'Containers', also: 'docker restart' },
  { tab: 'server', heading: 'Push notifications', also: 'ntfy' },
  { tab: 'server', heading: 'Backup', also: 'restore' },
  { tab: 'server', heading: 'Deleted albums', also: 'trash' },
  { tab: 'server', heading: 'Tag edits', also: 'undo' },
  { tab: 'dj', heading: 'Provider and key', also: 'anthropic claude openai api key' },
  { tab: 'dj', heading: 'Ollama', also: 'local model' },
  { tab: 'dj', heading: 'Spending', also: 'limits cost' },
  { tab: 'dj', heading: 'Talking DJ voice', also: 'kokoro tts' },
  { tab: 'features', heading: 'Features', also: 'switches turn on off' },
];

/** Settings search: headings (and their extra words) that contain every typed word. */
export function searchSettings(q: string, tabs: SettingsTab[]): typeof SEARCH_INDEX {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  // with the Hub as the music server there's no Navidrome to give accounts on
  const noNavidrome = hubServesLibrary(useSettings.getState().sources);
  return SEARCH_INDEX.filter((e) => tabs.includes(e.tab) && !(noNavidrome && e.navidromeOnly) && words.every((w) => `${e.heading} ${e.also ?? ''}`.toLowerCase().includes(w))).slice(0, 8);
}

/** Explicit / clean versions (lib/versions.ts). Kid profiles always get the clean one. */
function PlaybackOptions() {
  const pb = useSettings((s) => s.playback);
  const automix = useFeature('automix');
  const setPlayback = useSettings((s) => s.setPlayback);
  return (
    <section id="between-songs">
      <h2>Volume levelling and crossfade</h2>
      <p className="muted small">
        <b>ReplayGain</b> plays every song at about the same loudness, using the loudness tags in your files (the Hub
        or Navidrome passes them on). <b>Album</b> keeps an album's quiet and loud songs as they were meant.
      </p>
      <div className="chips">
        {([['off', 'Off'], ['track', 'Track'], ['album', 'Album']] as const).map(([v, label]) => (
          <button key={v} className={`chip ${pb.replayGain === v ? 'on' : ''}`} onClick={() => setPlayback({ replayGain: v })}>{label}</button>
        ))}
      </div>
      {pb.replayGain !== 'off' && (
        <label className="range-field">
          <span>Boost levelled songs by {pb.replayGainPreamp > 0 ? '+' : ''}{pb.replayGainPreamp} dB</span>
          <input type="range" min={-6} max={6} step={1} value={pb.replayGainPreamp} onChange={(e) => setPlayback({ replayGainPreamp: Number(e.target.value) })} style={{ ['--pct' as string]: `${((pb.replayGainPreamp + 6) / 12) * 100}%` }} />
        </label>
      )}
      <p className="muted small">
        <b>Crossfade</b> fades the next song in over the end of this one. With it off, the next song is still loaded
        ahead, so albums play without gaps. Music only, and only from servers that allow it (the equalizer works there too).
      </p>
      <label className="range-field">
        <span>{pb.crossfade ? `Crossfade ${pb.crossfade} s` : 'Crossfade off (gapless)'}</span>
        <input type="range" min={0} max={12} step={1} value={pb.crossfade} onChange={(e) => setPlayback({ crossfade: Number(e.target.value) })} style={{ ['--pct' as string]: `${(pb.crossfade / 12) * 100}%` }} />
      </label>
      {automix && (
        <>
          <label className="check">
            <span className="switch"><input type="checkbox" checked={!!pb.automix} onChange={(e) => setPlayback({ automix: e.target.checked })} /><span /></span>
            <span><b>AutoMix</b>: blend songs like a DJ instead of one fixed fade</span>
          </label>
          <p className="muted small">
            The next song on the same album follows without a fade. With sound-alike analysis on the Hub, songs at close tempos blend
            over 8 beats starting on the beat, the next one nudged to the same tempo for the blend; others fade for longer between calm
            songs and shorter between energetic ones. Without the analysis it fades for {pb.crossfade || 6} seconds.
          </p>
        </>
      )}
    </section>
  );
}

function VersionsPicker() {
  const versions = useSettings((s) => s.versions);
  const setVersions = useSettings((s) => s.setVersions);
  const kid = useIsKid();
  return (
    <section id="versions">
      <h2>Explicit and clean versions</h2>
      <p className="muted small">
        When the library has both versions of an album, the album page has an Explicit / Clean switch. Pick one here to see only
        that version in album lists and open albums on it.{kid ? ' On this profile it\'s always the clean version.' : ''}
      </p>
      <div className="chips">
        {([['both', 'Show both'], ['clean', 'Prefer clean'], ['explicit', 'Prefer explicit']] as const).map(([v, label]) => (
          <button key={v} className={`chip ${(kid ? 'clean' : versions) === v ? 'on' : ''}`} disabled={kid} onClick={() => setVersions(v)}>{label}</button>
        ))}
      </div>
    </section>
  );
}

/** Where a tab sits, for the search results: admin tabs say they're under Hub admin. */
function tabLabel(id: SettingsTab): string | undefined {
  const t = TABS.find((x) => x.id === id);
  return t?.admin ? `Hub admin · ${t.label}` : t?.label;
}

export function Settings({ tab: initial }: { tab?: SettingsTab }) {
  const tabsRef = useTabStrip();
  const [tab, setTab] = useState<SettingsTab>(initial ?? 'sources');
  const [lookSub, setLookSub] = useState<LookSub>('theme');
  // Users is for Hub admins only (the Hub refuses its calls from anyone else anyway)
  const isAdmin = useHub((s) => !!s.token && s.permissions.includes('users.manage'));
  // My family is for a family's managers who aren't Hub admins (admins run every family under Users)
  const isManager = useHub((s) => !!s.token && !!s.user?.familyManager && s.user.role !== 'kid' && !s.permissions.includes('users.manage'));
  const tabs = TABS.filter((t) => (!t.admin || isAdmin) && (!t.manager || isManager));
  const [q, setQ] = useState('');
  const [jump, setJump] = useState<string>();
  const found = searchSettings(q, tabs.map((t) => t.id));
  useEffect(() => {
    if (initial) setTab(initial);
  }, [initial]);
  // after a search pick: scroll to that heading once its tab has drawn
  // biome-ignore lint/correctness/useExhaustiveDependencies: `tab` listed so it runs again when they change
  useEffect(() => {
    if (!jump) return;
    const h = window.setTimeout(() => {
      const el = [...document.querySelectorAll('.page h2, .page h3')].find((x) => x.textContent?.trim().toLowerCase().startsWith(jump.toLowerCase()));
      el?.scrollIntoView({ block: 'start', behavior: 'smooth' });
      setJump(undefined);
    }, 120);
    return () => window.clearTimeout(h);
  }, [jump, tab]);
  const personal = tabs.filter((t) => !t.admin);
  const adminTabs = tabs.filter((t) => t.admin);
  const onAdmin = adminTabs.some((t) => t.id === tab);
  // the "Hub admin" tab reopens whichever admin sub-tab was open last
  const [lastAdmin, setLastAdmin] = useState<SettingsTab>('users');
  useEffect(() => {
    if (onAdmin) setLastAdmin(tab);
  }, [onAdmin, tab]);

  return (
    <div className="page narrow">
      <header className="page-head">
        <h1>Settings</h1>
        <div className="settings-search">
          <input type="search" placeholder="Search settings…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search settings" />
          {q.trim() && (
            <div className="menu settings-found">
              {found.length ? found.map((e) => (
                <button type="button" key={`${e.tab}:${e.heading}`} className="menu-item" onClick={() => { setTab(e.tab); if (e.sub) setLookSub(e.sub); setJump(e.heading); setQ(''); }}>
                  {e.heading}<small>{tabLabel(e.tab)}</small>
                </button>
              )) : <div className="menu-hint">Nothing called that</div>}
            </div>
          )}
        </div>
      </header>
      <div className="tabs" ref={tabsRef} role="tablist">
        {personal.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>{t.label}</button>
        ))}
        {adminTabs.length > 0 && (
          <button role="tab" aria-selected={onAdmin} className={`admin-tab ${onAdmin ? 'on' : ''}`} onClick={() => setTab(lastAdmin)}>Hub admin</button>
        )}
      </div>
      {onAdmin && (
        <div className="chips subtabs row-subtabs" role="tablist" aria-label="Hub admin">
          {adminTabs.map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} className={`chip ${tab === t.id ? 'on' : ''}`} onClick={() => setTab(t.id)}>{t.label}</button>
          ))}
        </div>
      )}

      {tab === 'account' && <AccountTab />}
      {tab === 'family' && isManager && <FamilyTab />}
      {tab === 'users' && isAdmin && <UsersTab />}
      {tab === 'server' && isAdmin && <ServerTab />}
      {tab === 'dj' && isAdmin && <DjAdminTab />}
      {tab === 'features' && isAdmin && <FeaturesAdminTab />}
      {tab === 'sources' && <SourcesTab />}
      {tab === 'playback' && (
        <>
          <LookMovedNote open={(sub) => { setLookSub(sub); setTab('themes'); }} />
          <PlaybackOptions />
          <StreamingSettings />
          <AlarmSettings />
          <DjVoiceSettings />
          <DesktopSettings />
          <DiscordSettings />
          <HifiSettings />
          <VersionsPicker />
          <DontPlaySettings />
          <AiArtistSettings />
          <section id="equalizer">
            <h2>Equalizer</h2>
            <Equalizer />
          </section>
        </>
      )}
      {tab === 'downloads' && (
        <>
          <DeadZoneSettings />
          <SmartOfflineSettings />
          <DownloadsTab />
        </>
      )}
      {tab === 'themes' && <LookTab sub={lookSub} setSub={setLookSub} />}
      {tab === 'discover' && <DiscoverCharts />}
      {tab === 'updates' && <UpdatesTab />}
    </div>
  );
}

export type { LookSub } from './SettingsLook';
