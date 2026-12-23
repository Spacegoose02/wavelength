import { createContext, useContext, type ReactNode } from 'react';
import type { SpeciesInfo } from './species';

/**
 * What a critter body is (Figure, LegsStyle), and the pieces bodies are drawn from: shaded tubes, pivots and feet.
 * Bodies are in bodies*.tsx; FIGURES in bodies.tsx lists them.
 */

/**
 * The four body types from the signed-off body sheet (docs/critters/body-sheet.html, CRITTERS-ROADMAP.md
 * phase 3), in the same "vinyl toy" style as the faces: a dark outline (`.ol`), soft shading from the upper
 * left (`#critter-vinyl` over the flat colour) and no rim light (on bodies it read as a red outline).
 *
 * Each species has a `Figure`: where its (smaller) head sits, its top's silhouette, its shoulders and how
 * thick its arms are, and what is drawn behind the top (legs, feet, neck, tail). Acts draw the clothes'
 * prints, the instrument and the arms; `Body`, `Legs`, `Head` and `Arm` (parts.tsx) fit them to the figure.
 *
 * The rig and the acts still turn the arms about the old shoulders (138,268 and 262,268), the tail about
 * 268,292 and the country boot about 236,362: each of those parts is drawn inside an offset (`Pivot`) so the
 * old pivot lands on this figure's shoulder, tail root or foot.
 */
export interface Figure {
  /** head centre y and scale against the old skeleton (head 160 wide on 200,178) */
  head: [y: number, s: number];
  /** the top's silhouette: the act colours it (`.top`) and its prints are clipped to it */
  torso: string;
  /** left and right shoulder, where the arms join */
  shoulders: [[number, number], [number, number]];
  /** sleeve width at the shoulder and hand (paw) radius */
  arm: number;
  paw: number;
  /** how far a hand reaches from the shoulder; the acts' hands are brought in to it */
  reach: number;
  /** forearm width, below the elbow, when it's thinner than the upper arm (the T. rex's little arms) */
  fore?: number;
  /** what the hand is: a plain paw (default), a paw with two little claws, a wing's feathered tip (`Arm`,
   *  parts.tsx), or a penguin's flipper: no hand at all, the arm runs on into a long flat paddle */
  hand?: 'claws' | 'wing' | 'flipper';
  /** where a girl's skirt hangs from: waist y, half-width there, and the skirt's length */
  waist: [y: number, w: number, len: number];
  /** the shadow the head casts on the top, just under the chin */
  chin: [cy: number, rx: number];
  /** drawn behind the top: legs and feet (`legs` and `shoe` are the act's classes), neck, tail */
  Under: (p: LegsStyle) => ReactNode;
  /** drawn on the top before the act's prints (the shark's belly and vest) */
  Skin?: () => ReactNode;
  /** the top itself; default: the silhouette in the act's `.top` */
  Top?: () => ReactNode;
  /** how the rig moves this species differently (rig.ts): `late`, everything half a beat behind (the sloth);
   *  `hop`, a little hop on every beat (the frog) */
  move?: 'late' | 'hop';
}

export interface LegsStyle {
  /** trousers class (`legs`, or `bare` for fur) */
  legs: string;
  /** shoe class (`sneaker`, `boot`, …), or none for bare feet */
  shoe?: string;
}

/** The species being drawn, for parts that need its figure (arms, which the acts draw without it). */
export const SpeciesContext = createContext<SpeciesInfo | null>(null);

export const useSpecies = () => useContext(SpeciesContext)!;

/**
 * Shift a group so that the old pivot `from` lands on `to`; draw the contents as if at `from`. The inner group is
 * the moving `part`, or with `follow` a copy that the rig keeps moving with that part (`ArmHand`).
 */
export function Pivot({ from, to, part, follow, children }: { from: [number, number]; to: [number, number]; part?: string; follow?: string; children: ReactNode }) {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  return (
    <g transform={dx || dy ? `translate(${dx} ${dy})` : undefined}>
      <g data-part={part} data-follow={follow}>
        <g transform={dx || dy ? `translate(${-dx} ${-dy})` : undefined}>{children}</g>
      </g>
    </g>
  );
}

export type P = [number, number];

/**
 * A tapered limb along a quadratic curve p0 → (p1) → p2, `w0` wide at the root and `w1` at the end, as a filled
 * outline.
 */
export function tube(p0: P, p1: P, p2: P, w0: number, w1: number, n = 16) {
  const l: string[] = [];
  const r: string[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = (1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * p1[0] + t * t * p2[0];
    const y = (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * p1[1] + t * t * p2[1];
    const dx = 2 * (1 - t) * (p1[0] - p0[0]) + 2 * t * (p2[0] - p1[0]);
    const dy = 2 * (1 - t) * (p1[1] - p0[1]) + 2 * t * (p2[1] - p1[1]);
    const len = Math.hypot(dx, dy) || 1;
    const w = (w0 + (w1 - w0) * t) / 2;
    l.push(`${(x - (dy / len) * w).toFixed(1)} ${(y + (dx / len) * w).toFixed(1)}`);
    r.unshift(`${(x + (dy / len) * w).toFixed(1)} ${(y - (dx / len) * w).toFixed(1)}`);
  }
  const end = (w1 / 2).toFixed(1);
  const start = (w0 / 2).toFixed(1);
  return `M${l[0]} L${l.join(' L')} A${end} ${end} 0 0 0 ${r[0]} L${r.join(' L')} A${start} ${start} 0 0 0 ${l[0]} Z`;
}

/** Flat colour (`className`) with the vinyl shading over it, outlined. */
export function Shaded({ d, className, outline = 'ol', part }: { d: string; className: string; outline?: string; part?: string }) {
  return (
    <g data-part={part}>
      <path d={d} className={`${className} ${outline}`} />
      <path d={d} fill="url(#critter-vinyl)" />
    </g>
  );
}

/**
 * A foot: the act's shoe, or a bare foot in the species' dark skin. The right one is `boot`, which the country act
 * taps.
 */
export function Foot({ at, rx, ry, shoe, right, tilt = 0 }: { at: P; rx: number; ry: number; shoe?: string; right?: boolean; tilt?: number }) {
  const foot = (
    <g transform={tilt ? `rotate(${tilt} ${at[0]} ${at[1]})` : undefined}>
      <ellipse cx={at[0]} cy={at[1]} rx={rx} ry={ry} className={`${shoe ?? 'foot'} ol-thin`} />
      <path d={`M${at[0] - rx * 0.8} ${at[1] + ry * 0.45} H${at[0] + rx * 0.8}`} stroke="rgb(0 0 0 / 0.25)" strokeWidth="3" />
    </g>
  );
  return right ? <Pivot from={[236, 362]} to={at} part="boot">{foot}</Pivot> : foot;
}
