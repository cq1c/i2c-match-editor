// Data model of a match pattern and of a parsed test frame.

/** ACK requirement of a data element: a = ACK, n = NACK, x = don't care. */
export type Ack = 'a' | 'n' | 'x';
export type CondType = 'S' | 'Sr' | 'P';
export type CmpOp = 'eq' | 'ne' | 'gt' | 'ge' | 'lt' | 'le' | 'in';
export type NumFmt = 'dec' | 'hex' | 'bin';
export type OrFmt = 'ascii' | 'hex';

/** START / repeated START / STOP condition. */
export interface CondEl { id: number; t: CondType }
/** One byte, exact (m = 0xFF) or a bit pattern: matches when (byte & m) === v. */
export interface ByteEl { id: number; t: 'B'; v: number; m: number; ack: Ack }
/** n don't-care bytes; 'n' means any length, including 0. */
export interface AnyEl { id: number; t: 'any'; n: number | 'n'; ack: Ack }
/** Integer comparison over len (1–8) bytes. */
export interface CmpEl {
  id: number; t: 'cmp'; len: number; op: CmpOp; fmt: NumFmt;
  val: string; val2: string; signed: boolean; be: boolean; ack: Ack;
}
/** Alternatives separated by '|', ASCII or hex, possibly of different lengths. */
export interface OrEl { id: number; t: 'or'; fmt: OrFmt; alts: string; ack: Ack }

export type DataEl = ByteEl | AnyEl | CmpEl | OrEl;
export type PatEl = CondEl | DataEl;
export type Pattern = PatEl[];

/** Inclusive range of selected pattern indices. */
export type SelRange = [number, number];

/** One byte of a byte pattern: matches when (byte & m) === v. */
export interface BytePat { m: number; v: number }

export interface FrameByte { v: number; nack: boolean; role: 'addr' | 'r' | 'w'; i: number }
export type FrameEvent = { t: CondType } | { t: 'B'; b: FrameByte };
export interface Frame { ev: FrameEvent[]; bytes: FrameByte[] }

export interface MatchResult {
  ok: boolean;
  /** For each pattern index, the [start, end) range of frame events it consumed (only when ok). */
  spans: [number, number][];
  /** Furthest point reached (frame event index, pattern index) when the match failed. */
  fail: { fi: number; pi: number } | null;
}
