// Editor operations: wrap in an optional group, edit / ungroup it, deleting a bracket takes its partner, rejected edits,
// the quick optional restart read, the address placeholder after an inserted start, and Ctrl+C with text selected.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { exprText, mkAny, mkB, mkC, mkClose, mkOpen, type Pattern } from '../src/core';
import { createEditor } from '../src/composables/useEditor';
import { shortcutHandlers } from '../src/composables/useShortcuts';

/** Editor with its pattern replaced (the initial pattern is DEFPAT). */
const editor = (pat: Pattern) => {
  const ed = createEditor();
  ed.S.pat = pat;
  return ed;
};
const restartRead = (): Pattern => [mkC('S'), mkB(0xA0), mkB(0x10), mkC('Sr'), mkB(0xA1), mkAny('n', 'x'), mkC('P')];

describe('editor', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('wraps the selection in an optional group, edits the group, ungroups', () => {
    const ed = editor(restartRead());
    ed.ui.sel = [3, 5];
    ed.wrapGroup();
    expect(exprText(ed.S.pat)).toBe('S A0 10 (Sr A1 *n·*)? P');
    expect(ed.ui.sel).toEqual([3, 3]);
    expect(ed.fm.tab).toBe('group');
    ed.setGroup({ q: '*', prefer: true });
    expect(exprText(ed.S.pat)).toBe('S A0 10 (Sr A1 *n·*)*优先 P');
    ed.ungroup();
    expect(exprText(ed.S.pat)).toBe('S A0 10 Sr A1 *n·* P');
  });

  it('deleting one bracket deletes its partner and keeps the contents', () => {
    const ed = editor(restartRead());
    ed.ui.sel = [3, 5];
    ed.wrapGroup();
    ed.ui.sel = [7, 7];
    ed.del();
    expect(exprText(ed.S.pat)).toBe('S A0 10 Sr A1 *n·* P');
  });

  it('refuses an edit that breaks the structure and says why', () => {
    const ed = editor(restartRead());
    ed.ui.sel = [5, 5]; // a group holding only any ×n
    ed.wrapGroup();
    expect(exprText(ed.S.pat)).toBe('S A0 10 Sr A1 *n·* P');
    expect(ed.ui.perr).not.toBe('');
  });

  it('quick 「可选 restart 读（优先）」 goes before the P and can be undone', () => {
    const ed = editor([mkC('S'), mkAny('n', 'x'), mkC('P')]);
    const k = ed.QK.findIndex(([name]) => name.startsWith('可选 restart 读'));
    ed.openInsert(2);
    ed.quick(k);
    expect(exprText(ed.S.pat)).toBe('S *n·* (Sr xxxxxxx1 *n·*)?优先 P');
    ed.undo();
    expect(exprText(ed.S.pat)).toBe('S *n·* P');
  });

  it('an inserted start is always followed by an address placeholder, so a group\'s Sr is not merged away', () => {
    const ed = editor([mkC('S'), mkAny('n', 'x'), mkOpen('*', true), mkC('Sr'), mkAny('n', 'x'), mkClose(), mkC('P')]);
    ed.openInsert(2); // after any ×n, before the group
    ed.quick(0);
    expect(exprText(ed.S.pat)).toBe('S *n·* Sr xxxxxxx0 (Sr *n·*)*优先 P');
    expect(ed.ui.sel).toEqual([3, 3]);
    expect(ed.fm.tab).toBe('byte');
    ed.openInsert(ed.S.pat.length - 1); // before the P
    ed.quick(0);
    expect(exprText(ed.S.pat)).toBe('S *n·* Sr xxxxxxx0 (Sr *n·*)*优先 Sr xxxxxxx0 P');
  });

  it('「包含 ASCII 字符串」 puts an any ×n on both sides', () => {
    const ed = editor([mkC('S'), mkB(0xA0), mkC('P')]);
    ed.openInsert(2);
    ed.quick(ed.QK.findIndex(([name]) => name.startsWith('包含')));
    ed.fm.val = 'OK';
    ed.applyForm();
    expect(exprText(ed.S.pat)).toBe("S A0 *n·* 'OK' *n·* P");
  });

  it('Ctrl+C copies selected page text through the browser, and the selected items only without it', () => {
    const ed = editor(restartRead()), keys = shortcutHandlers(ed);
    ed.ui.sel = [2, 2];
    let text = 'S A0 10';
    vi.stubGlobal('getSelection', () => ({ toString: () => text }));
    const press = () => {
      let prevented = false;
      keys.keydown({ key: 'c', ctrlKey: true, metaKey: false, shiftKey: false, target: { tagName: 'BODY' },
        preventDefault: () => { prevented = true; } } as unknown as KeyboardEvent);
      return prevented;
    };
    expect(press()).toBe(false);
    expect(ed.ui.msg).toBe('');
    text = '';
    expect(press()).toBe(true);
    expect(ed.ui.msg).toBe('已复制 1 项');
  });
});
