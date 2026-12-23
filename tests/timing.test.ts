// Geometry / timing check for the waveform drawing (ported from tools/timing-check.mjs).
// Builds 300 random structurally valid patterns (plus the default one, about a third with an optional group) and checks
// every SDA/SCL edge. Group brackets take no width, so setup = hold = 7 px with or without groups.
import { expect, it } from 'vitest';
import {
  DEFPAT, exprText, mkAny, mkB, mkC, mkClose, mkCmp, mkOpen, mkOr, structErr, type Ack, type PatEl, type Pattern,
} from '../src/core';
import {
  FALL, G, RISE, SL, SLC, layout, rails, sdaLines, trace, xFor, yC, yS,
  type Bit, type Boundary, type Level, type SclEdge,
} from '../src/waveform';

let seed = 7;
const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
const randEl = (): PatEl => {
  const k = rnd(9), ack = 'anx'[rnd(3)] as Ack;
  if (k < 4) return mkB(rnd(256), [255, 255, 0xFE, 0xF0, 0x0F, 0, 0xA5][rnd(7)], ack);
  if (k === 4) return mkAny(([1, 2, 5, 'n'] as const)[rnd(4)], ack);
  if (k === 5) return mkCmp({ len: 1 + rnd(3), ack });
  if (k === 6) return mkOr(['OK|ERR', 'A|BC|D'][rnd(2)], 'ascii', ack);
  return mkC((['Sr', 'P', 'S'] as const)[rnd(3)]);
};
const pats: Pattern[] = [DEFPAT()];
for (let tries = 0; pats.length < 300 && tries < 200000; tries++) {
  const p: Pattern = [mkC('S')], n = 1 + rnd(9);
  for (let k = 0; k < n; k++) p.push(randEl());
  if (rnd(2)) p.push(mkC('P'));
  if (rnd(7) < 3) { // wrap a run in an optional group (rnd's lowest bit alternates, so not rnd(2) again)
    const a = 1 + rnd(p.length - 1), b = a + rnd(p.length - a);
    p.splice(b + 1, 0, mkClose());
    p.splice(a, 0, mkOpen(rnd(5) < 2 ? '*' : '?', rnd(3) === 0));
  }
  if (!structErr(p)) pats.push(p);
}

const lvAt = (BND: Boundary[], x: number): Bit => { let s: Bit = 1; for (const b of BND) { if (b.C <= x) s = b.n; else break; } return s; };
const sclAt = (TC: SclEdge[], x: number): Level => { let l: Level = 1; for (const [X, , b] of TC) { if (X <= x) l = b; else break; } return l; };
const xs = (X: number, a: Level, b: Level, y: number) => X - SL + 2 * SL * (y - yS(a)) / (yS(b) - yS(a));
const xc = ([X, a, b]: SclEdge, y: number) => X - SLC + 2 * SLC * (y - yC(a)) / (yC(b) - yC(a));
const eq = (a: number, b: number) => Math.abs(a - b) < 1e-9;

