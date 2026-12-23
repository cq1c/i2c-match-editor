// Page-wide keyboard shortcuts and clipboard paste for the editor.
// With text selected on the page (say, part of the expression line), Ctrl+C / X are left to the browser and copy that
// text; a pointer down on the canvas or on a group label clears the text selection (WaveformPanel).
import { onBeforeUnmount, onMounted } from 'vue';
import type { Editor } from './useEditor';

const hasTextSel = () => !!globalThis.getSelection?.()?.toString();

export function shortcutHandlers(ed: Editor): { keydown: (e: KeyboardEvent) => void; paste: (e: ClipboardEvent) => void } {
  const { ui } = ed;

  const keydown = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement, typing = /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName);
    const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
    if (e.key === 'Escape') { if (ui.pop) ui.pop = null; else ui.sel = null; return; }
    if (typing) return;
    if (mod && (k === 'c' || k === 'x') && hasTextSel()) return;
    if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey) ed.redo(); else ed.undo(); }
    else if (mod && k === 'y') { e.preventDefault(); ed.redo(); }
    else if (mod && k === 'c' && ui.sel) { e.preventDefault(); ed.copy(); }
    else if (mod && k === 'x' && ui.sel) { e.preventDefault(); ed.cut(); }
    else if (mod && k === 'v' && ed.hasClip()) { e.preventDefault(); ed.paste(); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && ui.sel) { e.preventDefault(); ed.del(); }
    else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && (t === ed.canvasEl.value || ui.sel)) {
      e.preventDefault();
      ed.moveSel(e.key === 'ArrowLeft' ? -1 : 1, e.shiftKey);
    }
  };

  // Ctrl+V with nothing copied in this page: accept {"i2cPattern": [...]} from the system clipboard.
  const paste = (e: ClipboardEvent) => {
    if (/^(INPUT|TEXTAREA)$/.test((e.target as HTMLElement).tagName)) return;
    const text = e.clipboardData?.getData('text');
    if (text && ed.pasteJSON(text)) e.preventDefault();
  };

  return { keydown, paste };
}

export function useShortcuts(ed: Editor): void {
  const { keydown, paste } = shortcutHandlers(ed);
  onMounted(() => {
    addEventListener('keydown', keydown);
    addEventListener('paste', paste);
  });
  onBeforeUnmount(() => {
    removeEventListener('keydown', keydown);
    removeEventListener('paste', paste);
  });
}
