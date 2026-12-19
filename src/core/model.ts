// Pattern elements: constructors, validation, text forms, JSON config, I2C structure rules.
import { ACKW, OPS, bitStr, chr, hx, isCondType, isStartType } from './format';
import { parseNum, parsePat } from './parse';
import type { Ack, AnyEl, ByteEl, BytePat, CmpEl, CondEl, CondType, OrEl, OrFmt, PatEl, Pattern } from './types';

let UID = 1;
const nid = () => UID++;

export const mkB = (v: number, m = 255, ack: Ack = 'a'): ByteEl => ({ id: nid(), t: 'B', v: v & m, m, ack });
export const mkC = (t: CondType): CondEl => ({ id: nid(), t });
export const mkAny = (n: number | 'n', ack: Ack = 'a'): AnyEl => ({ id: nid(), t: 'any', n, ack });
export const mkCmp = (o: Partial<Omit<CmpEl, 'id' | 't'>> = {}): CmpEl =>
  ({ id: nid(), t: 'cmp', len: 2, op: 'in', fmt: 'dec', val: '0', val2: '100', signed: false, be: true, ack: 'a', ...o });
export const mkOr = (alts: string, fmt: OrFmt = 'ascii', ack: Ack = 'a'): OrEl => ({ id: nid(), t: 'or', fmt, alts, ack });
/** Copy of an element with a fresh id. */
export const clone = <T extends PatEl>(el: T): T => ({ ...el, id: nid() });

export const DEFPAT = (): Pattern => [
  mkC('S'), mkB(0xA0, 0xFE), mkCmp({ len: 2, op: 'lt', fmt: 'hex', val: '0x0100' }), mkAny('n'), mkOr('ID=|SN='),
  mkB(0x53), mkB(0x4E), mkAny('n'), mkB(0x0D), mkB(0x0A, 255, 'x'), mkC('P'),
];

export const isCond = (el: PatEl): el is CondEl => isCondType(el.t);

export const altList = (el: OrEl): BytePat[][] =>
  el.alts.split('|').map(a => parsePat(el.fmt, el.fmt === 'ascii' ? a : a.trim()));
/** Byte length of the longest alternative (1 when the alternatives do not parse). */
export const orLen = (el: OrEl): number => {
  try { return Math.max(...altList(el).map(a => a.length)); } catch { return 1; }
};
/** Number of frame bytes an element covers (0 for conditions and for any ×n). */
export const nBytes = (el: PatEl): number =>
  el.t === 'B' ? 1 : el.t === 'cmp' ? el.len : el.t === 'or' ? orLen(el) : el.t === 'any' ? (el.n === 'n' ? 0 : el.n) : 0;

/** Throws with a user-facing message when the element cannot be used. */
export function validate(el: PatEl): void {
  if (el.t === 'cmp') {
    if (!(el.len >= 1 && el.len <= 8)) throw new Error('数值比较须为 1–8 字节');
    parseNum(el.val, el.fmt, el.signed, el.len);
    if (el.op === 'in') parseNum(el.val2, el.fmt, el.signed, el.len);
  }
  if (el.t === 'or' && altList(el).length < 2) throw new Error('「或」至少需要两个候选，用 | 分隔');
  if (el.t === 'any' && !(el.n === 'n' || (Number.isInteger(el.n) && el.n >= 1 && el.n <= 255)))
    throw new Error('长度须为 1–255 的整数，或 n 表示不限');
}

/** Rebuilds an element from untrusted data (clipboard JSON), with a fresh id and every field coerced. */
export function sanitize(raw: unknown): PatEl {
  const o = (raw ?? {}) as Record<string, unknown>, t = String(o.t);
  if (isCondType(t)) return mkC(t);
  const ack: Ack = o.ack === 'n' || o.ack === 'x' ? o.ack : 'a';
  if (t === 'B') return mkB(Number(o.v) & 255, Number(o.m) & 255, ack);
  if (t === 'any') return mkAny(o.n === 'n' ? 'n' : Math.max(1, Math.min(255, parseInt(String(o.n)) || 1)), ack);
  if (t === 'cmp') {
    const op = typeof o.op === 'string' && o.op in OPS ? (o.op as CmpEl['op']) : 'eq';
    const fmt = o.fmt === 'hex' || o.fmt === 'bin' ? o.fmt : 'dec';
    return mkCmp({ len: Number(o.len) || 2, op, fmt, val: String(o.val ?? '0'), val2: String(o.val2 ?? '0'),
      signed: !!o.signed, be: o.be !== false, ack });
  }
  if (t === 'or') return mkOr(String(o.alts || ''), o.fmt === 'hex' ? 'hex' : 'ascii', ack);
  throw new Error('无法识别的元素');
}

export const cmpText = (el: CmpEl): string => {
  const ty = `${el.signed ? 's' : 'u'}${el.len * 8}${el.len > 1 ? (el.be ? 'BE' : 'LE') : ''}`;
  return el.op === 'in' ? `${ty} ∈ [${el.val}, ${el.val2}]` : `${ty} ${OPS[el.op]} ${el.val}`;
};
export const orText = (el: OrEl): string =>
  el.alts.split('|').map(a => (el.fmt === 'ascii' ? `'${a}'` : a.trim())).join(' | ');

