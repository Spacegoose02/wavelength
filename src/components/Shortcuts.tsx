import { useEffect, useRef } from 'react';
import { SHORTCUTS } from '../lib/shortcuts';

/** The "?" list of keyboard shortcuts (lib/shortcuts.ts). Esc, "?" or a click outside closes it. */
export function ShortcutsSheet({ onClose }: { onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    close.current?.focus();
  }, []);
  return (
    <div className="pin-backdrop dialog-backdrop" onMouseDown={onClose}>
      <div className="pin-dialog app-dialog shortcuts-sheet" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts" onMouseDown={(e) => e.stopPropagation()}>
        <h3>Keyboard shortcuts</h3>
        <dl>
          {SHORTCUTS.map((s) => (
            <div key={s.keys}>
              <dt>{s.keys.split(' ').map((k) => <kbd key={k}>{k}</kbd>)}</dt>
              <dd>{s.what}</dd>
            </div>
          ))}
        </dl>
        <p className="muted small">Media keys on your keyboard and headphones work too.</p>
        <div className="app-dialog-buttons"><button ref={close} className="btn primary" onClick={onClose}>Close</button></div>
      </div>
    </div>
  );
}
