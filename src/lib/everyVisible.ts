/**
 * `setInterval` for screens that only need fresh data while someone can see them (download progress, device lists,
 * party lists, admin status). While the app is hidden (minimized, another app in front, the phone locked) the ticks
 * are skipped, which saves battery and Hub requests; coming back runs `fn` at once if a tick was missed.
 *
 * Not for anything that must keep going in the background: the alarm, the sleep timer, kid time limits, saving the
 * queue for resume, radio titles on the lock screen, or reporting what's playing.
 *
 * Returns a function that stops it.
 */
export function everyVisible(fn: () => void, ms: number): () => void {
  const hidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden';
  let missed = false;
  const tick = () => {
    if (hidden()) missed = true;
    else fn();
  };
  const onShow = () => {
    if (!hidden() && missed) {
      missed = false;
      fn();
    }
  };
  const id = setInterval(tick, ms);
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onShow);
  return () => {
    clearInterval(id);
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onShow);
  };
}
