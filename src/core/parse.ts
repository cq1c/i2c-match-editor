// Text parsers: test frames, byte patterns, integers.
import type { BytePat, Frame, FrameByte, FrameEvent, NumFmt } from './types';

/**
 * "S A0 00 Sr A1 5A C3! P": S / Sr / P conditions and hex bytes, '!' after a byte marks NACK, '??' is an incomplete
 * byte (only don't care matches it).
 */
export function parseFrame(s: string): Frame {
  const ev: FrameEvent[] = [], bytes: FrameByte[] = [];
  let next: 'addr' | 'data' = 'addr', rw: 'r' | 'w' = 'w';
  for (const tok of s.trim().split(/[\s,]+/)) {
    if (!tok) continue;
    const u = tok.toUpperCase();
    if (u === 'S' || u === 'SR') { ev.push({ t: u === 'S' ? 'S' : 'Sr' }); next = 'addr'; continue; }
    if (u === 'P') { ev.push({ t: 'P' }); continue; }
    let v: number | null = null, nack: boolean | null = null;
    if (u !== '??') {
      const m = u.match(/^(?:0X)?([0-9A-F]{1,2})(!?)$/);
      if (!m) throw new Error('无法识别：' + tok);
      v = parseInt(m[1], 16);
      nack = !!m[2];
    }
    let role: FrameByte['role'];
    if (next === 'addr') { role = 'addr'; rw = v !== null && v & 1 ? 'r' : 'w'; next = 'data'; } else role = rw;
    const b: FrameByte = { v, nack, role, i: bytes.length };
    bytes.push(b);
    ev.push({ t: 'B', b });
  }
  if (!bytes.length) throw new Error('帧里没有字节');
  return { ev, bytes };
}

export type PatFmt = 'ascii' | 'hex' | 'bin';

/** Byte sequence in ASCII (with \r \n \t \0 \xHH), hex (? or x = any nibble) or binary (x = any bit). */
export function parsePat(fmt: PatFmt, s: string): BytePat[] {
  const out: BytePat[] = [];
  s = s || '';
  if (fmt === 'ascii') {
    const esc: Record<string, string> = { r: '\r', n: '\n', t: '\t', '0': '\0', '\\': '\\' };
    const t = s.replace(/\\(x[0-9a-fA-F]{2}|[rnt0\\])/g, (_m, e: string) =>
      e[0] === 'x' ? String.fromCharCode(parseInt(e.slice(1), 16)) : esc[e]);
    for (const c of t) {
      const v = c.charCodeAt(0);
      if (v > 255) throw new Error('ASCII 不支持字符「' + c + '」');
      out.push({ m: 255, v });
    }
  } else if (fmt === 'hex') {
    const t = s.replace(/0x/gi, '').replace(/[\s,_]/g, '');
    if (!/^[0-9a-fA-F?xX]*$/.test(t)) throw new Error('十六进制只能含 0–9、A–F，? 或 x 表示任意');
    if (t.length % 2) throw new Error('十六进制需成对书写，如 4F 4B');
    for (let k = 0; k < t.length; k += 2) {
      let m = 0, v = 0;
      for (const c of t.slice(k, k + 2)) {
        m <<= 4; v <<= 4;
        if (!/[?xX]/.test(c)) { m |= 15; v |= parseInt(c, 16); }
      }
      out.push({ m, v });
    }
  } else {
    const t = s.replace(/0b/gi, '').replace(/[\s,_]/g, '');
    if (!/^[01xX?]*$/.test(t)) throw new Error('二进制只能含 0、1、x');
    if (t.length % 8) throw new Error(`二进制须 8 位一组（当前 ${t.length} 位）`);
    for (let k = 0; k < t.length; k += 8) {
      let m = 0, v = 0;
      for (const c of t.slice(k, k + 8)) {
        m <<= 1; v <<= 1;
        if (c === '0' || c === '1') { m |= 1; v |= +c; }
      }
      out.push({ m, v });
    }
  }
  if (!out.length) throw new Error('请输入要匹配的值');
  return out;
}

/**
 * Integer in decimal, 0x / 0b, or bare hex / binary when fmt says so. With signed, a raw (hex / binary)
 * value in the upper half of a w-byte range is read as two's complement: s16 "FF38" = -200.
 */
export function parseNum(s: string, fmt: NumFmt, signed: boolean, w: number): bigint {
  let t = (s || '').trim().replace(/[_\s]/g, ''), neg = false, raw = false, n: bigint;
  if (/^[+-]/.test(t)) { neg = t[0] === '-'; t = t.slice(1); }
  if (/^0x[0-9a-f]+$/i.test(t) || /^0b[01]+$/i.test(t)) { n = BigInt(t); raw = true; }
  else if (fmt === 'hex' && /^[0-9a-f]+$/i.test(t)) { n = BigInt('0x' + t); raw = true; }
  else if (fmt === 'bin' && /^[01]+$/.test(t)) { n = BigInt('0b' + t); raw = true; }
  else if (/^\d+$/.test(t)) n = BigInt(t);
  else throw new Error('不是有效整数：' + ((s || '').trim() || '空'));
  const full = 1n << BigInt(8 * w);
  if (raw && signed && !neg && n >= full >> 1n && n < full) n -= full;
  return neg ? -n : n;
}

/** "u16:0x1234 i8:-2 65 u32le:7" -> bytes (default u8, big-endian). */
export function encodeInts(s: string): number[] {
  const out: number[] = [];
  for (const tok of (s || '').trim().split(/[\s,;]+/)) {
    if (!tok) continue;
    const m = tok.match(/^(?:([ui])(8|16|32|64)(be|le)?:)?(.+)$/i)!;
    const sg = !!m[1] && m[1].toLowerCase() === 'i', w = m[2] ? +m[2] / 8 : 1, le = (m[3] || '').toLowerCase() === 'le';
    let n = parseNum(m[4], 'dec', sg, w);
    const full = 1n << BigInt(8 * w), lo = sg ? -(full >> 1n) : 0n, hi = sg ? (full >> 1n) - 1n : full - 1n;
    if (n < lo || n > hi) throw new Error(`${tok} 超出 ${sg ? 'i' : 'u'}${w * 8} 的范围`);
    if (n < 0n) n += full;
    const bs: number[] = [];
    for (let k = 0; k < w; k++) { bs.unshift(Number(n & 255n)); n >>= 8n; }
    out.push(...(le ? bs.reverse() : bs));
  }
  if (!out.length) throw new Error('请输入整数，如 u16:0x1234 i8:-2 65');
  return out;
}
