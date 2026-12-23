// Data model of a match pattern and of a parsed test frame.

/** ACK requirement of a data element: a = ACK, n = NACK, x = don't care. */
export type Ack = 'a' | 'n' | 'x';
export type CondType = 'S' | 'Sr' | 'P';
export type CmpOp = 'eq' | 'ne' | 'gt' | 'ge' | 'lt' | 'le' | 'in';
export type NumFmt = 'dec' | 'hex' | 'bin';
export type OrFmt = 'ascii' | 'hex';
/** How often an optional group may occur: ? at most once (0 or 1), * any number of times (0 or more). */
export type GroupQ = '?' | '*';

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
/** Opening bracket of an optional group: how often it may occur, and whether frames that take it rank first. */
export interface OpenEl { id: number; t: '('; q: GroupQ; prefer: boolean }
export interface CloseEl { id: number; t: ')' }

export type DataEl = ByteEl | AnyEl | CmpEl | OrEl;
export type MarkEl = OpenEl | CloseEl;
export type PatEl = CondEl | MarkEl | DataEl;
export type Pattern = PatEl[];

/** Inclusive range of selected pattern indices. */
export type SelRange = [number, number];

/** One byte of a byte pattern: matches when (byte & m) === v. */
export interface BytePat { m: number; v: number }

/** A test frame byte; v and nack are null for an incomplete byte (written ??). */
export interface FrameByte { v: number | null; nack: boolean | null; role: 'addr' | 'r' | 'w'; i: number }
export type FrameEvent = { t: CondType } | { t: 'B'; b: FrameByte };
export interface Frame { ev: FrameEvent[]; bytes: FrameByte[] }

export interface MatchResult {
  ok: boolean;
  /** On a match: how many preferred groups were not taken (0 is best). */
  rank: number;
  /** On a match: the preferred groups that were not taken (index of their opening bracket). */
  missed: number[];
  /** On a match: the [start, end) range of frame events each pattern index consumed; absent in groups not taken. */
  spans: Record<number, [number, number]>;
  /** Furthest point reached (frame event index, pattern index) when the match failed. */
  fail: { fi: number; pi: number } | null;
}
