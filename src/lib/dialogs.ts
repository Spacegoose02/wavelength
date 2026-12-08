import { create } from 'zustand';

/**
 * The app's own question boxes and toasts, in place of the browser's `confirm`, `prompt` and `alert`. Those show a
 * plain box titled with the WebView's address on Windows, are awkward with a TV remote, and show a password as it's
 * typed. These are drawn by components/Dialogs.tsx in the theme's colours, keep the remote's focus inside, and close
 * with Esc or Back.
 *
 * - `ask("Delete X?")` → true or false. The OK button is named from the question's first word ("Delete").
 * - `askText("Family name:", { initial })` → the text, or null when cancelled (like `prompt`).
 * - `tell("Done")` → resolves when closed.
 * - `toast("Added to queue", { undo })` → a short note at the bottom, with Undo when given.
 */

export interface AskOptions {
  /** the OK button; worked out from the question when left out */
  ok?: string;
  cancel?: string;
  /** red OK button and Cancel focused first; worked out from the question when left out */
  danger?: boolean;
}

export interface AskTextOptions extends AskOptions {
  initial?: string;
  placeholder?: string;
  /** dots instead of the letters */
  password?: boolean;
  /** a box for longer text */
  multiline?: boolean;
}

export type DialogRequest =
  | { id: number; kind: 'ask'; message: string; opts: AskOptions; resolve: (ok: boolean) => void }
  | { id: number; kind: 'text'; message: string; opts: AskTextOptions; resolve: (text: string | null) => void }
  | { id: number; kind: 'tell'; message: string; opts: AskOptions; resolve: () => void };

export interface Toast {
  id: number;
  message: string;
  undo?: () => void;
  /** how long it stays, in ms */
  ms: number;
}

interface DialogState {
  /** waiting their turn: the first one shows */
  queue: DialogRequest[];
  toasts: Toast[];
}

export const useDialogs = create<DialogState>(() => ({ queue: [], toasts: [] }));

let nextId = 1;

function open<R>(make: (id: number, resolve: (r: R) => void) => DialogRequest): Promise<R> {
  return new Promise<R>((resolve) => {
    const id = nextId++;
    const done = (r: R) => {
      useDialogs.setState((s) => ({ queue: s.queue.filter((d) => d.id !== id) }));
      resolve(r);
    };
    useDialogs.setState((s) => ({ queue: [...s.queue, make(id, done)] }));
  });
}

export const ask = (message: string, opts: AskOptions = {}) =>
  open<boolean>((id, resolve) => ({ id, kind: 'ask', message, opts, resolve }));

export const askText = (message: string, opts: AskTextOptions = {}) =>
  open<string | null>((id, resolve) => ({ id, kind: 'text', message, opts, resolve }));

export const tell = (message: string, opts: AskOptions = {}) =>
  open<void>((id, resolve) => ({ id, kind: 'tell', message, opts, resolve: () => resolve() }));

/** Show a short note at the bottom of the screen. Returns a function that takes it away early. */
export function toast(message: string, opts: { undo?: () => void; ms?: number } = {}): () => void {
  const id = nextId++;
  const ms = opts.ms ?? (opts.undo ? 6000 : 3000);
  const gone = () => useDialogs.setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
  // newest at the bottom, at most three at once
  useDialogs.setState((s) => ({ toasts: [...s.toasts.slice(-2), { id, message, undo: opts.undo, ms }] }));
  setTimeout(gone, ms);
  return gone;
}

/** Verbs a question can start with, which name its OK button ("Delete X?" → Delete). */
const VERBS = /^(Sign out|Turn \S+ off|Turn off|Turn on|Go back|Put .{1,60}? on air|Delete|Remove|Merge|Restore|Restart|Stop|Unlink|Replace|Put|Clear|Forget|Hide|End|Move|Mark|Send|Request|Get|Change|Set|Take|Cancel|Leave|Reset|Apply|Save|Rename)\b/;
const DANGER = /\b(delete|remove|can't be undone|for good|for everyone|replace|unlink|turn [\w ]*off|sign [\w ]*out|restore|stop|restart|forget|clear|end the)\b/i;

/** The OK button's words for a question. */
export function okLabel(message: string, opts: AskOptions = {}): string {
  if (opts.ok) return opts.ok;
  const m = VERBS.exec(message.trim());
  if (!m) return 'OK';
  // "Put Station on air?" → "Put on air", "Turn Navidrome off?" → "Turn off"
  return m[1].replace(/^Put .+ on air$/, 'Put on air').replace(/^Turn \S+ off$/, 'Turn off');
}

export function cancelLabel(message: string, opts: AskOptions = {}): string {
  if (opts.cancel) return opts.cancel;
  return okLabel(message, opts) === 'Cancel' ? "Don't cancel" : 'Cancel';
}

export const isDanger = (message: string, opts: AskOptions = {}) => opts.danger ?? DANGER.test(message);

/** Copy to the clipboard and say so; with no clipboard (an old WebView), show the text to copy by hand. */
export async function copyText(text: string, done = 'Copied'): Promise<void> {
  try {
    if (!navigator.clipboard) throw new Error('no clipboard');
    await navigator.clipboard.writeText(text);
    toast(done);
  } catch {
    await askText('Copy this:', { initial: text, ok: 'Done', cancel: 'Close', multiline: text.includes('\n') });
  }
}
