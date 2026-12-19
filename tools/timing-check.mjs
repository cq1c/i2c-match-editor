// Geometry / timing check for the waveform drawing. Usage: node tools/timing-check.mjs [index.html]
// Builds 300 random structurally valid patterns (plus the default one) and checks every SDA/SCL edge.
import { loadCore } from './load-core.mjs';

const file = process.argv[2] || new URL('../index.html', import.meta.url).pathname;
const C = loadCore(file, ['layout', 'trace', 'sdaLines', 'xFor', 'yS', 'yC', 'rails', 'SL', 'SLC', 'RISE', 'FALL', 'G',
  'mkB', 'mkC', 'mkAny', 'mkCmp', 'mkOr', 'DEFPAT', 'structErr', 'exprText']);
const { layout, trace, sdaLines, xFor, yS, yC, rails, SL, SLC, RISE, FALL, G } = C;

let seed = 7;
const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
const randEl = () => {
  const k = rnd(9), ack = 'anx'[rnd(3)];
  if (k < 4) return C.mkB(rnd(256), [255, 255, 0xFE, 0xF0, 0x0F, 0, 0xA5][rnd(7)], ack);
  if (k === 4) return C.mkAny([1, 2, 5, 'n'][rnd(4)], ack);
  if (k === 5) return C.mkCmp({ len: 1 + rnd(3), ack });
  if (k === 6) return C.mkOr(['OK|ERR', 'A|BC|D'][rnd(2)], 'ascii', ack);
  return C.mkC(['Sr', 'P', 'S'][rnd(3)]);
};
const pats = [C.DEFPAT()];
for (let tries = 0; pats.length < 300 && tries < 200000; tries++) {
  const p = [C.mkC('S')], n = 1 + rnd(9);
  for (let k = 0; k < n; k++) p.push(randEl());
  if (rnd(2)) p.push(C.mkC('P'));
  if (!C.structErr(p)) pats.push(p);
}

const lvAt = (BND, x) => { let s = 1; for (const b of BND) { if (b.C <= x) s = b.n; else break; } return s; };
const sclAt = (TC, x) => { let l = 1; for (const [X, , b] of TC) { if (X <= x) l = b; else break; } return l; };
const xs = (X, a, b, y) => X - SL + 2 * SL * (y - yS(a)) / (yS(b) - yS(a));
const xc = ([X, a, b], y) => X - SLC + 2 * SLC * (y - yC(a)) / (yC(b) - yC(a));
const eq = (a, b) => Math.abs(a - b) < 1e-9;
let bad = 0, nb = 0, nsl = 0, xx = 0, minGap = Infinity;
const tsu = new Set(), thd = new Set();
const err = (...a) => { bad++; if (bad <= 12) console.log('✗', ...a); };

for (const pat of pats) {
  const name = C.exprText(pat);
  const { items, W } = layout(pat), { TC, BND, CELLS } = trace(items), L = sdaLines(BND, W);
  nb += BND.length;
  const owner = x => items.find(it => x >= it.x - SL && x < it.x + it.w);
  for (const b of BND) {
    const it = owner(b.C), scl = sclAt(TC, b.C), sl = [];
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
  }
  const cnt = new Map(), key = (x, y) => x.toFixed(6) + ',' + y;
  for (const [a, b, c, d] of L) for (const k of [key(a, b), key(c, d)]) cnt.set(k, (cnt.get(k) || 0) + 1);
  const onFlat = (x, y) => L.some(([a, b, c, d]) => b === d && b === y && x > a + 1e-9 && x < c - 1e-9);
  for (const [k, n] of cnt) { const [x, y] = k.split(',').map(Number); if (n < 2 && x !== 0 && x !== W && !onFlat(x, y)) err('dangling SDA segment end', name); }
  for (const [a, , c] of L) if (c < a - 1e-9) err('reversed SDA segment', name);
  for (const b of BND) if (b.p === 'x' && b.n === 'x' && L.some(([a, y1, c, y2]) => y1 === y2 && a < b.C - 1e-9 && c > b.C + 1e-9)) err("rail runs straight through a don't-care crossing", name);
}

console.log(`patterns ${pats.length} · SDA boundaries ${nb} · slants ${nsl} · don't-care crossings ${xx}`);
console.log(`tSU ${[...tsu].join(',')} px · tHD ${[...thd].join(',')} px · closest SDA/SCL slant gap ${minGap.toFixed(2)} px`);
console.log(bad ? `${bad} problem(s)` : 'OK, no problems');
process.exit(bad ? 1 : 0);
