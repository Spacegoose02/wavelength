import { useEffect, useMemo, useRef, useState } from 'react';
import { engine } from '../player/engine';
import { autoPreamp, EQ_BANDS, EQ_MAX, EQ_MIN, EQ_PRESETS, fmtHz } from '../player/eq';
import { type HeadphoneEntry, type HpFilter, loadHeadphoneIndex, loadHeadphoneProfile, parseParametric, searchHeadphones } from '../player/headphoneEq';
import { usePlayer } from '../store/player';
import { useSettings } from '../store/settings';

const CURVE_W = 300;
const CURVE_H = 80;
const CURVE_POINTS = 120;
/** Throwaway context, only used to ask the browser for the filters' frequency response. */
let probe: OfflineAudioContext | null = null;

/** The 10 bands as filters, for `responseCurve`. */
const bandFilters = (gains: number[]): HpFilter[] =>
  EQ_BANDS.map((freq, i) => ({ type: i === 0 ? 'lowshelf' : i === EQ_BANDS.length - 1 ? 'highshelf' : 'peaking', freq, q: 1.41, gain: gains[i] ?? 0 }));

/** Combined response of a preamp + filters in dB, at log-spaced frequencies from 20 Hz to 20 kHz. */
function responseCurve(filters: HpFilter[], preamp: number): number[] {
  probe ??= new OfflineAudioContext(1, 1, 44100);
  const freqs = new Float32Array(CURVE_POINTS).map((_, i) => 20 * Math.pow(1000, i / (CURVE_POINTS - 1)));
  const total = new Float32Array(CURVE_POINTS).fill(preamp);
  const mag = new Float32Array(CURVE_POINTS);
  const phase = new Float32Array(CURVE_POINTS);
  for (const p of filters) {
    const f = probe.createBiquadFilter();
    f.type = p.type;
    f.frequency.value = p.freq;
    f.Q.value = p.q;
    f.gain.value = p.gain;
    f.getFrequencyResponse(freqs, mag, phase);
    for (let k = 0; k < CURVE_POINTS; k++) total[k] += 20 * Math.log10(mag[k]);
  }
  return Array.from(total);
}

/** SVG path for a response curve, clamped to the ±12 dB box. */
function curvePath(db: number[]) {
  const y = (v: number) => CURVE_H / 2 - (Math.max(EQ_MIN, Math.min(EQ_MAX, v)) / EQ_MAX) * (CURVE_H / 2 - 4);
  return db.map((v, i) => `${i ? 'L' : 'M'}${((i / (db.length - 1)) * CURVE_W).toFixed(1)},${y(v).toFixed(1)}`).join('');
}

/** The equalizer controls: on/off, presets, response curve, preamp and 10 band sliders. */
export function Equalizer() {
  const eq = useSettings((s) => s.eq);
  const setEq = useSettings((s) => s.setEq);
  // re-render when the track changes so the "can't equalise this stream" note stays current
  const playing = usePlayer((s) => s.playing);
  usePlayer((s) => s.index);
  const unavailable = playing && !engine.eqAvailable();

  const hp = useSettings((s) => s.headphones);
  const curve = useMemo(() => curvePath(responseCurve(bandFilters(eq.gains), eq.preamp)), [eq.gains, eq.preamp]);
  // the headphone correction, drawn dashed behind the EQ's own curve
  const hpCurve = useMemo(() => (hp.enabled && hp.filters.length ? curvePath(responseCurve(hp.filters, hp.preamp)) : ''), [hp]);

  const pickPreset = (id: string) => {
    const p = EQ_PRESETS.find((x) => x.id === id)!;
    setEq({ preset: id, gains: [...p.gains], preamp: autoPreamp(p.gains), enabled: true });
  };
  const setBand = (i: number, v: number) => {
    const gains = [...eq.gains];
    gains[i] = v;
    setEq({ gains, preset: 'custom', enabled: true });
  };

  return (
    <div className={`eq ${eq.enabled ? '' : 'off'}`}>
      <div className="eq-head">
        <label className="eq-toggle">
          <input type="checkbox" checked={eq.enabled} onChange={(e) => setEq({ enabled: e.target.checked })} />
          <span>{eq.enabled ? 'Equalizer on' : 'Equalizer off'}</span>
        </label>
        <button className="btn small ghost" onClick={() => pickPreset('flat')}>Reset</button>
      </div>
      {unavailable && (
        <p className="eq-note">This stream's server doesn't allow the app to process its audio (no CORS headers), so the EQ can't change it. It still works on your other sources and on downloaded songs.</p>
      )}
      <div className="chips eq-presets">
        {EQ_PRESETS.map((p) => (
          <button key={p.id} className={`chip ${eq.preset === p.id ? 'on' : ''}`} onClick={() => pickPreset(p.id)}>{p.label}</button>
        ))}
        {eq.preset === 'custom' && <span className="chip on">Custom</span>}
      </div>
      <svg className="eq-curve" viewBox={`0 0 ${CURVE_W} ${CURVE_H}`} preserveAspectRatio="none" aria-hidden>
        <line x1={0} x2={CURVE_W} y1={CURVE_H / 2} y2={CURVE_H / 2} />
        {hpCurve && <path className="hp" d={hpCurve} />}
        <path d={curve} />
      </svg>
      <div className="eq-sliders">
        <Slider label="Pre" value={eq.preamp} min={EQ_MIN} max={6} onChange={(v) => setEq({ preamp: v, enabled: true })} />
        <span className="eq-sep" />
        {EQ_BANDS.map((hz, i) => (
          <Slider key={hz} label={fmtHz(hz)} value={eq.gains[i] ?? 0} min={EQ_MIN} max={EQ_MAX} onChange={(v) => setBand(i, v)} />
        ))}
      </div>
      <HeadphoneCorrection />
    </div>
  );
}

