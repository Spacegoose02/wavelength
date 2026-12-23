import { ask } from '../lib/dialogs';
import { useEffect, useState } from 'react';
import { voiceLabel } from '../lib/djVoiceNames';
import type { HubClient, HubDjAdmin, HubDjPrice, HubDjSettings, HubDjVoiceInfo, HubDjVoiceSettings } from '../sources/hub';
import { hubClient } from '../store/hub';

/**
 * Settings → AI DJ (admins): everything about the DJ is kept on the Hub (hub/src/dj/settings.ts). The API key
 * goes to the Hub once and is never sent back to any device; this page only sees its last four characters.
 * See docs/AI-DJ.md.
 */

const errText = (e: unknown) => String((e as Error)?.message ?? e);
const money = (n: number) => (n > 0 && n < 0.01 ? '<$0.01' : `$${n.toFixed(2)}`);
const EFFORT_HELP: Record<string, string> = {
  low: 'Quickest and cheapest; fine for simple asks.',
  medium: 'A good balance (recommended).',
  high: 'Thinks harder about picks; costs more.',
  xhigh: 'Thinks a lot; slower and costs more.',
  max: 'Most thorough; slowest and most expensive.',
};
const ROLE: Record<string, string> = { admin: 'Admin', member: 'Member', kid: 'Kid' };

/** '' means no limit. */
const limitValue = (v: string): number | null => (v.trim() === '' ? null : Number(v));