/** Text shown on the DATA row; addr = the byte right after a START, decoded as 7-bit address + R/W. */
export function dataText(el: PatEl, addr = false): string {
  if (el.t === 'B') {
    if (el.m === 255) return addr ? `${hx(el.v)} · ${hx(el.v >> 1)} ${el.v & 1 ? 'R' : 'W'}` : hx(el.v) + (chr(el.v) ? ' · ' + chr(el.v) : '');
    const b = bitStr(el.v, el.m);
    return addr && (el.m & 0xFE) === 0xFE ? `${b} · ${hx(el.v >> 1)} R/W` : b;
  }
  if (el.t === 'any') return `任意 ×${el.n}`;
  if (el.t === 'cmp') return cmpText(el);
  if (el.t === 'or') return orText(el);
  return el.t;
}

const ackSuf = (a: Ack) => (a === 'a' ? '' : a === 'n' ? '·N' : '·*');
/** One-line expression, e.g. S 1010000x (u16BE < 0x0100) *n ('ID=' | 'SN=') 'SN' *n 0D 0A·* P */
export function exprText(pat: Pattern): string {
  const out: string[] = [];
  let s = '';
  const flush = () => { if (s) { out.push(`'${s}'`); s = ''; } };
  for (const el of pat) {
    if (el.t === 'B' && el.m === 255 && el.ack === 'a' && el.v > 32 && el.v < 127 && el.v !== 39) { s += String.fromCharCode(el.v); continue; }
    flush();
    if (isCond(el)) out.push(el.t);
    else if (el.t === 'B') out.push((el.m === 255 ? hx(el.v) : bitStr(el.v, el.m)) + ackSuf(el.ack));
    else if (el.t === 'any') out.push(`*${el.n}` + ackSuf(el.ack));
    else out.push(`(${el.t === 'cmp' ? cmpText(el) : orText(el)})` + ackSuf(el.ack));
  }
  flush();
  return out.join(' ');
}

/** JSON configuration exported for firmware: byte items carry mask / value for (byte & mask) == value. */
export function toCfg(pat: Pattern) {
  return {
    expression: exprText(pat),
    pattern: pat.map(el => {
      const o: Record<string, unknown> = { type: el.t };
      if (el.t === 'B') Object.assign(o, { value: hx(el.v), mask: hx(el.m), bits: bitStr(el.v, el.m), ack: ACKW[el.ack] });
      else if (el.t === 'any') Object.assign(o, { count: el.n, ack: ACKW[el.ack] });
      else if (el.t === 'cmp') {
        Object.assign(o, { bytes: el.len, op: el.op, format: el.fmt, value: el.val, signed: el.signed,
          endian: el.be ? 'big' : 'little', ack: ACKW[el.ack] });
        if (el.op === 'in') o.value2 = el.val2;
      } else if (el.t === 'or') Object.assign(o, { format: el.fmt, alternatives: el.alts.split('|'), ack: ACKW[el.ack] });
      return o;
    }),
  };
}

/** I2C structure: data only between S/Sr and P; Sr only inside a transaction; S only when idle. Returns the problem or null. */
export function structErr(pat: Pattern): string | null {
  let st: 'idle' | 'start' | 'data' = 'idle';
  for (let i = 0; i < pat.length; i++) {
    const t = pat[i].t, n = `第 ${i + 1} 项`;
    if (t === 'S') { if (st !== 'idle') return `${n}：事务中途再次起始请用 Sr`; st = 'start'; }
    else if (t === 'Sr') {
      if (st === 'idle') return `${n}：Sr 必须在 S 之后`;
      if (st === 'start') return `${n}：Sr 不能紧跟起始`;
      st = 'start';
    } else if (t === 'P') {
      if (st === 'idle') return `${n}：P 之前缺少 S`;
      if (st === 'start') return `${n}：起始之后至少要有一个字节`;
      st = 'idle';
    } else {
      if (st === 'idle') return `${n}：数据之前缺少 S 或 Sr`;
      st = 'data';
    }
  }
  return null;
}

/**
 * START type follows position: idle -> S, inside a transaction -> Sr; back-to-back starts collapse into one.
 * Mutates pat in place and returns notes describing what changed.
 */
export function normStarts(pat: Pattern): string[] {
  const notes: string[] = [];
  let st: 'idle' | 'start' | 'data' = 'idle';
  for (let i = 0; i < pat.length; i++) {
    const el = pat[i];
    if (isStartType(el.t)) {
      if (st === 'start') { pat.splice(i, 1); i--; notes.push('两个起始之间没有字节，已合并为一个'); continue; }
      const want = st === 'idle' ? 'S' : 'Sr';
      if (el.t !== want) { notes.push(`第 ${i + 1} 项 ${el.t} 已改为 ${want}`); (el as CondEl).t = want; }
      st = 'start';
    } else if (el.t === 'P') st = 'idle';
    else st = 'data';
  }
  return notes;
}
