// Horizontal layout of a pattern and hit testing on it.
import { isCond, isMark, orLen, partners, type Pattern, type PatEl, type SelRange } from '../core';
import { CW, G, PAD, SW, ackS, type Bit } from './geometry';

export interface LayoutByte { ack: Bit; bits: Bit[] }
export interface LayoutItem {
  /** Index in the pattern. */
  i: number;
  el: PatEl;
  x: number;
  w: number;
  /** Drawn bytes; empty for START / Sr / STOP and brackets. Brackets take no width (w = 0): a group is only tinted. */
  bytes: LayoutByte[];
  /** First byte after a START: drawn and decoded as an address. */
  addr: boolean;
  /** any ×n with n ≠ 1: drawn as one compressed block with a gap. */
  gap: boolean;
}
/** Optional group: indices of its two brackets. */
export interface LayoutGroup { open: number; close: number }
export interface Layout { items: LayoutItem[]; groups: LayoutGroup[]; W: number }

const bitsOf = (m: number, v: number): Bit[] =>
  Array.from({ length: 8 }, (_, k): Bit => ((m >> (7 - k)) & 1 ? (((v >> (7 - k)) & 1) as Bit) : 'x'));

export function layout(pat: Pattern): Layout {
  const items: LayoutItem[] = [];
  let x = PAD, prev: PatEl | undefined; // previous element that is not a bracket
  pat.forEach((el, i) => {
    if (isMark(el)) { items.push({ i, el, x, w: 0, bytes: [], addr: false, gap: false }); return; }
    if (isCond(el)) { items.push({ i, el, x, w: SW, bytes: [], addr: false, gap: false }); x += SW; prev = el; return; }
    const addr = el.t === 'B' && !!prev && (prev.t === 'S' || prev.t === 'Sr'), gap = el.t === 'any' && el.n !== 1;
    const L = el.t === 'cmp' ? el.len : el.t === 'or' ? orLen(el) : 1, bytes: LayoutByte[] = [];
    for (let j = 0; j < L; j++) bytes.push({ ack: ackS(el.ack), bits: el.t === 'B' ? bitsOf(el.m, el.v) : bitsOf(0, 0) });
    const w = L * 9 * CW;
    items.push({ i, el, x, w, bytes, addr, gap });
    x += w;
    prev = el;
  });
  let groups: LayoutGroup[] = [];
  try {
    groups = [...partners(pat)].filter(([a, b]) => a < b).map(([open, close]) => ({ open, close }));
  } catch { /* unpaired brackets (never left behind by an edit): no groups drawn */ }
  return { items, groups, W: x + PAD };
}

/** Canvas [left, right] of the selection; a single selected bracket (= the group is selected) spans the whole group. */
export function selX(lay: Layout, sel: SelRange | null): [number, number] | null {
  if (!sel) return null;
  let [a, b] = sel;
  if (a === b) {
    const gr = lay.groups.find(g => g.open === a || g.close === a);
    if (gr) { a = gr.open; b = gr.close; }
  }
  const A = lay.items[a], B = lay.items[b];
  return A && B ? [A.x, B.x + B.w] : null;
}

/** Item under canvas point (X, Y) (brackets have no width and are never hit); ack is true on that item's ACK cell. */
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
