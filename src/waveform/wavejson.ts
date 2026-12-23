// WaveDrom WaveJSON export (SCL / SDA / DATA); don't care is 'x', a compressed any ×n is a '|' gap. Optional-group
// brackets take no time and are left out (WaveDrom has no notion of them).
import { dataText, isCond, isMark, type Ack } from '../core';
import type { Bit } from './geometry';
import type { LayoutItem } from './layout';

export interface WaveJSON {
  signal: { name: string; wave: string; data?: string[] }[];
  config: { hscale: number };
}

export function waveJSON(items: LayoutItem[]): WaveJSON {
  const A: string[] = [], B: string[] = [], D: string[] = [], lab: string[] = [];
  const add = (a: string, b: string, d: string) => { A.push(a); B.push(b); D.push(d); };
  const c = (s: Bit) => (s === 'x' ? 'x' : String(s));
  const ack = (a: Ack, s: Bit, last: boolean) => {
    const d = !last ? '.' : a === 'a' ? '5' : a === 'n' ? '4' : 'x';
    add('0', c(s), d); add('1', c(s), '.');
    if (last && a !== 'x') lab.push(a === 'a' ? 'A' : 'N');
  };
  for (const it of items) {
    const el = it.el;
    if (isMark(el)) continue;
    if (isCond(el)) {
      if (el.t === 'S') { add('1', '1', 'z'); add('1', '0', '.'); }
      else if (el.t === 'Sr') { add('0', '1', 'z'); add('1', '1', '.'); add('1', '0', '.'); }
      else { add('0', '0', 'z'); add('1', '0', '.'); add('1', '1', '.'); }
    } else if (it.gap) { add('0', 'x', '='); add('1', 'x', '.'); lab.push(dataText(el)); add('|', '|', '|'); ack(el.ack, it.bytes[0].ack, true); }
    else {
      lab.push(dataText(el, it.addr));
      it.bytes.forEach((b, j) => {
        for (let k = 0; k < 8; k++) { add('0', c(b.bits[k]), k || j ? '.' : it.addr ? '3' : '='); add('1', c(b.bits[k]), '.'); }
        ack(el.ack, b.ack, j === it.bytes.length - 1);
      });
    }
  }
  const zip = (a: string[]) => {
    let o = '', p: string | null = null;
    for (const ch of a) {
      if (ch === '|' || ch === '.') { o += ch; continue; }
      o += ch === p && !'=345'.includes(ch) ? '.' : ch;
      p = ch;
    }
    return o;
  };
  return {
    signal: [{ name: 'SCL', wave: zip(A) }, { name: 'SDA', wave: zip(B) }, { name: 'DATA', wave: zip(D), data: lab }],
    config: { hscale: 1 },
  };
}
