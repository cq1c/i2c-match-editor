// Editor state and operations: pattern, selection, undo / redo, clipboard, optional groups, the floating menu's form,
// test frame. Created once in App.vue and shared with the components through provide / inject.
import { computed, inject, provide, reactive, ref, shallowRef, type InjectionKey } from 'vue';
import {
  DEFPAT, SAMPLES, bitStr, clone, encodeInts, hx, isData, isMark, isSampleKey, isStartType, matchFrame, mkAny, mkB, mkC,
  mkClose, mkCmp, mkOpen, mkOr, nBytes, normStarts, parseFrame, parsePat, partners, sanitize, structErr, validate,
  type Ack, type CmpOp, type GroupQ, type NumFmt, type OpenEl, type OrFmt, type PatEl, type Pattern, type SampleKey,
  type SelRange,
} from '../core';
import { layout } from '../waveform';

export type PopState = { mode: 'edit' } | { mode: 'insert'; pos: number };
export type FormTab = 'quick' | 'byte' | 'any' | 'cmp' | 'or' | 'group';
export type ByteFmt = 'hex' | 'ascii' | 'bin' | 'int';

/** Fields of the floating menu. */
export interface EditForm {
  tab: FormTab;
  /** byte tab; wrap = 「包含 ASCII 字符串」: an any ×n before and after the bytes */
  fmt: ByteFmt; val: string; wrap: boolean;
  /** any tab: 1–255 or n */
  anyN: string;
  /** cmp tab */
  op: CmpOp; cv: string; cv2: string; clen: number; csg: boolean; cbe: boolean; cfmt: NumFmt;
  /** or tab */
  orFmt: OrFmt; orVal: string;
  ack: Ack;
  /** quick tab: slave address and R/W */
  qa: string; qrw: 'w' | 'r' | 'x';
}

