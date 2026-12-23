// Canvas rendering of the waveform: optional-group tint, selection / hover, SDA rails and don't-care eyes, SCL,
// START/STOP dots, bit digits, DATA boxes with ACK flags, and match annotations above each item.
// Group brackets are not drawn and take no width; a group's count and 优先 are written in the 「可选组」 row under the
// DATA row, which WaveformPanel overlays as buttons.
import { dataText, isCond, isMark, spanBytes, spanLabel, type Frame, type MatchResult, type SelRange } from '../core';
import { CW, FALL, G, H, RISE, SL, SLC, xFor, yC } from './geometry';
import { selX, type Layout } from './layout';
import { readPalette, type Palette } from './palette';
import { sdaLines, trace } from './timing';

export interface DrawState {
  sel: SelRange | null;
  /** Hovered item index. */
  hov: number | null;
  res: MatchResult | null;
  frame: Frame | null;
}

const M = '13px "JetBrains Mono",ui-monospace,monospace';
const MB = '700 13px "JetBrains Mono",ui-monospace,monospace';
/** Kind labels above the items (Chinese text). */
const SMALL = '12px Inter,"Noto Sans SC","PingFang SC","Microsoft YaHei",system-ui,sans-serif';

/** Hatch pattern tile for the don't-care eye. */
function hatchTile(colour: string): HTMLCanvasElement {
  const hp = document.createElement('canvas');
  hp.width = hp.height = 8;
  const k = hp.getContext('2d')!;
  k.strokeStyle = colour; k.lineWidth = 3;
  k.beginPath();
  k.moveTo(-2, 10); k.lineTo(10, -2); k.moveTo(-2, 2); k.lineTo(2, -2); k.moveTo(6, 10); k.lineTo(10, 6);
  k.stroke();
  return hp;
}

