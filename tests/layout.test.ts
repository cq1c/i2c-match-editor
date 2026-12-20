// Layout hit testing: ACK cells, item lookup and the reach used for the + button hover intent.
import { expect, it } from 'vitest';
import { DEFPAT } from '../src/core';
import { CW, PAD, hitAt, indexAtX, layout, nearItem } from '../src/waveform';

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