export function createEditor() {
  const S = reactive({
    pat: DEFPAT() as Pattern,
    sample: 'eeprom' as SampleKey | 'custom',
    ftxt: SAMPLES.eeprom.txt,
  });
  const ui = reactive({
    sel: null as SelRange | null,
    hov: null as number | null,
    pop: null as PopState | null,
    /** test frame text being edited (applied with applyFrame) */
    draft: S.ftxt,
    ferr: '',
    /** transient status message */
    msg: '',
    /** "copied" notes next to the WaveJSON / JSON buttons */
    wcp: '',
    cp: '',
    /** error shown in the floating menu */
    perr: '',
  });
  const fm = reactive<EditForm>({
    tab: 'byte', fmt: 'hex', val: '', wrap: false, anyN: 'n', op: 'in', cv: '-400', cv2: '1250', clen: 2, csg: true, cbe: true,
    cfmt: 'dec', orFmt: 'ascii', orVal: 'OK|ERR', ack: 'a', qa: '0x50', qrw: 'x',
  });
  /** Set by WaveformPanel; used to place the floating menu and to scroll the selection into view. */
  const canvasEl = shallowRef<HTMLCanvasElement | null>(null);
  const scrollerEl = shallowRef<HTMLElement | null>(null);

  const frame = computed(() => {
    try { return parseFrame(S.ftxt); } catch { return parseFrame(SAMPLES.eeprom.txt); }
  });
  const lay = computed(() => layout(S.pat));
  const res = computed(() => {
    try { return matchFrame(S.pat, frame.value); } catch { return null; }
  });

  let flashTimer = 0;
  const flash = (m: string) => {
    ui.msg = m;
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => { ui.msg = ''; }, 4000) as unknown as number;
  };

  // history
  const HIST: string[] = [], FUT: string[] = [];
  const hn = ref(0), fn = ref(0);
  const canUndo = computed(() => hn.value > 0), canRedo = computed(() => fn.value > 0);
  const snap = () => JSON.stringify({ pat: S.pat, sel: ui.sel });
  const commit = () => {
    HIST.push(snap());
    if (HIST.length > 100) HIST.shift();
    FUT.length = 0; hn.value = HIST.length; fn.value = 0;
  };
  const restore = (s: string) => {
    const o = JSON.parse(s) as { pat: Pattern; sel: SelRange | null };
    S.pat = o.pat; ui.sel = o.sel; ui.pop = null;
  };
  const undo = () => {
    if (!HIST.length) return;
    FUT.push(snap()); restore(HIST.pop()!); hn.value = HIST.length; fn.value = FUT.length;
  };
  const redo = () => {
    if (!FUT.length) return;
    HIST.push(snap()); restore(FUT.pop()!); hn.value = HIST.length; fn.value = FUT.length;
  };

  /**
   * Applies f to a copy of the pattern. The result is normalised (S / Sr by position) and rejected when it breaks
   * the structure (I2C, brackets, optional groups). f may return the new selection (null clears it, undefined keeps it).
   */
  const edit = (f: (p: Pattern) => SelRange | null | void, note = ''): boolean => {
    const np = S.pat.map(e => ({ ...e })), r = f(np), notes = normStarts(np), er = structErr(np);
    if (er) { ui.perr = er; flash('未修改：' + er); return false; }
    commit();
    S.pat = np;
    if (r !== undefined) ui.sel = r && np.length ? [Math.min(r[0], np.length - 1), Math.min(r[1], np.length - 1)] : null;
    ui.perr = '';
    if (note) notes.unshift(note);
    if (notes.length) flash(notes.join('；'));
    return true;
  };

  // operations on the pattern
  const sel = (): SelRange | null => (ui.sel ? [ui.sel[0], ui.sel[1]] : null);
  const toggleAck = (i: number) => {
    const el = S.pat[i];
    if (!el || !isData(el)) return;
    edit(p => { const e = p[i]; if (isData(e)) e.ack = ({ a: 'n', n: 'x', x: 'a' } as const)[e.ack]; });
  };
  const setAckSel = (m: Ack) => {
    const s = sel();
    if (s) edit(p => { for (let k = s[0]; k <= s[1]; k++) { const e = p[k]; if (isData(e)) e.ack = m; } });
  };
  /** Cycles bit k (0 = MSB) of the selected byte through 0 -> 1 -> x. */
  const setBit = (k: number) => {
    const s = sel();
    if (!s) return;
    edit(p => {
      const e = p[s[0]];
      if (e.t !== 'B') return;
      const b = 1 << (7 - k), st = e.m & b ? (e.v & b ? 1 : 0) : 2, nx = (st + 1) % 3;
      e.m = nx === 2 ? e.m & ~b : e.m | b;
      e.v = nx === 1 ? e.v | b : e.v & ~b;
    });
  };
  /** Deletes the selection; a deleted bracket takes its partner with it (the group's contents stay). */
  const del = () => {
    const s = sel();
    if (!s) return;
    let pair: Map<number, number>;
    try { pair = partners(S.pat); } catch { pair = new Map(); }
    const gone = new Set<number>();
    for (let k = s[0]; k <= s[1]; k++) {
      gone.add(k);
      if (isMark(S.pat[k]) && pair.has(k)) gone.add(pair.get(k)!);
    }
    if (edit(p => { for (const k of [...gone].sort((a, b) => b - a)) p.splice(k, 1); return null; })) ui.pop = null;
  };

  let CLIP: PatEl[] | null = null;
  const hasClip = () => !!CLIP;
  const copy = () => {
    const s = sel();
    if (!s) return;
    CLIP = S.pat.slice(s[0], s[1] + 1).map(e => ({ ...e }));
    navigator.clipboard?.writeText(JSON.stringify({ i2cPattern: CLIP })).catch(() => {});
    flash(`已复制 ${CLIP.length} 项`);
  };
  const cut = () => { copy(); del(); };
  /** Inserts after the selection, or before the final P, or at the end. */
  const pasteEls = (els: PatEl[] | null) => {
    if (!els || !els.length) return;
    const s = sel(), n = S.pat.length, pos = s ? s[1] + 1 : n && S.pat[n - 1].t === 'P' ? n - 1 : n;
    if (edit(p => { p.splice(pos, 0, ...els.map(clone)); return [pos, pos + els.length - 1]; })) {
      flash(`已粘贴 ${els.length} 项`);
      openEdit();
    }
  };
  const paste = () => (CLIP ? pasteEls(CLIP) : flash('剪贴板里没有匹配项，可先复制或用 Ctrl+V 粘贴复制过的 JSON'));
  /** Pastes {"i2cPattern": [...]} text from the system clipboard; false when the text is not such a pattern. */
  const pasteJSON = (text: string): boolean => {
    let o: unknown;
    try { o = JSON.parse(text); } catch { return false; }
    const arr = (o as { i2cPattern?: unknown } | null)?.i2cPattern;
    if (!Array.isArray(arr)) return false;
    try {
      const els = arr.map(sanitize);
      els.forEach(validate);
      pasteEls(els);
    } catch (e) {
      flash('粘贴失败：' + (e as Error).message);
    }
    return true;
  };
  const replaceSel = (els: PatEl[]) => {
    const s = sel();
    if (!s) return false;
    return edit(p => { p.splice(s[0], s[1] - s[0] + 1, ...els); return [s[0], s[0] + els.length - 1]; });
  };
  // An inserted start (S / Sr) is always followed by an address placeholder byte (xxxxxxx0, write, ACK): a start needs
  // at least one byte after it, and without one, a start inserted before another start (such as the Sr that opens an
  // optional group) would be merged with it by normStarts, and the group would lose its Sr. S or Sr follows position.
  const insertAt = (pos: number, els: PatEl[]) => {
    const last = els[els.length - 1], gap = !!last && isStartType(last.t);
    return edit(
      p => {
        p.splice(pos, 0, ...els, ...(gap ? [mkB(0, 1, 'a')] : []));
        return gap ? [pos + els.length, pos + els.length] : [pos, pos + els.length - 1];
      },
      gap ? '已在起始之后插入地址占位字节 xxxxxxx0，可直接填写地址' : '',
    );
  };

  // optional groups
  /** Wraps the selection in an optional group (at most once, not preferred), selects its bracket and opens the group menu. */
  const wrapGroup = () => {
    const s = sel();
    if (!s) return;
    if (edit(p => { p.splice(s[1] + 1, 0, mkClose()); p.splice(s[0], 0, mkOpen('?', false)); return [s[0], s[0]]; })) openEdit();
  };
  /** Index of the opening bracket of the group that bracket i belongs to. */
  const groupOpen = (i: number): number | null => {
    const el = S.pat[i];
    if (!el || !isMark(el)) return null;
    if (el.t === '(') return i;
    try { return partners(S.pat).get(i) ?? null; } catch { return null; }
  };
  /** Selects the group opened at index open (its text in the 「可选组」 row was clicked) and opens the group menu. */
  const pickGroup = (open: number) => {
    ui.hov = null;
    ui.sel = [open, open];
    openEdit();
  };
  const setGroup = (o: { q?: GroupQ; prefer?: boolean }) => {
    const s = sel(), open = s && s[0] === s[1] ? groupOpen(s[0]) : null;
    if (open === null) return;
    edit(p => { Object.assign(p[open] as OpenEl, o); });
  };
  const ungroup = () => {
    const s = sel(), open = s && s[0] === s[1] ? groupOpen(s[0]) : null;
    if (open === null) return;
    const close = partners(S.pat).get(open)!;
    if (edit(p => { p.splice(close, 1); p.splice(open, 1); return null; })) ui.pop = null;
  };

  // floating menu: form -> elements
  const build = (): PatEl[] => {
    const ack = fm.ack;
    if (fm.tab === 'byte') {
      const bytes = fm.fmt === 'int'
        ? encodeInts(fm.val).map(v => mkB(v, 255, ack))
        : parsePat(fm.fmt, fm.val).map(q => mkB(q.v, q.m, ack));
      return fm.wrap ? [mkAny('n', 'x'), ...bytes, mkAny('n', 'x')] : bytes;
    }
    let e: PatEl;
    if (fm.tab === 'any') {
      const t = String(fm.anyN).trim().toLowerCase();
      e = mkAny(t === 'n' || t === '*' ? 'n' : /^\d+$/.test(t) ? +t : NaN, ack);
    } else if (fm.tab === 'cmp') {
      e = mkCmp({ len: +fm.clen, op: fm.op, fmt: fm.cfmt, val: fm.cv, val2: fm.cv2, signed: fm.csg, be: fm.cbe, ack });
    } else e = mkOr(fm.orVal, fm.orFmt, ack);
    validate(e);
    return [e];
  };
  const put = (els: PatEl[] | null) => {
    if (!els) return;
    const p = ui.pop;
    if (p && p.mode === 'insert' ? insertAt(p.pos, els) : replaceSel(els)) openEdit();
  };
  const applyForm = () => {
    try { put(build()); } catch (e) { ui.perr = (e as Error).message; }
  };

  /** Quick inserts: label, tooltip and builder (null = only switches the form). */
  const QK: [string, string, () => PatEl[] | null][] = [
    ['起始（S / Sr 自动）', '空闲处是 S，事务中间是 Sr；后面自动补地址占位字节', () => [mkC('S')]],
    ['停止 P', '', () => [mkC('P')]],
    ['任意 ×n', '任意个字节，应答任意', () => [mkAny('n', 'x')]],
    ['任意 1 字节 NACK', '', () => [mkAny(1, 'n')]],
    ['CR LF', '', () => [mkB(13), mkB(10)]],
    ['s16 区间', '两个字节当有符号数，在 -400 到 1250 之间', () => [mkCmp({ len: 2, op: 'in', signed: true, val: '-400', val2: '1250' })]],
    ['或：OK | ERR', '', () => [mkOr('OK|ERR')]],
    ['ASCII 字符串…', '', () => { fm.tab = 'byte'; fm.fmt = 'ascii'; fm.val = ''; fm.wrap = false; return null; }],
    ['包含 ASCII 字符串…', '前后各一个任意 ×n', () => { fm.tab = 'byte'; fm.fmt = 'ascii'; fm.val = ''; fm.wrap = true; return null; }],
    ['可选 restart 读（优先）', '(Sr xxxxxxx1 *n·*)?优先：有 restart 读的帧先用', () => [mkOpen('?', true), mkC('Sr'), mkB(1, 1, 'a'), mkAny('n', 'x'), mkClose()]],
    ['从机地址', '下面填的 7 位地址', () => {
      const t = fm.qa.trim().replace(/^0x/i, ''), a = /^[0-9a-f]{1,2}$/i.test(t) ? parseInt(t, 16) : -1;
      if (a < 0 || a > 127) throw new Error('7 位地址须在 0x00–0x7F');
      return [mkB((a << 1) | (fm.qrw === 'r' ? 1 : 0), fm.qrw === 'x' ? 0xFE : 0xFF, 'a')];
    }],
  ];
  const quick = (k: number) => {
    try { put(QK[k][2]()); } catch (e) { ui.perr = (e as Error).message; }
  };

  /** Opens the floating menu for the selection, with the form filled from it; a single selected bracket opens the group menu. */
  const openEdit = () => {
    const s = sel();
    if (!s) return;
    ui.perr = '';
    fm.wrap = false;
    if (s[0] === s[1] && isMark(S.pat[s[0]])) {
      fm.tab = 'group';
      ui.pop = { mode: 'edit' };
      return;
    }
    const data = S.pat.slice(s[0], s[1] + 1).filter(isData);
    const first = data[0];
    fm.ack = first ? first.ack : 'a';
    const nb = data.reduce((t, e) => t + nBytes(e), 0);
    if (nb >= 1 && nb <= 8) fm.clen = nb;
    const bytes = data.flatMap(e => (e.t === 'B' ? [e] : []));
    const one = data.length === 1 ? data[0] : null;
    if (data.length && bytes.length === data.length) {
      fm.tab = 'byte';
      if (bytes.every(e => e.m === 255)) {
        const pr = bytes.length > 1 && bytes.every(e => e.v >= 32 && e.v < 127 && e.v !== 92);
        fm.fmt = pr ? 'ascii' : 'hex';
        fm.val = pr ? String.fromCharCode(...bytes.map(e => e.v)) : bytes.map(e => hx(e.v)).join(' ');
      } else {
        fm.fmt = 'bin';
        fm.val = bytes.map(e => bitStr(e.v, e.m)).join(' ');
      }
    } else if (one && one.t === 'cmp') {
      Object.assign(fm, { tab: 'cmp', op: one.op, cv: one.val, cv2: one.val2, clen: one.len, csg: one.signed, cbe: one.be, cfmt: one.fmt });
    } else if (one && one.t === 'or') {
      Object.assign(fm, { tab: 'or', orFmt: one.fmt, orVal: one.alts });
    } else {
      fm.tab = 'any';
      fm.anyN = data.some(e => e.t === 'any' && e.n === 'n') || !nb ? 'n' : String(nb);
    }
    ui.pop = { mode: 'edit' };
  };
  const openInsert = (pos: number) => {
    ui.perr = ''; fm.tab = 'quick'; fm.ack = 'a'; fm.wrap = false;
    ui.pop = { mode: 'insert', pos };
  };
  const closePop = () => { ui.pop = null; };

  /** Keyboard selection: moves (or with ext extends) the selection by dx and scrolls it into view. */
  const moveSel = (dx: number, ext: boolean) => {
    const n = S.pat.length;
    if (!n) return;
    let s = sel() || [0, 0];
    if (ext) s[1] = Math.max(s[0], Math.min(n - 1, s[1] + dx));
    else { const a = Math.max(0, Math.min(n - 1, s[0] + dx)); s = [a, a]; }
    ui.sel = s;
    openEdit();
    const it = lay.value.items[s[1]], sc = scrollerEl.value;
    if (it && sc && (it.x < sc.scrollLeft || it.x + it.w > sc.scrollLeft + sc.clientWidth)) sc.scrollLeft = it.x - 40;
  };

  // test frame
  const pickSample = (k: string) => {
    if (!isSampleKey(k)) { S.sample = 'custom'; return; }
    S.sample = k; S.ftxt = SAMPLES[k].txt; ui.draft = S.ftxt; ui.ferr = '';
  };
  const applyFrame = () => {
    try { parseFrame(ui.draft); S.ftxt = ui.draft; S.sample = 'custom'; ui.ferr = ''; } catch (e) { ui.ferr = (e as Error).message; }
  };
  const copyText = async (t: string, k: 'wcp' | 'cp') => {
    try { await navigator.clipboard.writeText(t); ui[k] = '已复制'; } catch { ui[k] = '剪贴板不可用，请手动选择文本'; }
  };

  return {
    S, ui, fm, canvasEl, scrollerEl, frame, lay, res,
    flash, undo, redo, canUndo, canRedo,
    sel, toggleAck, setAckSel, setBit, del, copy, cut, paste, pasteJSON, hasClip,
    wrapGroup, groupOpen, pickGroup, setGroup, ungroup,
    QK, quick, applyForm, openEdit, openInsert, closePop, moveSel,
    pickSample, applyFrame, copyText,
  };
}

export type Editor = ReturnType<typeof createEditor>;

const EditorKey: InjectionKey<Editor> = Symbol('editor');

/** Creates the editor and provides it to descendants. Call once, in App.vue. */
export function provideEditor(): Editor {
  const editor = createEditor();
  provide(EditorKey, editor);
  return editor;
}

export function useEditor(): Editor {
  const editor = inject(EditorKey);
  if (!editor) throw new Error('useEditor() called outside of App');
  return editor;
}
