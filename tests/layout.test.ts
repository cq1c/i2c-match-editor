// Layout hit testing: ACK cells, item lookup, the reach used for the + button hover intent, and group brackets.
import { expect, it } from 'vitest';
import { DEFPAT, mkAny, mkB, mkC, mkClose, mkOpen } from '../src/core';
import { CW, PAD, hitAt, indexAtX, layout, nearItem, selX } from '../src/waveform';

const { items } = layout(DEFPAT());

it('nearItem covers the item itself and `reach` px on both sides', () => {
  const t = items[1];
  expect(nearItem(items, 1, t.x + t.w / 2, 0)).toBe(true);
  expect(nearItem(items, 1, t.x - 1, 0)).toBe(false);
  expect(nearItem(items, 1, t.x - 10, 10)).toBe(true);
  expect(nearItem(items, 1, t.x - 11, 10)).toBe(false);
  expect(nearItem(items, 1, t.x + t.w + 9, 10)).toBe(true);
  expect(nearItem(items, 1, t.x + t.w + 10, 10)).toBe(false);
  expect(nearItem(items, 99, t.x, 10)).toBe(false);
});

it('the first item starts after PAD and the ACK cell is the last cell of a byte', () => {
  expect(items[0].x).toBe(PAD);
  const b = items.find(t => t.bytes.length)!;
  expect(hitAt(items, b.x + 8 * CW + 4, 100)?.ack).toBe(true);
  expect(hitAt(items, b.x + 4 * CW, 100)?.ack).toBe(false);
  expect(indexAtX(items, 0)).toBe(0);
});

const grouped = () => [mkC('S'), mkOpen(), mkB(0xA0), mkB(0x10), mkClose(), mkAny('n', 'x'), mkC('P')];

it('brackets take no width and are never hit; the byte after a bracketed start is still an address', () => {
  const lay = layout(grouped()), its = lay.items;
  expect(its[1].w).toBe(0);
  expect(its[2].x).toBe(its[1].x);
  expect(its[5].x).toBe(its[3].x + its[3].w);
  expect(its[2].addr).toBe(true);
  expect(lay.groups).toEqual([{ open: 1, close: 4 }]);
  expect(hitAt(its, its[1].x + 3, 60)).toMatchObject({ it: { i: 2 }, ack: false });
  expect(indexAtX(its, its[1].x)).toBe(2);
});

it('selX: a selected bracket spans the whole group, anything else spans its two ends', () => {
  const lay = layout(grouped()), its = lay.items, grp: [number, number] = [its[2].x, its[3].x + its[3].w];
  expect(selX(lay, [1, 1])).toEqual(grp);
  expect(selX(lay, [4, 4])).toEqual(grp);
  expect(selX(lay, [3, 5])).toEqual([its[3].x, its[5].x + its[5].w]);
  expect(selX(lay, null)).toBeNull();
});
