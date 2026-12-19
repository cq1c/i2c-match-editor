// Matcher / parser checks. Usage: node tools/match-check.mjs [index.html]
import assert from 'node:assert/strict';
import { loadCore } from './load-core.mjs';

const file = process.argv[2] || new URL('../index.html', import.meta.url).pathname;
const C = loadCore(file, ['SAMPLES', 'parseFrame', 'parsePat', 'encodeInts', 'matchFrame', 'DEFPAT', 'exprText', 'toCfg',
  'normStarts', 'structErr', 'mkB', 'mkC', 'mkAny', 'mkCmp', 'mkOr', 'cmpOk']);
const frame = k => C.parseFrame(C.SAMPLES[k].txt);
const t = (name, fn) => { fn(); console.log('✓', name); };

t('default pattern matches the EEPROM sample', () => {
  const pat = C.DEFPAT(), r = C.matchFrame(pat, frame('eeprom'));
  assert.equal(r.ok, true);
  assert.equal(C.exprText(pat), "S 1010000x (u16BE < 0x0100) *n ('ID=' | 'SN=') 'SN' *n 0D 0A·* P");
});
t('default pattern fails the sensor sample at the address byte', () => {
  const r = C.matchFrame(C.DEFPAT(), frame('sensor'));
  assert.equal(r.ok, false);
  assert.equal(r.fail.pi, 1);
});
t('repeated-start read with signed range matches the sensor sample', () => {
  const pat = [C.mkC('S'), C.mkB(0x90, 0xFE), C.mkB(0), C.mkC('Sr'), C.mkB(0x91),
    C.mkCmp({ len: 2, op: 'in', signed: true, val: '-400', val2: '1250' }), C.mkAny('n', 'x'), C.mkC('P')];
  assert.equal(C.matchFrame(pat, frame('sensor')).ok, true);
});
t('NACK on the address byte', () => {
  assert.equal(C.matchFrame([C.mkC('S'), C.mkAny(1, 'n'), C.mkC('P')], frame('nack')).ok, true);
  assert.equal(C.matchFrame([C.mkC('S'), C.mkAny(1, 'a'), C.mkC('P')], frame('nack')).ok, false);
});
t('bit pattern 10010xx1 -> mask F9, value 91', () => {
  assert.deepEqual(C.parsePat('bin', '10010xx1'), [{ m: 0xF9, v: 0x91 }]);
});
t('hex with wildcard nibble', () => {
  assert.deepEqual(C.parsePat('hex', '4? 0D'), [{ m: 0xF0, v: 0x40 }, { m: 0xFF, v: 0x0D }]);
});
t('integer sequence encoding', () => {
  assert.deepEqual(C.encodeInts('u16:0x1234 i8:-2 65 u32le:7 i16:0xFF38'), [0x12, 0x34, 0xFE, 0x41, 7, 0, 0, 0, 0xFF, 0x38]);
  assert.throws(() => C.encodeInts('u8:300'));
});
t('s16 two\'s complement compare', () => {
  assert.equal(C.cmpOk(C.mkCmp({ len: 2, op: 'eq', fmt: 'hex', signed: true, val: 'FF38' }), [0xFF, 0x38]), true);
  assert.equal(C.cmpOk(C.mkCmp({ len: 2, op: 'lt', fmt: 'dec', signed: true, val: '0' }), [0xFF, 0x38]), true);
});
t('S / Sr follow position; back-to-back starts merge', () => {
  const a = [C.mkC('S'), C.mkC('S'), C.mkB(0x91), C.mkC('P')];
  C.normStarts(a); assert.equal(C.exprText(a), 'S 91 P');
  const b = [C.mkC('Sr'), C.mkB(0x91), C.mkC('S'), C.mkB(0x91), C.mkC('P')];
  C.normStarts(b); assert.equal(C.exprText(b), 'S 91 Sr 91 P');
});
t('I2C structure rules', () => {
  assert.ok(C.structErr([C.mkC('S'), C.mkC('P')]));
  assert.ok(C.structErr([C.mkB(1)]));
  assert.ok(C.structErr([C.mkC('S'), C.mkB(1), C.mkC('P'), C.mkB(2)]));
  assert.equal(C.structErr([C.mkC('S'), C.mkB(1), C.mkC('Sr'), C.mkB(2), C.mkC('P')]), null);
});
t('JSON config carries mask/match for byte items', () => {
  const cfg = C.toCfg(C.DEFPAT());
  assert.equal(cfg.pattern[1].mask, 'FE');
  assert.equal(cfg.pattern[1].value, 'A0');
  assert.equal(cfg.pattern[4].type, 'or');
});
console.log('all match checks passed');