it('waveform timing and geometry rules hold for 300 patterns', () => {
  expect(pats.length).toBe(300);
  expect(pats.filter(p => p.some(el => el.t === '(')).length).toBeGreaterThan(50);
  let nb = 0, nsl = 0, xx = 0, minGap = Infinity;
  const tsu = new Set<string>(), thd = new Set<string>(), problems: string[] = [];
  const err = (...a: string[]) => { problems.push(a.join(' ')); };

  for (const pat of pats) {
    const name = exprText(pat);
    const { items, W } = layout(pat), { TC, BND, CELLS } = trace(items), L = sdaLines(BND, W);
    nb += BND.length;
    const owner = (x: number) => items.find(it => it.w > 0 && x >= it.x - SL && x < it.x + it.w)!;
    for (const b of BND) {
      const it = owner(b.C), scl = sclAt(TC, b.C), sl: [number, Level, Level][] = [];
      for (const a of rails(b.p)) for (const c of rails(b.n)) {
        if (a === c) continue;
        nsl++;
        const X = xFor(b.C, a, c, b.yl);
        sl.push([X, a, c]);
        if (!eq(X, b.C)) err('SDA slant not centred on its boundary', name);
        for (const t of TC) {
          if (Math.abs(t[0] - X) > 14) continue;
          const d1 = xs(X, a, c, G.ch) - xc(t, G.ch), d2 = xs(X, a, c, G.cl) - xc(t, G.cl);
          minGap = Math.min(minGap, Math.abs(d1), Math.abs(d2));
          if (Math.sign(d1) !== Math.sign(d2) || Math.min(Math.abs(d1), Math.abs(d2)) < 3) err('SDA slant within 3px of an SCL slant', name);
        }
      }
      if (b.p === 'x' && b.n === 'x') {
        xx++;
        const up = sl.find(s => s[1] === 0), dn = sl.find(s => s[1] === 1), m = (G.dh + G.dl) / 2;
        if (!up || !dn || !eq(xs(up[0], 0, 1, m), xs(dn[0], 1, 0, m))) err("don't-care slants do not cross at mid height", name);
      }
      if (b.yl === G.cl) {
        if (scl !== 0) { err('SDA data edge while SCL high', name); continue; }
        const pf = [...TC].reverse().find(t => t[0] < b.C && t[2] === 0), nr = TC.find(t => t[0] > b.C && t[2] === 1);
        if (!pf || !nr) { err('no SCL low window around SDA edge', name); continue; }
        if (!eq((pf[0] + nr[0]) / 2, b.C)) err('SDA edge not centred in SCL low window', name);
        tsu.add((nr[0] - b.C).toFixed(3)); thd.add((b.C - pf[0]).toFixed(3));
      } else {
        if (scl !== 1) err('START/STOP while SCL low', name);
        const t = it.el.t;
        if (!((t === 'P' && b.p === 0 && b.n === 1) || (t !== 'P' && b.p === 1 && b.n === 0))) err('wrong START/STOP direction', t, name);
        const pr = [...TC].reverse().find(x => x[0] < b.C && x[2] === 1), nf = TC.find(x => x[0] > b.C && x[2] === 0);
        const h0 = Math.max(pr ? pr[0] + SLC : -Infinity, it.x), h1 = Math.min(nf ? nf[0] - SLC : Infinity, it.x + it.w);
        if (!eq((h0 + h1) / 2, b.C)) err('START/STOP not centred in SCL high segment', t, name);
        if (b.C - SL < h0 - 1e-9 || b.C + SL > h1 + 1e-9) err('START/STOP slant leaves SCL high segment', t, name);
      }
    }
    for (const c of CELLS) {
      const sp = c.X + (RISE + FALL) / 2;
      if (lvAt(BND, sp) !== c.s) err('SDA level at sample point differs from the bit', name);
      if (sclAt(TC, sp) !== 1) err('SCL not high at sample point', name);
      if (sp - 4 < c.X + RISE + SLC || sp + 4 > c.X + FALL - SLC) err('bit digit outside SCL high', name);
      if (c.C1 <= c.C) err('bit level runs backwards', name);
    }
    const cnt = new Map<string, number>(), key = (x: number, y: number) => x.toFixed(6) + ',' + y;
    for (const [a, b, c, d] of L) for (const k of [key(a, b), key(c, d)]) cnt.set(k, (cnt.get(k) || 0) + 1);
    const onFlat = (x: number, y: number) => L.some(([a, b, c, d]) => b === d && b === y && x > a + 1e-9 && x < c - 1e-9);
    for (const [k, n] of cnt) {
      const [x, y] = k.split(',').map(Number);
      if (n < 2 && x !== 0 && x !== W && !onFlat(x, y)) err('dangling SDA segment end', name);
    }
    for (const [a, , c] of L) if (c < a - 1e-9) err('reversed SDA segment', name);
    for (const b of BND) {
      if (b.p === 'x' && b.n === 'x' && L.some(([a, y1, c, y2]) => y1 === y2 && a < b.C - 1e-9 && c > b.C + 1e-9))
        err("rail runs straight through a don't-care crossing", name);
    }
  }

  console.info(`patterns ${pats.length} (${pats.filter(p => p.some(el => el.t === '(')).length} with a group) · SDA boundaries ${nb} · slants ${nsl} · don't-care crossings ${xx}`);
  console.info(`tSU ${[...tsu].join(',')} px · tHD ${[...thd].join(',')} px · closest SDA/SCL slant gap ${minGap.toFixed(2)} px`);
  expect(problems.slice(0, 12)).toEqual([]);
  expect([...tsu]).toEqual(['7.000']);
  expect([...thd]).toEqual(['7.000']);
  expect(minGap).toBeGreaterThanOrEqual(3);
});
