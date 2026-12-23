import { useEffect, useRef, useState } from 'react';
import { useIsPhone } from '../lib/platform';
import { cancelLabel, type DialogRequest, isDanger, okLabel, useDialogs } from '../lib/dialogs';

/**
 * Draws the question boxes and toasts from lib/dialogs.ts. One box at a time; others wait their turn. Esc (or the
 * remote's Back) is Cancel, Enter in a text box is OK. The remote's arrows stay inside the box (lib/tvNav.ts goes by
 * aria-modal).
 */
export function DialogHost() {
  const current = useDialogs((s) => s.queue[0]);
  const toasts = useDialogs((s) => s.toasts);
  const phone = useIsPhone();
  return (
    <>
      {current && <Dialog key={current.id} req={current} />}
      {toasts.length > 0 && (
        <div className={`toasts ${phone ? 'phone' : ''}`} role="status" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className="toast">
              <span>{t.message}</span>
              {t.undo && (
                <button className="btn small ghost" onClick={() => {
                  t.undo!();
                  useDialogs.setState((s) => ({ toasts: s.toasts.filter((x) => x.id !== t.id) }));
                }}>Undo</button>
              )}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

function Dialog({ req }: { req: DialogRequest }) {
  const [text, setText] = useState(req.kind === 'text' ? req.opts.initial ?? '' : '');
  const danger = req.kind === 'ask' && isDanger(req.message, req.opts);
  const okRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const before = useRef<Element | null>(null);

  const ok = () => {
    if (req.kind === 'ask') req.resolve(true);
    else if (req.kind === 'text') req.resolve(text);
    else req.resolve();
  };
  const cancel = () => {
    if (req.kind === 'ask') req.resolve(false);
    else if (req.kind === 'text') req.resolve(null);
    else req.resolve();
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: Runs only when its listed values change, not whenever `cancel`, `danger`, `req.kind` change
  useEffect(() => {
    before.current = document.activeElement;
    // a risky question starts on Cancel, so a stray Enter or OK press on the remote doesn't do it
    if (req.kind === 'text') {
      inputRef.current?.focus();
      inputRef.current?.select();
    } else (danger ? cancelRef : okRef).current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'GoBack' || e.key === 'BrowserBack') {
        e.preventDefault();
        e.stopImmediatePropagation();
        cancel();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      (before.current as HTMLElement | null)?.focus?.();
    };
  }, []);

  const label = req.kind === 'tell' ? 'Message' : req.message.split('\n')[0].slice(0, 80);
  return (
    <div className="pin-backdrop dialog-backdrop" onMouseDown={() => req.kind !== 'text' && cancel()}>
      <form className="pin-dialog app-dialog" role={req.kind === 'ask' ? 'alertdialog' : 'dialog'} aria-modal="true" aria-label={label}
        onMouseDown={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          ok();
        }}>
        <p className="app-dialog-text">{req.message}</p>
        {req.kind === 'text' && (req.opts.multiline
          ? <textarea ref={inputRef} rows={4} value={text} placeholder={req.opts.placeholder} onChange={(e) => setText(e.target.value)} aria-label={label} />
          : <input ref={inputRef} type={req.opts.password ? 'password' : 'text'} value={text} placeholder={req.opts.placeholder}
            autoComplete={req.opts.password ? 'new-password' : 'off'} onChange={(e) => setText(e.target.value)} aria-label={label} />)}
        <div className="app-dialog-buttons">
          {req.kind !== 'tell' && <button type="button" ref={cancelRef} className="btn ghost" onClick={cancel}>{cancelLabel(req.message, req.opts)}</button>}
          <button type="submit" ref={okRef} className={`btn ${danger ? 'danger-fill' : 'primary'}`}>{req.kind === 'tell' ? 'OK' : req.kind === 'text' ? req.opts.ok ?? 'OK' : okLabel(req.message, req.opts)}</button>
        </div>
      </form>
    </div>
  );
}
