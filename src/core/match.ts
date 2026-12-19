// Match engine: anchored match of a whole test frame against a pattern.
import { ackOk, hx } from './format';
import { altList, isCond } from './model';
import { parseNum } from './parse';
import type { CmpEl, Frame, FrameByte, MatchResult, Pattern } from './types';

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

/** Anchored match of the whole frame against the pattern; backtracking for *n and OR, memoised failures. */
export function matchFrame(pat: Pattern, F: Frame): MatchResult {
  const ev = F.ev, N = ev.length, dead = new Set<number>(), spans: [number, number][] = [];
  let best = { fi: -1, pi: 0 };
  const rec = (pi: number, fi: number): boolean => {
    if (fi > best.fi || (fi === best.fi && pi > best.pi)) best = { fi, pi };
    if (pi === pat.length) return fi === N;
    const key = pi * 65536 + fi;
    if (dead.has(key)) return false;
    const el = pat[pi];
    const isB = (k: number) => fi + k < N && ev[fi + k].t === 'B';
    const by = (k: number) => (ev[fi + k] as { b: FrameByte }).b;
    const go = (n: number) => { spans[pi] = [fi, fi + n]; return rec(pi + 1, fi + n); };
    let ok = false;
    try {
      if (isCond(el)) ok = fi < N && ev[fi].t === el.t && go(1);
      else if (el.t === 'B') ok = isB(0) && ((by(0).v ^ el.v) & el.m) === 0 && ackOk(el.ack, by(0).nack) && go(1);
      else if (el.t === 'any') {
        let mx = 0;
        while (isB(mx) && ackOk(el.ack, by(mx).nack)) mx++;
        if (el.n === 'n') { for (let k = 0; k <= mx && !ok; k++) ok = go(k); }
        else ok = el.n <= mx && go(el.n);
      } else if (el.t === 'cmp') {
        let k = 0;
        while (k < el.len && isB(k) && ackOk(el.ack, by(k).nack)) k++;
        ok = k === el.len && cmpOk(el, Array.from({ length: k }, (_, j) => by(j).v)) && go(k);
      } else {
        for (const alt of altList(el)) {
          if (ok) break;
          let k = 0;
          while (k < alt.length && isB(k) && ackOk(el.ack, by(k).nack) && ((by(k).v ^ alt[k].v) & alt[k].m) === 0) k++;
          if (k === alt.length) ok = go(k);
        }
      }
    } catch {
      ok = false;
    }
    if (!ok) dead.add(key);
    return ok;
  };
  const ok = rec(0, 0);
  return { ok, spans: ok ? spans : [], fail: ok ? null : best };
}

/** Human description of frame event fi, for failure messages. */
export const tokDesc = (F: Frame, fi: number): string => {
  const e = F.ev[fi];
  if (!e) return '帧结尾';
  if (e.t !== 'B') return e.t;
  return `#${e.b.i}（${hx(e.b.v)}${e.b.nack ? '，NACK' : ''}）`;
};

/** Frame byte indices covered by pattern element i of a successful match; null when there is no span. */
export const spanBytes = (res: MatchResult, F: Frame, i: number): number[] | null => {
  const s = res.ok ? res.spans[i] : undefined;
  if (!s) return null;
  return F.ev.slice(s[0], s[1]).flatMap(e => (e.t === 'B' ? [e.b.i] : []));
};

/** "#3", "#3–#7" or "0 字节". */
export const spanLabel = (bs: number[]): string =>
  !bs.length ? '0 字节' : bs.length === 1 ? `#${bs[0]}` : `#${bs[0]}–#${bs[bs.length - 1]}`;
