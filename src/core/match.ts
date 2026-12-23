// Match engine: anchored match of a whole test frame against a pattern.
import { ackOk, hx } from './format';
import { altList, itemText, partners } from './model';
import { parseNum } from './parse';
import type { BytePat, CmpEl, Frame, FrameByte, MatchResult, OpenEl, Pattern } from './types';

/** Value of the compared bytes, honouring byte order and sign. */
export function cmpVal(el: CmpEl, d: number[]): bigint {
  let u = 0n;
  for (const v of el.be ? d : [...d].reverse()) u = (u << 8n) | BigInt(v);
  const full = 1n << BigInt(8 * d.length);
  return el.signed && u >= full >> 1n ? u - full : u;
}

export function cmpOk(el: CmpEl, d: number[]): boolean {
  const x = cmpVal(el, d), a = parseNum(el.val, el.fmt, el.signed, el.len);
  const b = el.op === 'in' ? parseNum(el.val2, el.fmt, el.signed, el.len) : 0n, lo = a < b ? a : b, hi = a < b ? b : a;
  return { eq: x === a, ne: x !== a, gt: x > a, ge: x >= a, lt: x < a, le: x <= a, in: x >= lo && x <= hi }[el.op];
}

/**
 * Anchored match of the whole frame against the pattern; backtracking for *n, OR and optional groups, memoised
 * failures. A group is tried taken first (and * once more first), then skipped, so with preferred groups the match
 * found is the one where the earlier preferred groups are taken whenever possible.
 */
export function matchFrame(pat: Pattern, F: Frame): MatchResult {
  const ev = F.ev, N = ev.length, dead = new Set<number>(), spans: Record<number, [number, number]> = {};
  const pair = partners(pat), taken = new Array<number>(pat.length).fill(0);
  const alts = new Map<number, BytePat[][]>();
  pat.forEach((el, i) => { if (el.t === 'or') alts.set(i, altList(el)); });
  let best = { fi: -1, pi: 0 };
  const isB = (k: number) => k < N && ev[k].t === 'B';
  const by = (k: number) => (ev[k] as { b: FrameByte }).b;
  const rec = (pi: number, fi: number): boolean => {
    if (fi > best.fi || (fi === best.fi && pi > best.pi)) best = { fi, pi };
    if (pi === pat.length) return fi === N;
    const key = pi * 65536 + fi;
    if (dead.has(key)) return false;
    const el = pat[pi];
    const go = (n: number) => {
      const before = spans[pi];
      spans[pi] = [fi, fi + n];
      if (rec(pi + 1, fi + n)) return true;
      if (before) spans[pi] = before;
      else delete spans[pi];
      return false;
    };
    const enter = (open: number) => {
      taken[open]++;
      if (rec(open + 1, fi)) return true;
      taken[open]--;
      return false;
    };
    let ok = false;
    if (el.t === 'S' || el.t === 'Sr' || el.t === 'P') ok = fi < N && ev[fi].t === el.t && go(1);
    else if (el.t === '(') ok = enter(pi) || rec(pair.get(pi)! + 1, fi);
    else if (el.t === ')') {
      const open = pair.get(pi)!;
      const again = (pat[open] as OpenEl).q === '*' && taken[open] <= N; // every pass eats at least one event
      ok = (again && enter(open)) || rec(pi + 1, fi);
    } else if (el.t === 'B') {
      const b = isB(fi) ? by(fi) : null;
      ok = !!b && b.v !== null && ((b.v ^ el.v) & el.m) === 0 && ackOk(el.ack, b.nack) && go(1);
    } else if (el.t === 'any') {
      let mx = 0;
      while (isB(fi + mx) && ackOk(el.ack, by(fi + mx).nack)) mx++;
      if (el.n === 'n') { for (let k = 0; k <= mx && !ok; k++) ok = go(k); }
      else ok = el.n <= mx && go(el.n);
    } else if (el.t === 'cmp') {
      let k = 0;
      while (k < el.len && isB(fi + k) && by(fi + k).v !== null && ackOk(el.ack, by(fi + k).nack)) k++;
      ok = k === el.len && cmpOk(el, Array.from({ length: k }, (_, j) => by(fi + j).v!)) && go(k);
    } else if (el.t === 'or') {
      for (const alt of alts.get(pi)!) {
        let k = 0;
        while (k < alt.length && isB(fi + k) && by(fi + k).v !== null && ackOk(el.ack, by(fi + k).nack) && ((by(fi + k).v! ^ alt[k].v) & alt[k].m) === 0) k++;
        if (k === alt.length && go(k)) { ok = true; break; }
      }
    }
    if (!ok) dead.add(key);
    return ok;
  };
  if (rec(0, 0)) {
    const missed = pat.flatMap((el, i) => (el.t === '(' && el.prefer && taken[i] === 0 ? [i] : []));
    return { ok: true, rank: missed.length, missed, spans: { ...spans }, fail: null };
  }
  return { ok: false, rank: 0, missed: [], spans: {}, fail: best };
}

/** Human description of frame event fi, for failure messages. */
export const tokDesc = (F: Frame, fi: number): string => {
  const e = F.ev[fi];
  if (!e) return '帧结尾';
  if (e.t !== 'B') return e.t;
  if (e.b.v === null) return `#${e.b.i}（??）`;
  return `#${e.b.i}（${hx(e.b.v)}${e.b.nack ? '，NACK' : ''}）`;
};

/** Why the match failed: 第 3 项「u16BE < 0x0100 · ACK」在帧的 #2（12）处对不上. */
export function failReason(pat: Pattern, F: Frame, fail: { fi: number; pi: number }): string {
  const at = tokDesc(F, fail.fi), el = pat[fail.pi];
  if (!el) return `模板已全部匹配完，但帧在 ${at} 还有内容`;
  return `第 ${fail.pi + 1} 项「${itemText(el)}」在帧的 ${at} 处对不上`;
}

/** Frame byte indices covered by pattern element i of a successful match; null when it has no span (e.g. a group not taken). */
export const spanBytes = (res: MatchResult, F: Frame, i: number): number[] | null => {
  const s = res.ok ? res.spans[i] : undefined;
  if (!s) return null;
  return F.ev.slice(s[0], s[1]).flatMap(e => (e.t === 'B' ? [e.b.i] : []));
};

/** "#3", "#3–#7" or "0 字节". */
export const spanLabel = (bs: number[]): string =>
  !bs.length ? '0 字节' : bs.length === 1 ? `#${bs[0]}` : `#${bs[0]}–#${bs[bs.length - 1]}`;
