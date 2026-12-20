// Horizontal layout of a pattern and hit testing on it.
import { isCond, orLen, type Pattern, type PatEl } from '../core';
import { CW, G, PAD, SW, ackS, type Bit } from './geometry';

export interface LayoutByte { ack: Bit; bits: Bit[] }
export interface LayoutItem {
  /** Index in the pattern. */
  i: number;
  el: PatEl;
  x: number;
  w: number;
  /** Drawn bytes; empty for START / Sr / STOP. */
  bytes: LayoutByte[];
  /** First byte after a START: drawn and decoded as an address. */
  addr: boolean;
  /** any ×n with n ≠ 1: drawn as one compressed block with a gap. */
  gap: boolean;
}
export interface Layout { items: LayoutItem[]; W: number }

export function layout(pat: Pattern): Layout {
  const items: LayoutItem[] = [];
  let x = PAD;
  pat.forEach((el, i) => {
    if (isCond(el)) { items.push({ i, el, x, w: SW, bytes: [], addr: false, gap: false }); x += SW; return; }
    const prev = pat[i - 1];
    const addr = el.t === 'B' && !!prev && (prev.t === 'S' || prev.t === 'Sr'), gap = el.t === 'any' && el.n !== 1;
    const L = el.t === 'cmp' ? el.len : el.t === 'or' ? orLen(el) : 1, bytes: LayoutByte[] = [];
    for (let j = 0; j < L; j++) {
      bytes.push({
        ack: ackS(el.ack),
        bits: el.t === 'B'
          ? Array.from({ length: 8 }, (_, k): Bit => ((el.m >> (7 - k)) & 1 ? (((el.v >> (7 - k)) & 1) as Bit) : 'x'))
          : Array<Bit>(8).fill('x'),
      });
    }
    const w = L * 9 * CW;
    items.push({ i, el, x, w, bytes, addr, gap });
    x += w;
  });
  return { items, W: x + PAD };
}

/** Item under canvas point (X, Y); ack is true when the point is on that item's ACK cell. */
export function hitAt(items: LayoutItem[], X: number, Y: number): { it: LayoutItem; ack: boolean } | null {
  const it = items.find(t => X >= t.x && X < t.x + t.w);
  if (!it) return null;
  return { it, ack: it.bytes.length > 0 && (X - it.x) % (9 * CW) >= 8 * CW && Y >= G.dh - 8 && Y <= G.bb };
}

/** True when canvas x is over item i or within `reach` px of it (the strip where its + buttons sit). */
export function nearItem(items: LayoutItem[], i: number, X: number, reach: number): boolean {
  const it = items[i];
  return !!it && X >= it.x - reach && X < it.x + it.w + reach;
}

/** Index of the item at canvas x, clamped to the first / last item; null for an empty pattern. */
export function indexAtX(items: LayoutItem[], X: number): number | null {
  if (!items.length) return null;
  if (X < items[0].x) return 0;
  const k = items.findIndex(t => X >= t.x && X < t.x + t.w);
  return k < 0 ? items.length - 1 : k;
}
