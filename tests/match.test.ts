// Parser / match engine / model checks (ported from tools/match-check.mjs).
import { describe, expect, it } from 'vitest';
import {
  DEFPAT, SAMPLES, cmpOk, encodeInts, exprText, failReason, matchFrame, mkAny, mkB, mkC, mkClose, mkCmp, mkOpen, normStarts,
  parseFrame, parsePat, sanitize, structErr, toCfg, type Pattern, type SampleKey,
} from '../src/core';

const frame = (k: SampleKey) => parseFrame(SAMPLES[k].txt);

describe('match engine', () => {
  it('default pattern matches the EEPROM sample', () => {
    const pat = DEFPAT(), r = matchFrame(pat, frame('eeprom'));
    expect(r.ok).toBe(true);
    expect(exprText(pat)).toBe("S 1010000x (u16BE < 0x0100) *n ('ID=' | 'SN=') 'SN' *n 0D 0A·* P");
  });
  it('default pattern fails the sensor sample at the address byte', () => {
    const r = matchFrame(DEFPAT(), frame('sensor'));
    expect(r.ok).toBe(false);
    expect(r.fail?.pi).toBe(1);
  });
  it('repeated-start read with signed range matches the sensor sample', () => {
    const pat = [mkC('S'), mkB(0x90, 0xFE), mkB(0), mkC('Sr'), mkB(0x91),
      mkCmp({ len: 2, op: 'in', signed: true, val: '-400', val2: '1250' }), mkAny('n', 'x'), mkC('P')];
    expect(matchFrame(pat, frame('sensor')).ok).toBe(true);
  });
  it('NACK on the address byte', () => {
    expect(matchFrame([mkC('S'), mkAny(1, 'n'), mkC('P')], frame('nack')).ok).toBe(true);
    expect(matchFrame([mkC('S'), mkAny(1, 'a'), mkC('P')], frame('nack')).ok).toBe(false);
  });
  it("s16 two's complement compare", () => {
    expect(cmpOk(mkCmp({ len: 2, op: 'eq', fmt: 'hex', signed: true, val: 'FF38' }), [0xFF, 0x38])).toBe(true);
    expect(cmpOk(mkCmp({ len: 2, op: 'lt', fmt: 'dec', signed: true, val: '0' }), [0xFF, 0x38])).toBe(true);
  });
  it('failure reason names the item and the frame position', () => {
    const r = matchFrame(DEFPAT(), frame('sensor'));
    expect(failReason(DEFPAT(), frame('sensor'), r.fail!)).toBe('第 2 项「1010000x · ACK」在帧的 #0（90） 处对不上');
  });
});

describe('optional groups', () => {
  /** S *n·* (Sr xxxxxxx1 *n·*)?优先 P: any frame, frames with a restart read first. */
  const preferRestart = (): Pattern =>
    [mkC('S'), mkAny('n', 'x'), mkOpen('?', true), mkC('Sr'), mkB(1, 1), mkAny('n', 'x'), mkClose(), mkC('P')];
  it('a preferred group that is taken ranks 0, a fallback ranks 1', () => {
    expect(exprText(preferRestart())).toBe('S *n·* (Sr xxxxxxx1 *n·*)?优先 P');
    expect(matchFrame(preferRestart(), frame('restart'))).toMatchObject({ ok: true, rank: 0, missed: [] });
    expect(matchFrame(preferRestart(), frame('read'))).toMatchObject({ ok: true, rank: 1, missed: [2] });
  });
  it('items inside a group not taken have no span', () => {
    const r = matchFrame(preferRestart(), frame('write'));
    expect(r.ok).toBe(true);
    expect(r.spans[1]).toEqual([1, 4]);
    expect(r.spans[3]).toBeUndefined();
  });
  it('? takes a group at most once, * any number of times', () => {
    const pat = (q: '?' | '*') => [mkC('S'), mkB(0xA0), mkOpen(q), mkB(0x55), mkClose(), mkC('P')];
    const F = parseFrame('S A0 55 55 P');
    expect(matchFrame(pat('?'), F).ok).toBe(false);
    expect(matchFrame(pat('*'), F).ok).toBe(true);
    expect(matchFrame(pat('*'), parseFrame('S A0 P')).ok).toBe(true);
  });
  it('an incomplete byte (??) only matches don\'t care', () => {
    const F = parseFrame('S A0 ?? P');
    expect(F.bytes[1]).toMatchObject({ v: null, nack: null });
    expect(matchFrame([mkC('S'), mkB(0xA0), mkAny(1, 'x'), mkC('P')], F).ok).toBe(true);
    expect(matchFrame([mkC('S'), mkB(0xA0), mkAny(1, 'a'), mkC('P')], F).ok).toBe(false);
    expect(matchFrame([mkC('S'), mkB(0xA0), mkB(0, 0, 'x'), mkC('P')], F).ok).toBe(false);
  });
});

