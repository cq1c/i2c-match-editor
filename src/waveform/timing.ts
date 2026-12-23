// SCL / SDA edges of a laid-out pattern, and the SDA rails drawn from them.
import { isCondType } from '../core';
import { CW, FALL, G, RISE, SL, SLC, lowMid, rails, xFor, yS, type Bit, type Level } from './geometry';
import type { LayoutItem } from './layout';

/** SCL edge: [x, level before, level after]. */
export type SclEdge = [number, Level, Level];
/** SDA level change at boundary x C, from p to n; yl is the SCL level row it is timed against (G.cl data, G.ch START/STOP). */
export interface Boundary { C: number; p: Bit; n: Bit; yl: number }
/** One bit cell: k = 0..7 data bits, 8 = ACK; j = byte within the item; C .. C1 is where its SDA level runs (slant centres). */
export interface Cell { X: number; s: Bit; k: number; it: LayoutItem; j: number; C: number; C1: number }
export interface Trace {
  TC: SclEdge[];
  BND: Boundary[];
  /** START / Sr / STOP boundaries (marked with a red dot). */
  CON: Boundary[];
  CELLS: Cell[];
  sd: Bit;
  sc: Level;
}

/** Optional-group brackets take no width and are skipped. */
export function trace(items: LayoutItem[]): Trace {
  const TC: SclEdge[] = [], BND: Boundary[] = [], CON: (Boundary | null)[] = [], CELLS: Cell[] = [];
  let sd: Bit = 1, sc: Level = 1, last: Cell | null = null;
  const setC = (X: number, l: Level) => { if (l !== sc) { TC.push([X, sc, l]); sc = l; } };
  const setS = (C: number, l: Bit, yl: number, force = false): Boundary | null => {
    if (l === sd && !(force && l === 'x')) return null;
    const b: Boundary = { C, p: sd, n: l, yl };
    BND.push(b);
    sd = l;
    return b;
  };
  /** Position of the next SDA data edge; the previous bit's level runs up to it. */
  const edgeAt = (X: number): number => {
    const C = lowMid(X);
    if (last) { last.C1 = C; last = null; }
    return C;
  };
  for (const it of items) {
    const { x, w } = it, t = it.el.t;
    if (t === '(' || t === ')') continue;
    if (isCondType(t)) {
      const e = x + w - (CW - FALL);
      if (t === 'S' && sc === 1 && sd === 1) { CON.push(setS((x + e - SLC) / 2, 0, G.ch)); setC(e, 0); }
      else if (t !== 'P') { setS(edgeAt(x), 1, G.cl); setC(x + RISE, 1); CON.push(setS((x + RISE + e) / 2, 0, G.ch)); setC(e, 0); }
      else { setS(edgeAt(x), 0, G.cl); setC(x + RISE, 1); CON.push(setS((x + RISE + SLC + x + w) / 2, 1, G.ch)); }
      continue;
    }
    it.bytes.forEach((b, j) => {
      const bx = x + j * 9 * CW;
      for (let k = 0; k < 9; k++) {
        const X = bx + k * CW, s = k < 8 ? b.bits[k] : b.ack, C = edgeAt(X);
        setS(C, s, G.cl, true); setC(X + RISE, 1); setC(X + FALL, 0);
        last = { X, s, k, it, j, C, C1: C + CW };
        CELLS.push(last);
      }
    });
  }
  return { TC, BND, CON: CON.filter((b): b is Boundary => !!b), CELLS, sd, sc };
}

/** Line segment [x0, y0, x1, y1]. */
export type Seg = [number, number, number, number];

/**
 * SDA drawn as rails: a known level uses one rail; don't care (x) is 0xAA overlaid on 0x55: both rails at once,
 * flipping at every x->x bit boundary so neighbouring don't-care bits meet in a symmetric X; the eye between is hatched.
 */
export function sdaLines(BND: Boundary[], W: number): Seg[] {
  const L: Seg[] = [], open: Partial<Record<Level, number>> = { 1: 0 };
  for (const b of BND) {
    const P = rails(b.p), N = rails(b.n), both = P.length === 2 && N.length === 2;
    for (const r of [0, 1] as const) {
      const iP = P.includes(r), iN = N.includes(r);
      if (iP && (!iN || both)) { L.push([open[r]!, yS(r), xFor(b.C, r, both ? (1 - r) as Level : N[0], b.yl) - SL, yS(r)]); delete open[r]; }
      if (iN && (!iP || both)) open[r] = xFor(b.C, both ? (1 - r) as Level : P[0], r, b.yl) + SL;
    }
    for (const a of P) for (const c of N) if (a !== c) { const X = xFor(b.C, a, c, b.yl); L.push([X - SL, yS(a), X + SL, yS(c)]); }
  }
  for (const r of [0, 1] as const) if (open[r] !== undefined) L.push([open[r]!, yS(r), W, yS(r)]);
  return L;
}