export function DjAdminTab() {
  const c = hubClient();
  const [data, setData] = useState<HubDjAdmin | null>(null);
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');
  const [key, setKey] = useState('');
  const [custom, setCustom] = useState(false);

  const load = async () => {
    if (!c) return;
    try {
      const d = await c.djAdmin();
      setData(d);
      setCustom(!d.models.some((m) => m.id === d.settings.model));
      setErr('');
    } catch (e) {
      setErr(errText(e));
    }
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: Runs only when its listed values change, not whenever `load` changes
  useEffect(() => {
    load();
  }, []);

  const save = async (b: Omit<Partial<HubDjSettings>, 'voice'> & { voice?: Partial<HubDjVoiceSettings>; apiKey?: string; openaiKey?: string; ollamaKey?: string }, done = '') => {
    if (!c) return;
    try {
      setData(await c.saveDjAdmin(b));
      setErr('');
      setNote(done);
    } catch (e) {
      setErr(errText(e));
    }
  };
  const access = async (userId: number, b: { enabled?: boolean; monthlyLimit?: number | null }) => {
    if (!c) return;
    try {
      await c.setDjAccess(userId, b);
      await load();
    } catch (e) {
      setErr(errText(e));
    }
  };

  if (!c) return null;
  if (!data) return err ? <div className="errors">{err}</div> : null;
  const s = data.settings;
  const known = data.models.find((m) => m.id === s.model);
  const price: HubDjPrice = s.prices[s.model] ?? known?.price ?? { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  const setPrice = (k: keyof HubDjPrice, v: string) => save({ prices: { ...s.prices, [s.model]: { ...price, [k]: Number(v) || 0 } } });
  const grownUps = data.users.filter((u) => u.role !== 'kid' && !u.disabled && !u.enabled);

  return (
    <>
      <section>
        <h2>AI DJ</h2>
        <p className="muted small">
          A chat in the app that finds music in your library, builds and saves playlists, queues songs, recommends music and
          finds missing albums to request. It runs on the Hub with your AI provider's API key, which never leaves the Hub.
          You pay the provider for what it uses; the Hub keeps count and stops at the limits you set.
        </p>
        {err && <div className="errors">{err}</div>}
        {note && <p className="ok small">{note}</p>}
        <label className="check">
          <span className="switch"><input type="checkbox" checked={s.enabled} onChange={(e) => save({ enabled: e.target.checked })} /><span /></span>
          <span>Turn on the AI DJ for this Hub <small className="muted">(then turn it on for each person below)</small></span>
        </label>
      </section>

      <section>
        <h2>Provider and key</h2>
        <div className="editor">
          <div className="editor-grid">
            <label>Provider
              <select value={s.provider} onChange={(e) => save({ provider: e.target.value })}>
                {data.providers.map((p) => <option key={p} value={p}>{p === 'anthropic' ? 'Anthropic (Claude)' : p === 'ollama' ? 'Ollama (your own server, free)' : p}</option>)}
              </select>
            </label>
            {s.provider !== 'ollama' && <label>API key {data.key.set && <small className="muted">saved{data.key.hint ? ` (${data.key.hint})` : ''}</small>}
              <input type="password" value={key} autoComplete="off" placeholder={data.key.set ? 'Paste a new key to replace it' : 'sk-ant-…'} onChange={(e) => setKey(e.target.value)} />
            </label>}
          </div>
          {s.provider === 'ollama' && <p className="muted small">The DJ runs on your Ollama server, set up below. Nothing to pay; no API key needed.</p>}
          {s.provider !== 'ollama' && data.key.unreadable && <div className="errors">The saved key can't be read (the Hub's secret key changed). Paste it again.</div>}
          {s.provider !== 'ollama' && <div className="row gap">
            <button className="btn" disabled={!key.trim()} onClick={async () => { await save({ apiKey: key.trim() }, 'Key saved on the Hub.'); setKey(''); }}>Save key</button>
            {data.key.set && <button className="btn ghost" onClick={() => void ask('Remove the API key? The DJ stops working until you add one.').then((ok) => { if (ok) void (save({ apiKey: '' }, 'Key removed.')); })}>Remove key</button>}
            {data.key.set && <button className="btn small" onClick={async () => {
              try {
                setNote((await c.testDj()).message);
                setErr('');
              } catch (e) {
                setErr(errText(e));
              }
            }}>Test</button>}
          </div>}
          {s.provider !== 'ollama' && <p className="muted small">Get a key at console.anthropic.com → API keys. Set a spending limit there too, as a backstop to the limits here.</p>}
        </div>
      </section>

      <OllamaSection c={c} data={data} save={save} setErr={setErr} setNote={setNote} />

      {s.provider !== 'ollama' && <section>
        <h2>Model</h2>
        <div className="editor">
          <div className="editor-grid">
            <label>Model
              <select value={custom ? '' : s.model} onChange={(e) => {
                if (!e.target.value) return setCustom(true);
                setCustom(false);
                save({ model: e.target.value });
              }}>
                {data.models.map((m) => <option key={m.id} value={m.id}>{m.label}{m.id === data.defaultModel ? ' (default)' : ''}</option>)}
                <option value="">Other model id…</option>
              </select>
            </label>
            <label>How hard it thinks
              <select value={s.effort} onChange={(e) => save({ effort: e.target.value as HubDjSettings['effort'] })}>
                {data.efforts.map((x) => <option key={x} value={x}>{x}</option>)}
              </select>
            </label>
            {custom && <label className="span2">Model id<input defaultValue={s.model} onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== s.model && save({ model: e.target.value.trim() })} placeholder="claude-…" /></label>}
          </div>
          <p className="muted small">{known?.blurb ?? 'A model this page doesn\'t know: enter its prices below so costs are counted.'} {EFFORT_HELP[s.effort]}</p>
          <h3>Prices for {known?.label ?? s.model} <small className="muted">(US$ per million tokens)</small></h3>
          <div className="editor-grid dj-prices">
            {(['input', 'output', 'cacheRead', 'cacheWrite'] as const).map((k) => (
              <label key={`${s.model}-${k}`}>{{ input: 'Input', output: 'Output', cacheRead: 'Cache read', cacheWrite: 'Cache write' }[k]}
                <input type="number" min={0} step="0.01" defaultValue={price[k]} onBlur={(e) => Number(e.target.value) !== price[k] && setPrice(k, e.target.value)} />
              </label>
            ))}
          </div>
          {s.prices[s.model] && known && <button className="btn small ghost" onClick={() => { const { [s.model]: _drop, ...rest } = s.prices; save({ prices: rest }); }}>Back to list prices</button>}
          <details>
            <summary className="muted small">Advanced</summary>
            <label className="check">
              <span className="switch"><input type="checkbox" checked={s.fallback} onChange={(e) => save({ fallback: e.target.checked })} /><span /></span>
              <span>When the model declines an answer, let Anthropic try another model <small className="muted">(Opus, Sonnet and Fable 5 and later)</small></span>
            </label>
            <div className="editor-grid">
              <label className="span2">API address <small className="muted">(empty = the provider's own; for a gateway or proxy)</small>
                <input defaultValue={s.baseUrl} placeholder="https://api.anthropic.com" onBlur={(e) => e.target.value.trim() !== s.baseUrl && save({ baseUrl: e.target.value.trim() })} />
              </label>
            </div>
          </details>
        </div>
      </section>}

      <section>
        <h2>Web</h2>
        <p className="muted small">
          Let the DJ search the web and read pages: today's top hits and charts, a festival or DJ setlist, a playlist
          page someone pasted. It then plays or saves the songs you have. Searches cost {money((s.webSearchPrice ?? 10) / 1000)} each
          on top of tokens, and count toward everyone's limits.
        </p>
        <p className="muted small">
          Turn it on, for grown-ups and for kids separately, under <b>Settings → Features → AI DJ web search</b>. It's
          off until you do.
        </p>
        {s.provider === 'ollama' && (
          <p className="muted small">
            On Ollama the Hub searches through ollama.com instead, with the key in the Ollama section (free within ollama.com's
            limits), at most three times the number below per message.
          </p>
        )}
        <div className="editor-grid">
          <label>Searches per step, at most
            <select value={s.webMaxSearches ?? 3} onChange={(e) => save({ webMaxSearches: Number(e.target.value) })}>
              {[1, 2, 3, 5, 10].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <label>Price per 1,000 searches (US$)
            <input type="number" min={0} step="1" defaultValue={s.webSearchPrice ?? 10} onBlur={(e) => Number(e.target.value) !== s.webSearchPrice && save({ webSearchPrice: Number(e.target.value) || 0 })} />
          </label>
        </div>
      </section>

      {s.voice && <VoiceSection c={c} data={data} voice={s.voice} save={save} setErr={setErr} setNote={setNote} />}
      {s.voice && <ListenSection data={data} voice={s.voice} save={save} />}

      <section>
        <h2>Spending</h2>
        <p>This month: <b>{money(data.month.spent)}</b>{s.householdLimit !== null && <> of the household's {money(s.householdLimit)}</>} <span className="muted small">· all time {money(data.allTime)}</span></p>
        {data.month.byModel.length > 0 && (
          <p className="muted small">{data.month.byModel.map((m) => `${m.model}: ${money(m.cost)} (${m.calls} calls, ${Math.round(m.inputTokens / 1000)}k in / ${Math.round(m.outputTokens / 1000)}k out)`).join(' · ')}</p>
        )}
        <div className="editor">
          <div className="editor-grid">
            <label>Household limit per month (US$)
              <input type="number" min={0} step="0.5" defaultValue={s.householdLimit ?? ''} placeholder="No limit"
                onBlur={(e) => limitValue(e.target.value) !== s.householdLimit && save({ householdLimit: limitValue(e.target.value) })} />
            </label>
            <label>Limit for each person, when you turn them on (US$)
              <input type="number" min={0} step="0.5" defaultValue={s.defaultUserLimit ?? ''} placeholder="No limit"
                onBlur={(e) => limitValue(e.target.value) !== s.defaultUserLimit && save({ defaultUserLimit: limitValue(e.target.value) })} />
            </label>
          </div>
          <p className="muted small">Costs are estimates from the prices above. Limits reset on the 1st of each month.</p>
        </div>
      </section>

      <section>
        <h2>Who can use it</h2>
        <p className="muted small">Off for everyone until you turn it on. Kids stay off unless you turn them on; for them the DJ sticks to family-friendly music, and their download requests go to a parent.</p>
        {grownUps.length > 0 && <button className="btn small" onClick={async () => { for (const u of grownUps) await access(u.id, { enabled: true }); }}>Turn on for all grown-ups</button>}
        {data.users.map((u) => (
          <div key={u.id} className={`source-row ${u.disabled ? 'off' : ''}`}>
            <div className="hub-avatar">{u.displayName.slice(0, 1).toUpperCase()}</div>
            <div className="track-main">
              <div className="track-title">{u.displayName} <span className="muted small">· {ROLE[u.role]}</span></div>
              <div className="track-sub">This month {money(u.spent)}{u.monthlyLimit !== null ? ` of ${money(u.monthlyLimit)}` : ''} · {u.calls} call{u.calls === 1 ? '' : 's'}</div>
            </div>
            <label className="dj-limit" title="Monthly limit in US$ (empty = no limit)">
              <small className="muted">Limit $</small>
              <input type="number" min={0} step="0.5" defaultValue={u.monthlyLimit ?? ''} placeholder="none"
                onBlur={(e) => limitValue(e.target.value) !== u.monthlyLimit && access(u.id, { monthlyLimit: limitValue(e.target.value) })} />
            </label>
            <label className="check">
              <span className="switch"><input type="checkbox" checked={u.enabled} onChange={(e) => access(u.id, { enabled: e.target.checked })} /><span /></span>
              <small>{u.enabled ? 'On' : 'Off'}</small>
            </label>
          </div>
        ))}
      </section>
    </>
  );
}

/** Who reads the talking DJ's lines (hub/src/dj/voice.ts): each device, Kokoro next to the Hub, or OpenAI. */
function VoiceSection({ c, data, voice: v, save, setErr, setNote }: {
  c: HubClient;
  data: HubDjAdmin;
  voice: HubDjVoiceSettings;
  save: (b: { voice?: Partial<HubDjVoiceSettings>; openaiKey?: string }, done?: string) => Promise<void>;
  setErr: (s: string) => void;
  setNote: (s: string) => void;
}) {
  const [info, setInfo] = useState<HubDjVoiceInfo | null>(null);
  const [key, setKey] = useState('');
  const [playing, setPlaying] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: Runs only when its listed values change, not whenever `c.djAdminVoice` changes; `v.kokoroUrl`, `v.openaiModel` listed so it runs again when they change
  useEffect(() => {
    setInfo(null);
    if (v.engine !== 'device') void c.djAdminVoice().then(setInfo, (e) => setInfo({ engine: v.engine, voices: [], default: '', error: errText(e) }));
  }, [v.engine, v.kokoroUrl, v.openaiModel]);
  const ok = data.openaiKey?.set;
  const current = v.engine === 'kokoro' ? v.kokoroVoice : v.openaiVoice;
  const list = info?.voices.length ? (info.voices.includes(current) ? info.voices : [current, ...info.voices]) : [current];

  const hear = async () => {
    setPlaying(true);
    try {
      const blob = await c.testDjVoice({});
      const url = URL.createObjectURL(blob);
      const a = new Audio(url);
      a.onended = () => URL.revokeObjectURL(url);
      await a.play();
      setErr('');
    } catch (e) {
      setErr(errText(e));
    } finally {
      setPlaying(false);
    }
  };

  return (
    <section>
      <h2>Talking DJ voice</h2>
      <p className="muted small">
        Who reads the talking DJ's lines between songs (turn the talking DJ on in Settings → Features). Each person can pick
        another of these voices in Settings → Playback, or keep their device's own.
      </p>
      <div className="editor">
        <div className="editor-grid">
          <label>Voice
            <select value={v.engine} onChange={(e) => save({ voice: { engine: e.target.value as HubDjVoiceSettings['engine'] } })}>
              <option value="device">Each device's own voice (free)</option>
              <option value="kokoro">Kokoro on your Hub (free, natural)</option>
              <option value="openai">OpenAI (paid, most expressive)</option>
            </select>
          </label>
          {v.engine === 'kokoro' && (
            <label>Kokoro's address
              <input defaultValue={v.kokoroUrl} placeholder="http://kokoro:8880" onBlur={(e) => e.target.value.trim() !== v.kokoroUrl && save({ voice: { kokoroUrl: e.target.value.trim() } })} />
            </label>
          )}
          {v.engine === 'openai' && (
            <label>OpenAI API key {ok && <small className="muted">saved{data.openaiKey?.hint ? ` (${data.openaiKey.hint})` : ''}</small>}
              <input type="password" value={key} autoComplete="off" placeholder={ok ? 'Paste a new key to replace it' : 'sk-…'} onChange={(e) => setKey(e.target.value)} />
            </label>
          )}
          {v.engine === 'openai' && (
            <label>Model
              <select value={v.openaiModel} onChange={(e) => save({ voice: { openaiModel: e.target.value } })}>
                {(data.openaiVoiceModels ?? [v.openaiModel]).map((m) => <option key={m} value={m}>{m === 'gpt-4o-mini-tts' ? 'gpt-4o-mini-tts (acts out the DJ style)' : m}</option>)}
              </select>
            </label>
          )}
          {v.engine !== 'device' && (
            <label>Default voice
              <select value={current} onChange={(e) => save({ voice: v.engine === 'kokoro' ? { kokoroVoice: e.target.value } : { openaiVoice: e.target.value } })}>
                {list.map((x) => <option key={x} value={x}>{voiceLabel(x, v.engine)}</option>)}
              </select>
            </label>
          )}
          {v.engine === 'kokoro' && (
            <label>Or blend voices
              <input
                key={v.kokoroVoice}
                defaultValue={v.kokoroVoice.includes('+') ? v.kokoroVoice : ''}
                placeholder="af_bella(2)+af_sky(1)"
                maxLength={80}
                onBlur={(e) => {
                  const mix = e.target.value.replace(/\s+/g, '');
                  if (mix && mix !== v.kokoroVoice) void save({ voice: { kokoroVoice: mix } }, 'Blend saved. Press Hear it.');
                }}
              />
            </label>
          )}
          {v.engine === 'openai' && (
            <label>Price per million characters (US$)
              <input type="number" min={0} step="1" defaultValue={v.openaiPrice} onBlur={(e) => Number(e.target.value) !== v.openaiPrice && save({ voice: { openaiPrice: Number(e.target.value) || 0 } })} />
            </label>
          )}
        </div>
        {data.openaiKey?.unreadable && v.engine === 'openai' && <div className="errors">The saved OpenAI key can't be read (the Hub's secret key changed). Paste it again.</div>}
        {info?.error && <div className="errors">{info.error}</div>}
        <div className="row gap">
          {v.engine === 'openai' && <button className="btn" disabled={!key.trim()} onClick={async () => { await save({ openaiKey: key.trim() }, 'OpenAI key saved on the Hub.'); setKey(''); }}>Save key</button>}
          {v.engine === 'openai' && ok && <button className="btn ghost" onClick={() => void ask('Remove the OpenAI key?').then((ok) => { if (ok) void (save({ openaiKey: '' }, 'OpenAI key removed.')); })}>Remove key</button>}
          {v.engine !== 'device' && <button className="btn small" disabled={playing} onClick={() => { setNote(''); void hear(); }}>{playing ? 'Getting it…' : 'Hear it'}</button>}
        </div>
        {v.engine === 'kokoro' && (
          <p className="muted small">
            Kokoro runs in its own container next to the Hub (ghcr.io/remsky/kokoro-fastapi-cpu, port 8880); nothing leaves your
            server. Blend voices with + (af_bella+af_sky), weighted with numbers in brackets (af_bella(2)+af_sky(1)); a
            blend you save here is offered to everyone too. See docs/AI-DJ.md → Voices for the Docker and Unraid setup.
          </p>
        )}
        {v.engine === 'openai' && (
          <p className="muted small">
            Get a key at platform.openai.com → API keys. A line is about 150 characters, so each one costs about
            {' '}{money((150 * v.openaiPrice) / 1e6)}; it counts toward the AI DJ limits above. The key never leaves the Hub.
          </p>
        )}
      </div>
    </section>
  );
}

/** Who understands spoken requests to the DJ (hub/src/dj/voice.ts transcribe, src/lib/voiceInput.ts). */
function ListenSection({ data, voice: v, save }: {
  data: HubDjAdmin;
  voice: HubDjVoiceSettings;
  save: (b: { voice?: Partial<HubDjVoiceSettings> }, done?: string) => Promise<void>;
}) {
  const engine = v.listen ?? 'device';
  return (
    <section id="voice-requests">
      <h2>Voice requests</h2>
      <p className="muted small">
        A microphone in the DJ chat and DJ mode lets people ask out loud. Some devices understand speech by themselves (Chrome,
        Edge and Safari, but not the Android app); Whisper or OpenAI on the Hub works on every device.
      </p>
      <div className="editor">
        <div className="editor-grid">
          <label>Understood by
            <select value={engine} onChange={(e) => save({ voice: { listen: e.target.value as HubDjVoiceSettings['listen'] } })}>
              <option value="device">Each device's own speech recognition (free, where there is one)</option>
              <option value="whisper">Whisper on your Hub (free, private)</option>
              <option value="openai">OpenAI (paid, about $0.003 a minute)</option>
            </select>
          </label>
          {engine === 'whisper' && (
            <>
              <label>Whisper's address
                <input defaultValue={v.whisperUrl} placeholder="http://whisper:8000" onBlur={(e) => e.target.value.trim() !== v.whisperUrl && save({ voice: { whisperUrl: e.target.value.trim() } })} />
              </label>
              <label>Model
                <input defaultValue={v.whisperModel} placeholder="Systran/faster-whisper-small" onBlur={(e) => e.target.value.trim() !== v.whisperModel && save({ voice: { whisperModel: e.target.value.trim() } })} />
              </label>
            </>
          )}
        </div>
        {engine === 'whisper' && (
          <p className="muted small">
            Whisper runs in its own container next to the Hub (speaches: ghcr.io/speaches-ai/speaches, port 8000), so nothing
            leaves your server. A request takes a second or two on a normal CPU. See docs/AI-DJ.md → Ask out loud.
          </p>
        )}
        {engine === 'openai' && (
          <p className="muted small">
            Uses the OpenAI key from the voice settings above{data.openaiKey?.set ? '' : ' (none saved yet: pick OpenAI as the voice for a moment to paste one)'}.
            A 5-second request costs a fraction of a cent and counts toward the AI DJ limits.
          </p>
        )}
      </div>
    </section>
  );
}

/**
 * Ollama on your own server (hub/src/dj/ollama.ts): the whole DJ, or only the short lines (the talking DJ and
 * DJ mode's intros) while the chat stays on Claude. Free; ollama.com's web search needs its own key.
 */
function OllamaSection({ c, data, save, setErr, setNote }: {
  c: HubClient;
  data: HubDjAdmin;
  save: (b: Omit<Partial<HubDjSettings>, 'voice'> & { ollamaKey?: string }, done?: string) => Promise<void>;
  setErr: (s: string) => void;
  setNote: (s: string) => void;
}) {
  const s = data.settings;
  const [models, setModels] = useState<{ name: string; tools: boolean; size: number }[] | null>(null);
  const [problem, setProblem] = useState('');
  const [key, setKey] = useState('');
  const [open, setOpen] = useState(s.provider === 'ollama' || s.quickProvider === 'ollama' || !!s.ollamaUrl);
  // biome-ignore lint/correctness/useExhaustiveDependencies: Runs only when its listed values change, not whenever `c.djOllamaModels` changes
  useEffect(() => {
    setModels(null);
    setProblem('');
    if (s.ollamaUrl) void c.djOllamaModels().then((r) => { setModels(r.models); setProblem(r.error ?? ''); }, (e) => setProblem(errText(e)));
  }, [s.ollamaUrl]);
  const on = s.provider === 'ollama';
  const model = s.ollamaModel ?? 'qwen3.5:9b';
  const list = models?.length ? (models.some((m) => m.name === model) ? models : [{ name: model, tools: true, size: 0 }, ...models]) : [{ name: model, tools: true, size: 0 }];
  const picked = models?.find((m) => m.name === model);
  const gb = (n: number) => (n ? ` · ${(n / 1e9).toFixed(1)} GB` : '');
  const test = async (which: 'chat' | 'quick') => {
    try {
      setNote((await c.testDj(which)).message);
      setErr('');
    } catch (e) {
      setErr(errText(e));
    }
  };

  if (!open) {
    return (
      <section>
        <h2>Ollama</h2>
        <p className="muted small">Have your own Ollama server? The DJ can run on it for free, or use it just for the talking DJ and DJ mode.</p>
        <button className="btn small" onClick={() => setOpen(true)}>Set up Ollama</button>
      </section>
    );
  }
  return (
    <section>
      <h2>Ollama</h2>
      <p className="muted small">
        A model on your own server: free, and nothing leaves your house except web searches. A GPU with 8 GB or more runs a
        9B model like qwen3.5:9b in a second or two. Smaller models are fine for the talking DJ and DJ mode, but pick songs and
        follow the chat less well than Claude.
      </p>
      <div className="editor">
        <div className="editor-grid">
          <label>Ollama's address
            <input defaultValue={s.ollamaUrl ?? ''} placeholder="http://192.168.1.20:11434" onBlur={(e) => e.target.value.trim() !== (s.ollamaUrl ?? '') && save({ ollamaUrl: e.target.value.trim() })} />
          </label>
          <label>Model
            <select value={model} onChange={(e) => save({ ollamaModel: e.target.value })}>
              {list.map((m) => <option key={m.name} value={m.name}>{m.name}{gb(m.size)}{m.tools ? '' : ' (no tools: short lines only)'}</option>)}
            </select>
          </label>
          <label>Context <small className="muted">(how much of a chat it reads)</small>
            <select value={s.ollamaContext ?? 16384} onChange={(e) => save({ ollamaContext: Number(e.target.value) })}>
              {[8192, 16384, 32768, 65536].map((n) => <option key={n} value={n}>{n.toLocaleString()} tokens{n === 16384 ? ' (default)' : ''}</option>)}
            </select>
          </label>
        </div>
        {problem && <div className="errors">{problem}. Is Ollama running, and listening on the network (OLLAMA_HOST=0.0.0.0)?</div>}
        {picked && !picked.tools && on && <div className="errors">{model} can't use tools, so the chat can't search or play. Pick a model with tools, or use Ollama only for the short lines.</div>}
        <label className="check">
          <span className="switch"><input type="checkbox" checked={on} disabled={!s.ollamaUrl} onChange={(e) => save({ provider: e.target.checked ? 'ollama' : 'anthropic' })} /><span /></span>
          <span>Run the whole DJ on Ollama <small className="muted">(the chat too)</small></span>
        </label>
        {!on && (
          <label className="check">
            <span className="switch"><input type="checkbox" checked={s.quickProvider === 'ollama'} disabled={!s.ollamaUrl} onChange={(e) => save({ quickProvider: e.target.checked ? 'ollama' : 'same' })} /><span /></span>
            <span>Use Ollama for the talking DJ and DJ mode <small className="muted">(free; the chat stays on Claude)</small></span>
          </label>
        )}
        <div className="row gap">
          {s.ollamaUrl && <button className="btn small" onClick={() => void test(on ? 'chat' : 'quick')}>Test</button>}
        </div>
        <>
            <h3>Web search key <small className="muted">(optional)</small></h3>
            <p className="muted small">
              Ollama can't search the web by itself. With a key from a free ollama.com account (ollama.com/settings/keys), the
              Hub searches for it, so the DJ can look up top hits and read setlists. Then turn on AI DJ web search in Settings →
              Features. The key never leaves the Hub.
              {!on && ' It\'s used when the whole DJ runs on Ollama; while the chat is on Claude, Claude searches for itself.'}
            </p>
            <div className="editor-grid">
              <label>Ollama API key {data.ollamaKey?.set && <small className="muted">saved{data.ollamaKey.hint ? ` (${data.ollamaKey.hint})` : ''}</small>}
                <input type="password" value={key} autoComplete="off" placeholder={data.ollamaKey?.set ? 'Paste a new key to replace it' : 'From ollama.com/settings/keys'} onChange={(e) => setKey(e.target.value)} />
              </label>
            </div>
            <div className="row gap">
              <button className="btn" disabled={!key.trim()} onClick={async () => { await save({ ollamaKey: key.trim() }, 'Ollama key saved on the Hub.'); setKey(''); }}>Save key</button>
              {data.ollamaKey?.set && <button className="btn ghost" onClick={() => void ask('Remove the Ollama web search key?').then((ok) => { if (ok) void (save({ ollamaKey: '' }, 'Ollama key removed.')); })}>Remove key</button>}
            </div>
        </>
      </div>
    </section>
  );
}