/**
 * Headphone correction (player/headphoneEq.ts): pick a model from AutoEq's list, or import an Equalizer APO
 * ParametricEQ.txt. Its own on/off, independent of the EQ above.
 */
export function HeadphoneCorrection() {
  const hp = useSettings((s) => s.headphones);
  const setHp = useSettings((s) => s.setHeadphones);
  const [picking, setPicking] = useState(false);
  const [list, setList] = useState<HeadphoneEntry[] | null>(null);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!picking || list) return;
    let live = true;
    loadHeadphoneIndex()
      .then((l) => live && setList(l))
      .catch(() => live && setError("Couldn't load AutoEq's headphone list. Check your connection and try again."));
    return () => {
      live = false;
    };
  }, [picking, list]);

  const results = useMemo(() => (list ? searchHeadphones(list, query) : []), [list, query]);

  const choose = async (e: HeadphoneEntry) => {
    setBusy(e.path);
    setError('');
    try {
      setHp(await loadHeadphoneProfile(e));
      setPicking(false);
      setQuery('');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  const importFile = async (f: File | undefined) => {
    if (!f) return;
    setError('');
    const p = f.size < 64_000 ? parseParametric(await f.text()) : null;
    if (!p) return setError(`${f.name} isn't a parametric EQ file (Equalizer APO format, like AutoEq's ParametricEQ.txt).`);
    setHp({ enabled: true, name: f.name.replace(/( ParametricEQ)?\.txt$/i, ''), source: 'Imported file', ...p });
    setPicking(false);
  };

  return (
    <div className="hp-eq">
      <div className="eq-head">
        <label className="eq-toggle">
          <input type="checkbox" checked={hp.enabled} disabled={!hp.filters.length} onChange={(e) => setHp({ enabled: e.target.checked })} />
          <span>Headphone correction</span>
        </label>
        <button className="btn small ghost" onClick={() => setPicking(!picking)}>{picking ? 'Cancel' : hp.name ? 'Change' : 'Pick headphones'}</button>
      </div>
      {hp.name ? (
        <p className="hp-current">
          <b>{hp.name}</b> <span className="muted">· {hp.source} · {hp.filters.length} filters, {hp.preamp} dB preamp</span>
        </p>
      ) : (
        !picking && <p className="hp-current muted">Make your headphones sound neutral, then use the EQ on top. Profiles come from AutoEq.</p>
      )}
      {picking && (
        <div className="hp-pick">
          <input type="search" placeholder={list ? `Search ${list.length.toLocaleString()} headphones and earbuds` : 'Loading the headphone list…'}
            value={query} onChange={(e) => setQuery(e.target.value)} disabled={!list} autoFocus aria-label="Search headphones" />
          {query && list && (
            <ul className="hp-results">
              {results.length === 0 && <li className="muted">No match. Try fewer words, or import a file.</li>}
              {results.map((e) => (
                <li key={e.path}>
                  <button onClick={() => choose(e)} disabled={!!busy}>
                    <span>{e.name}</span>
                    <span className="muted">{busy === e.path ? 'Loading…' : e.source}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="hp-foot">
            <button className="btn small ghost" onClick={() => file.current?.click()}>Import ParametricEQ.txt</button>
            {hp.name && <button className="btn small ghost" onClick={() => (setHp({ enabled: false, name: '', source: '', preamp: 0, filters: [] }), setPicking(false))}>Remove</button>}
            <input ref={file} type="file" accept=".txt,text/plain" hidden onChange={(e) => (importFile(e.target.files?.[0]), (e.target.value = ''))} />
          </div>
        </div>
      )}
      {error && <p className="eq-note">{error}</p>}
    </div>
  );
}

function Slider({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange(v: number): void }) {
  return (
    <label className="eq-band">
      <span className="eq-db">{value > 0 ? `+${value}` : value}</span>
      <input type="range" min={min} max={max} step={1} value={value} onChange={(e) => onChange(Number(e.target.value))}
        onDoubleClick={() => onChange(0)} aria-label={`${label} ${value} dB`} />
      <span className="eq-hz">{label}</span>
    </label>
  );
}

/** "EQ" button that opens the equalizer in a pop-over (player bar, Now Playing). */
export function EqButton({ className = 'tbtn small' }: { className?: string }) {
  const enabled = useSettings((s) => s.eq.enabled);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const click = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', click);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', click);
      document.removeEventListener('keydown', key);
    };
  }, [open]);

  return (
    <div className="eq-anchor" ref={ref}>
      <button className={`${className} eq-btn ${enabled ? 'on' : ''}`} onClick={() => setOpen(!open)} title="Equalizer">EQ</button>
      {open && (
        <div className="eq-pop" role="dialog" aria-label="Equalizer">
          <Equalizer />
        </div>
      )}
    </div>
  );
}