describe('parsers', () => {
  it('bit pattern 10010xx1 -> mask F9, value 91', () => {
    expect(parsePat('bin', '10010xx1')).toEqual([{ m: 0xF9, v: 0x91 }]);
  });
  it('hex with wildcard nibble', () => {
    expect(parsePat('hex', '4? 0D')).toEqual([{ m: 0xF0, v: 0x40 }, { m: 0xFF, v: 0x0D }]);
  });
  it('integer sequence encoding', () => {
    expect(encodeInts('u16:0x1234 i8:-2 65 u32le:7 i16:0xFF38')).toEqual([0x12, 0x34, 0xFE, 0x41, 7, 0, 0, 0, 0xFF, 0x38]);
    expect(() => encodeInts('u8:300')).toThrow();
  });
  it('test frame roles and NACK marks', () => {
    const f = frame('sensor');
    expect(f.bytes.map(b => b.role)).toEqual(['addr', 'w', 'addr', 'r', 'r', 'r', 'r']);
    expect(f.bytes.at(-1)?.nack).toBe(true);
    expect(() => parseFrame('S P')).toThrow();
  });
});

describe('structure', () => {
  it('S / Sr follow position; back-to-back starts merge', () => {
    const a = [mkC('S'), mkC('S'), mkB(0x91), mkC('P')];
    normStarts(a);
    expect(exprText(a)).toBe('S 91 P');
    const b = [mkC('Sr'), mkB(0x91), mkC('S'), mkB(0x91), mkC('P')];
    normStarts(b);
    expect(exprText(b)).toBe('S 91 Sr 91 P');
    const c = [mkC('S'), mkB(0xA0), mkOpen('*'), mkC('S'), mkAny('n', 'x'), mkClose(), mkC('P')];
    normStarts(c);
    expect(exprText(c)).toBe('S A0 (Sr *n·*)* P');
  });
  it('I2C structure rules', () => {
    expect(structErr([mkC('S'), mkC('P')])).toBeTruthy();
    expect(structErr([mkB(1)])).toBeTruthy();
    expect(structErr([mkC('S'), mkB(1), mkC('P'), mkB(2)])).toBeTruthy();
    expect(structErr([mkC('S'), mkB(1), mkC('Sr'), mkB(2), mkC('P')])).toBeNull();
  });
  it('group rules: paired, not nested, not empty, and every take / skip combination is valid I2C', () => {
    expect(structErr([mkC('S'), mkOpen(), mkB(1), mkC('P')])).toContain('没有右括号');
    expect(structErr([mkC('S'), mkOpen(), mkOpen(), mkB(1), mkClose(), mkClose(), mkC('P')])).toContain('不能嵌套');
    expect(structErr([mkC('S'), mkB(1), mkOpen(), mkAny('n'), mkClose(), mkC('P')])).toContain('只有「任意 ×n」');
    expect(structErr([mkC('S'), mkOpen(), mkB(1), mkClose(), mkC('P')])).toBe('第 1 个可选组不取时，第 5 项：起始之后至少要有一个字节');
    expect(structErr([mkC('S'), mkB(1), mkOpen('*'), mkC('Sr'), mkB(2), mkClose(), mkC('P')])).toBeNull();
  });
});

describe('output', () => {
  it('JSON config carries mask/match for byte items', () => {
    const cfg = toCfg(DEFPAT());
    expect(cfg.pattern[1].mask).toBe('FE');
    expect(cfg.pattern[1].value).toBe('A0');
    expect(cfg.pattern[4].type).toBe('or');
  });
  it('JSON config writes a group as ( … ) items', () => {
    const cfg = toCfg([mkC('S'), mkB(0x90), mkOpen('*', true), mkC('Sr'), mkB(0x91), mkClose(), mkC('P')]);
    expect(cfg.expression).toBe('S 90 (Sr 91)*优先 P');
    expect(cfg.pattern[2]).toEqual({ type: '(', repeat: '*', prefer: true });
    expect(cfg.pattern[5]).toEqual({ type: ')' });
  });
  it('clipboard elements are sanitised', () => {
    expect(sanitize({ t: 'B', v: 0x1A5, m: 0xFF, ack: 'bogus' })).toMatchObject({ t: 'B', v: 0xA5, m: 0xFF, ack: 'a' });
    expect(sanitize({ t: 'any', n: 999 })).toMatchObject({ t: 'any', n: 255 });
    expect(sanitize({ t: '(', q: '*' })).toMatchObject({ t: '(', q: '*', prefer: false });
    expect(() => sanitize({ t: 'nope' })).toThrow();
  });
});
