// Waveform geometry and I2C timing constants (px).
//
// Bit cell at X (CW px wide): SCL rises at X+RISE and falls at X+FALL (SCL slants are 2*SLC wide), so the SCL low
// window before a bit runs X+FALL-CW .. X+RISE and its centre is lowMid(X). Every SDA slant (2*SL wide) is centred on
// that point: its midpoint sits at mid-height on lowMid, so tSU;DAT == tHD;DAT, and a rising and a falling slant on the
// same boundary cross symmetrically like an eye diagram (used for don't care, 0xAA over 0x55).
// Optional-group brackets take no width and no time.
// START/Sr/STOP slants are centred on the flat SCL high segment. No bit grid: SCL drawn inside SDA marks each bit.
// tests/timing.test.ts checks all of this.
import type { Ack } from '../core';

export type Level = 0 | 1;
/** A bit level, or 'x' for don't care. */
export type Bit = Level | 'x';

/** Bit cell width; one byte = 9 cells (8 bits + ACK). */
export const CW = 28;
/** Width of a START / Sr / STOP item. */
export const SW = 32;
/** Canvas height. */
export const H = 146;
/**
 * Row y positions: index label, SDA high/low, SCL high/low, DATA box top/bottom, and the centre of the 「可选组」 row
 * (each group's count is written there; clicking it edits the group).
 */
export const G = { idx: 16, dh: 34, dl: 72, ch: 39, cl: 67, bt: 88, bb: 112, grp: 131 } as const;
/**
 * Insert (+) buttons on both sides of the hovered item: diameter, gap to the item edge, and centre y (middle of the
 * waveform, not counting the 「可选组」 row). They sit entirely outside the item, so the hovered byte's own bits and
 * ACK / NACK are never covered.
 */
export const PLUS = { d: 24, gap: 2, y: 65 } as const;
/** Padding before the first and after the last item; leaves room for the insert buttons at both ends. */
export const PAD = PLUS.d + PLUS.gap + 4;
/** SDA slant half-width, SCL slant half-width, SCL rise / fall offset inside a bit cell. */
export const SL = 3, SLC = 1.5, RISE = 11, FALL = 25;

export const yS = (l: number): number => (l ? G.dh : G.dl);
export const yC = (l: number): number => (l ? G.ch : G.cl);
/** Centre x of the SDA slant on a boundary; the same for every level change (kept as one hook for the checks). */
export const xFor = (C: number, _from?: Bit, _to?: Bit, _yl?: number): number => C;
/** Centre of the SCL low window before the bit cell at X. */
export const lowMid = (X: number): number => X + (FALL - CW + RISE) / 2;
/** SDA level drawn in the ACK cell. */
export const ackS = (a: Ack): Bit => (a === 'a' ? 0 : a === 'n' ? 1 : 'x');
/** Rails a level occupies: don't care sits on both. */
export const rails = (s: Bit): Level[] => (s === 'x' ? [0, 1] : [s]);
