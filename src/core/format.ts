import type { Ack, CmpOp, CondType, GroupQ, OpenEl } from './types';

export const hx = (v: number): string => v.toString(16).toUpperCase().padStart(2, '0');
/** ASCII string -> space-separated hex bytes. */
export const asc = (s: string): string => [...s].map(c => hx(c.charCodeAt(0))).join(' ');

const CTRL: Record<number, string> = { 0: 'NUL', 9: 'TAB', 10: 'LF', 13: 'CR', 32: 'SP' };
/** Printable form of a byte value, or '' when it has none. */
export const chr = (v: number): string => CTRL[v] || (v > 32 && v < 127 ? String.fromCharCode(v) : '');

/** 8-character bit string, MSB first; bits outside the mask are 'x'. */
export const bitStr = (v: number, m: number): string =>
  Array.from({ length: 8 }, (_, k) => ((m >> (7 - k)) & 1 ? String((v >> (7 - k)) & 1) : 'x')).join('');

export const OPS: Record<CmpOp, string> = { eq: '=', ne: '≠', gt: '>', ge: '≥', lt: '<', le: '≤', in: '∈' };
export const ACKS: [Ack, string][] = [['a', 'ACK'], ['n', 'NACK'], ['x', '任意']];
export const ACKW: Record<Ack, 'ack' | 'nack' | 'any'> = { a: 'ack', n: 'nack', x: 'any' };
/** How often an optional group may occur: ( … )? 可能出现一次 (or not at all), ( … )* 可能出现多次 (or not at all). */
export const GROUP_Q: Record<GroupQ, string> = { '?': '可能出现一次', '*': '可能出现多次' };
/** Text in the 「可选组」 row under the waveform: the count, plus 「· 优先」 for a preferred group. */
export const groupText = (open: OpenEl): string => GROUP_Q[open.q] + (open.prefer ? ' · 优先' : '');

export const isCondType = (t: string): t is CondType => t === 'S' || t === 'Sr' || t === 'P';
export const isStartType = (t: string): t is 'S' | 'Sr' => t === 'S' || t === 'Sr';
/** With nack null (an incomplete byte) only "don't care" matches. */
export const ackOk = (mode: Ack, nack: boolean | null): boolean => mode === 'x' || (nack !== null && (mode === 'n') === nack);