export function drawWaveform(cv: HTMLCanvasElement, lay: Layout, st: DrawState, P: Palette = readPalette()): void {
  const { items, groups, W } = lay, { sel, hov, res, frame: F } = st, dpr = window.devicePixelRatio || 1;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  cv.style.width = W + 'px'; cv.style.height = H + 'px';
  const g = cv.getContext('2d');
  if (!g) return;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  const mid = (G.bt + G.bb) / 2 + 5, lm = (G.dh + G.dl) / 2;
  const box = (x: number, y: number, w: number, h: number, r: number) => {
    g.beginPath();
    if (typeof g.roundRect === 'function') g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h);
  };
  const hexa = (x0: number, x1: number, s: number) => {
    const m = (G.bt + G.bb) / 2;
    g.beginPath();
    g.moveTo(x0 + s, G.bt); g.lineTo(x1 - s, G.bt); g.lineTo(x1, m); g.lineTo(x1 - s, G.bb); g.lineTo(x0 + s, G.bb); g.lineTo(x0, m);
    g.closePath();
  };
  const fit = (s: string, w: number) => {
    if (g.measureText(s).width <= w) return s;
    while (s.length > 1 && g.measureText(s + '…').width > w) s = s.slice(0, -1);
    return s + '…';
  };
  const { TC, BND, CON, CELLS, sc } = trace(items), inSel = (i: number) => !!sel && i >= sel[0] && i <= sel[1];
  g.textAlign = 'center';

  // optional-group tint
  for (const gr of groups) {
    const a = items[gr.open], b = items[gr.close];
    if (!a || !b) continue;
    g.fillStyle = P.grp; g.globalAlpha = 0.06; g.fillRect(a.x, 0, b.x + b.w - a.x, H); g.globalAlpha = 1;
  }
  // hover and selection backgrounds
  if (hov != null && items[hov] && !inSel(hov)) {
    const it = items[hov];
    g.fillStyle = P.ink; g.globalAlpha = 0.05; g.fillRect(it.x, 0, it.w, H); g.globalAlpha = 1;
  }
  const sx = selX(lay, sel);
  if (sx) {
    const [x0, x1] = sx;
    box(x0 + 1, 1, x1 - x0 - 2, H - 2, 6);
    g.fillStyle = P.sel; g.globalAlpha = 0.1; g.fill();
    g.globalAlpha = 0.85; g.strokeStyle = P.sel; g.lineWidth = 1.5; g.stroke(); g.globalAlpha = 1;
  }

  // SDA high fill and don't-care eyes
  const hatch = g.createPattern(hatchTile(P.one), 'repeat');
  for (const c of CELLS) { if (c.s !== 1) continue; g.fillStyle = P.one; g.fillRect(c.C, G.dh, c.C1 - c.C, G.dl - G.dh); }
  BND.forEach((b, i) => {
    if (b.n !== 'x') return;
    const b1 = BND[i + 1], n1 = b1 ? b1.n : 'x', C0 = b.C, C1 = b1 ? b1.C : W + SL;
    const tl = b.p === 1 ? C0 - SL : C0 + SL, bl = b.p === 0 ? C0 - SL : C0 + SL;
    const tr = n1 === 1 ? C1 + SL : C1 - SL, br = n1 === 0 ? C1 + SL : C1 - SL;
    g.beginPath(); g.moveTo(tl, G.dh); g.lineTo(tr, G.dh);
    if (b1 && n1 === 'x') g.lineTo(C1, lm);
    g.lineTo(br, G.dl); g.lineTo(bl, G.dl);
    if (b.p === 'x') g.lineTo(C0, lm);
    g.closePath(); if (hatch) { g.fillStyle = hatch; g.fill(); }
  });

  // SCL, SDA, START/STOP dots
  g.lineJoin = 'round';
  g.beginPath(); g.moveTo(0, yC(1));
  for (const [X, a, b] of TC) { g.lineTo(X - SLC, yC(a)); g.lineTo(X + SLC, yC(b)); }
  g.lineTo(W, yC(sc));
  g.strokeStyle = P.scl; g.lineWidth = 1; g.stroke();
  g.beginPath();
  for (const [a, b, c, d] of sdaLines(BND, W)) { g.moveTo(a, b); g.lineTo(c, d); }
  g.strokeStyle = P.ink; g.lineWidth = 1.25; g.lineCap = 'round'; g.stroke(); g.lineCap = 'butt';
  g.fillStyle = P.red;
  for (const b of CON) { g.beginPath(); g.arc(xFor(b.C, b.p, b.n, b.yl), lm, 3.5, 0, 7); g.fill(); }

  // bit digits on the SCL high level
  for (const c of CELLS) {
    if (c.it.gap && c.k < 8) continue;
    const ch = c.s === 'x' ? 'x' : String(c.s);
    g.font = c.k === 8 || c.s !== 'x' ? MB : M;
    g.fillStyle = c.k === 8 ? (c.s === 0 ? P.ok : c.s === 1 ? P.red : P.mu) : c.s === 'x' ? P.mu : P.ink;
    g.fillText(ch, c.X + (RISE + FALL) / 2, lm + 5);
  }

  // DATA row, ACK flags, kind labels and match spans
  const spanTxt = (i: number) => {
    if (!res || !F) return '';
    const bs = spanBytes(res, F, i);
    return bs ? spanLabel(bs) : '';
  };
  for (const it of items) {
    const { x, w, el, i } = it, s = inSel(i);
    const fail = !!res && !res.ok && res.fail!.pi === i;
    if (isMark(el)) {
      // brackets are not drawn; when the match stops on one, mark the group edge with ✗
      if (fail) { g.font = MB; g.fillStyle = P.red; g.fillText('✗', x + w / 2, G.idx); }
      continue;
    }
    if (isCond(el)) {
      g.font = MB; g.fillStyle = fail ? P.red : P.ink; g.fillText(el.t, x + w / 2, mid);
      if (fail) g.fillText('✗', x + w / 2, G.idx);
      continue;
    }
    if (it.gap) {
      const gx = x + 3 * CW, gw = 3 * CW;
      g.fillStyle = P.pn; g.fillRect(gx, G.dh - 7, gw, G.dl - G.dh + 14);
      g.save(); g.beginPath(); g.rect(gx, G.dh - 7, gw, G.dl - G.dh + 14); g.clip();
      g.strokeStyle = P.ln; g.lineWidth = 2; g.beginPath();
      for (const X0 of [gx, gx + gw - 12]) for (let y = G.dh - 30; y < G.dl + 14; y += 7) { g.moveTo(X0, y + 12); g.lineTo(X0 + 12, y); }
      g.stroke(); g.restore();
      g.setLineDash([4, 3]); g.strokeStyle = P.mu; g.lineWidth = 1; g.strokeRect(gx + 0.5, G.dh - 6.5, gw - 1, G.dl - G.dh + 13); g.setLineDash([]);
      g.font = MB; g.fillStyle = P.ink; g.fillText('×' + (el.t === 'any' ? el.n : ''), gx + gw / 2, lm + 5);
    }
    const ex = el.t === 'B' ? x + 8 * CW : x + w - CW;
    hexa(x + 1, ex - 1, 7);
    g.fillStyle = it.addr ? P.ink : el.t === 'B' && el.m === 255 ? P.pn : P.tint; g.fill();
    if (el.t === 'any') g.setLineDash([5, 3]);
    g.strokeStyle = s ? P.sel : P.ink; g.lineWidth = s ? 2 : 1.2; g.stroke(); g.setLineDash([]);
    g.font = MB; g.fillStyle = it.addr ? P.pn : P.ink;
    g.fillText(fit(dataText(el, it.addr), ex - x - 20), (x + ex) / 2, mid);
    const ab = x + w - CW;
    hexa(ab + 1, ab + CW - 1, 4);
    g.fillStyle = el.ack === 'a' ? P.ok : el.ack === 'n' ? P.red : P.mu; g.fill();
    g.fillStyle = '#fff'; g.fillText(el.ack === 'a' ? 'A' : el.ack === 'n' ? 'N' : '*', ab + CW / 2, mid);
    g.textAlign = 'left'; g.font = SMALL; g.fillStyle = P.mu;
    const kind = it.addr ? '地址' : el.t === 'B' ? (el.m === 255 ? '' : '位模式') : el.t === 'any' ? '任意' : el.t === 'cmp' ? '比较' : '或';
    const stx = fail ? '✗ 不匹配' : spanTxt(i);
    g.fillText(kind, x + 5, G.idx);
    if (stx) {
      const kx = x + 5 + (kind ? g.measureText(kind).width + 8 : 0);
      g.fillStyle = fail ? P.red : P.ok; g.font = fail ? MB : M; g.fillText(stx, kx, G.idx);
    }
    g.textAlign = 'center';
  }
  if (res && !res.ok && res.fail!.pi >= items.length && items.length) {
    const it = items[items.length - 1];
    g.textAlign = 'right'; g.font = MB; g.fillStyle = P.red; g.fillText('✗ 帧有多余内容', it.x + it.w, G.idx); g.textAlign = 'center';
  }
}
