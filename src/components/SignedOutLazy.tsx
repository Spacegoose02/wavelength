import { lazy, Suspense, type ComponentProps } from 'react';
import { Spinner } from './common';

/**
 * The Hub sign-in (`SignedOut` in views/HubSettings.tsx), loaded when it's shown. The welcome screen, the kid lock
 * and the browser sign-in use it; importing it directly pulled the whole Hub admin page into startup.
 */
const Inner = lazy(() => import('../views/HubSettings').then((m) => ({ default: m.SignedOut })));

export function SignedOut(props: ComponentProps<typeof Inner>) {
  return (
    <Suspense fallback={<div className="center"><Spinner /></div>}>
      <Inner {...props} />
    </Suspense>
  );
}
