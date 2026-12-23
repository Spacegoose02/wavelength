import { MotionSettings } from '../components/MotionSettings';
import { AUTO_LEVEL, VIZ_PROFILES, VIZ_QUALITIES } from '../lib/vizQuality';
import { useEffect, useState } from 'react';
import { SCENES } from '../components/Scenes';
import { ACTS, Critter, SPECIES } from '../components/critters/Critter';
import { SKIN_GROUPS, SKINS, useSettings, type Skin } from '../store/settings';
import { useUi } from '../store/ui';
import { MouthTuner } from '../components/MouthTuner';
import { useFeature } from '../lib/features';
import { SEASONS, activeSkin, seasonFor } from '../lib/seasons';

/** Settings → Look: skins and themes, critters, Now Playing scenes and the visualizer. */

const SEASONAL_SKINS = new Set<Skin>(SEASONS.map((s) => s.skin));

/**
 * Settings → Themes & critters → Theme: grouped skin picker with search, live preview on hover/focus, Seasonal and
 * Random daily.
 */
function ThemesTab() {
  const { skin, setSkin, seasonal, randomDaily, setThemeMode } = useSettings();
  const setPreview = useUi((s) => s.setPreviewSkin);
  const [q, setQ] = useState('');
  // never leave a hover preview stuck on screen after leaving the tab
  useEffect(() => () => setPreview(undefined), [setPreview]);
  const now = new Date();
  const season = seasonFor(now);
  const shown = activeSkin({ skin, seasonal, randomDaily }, now);
  const label = (id: Skin) => SKINS.find((s) => s.id === id)?.label ?? id;
  const needle = q.trim().toLowerCase();
  const matches = SKINS.filter((s) => !needle || s.label.toLowerCase().includes(needle) || s.group.toLowerCase().includes(needle) || s.id.includes(needle));

  return (
    <>
      <section>
        <h2>Theme</h2>
        <div className="editor">
          <label className="check">
            <input type="checkbox" checked={seasonal} onChange={(e) => setThemeMode({ seasonal: e.target.checked })} />
            <span><b>Seasonal</b> — switch to the holiday theme in the weeks around Valentine's Day, July 4th, Halloween, Thanksgiving and Christmas, then back to your pick.</span>
          </label>
          <label className="check">
            <input type="checkbox" checked={randomDaily} onChange={(e) => setThemeMode({ randomDaily: e.target.checked })} />
            <span><b>Random daily</b> — a different theme every day (holiday themes left out).</span>
          </label>
          <p className="muted small">
            {shown === skin
              ? <>Showing <b>{label(skin)}</b>.</>
              : <>Showing <b>{label(shown)}</b> today{seasonal && season ? ` for ${season.label}` : ''}. Your pick, <b>{label(skin)}</b>, comes back {seasonal && season ? 'after the holiday' : 'when you turn Random daily off'}.</>}
            {' '}Point at (or focus) a card to preview it; tap it to choose.
          </p>
        </div>
      </section>

      <section>
        <input className="filter wide" placeholder="Search themes…" value={q} onChange={(e) => setQ(e.target.value)} />
        {SKIN_GROUPS.map((group) => {
          const list = matches.filter((s) => s.group === group);
          if (!list.length) return null;
          return (
            <div key={group} className="skin-group">
              <h3>{group}</h3>
              {group === 'Holidays' && (
                <p className="muted small">{SEASONS.map((s) => `${s.label}: ${s.window}`).join(' · ')}. Turn on Seasonal above to have these switch on by themselves.</p>
              )}
              <div className="skins">
                {list.map(({ id: k, label }) => (
                  <button
                    key={k}
                    className={`skin-card ${k} ${skin === k ? 'on' : ''}`}
                    onMouseEnter={() => setPreview(k)}
                    onMouseLeave={() => setPreview(undefined)}
                    onFocus={() => setPreview(k)}
                    onBlur={() => setPreview(undefined)}
                    onClick={() => {
                      setSkin(k);
                      setPreview(undefined);
                      // picking a skin by hand means "show me this one": daily shuffle would hide it
                      if (randomDaily) setThemeMode({ randomDaily: false });
                    }}
                  >
                    <div className="skin-preview"><span /><span /><span /></div>
                    {label}
                    {SEASONAL_SKINS.has(k) && season?.skin === k ? <small className="muted">in season</small> : null}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
        {!matches.length && <p className="muted">No theme matches “{q}”.</p>}
      </section>
    </>
  );
}

/** The sub-tabs of Settings → Themes & critters: one place for how Wavelength looks and who plays along. */
export type LookSub = 'theme' | 'critters' | 'scenes' | 'visualizer';

const LOOK_SUBS: { id: LookSub; label: string }[] = [
  { id: 'theme', label: 'Theme' },
  { id: 'critters', label: 'Critters' },
  { id: 'scenes', label: 'Scenes' },
  { id: 'visualizer', label: 'Visualizer' },
];

/** Boy or girl, for every critter. Shown on both the Critters and Scenes sub-tabs. */
function CritterLookSwitch() {
  const { critterLook, setCritterLook } = useSettings();
  return (
    <div className="chips" role="group" aria-label="Boy or girl critters">
      {(['boy', 'girl'] as const).map((l) => (
        <button key={l} className={`chip ${critterLook === l ? 'on' : ''}`} aria-pressed={critterLook === l} onClick={() => setCritterLook(l)}>{l === 'boy' ? 'Boy' : 'Girl'}</button>
      ))}
    </div>
  );
}

/** One line saying who's playing what, with a link across to the other sub-tab. */
function CritterSummary({ other, onOther }: { other: string; onOther: () => void }) {
  const { npScene, critter, act, critterLook } = useSettings();
  const sp = SPECIES.find((x) => x.id === critter);
  const a = ACTS.find((x) => x.id === act);
  return (
    <p className="muted small">
      Now Playing shows {npScene === 'raccoon' ? <>the <b>{sp?.label}</b> ({critterLook}) playing <b>{a?.label}</b></> : <>the <b>{SCENES.find((x) => x.id === npScene)?.label}</b> visualizer (pick a card to switch to the critters)</>}.{' '}
      <button type="button" className="link small" onClick={onOther}>{other} →</button>
    </p>
  );
}

/**
 * Themes & critters → Critters: who plays along. Each card shows that critter in the current scene (act) and
 * look; picking one switches Now Playing to the critter scene. All of it syncs to the Hub.
 */
function CrittersPicker({ go }: { go: (s: LookSub) => void }) {
  const { npScene, setNpScene, critter, setCritter, act } = useSettings();
  const on = npScene === 'raccoon';
  return (
    <section id="critters">
      <h2>Critters</h2>
      <p className="muted small">Pick who plays along: any critter can play any scene. They sing along with the vocals and dress for your theme: hazmat suits on Nuclear skins, laser visors, glow sticks, 8-bit shades, coder glasses and holiday hats.</p>
      <div className="critter-look">
        <CritterLookSwitch />
        <CritterSummary other="Pick a scene" onOther={() => go('scenes')} />
      </div>
      <div className="critter-picks">
        {SPECIES.map((sp) => (
          <button
            key={sp.id}
            className={`critter-pick ${on && critter === sp.id ? 'on' : ''}`}
            onClick={() => {
              setCritter(sp.id);
              setNpScene('raccoon');
            }}
          >
            <Critter species={sp.id} act={act} still />
            <b>{sp.label}</b>
          </button>
        ))}
      </div>
    </section>
  );
}

/** Themes & critters → Scenes: what the critter plays, and where. Each card shows your critter in that scene. */
function ScenesPicker({ go }: { go: (s: LookSub) => void }) {
  const { npScene, setNpScene, critter, act, setAct } = useSettings();
  const on = npScene === 'raccoon';
  return (
    <section id="scenes">
      <h2>Scenes</h2>
      <p className="muted small">Each scene is an instrument, an outfit and a place. The critter you picked plays whichever one you choose.</p>
      <div className="critter-look">
        <CritterLookSwitch />
        <CritterSummary other="Pick a critter" onOther={() => go('critters')} />
      </div>
      <div className="critter-picks">
        {ACTS.map((a) => (
          <button
            key={a.id}
            className={`critter-pick ${on && act === a.id ? 'on' : ''}`}
            onClick={() => {
              setAct(a.id);
              setNpScene('raccoon');
            }}
          >
            <Critter species={critter} act={a.id} still />
            <b>{a.label}</b>
            <small className="muted">{a.blurb}</small>
          </button>
        ))}
      </div>
    </section>
  );
}

/** Themes & critters → Visualizer: what Now Playing shows behind the music. */
function VisualizerPicker({ go }: { go: (s: LookSub) => void }) {
  const { npScene, setNpScene } = useSettings();
  return (
    <section id="visualizer">
      <h2>Now Playing visualizer</h2>
      <p className="muted small">You can also tap the artwork in Now Playing to step through these.</p>
      <div className="chips">
        {SCENES.map((s) => (
          <button key={s.id} className={`chip ${npScene === s.id ? 'on' : ''}`} onClick={() => setNpScene(s.id)}>{s.label}</button>
        ))}
      </div>
      {npScene === 'raccoon' && (
        <p className="muted small">
          <button type="button" className="link" onClick={() => go('critters')}>Choose the critter</button> and <button type="button" className="link" onClick={() => go('scenes')}>the scene</button>.
        </p>
      )}
      <VizQualitySettings />
    </section>
  );
}

/** Settings → Themes & critters → Visualizer → Quality (lib/vizQuality.ts). Per device. */
function VizQualitySettings() {
  const q = useSettings((s) => s.vizQuality);
  const set = useSettings((s) => s.setVizQuality);
  const auto = VIZ_PROFILES[AUTO_LEVEL];
  return (
    <>
      <h3>Quality</h3>
      <p className="muted small">
        Lower it if the visualizers or critters stutter, as they can on a TV box. Low draws fewer frames at a lower resolution, with fewer stars and
        spokes, and leaves out the glows and the blurred artwork behind Now Playing. Automatic is Low on a TV, Medium on a phone or tablet and High
        on a computer; here it means {VIZ_QUALITIES.find((o) => o.id === auto.level)?.label}. Only this device changes.
      </p>
      <div className="chips" role="radiogroup" aria-label="Visualizer quality">
        {VIZ_QUALITIES.map((o) => (
          <button key={o.id} type="button" role="radio" aria-checked={q === o.id} className={`chip ${q === o.id ? 'on' : ''}`} onClick={() => set(o.id)}>
            {o.label}
          </button>
        ))}
      </div>
    </>
  );
}

/**
 * Settings → Themes & critters → Critters → Critter mouths, with a live critter beside it to watch while a song plays.
 */
function MouthTunerSection() {
  const on = useFeature('mouthTuner');
  const { critter, act } = useSettings();
  if (!on) return null;
  return (
    <section id="mouth-tuner">
      <h2>Critter mouths</h2>
      <div className="mouth-tuner-inline">
        <div className="critter-preview"><Critter species={critter} act={act} /></div>
        <MouthTuner />
      </div>
    </section>
  );
}

/** Settings → Themes & critters: the theme, the critters and their scenes, and the visualizer, in sub-tabs. */
export function LookTab({ sub, setSub }: { sub: LookSub; setSub: (s: LookSub) => void }) {
  return (
    <>
      <div className="chips subtabs" role="tablist" aria-label="Themes and critters">
        {LOOK_SUBS.map((t) => (
          <button key={t.id} role="tab" aria-selected={sub === t.id} className={`chip ${sub === t.id ? 'on' : ''}`} onClick={() => setSub(t.id)}>{t.label}</button>
        ))}
      </div>
      {sub === 'theme' && (
        <>
          <ThemesTab />
          <MotionSettings />
        </>
      )}
      {sub === 'critters' && (
        <>
          <CrittersPicker go={setSub} />
          <MouthTunerSection />
        </>
      )}
      {sub === 'scenes' && <ScenesPicker go={setSub} />}
      {sub === 'visualizer' && <VisualizerPicker go={setSub} />}
    </>
  );
}

/** Where the visualizer and critter pickers used to be on Playback: a pointer to their new home. */
export function LookMovedNote({ open }: { open: (s: LookSub) => void }) {
  return (
    <section id="visualizer-moved">
      <p className="muted small">
        The Now Playing visualizer, critters and scenes are under{' '}
        <button type="button" className="link small" onClick={() => open('critters')}>Themes &amp; critters</button>.
      </p>
    </section>
  );
}
