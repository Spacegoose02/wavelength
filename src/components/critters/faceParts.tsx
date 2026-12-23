import { createContext, useContext, type ReactNode } from 'react';

/**
 * The pieces every critter face is drawn from (shading, head shapes, eyes, lashes, the girl's bow). Faces are in
 * faces*.tsx, listed in faces.tsx.
 */

/** The art frame → the skeleton: centre (`cx`, `cy`) of the drawing goes to 200,178, scaled by `s`. */
export function Placed({ cx, cy, s, children }: { cx: number; cy: number; s: number; children: ReactNode }) {
  return <g transform={`translate(200 178) scale(${s}) translate(${-cx} ${-cy})`}>{children}</g>;
}

/** Shading for a part: lit at the upper left, darker away from it. */
export function Shade({ id, hi, mid, lo }: { id: string; hi: string; mid?: string; lo: string }) {
  return (
    <radialGradient id={id} cx="0.38" cy="0.28" r="0.85">
      <stop offset="0" style={{ stopColor: hi }} />
      {mid && <stop offset="0.6" style={{ stopColor: mid }} />}
      <stop offset="1" style={{ stopColor: lo }} />
    </radialGradient>
  );
}

/**
 * The head's silhouette `d`, drawn filled and outlined, with `inside` clipped to it and a rim of light on its
 * right edge (the shape minus a copy shifted left).
 */
export function HeadShape({ id, d, fill, children }: { id: string; d: string; fill: string; children?: ReactNode }) {
  return (
    <>
      <defs>
        <path id={`head-${id}`} d={d} />
        <clipPath id={`clip-head-${id}`}>
          <use href={`#head-${id}`} />
        </clipPath>
        <mask id={`rim-head-${id}`}>
          <use href={`#head-${id}`} fill="#fff" />
          <use href={`#head-${id}`} fill="#000" transform="translate(-7 3)" />
        </mask>
      </defs>
      <use href={`#head-${id}`} fill={fill} className="ol" />
      <g clipPath={`url(#clip-head-${id})`}>{children}</g>
      <use href={`#head-${id}`} className="rim" mask={`url(#rim-head-${id})`} />
    </>
  );
}

/**
 * A round eye: white, iris, pupil, a big highlight (widens on loud notes, rig) and a small one. `k` narrows the far
 * eye.
 */
export function Eye({ cx, cy, r, iris, k = 1 }: { cx: number; cy: number; r: number; iris: string; k?: number }) {
  const rx = r * k;
  return (
    <>
      <ellipse cx={cx} cy={cy} rx={rx} ry={r} fill="#fff" className="ol-thin" />
      <ellipse cx={cx + 3 * k} cy={cy + 1} rx={rx * 0.74} ry={r * 0.74} fill={iris} />
      <ellipse cx={cx + 3 * k} cy={cy + 1} rx={rx * 0.53} ry={r * 0.53} fill="#0b0b10" />
      <circle data-shine="" cx={cx + 8 * k} cy={cy - 5} r={r * 0.25} fill="#fff" />
      <circle cx={cx - 2 * k} cy={cy + 7} r={r * 0.1} fill="#fff" />
    </>
  );
}

/**
 * Two brows (`brow-l`, `brow-r`). The right one is the left's mirror about `mid`, drawn in a mirrored group so
 * the rig gives both the same rotation and they tilt as a pair (as `Brows` in parts.tsx).
 */
export function Pair({ l, mid, stroke, width = 4 }: { l: string; mid: number; stroke: string; width?: number }) {
  return (
    <g className="brows" fill="none" stroke={stroke} strokeWidth={width} strokeLinecap="round">
      <path data-part="brow-l" d={l} />
      <g transform={`translate(${2 * mid} 0) scale(-1 1)`}>
        <path data-part="brow-r" d={l} />
      </g>
    </g>
  );
}

export const INK = '#24170f';

/** Draw the girl version: lashes on the eyes, and a bow on the head (`Head`). */
export const GirlContext = createContext(false);

/**
 * Three lashes fanning up and out from each eye's outer top corner (`l`, `r`, in the face's art frame), drawn
 * inside the `eyes` group so they blink with the lids.
 */
export function Lashes({ l, r, s = 1 }: { l: [number, number]; r: [number, number]; s?: number }) {
  if (!useContext(GirlContext)) return null;
  const fan = ([x, y]: [number, number], side: number) =>
    [[0, 0, -1, -0.45], [7, -6, -0.75, -1], [15, -9, -0.3, -1.15]]
      .map(([bx, by, dx, dy]) => {
        const x0 = x - side * bx * s;
        const y0 = y + by * s;
        const len = 10 * s;
        return `M${x0.toFixed(1)} ${y0.toFixed(1)} q ${(side * dx * len * 0.4).toFixed(1)} ${(dy * len * 0.7).toFixed(1)} ${(side * dx * len).toFixed(1)} ${(dy * len).toFixed(1)}`;
      })
      .join(' ');
  return <path className="lashes" d={`${fan(l, 1)} ${fan(r, -1)}`} fill="none" strokeWidth={3 * s} strokeLinecap="round" />;
}

/**
 * A bow at `x`,`y` on the head skeleton (species `fit.bow`, drawn by `Head` over any hat), tilted `rot` degrees, in
 * the skin's accent.
 */
export function Bow({ x, y, rot = -20, s = 1, alt }: { x: number; y: number; rot?: number; s?: number; alt?: boolean }) {
  if (!useContext(GirlContext)) return null;
  return (
    <g className={alt ? 'girl-bow bow-alt' : 'girl-bow'} transform={`translate(${x} ${y}) rotate(${rot}) scale(${s})`}>
      <path className="bow ol-thin" d="M0 0 C -10 -16, -32 -18, -32 0 C -32 18, -10 16, 0 0 Z M0 0 C 10 -16, 32 -18, 32 0 C 32 18, 10 16, 0 0 Z" />
      <path d="M0 0 C -10 -16, -32 -18, -32 0 C -32 18, -10 16, 0 0 Z M0 0 C 10 -16, 32 -18, 32 0 C 32 18, 10 16, 0 0 Z" fill="url(#critter-vinyl)" />
      <path d="M-22 -4 Q -14 0 -6 -2 M22 -4 Q 14 0 6 -2" fill="none" stroke="rgb(0 0 0 / 0.25)" strokeWidth="2" strokeLinecap="round" />
      <ellipse className="bow-knot ol-thin" cx="0" cy="0" rx="7" ry="8" />
    </g>
  );
}
