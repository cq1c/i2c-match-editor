<script setup lang="ts">
// The waveform panel: canvas drawing plus pointer interaction (click ACK cell to cycle, drag to select with
// auto-scroll near the edges, hover for + insert buttons). Drawing itself lives in src/waveform.
// Each optional group's count is written in the 「可选组」 row under the DATA row (buttons overlaid on the canvas, as
// wide as the group); clicking one selects that group and opens the group menu.
import { computed, onBeforeUnmount, onMounted, ref, watchEffect } from 'vue';
import { GROUP_Q, exprText, groupText, isData, type OpenEl } from '../core';
import { G, H, PLUS, drawWaveform, hitAt, indexAtX, nearItem, waveJSON } from '../waveform';
import { useEditor } from '../composables/useEditor';

const ed = useEditor();
const { S, ui, lay, res, frame, canvasEl, scrollerEl } = ed;

// Redraw on every state change, and when fonts load or the colour scheme changes.
const redraw = ref(0);
watchEffect(() => {
  void redraw.value;
  const cv = canvasEl.value;
  if (cv) drawWaveform(cv, lay.value, { sel: ui.sel, hov: ui.hov, res: res.value, frame: frame.value });
}, { flush: 'post' });

const bump = () => { redraw.value++; };
const themeObserver = new MutationObserver(bump);
const darkQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
onMounted(() => {
  document.fonts?.ready.then(bump);
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  darkQuery?.addEventListener('change', bump);
});

// pointer interaction
interface Drag { a: number; x0: number; moved: boolean; ack: boolean; pt: string }
let D: Drag | null = null, raf = 0, lastX = 0;
const canvasLeft = () => canvasEl.value!.getBoundingClientRect().left;
const cx = (e: PointerEvent) => e.clientX - canvasLeft();
const cy = (e: PointerEvent) => e.clientY - canvasEl.value!.getBoundingClientRect().top;
const selTo = (i: number) => { if (D) ui.sel = [Math.min(D.a, i), Math.max(D.a, i)]; };

/** While dragging near the scroller's edges, scroll and extend the selection. */
const autoScroll = () => {
  const s = scrollerEl.value;
  if (!D || !s) return;
  const r = s.getBoundingClientRect(), edge = 48;
  let v = 0;
  if (lastX < r.left + edge) v = -Math.ceil((r.left + edge - lastX) / 3);
  else if (lastX > r.right - edge) v = Math.ceil((lastX - r.right + edge) / 3);
  if (v && D.moved && !D.ack) {
    s.scrollLeft += v;
    const i = indexAtX(lay.value.items, lastX - canvasLeft());
    if (i != null) selTo(i);
  }
  raf = requestAnimationFrame(autoScroll);
};

/**
 * Clears text selected on the page: after a click on the canvas or a group label, Ctrl+C copies the selected items
 * (with text selected, the shortcuts leave Ctrl+C to the browser).
 */
const clearTextSel = () => getSelection()?.removeAllRanges();

const onDown = (e: PointerEvent) => {
  if (e.button) return;
  clearTextSel();
  const hit = hitAt(lay.value.items, cx(e), cy(e));
  if (!hit) { ui.sel = null; ui.pop = null; return; }
  D = { a: hit.it.i, x0: e.clientX, moved: false, ack: hit.ack, pt: e.pointerType };
  lastX = e.clientX;
  if (e.pointerType !== 'mouse') return;
  e.preventDefault();
  canvasEl.value!.focus({ preventScroll: true });
  try { canvasEl.value!.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
  if (!hit.ack) {
    ui.pop = null;
    if (e.shiftKey && ui.sel) { D.a = ui.sel[0]; selTo(hit.it.i); } else ui.sel = [D.a, D.a];
  }
  raf = requestAnimationFrame(autoScroll);
};
const SWITCH_MS = 350, REACH = PLUS.gap + PLUS.d + 8;
let swTimer = 0, swTo: number | null = null;
const cancelSwitch = () => { clearTimeout(swTimer); swTimer = 0; };
const onMove = (e: PointerEvent) => {
  const X = cx(e);
  if (D) {
    lastX = e.clientX;
    if (Math.abs(e.clientX - D.x0) > 4) D.moved = true;
    if (D.pt === 'mouse' && D.moved) {
      if (D.ack) { D.ack = false; ui.pop = null; ui.sel = [D.a, D.a]; }
      const i = indexAtX(lay.value.items, X);
      if (i != null) selTo(i);
    }
    return;
  }
  const hit = hitAt(lay.value.items, X, cy(e)), i = hit ? hit.it.i : null, cur = ui.hov;
  if (i === cur) { cancelSwitch(); return; }
  // Hover intent: with + buttons showing, a pointer that strays onto a neighbour within reach of them (typically on its
  // way to a button) keeps the current item for a moment; past that reach the hover follows the pointer at once.
  if (cur != null && !ui.pop && nearItem(lay.value.items, cur, X, REACH)) {
    if (swTimer && swTo === i) return;
    cancelSwitch();
    swTo = i;
    swTimer = window.setTimeout(() => { swTimer = 0; ui.hov = swTo != null && lay.value.items[swTo] ? swTo : null; }, SWITCH_MS);
    return;
  }
  cancelSwitch();
  ui.hov = i;
};
const onUp = () => {
  if (!D) return;
  cancelAnimationFrame(raf);
  const d = D;
  D = null;
  if (!d.moved && d.ack) { ed.toggleAck(d.a); return; }
  if (d.pt !== 'mouse') {
    if (d.moved) return;
    ui.sel = [d.a, d.a];
    ui.hov = d.a;
  }
  ed.openEdit();
};
const onCancel = () => { if (D) { cancelAnimationFrame(raf); D = null; } };
const onLeave = () => { if (!D) { cancelSwitch(); ui.hov = null; } };

onBeforeUnmount(() => {
  cancelAnimationFrame(raf);
  cancelSwitch();
  themeObserver.disconnect();
  darkQuery?.removeEventListener('change', bump);
});

// + buttons on both sides of the hovered item, vertically centred and entirely outside it so they never cover its ACK
const plusOff = PLUS.gap + PLUS.d / 2;
const pluses = computed(() => {
  const its = lay.value.items, i = ui.hov;
  if (i == null || !its[i] || ui.pop) return [];
  const it = its[i];
  return [
    { pos: i, x: it.x - plusOff, side: 'l', where: '之前', n: i + 1 },
    { pos: i + 1, x: it.x + it.w + plusOff, side: 'r', where: '之后', n: i + 1 },
  ];
});

// 「可选组」 row: one button per group, as wide as the group (centred and as wide as its text when the group is narrower)
const CHIP_H = 20;
const chips = computed(() => {
  const { items, groups } = lay.value, s = ui.sel;
  return groups.flatMap(gr => {
    const a = items[gr.open], b = items[gr.close], open = a?.el as OpenEl | undefined;
    if (!a || !b || !open) return [];
    const text = groupText(open);
    return [{ open: gr.open, x: a.x, w: b.x + b.w - a.x, text, on: !!s && s[0] === s[1] && (s[0] === gr.open || s[0] === gr.close) }];
  });
});

const expr = computed(() => exprText(S.pat));
const dataCount = computed(() => S.pat.filter(isData).length);
const copyWave = () => ed.copyText(JSON.stringify(waveJSON(lay.value.items)), 'wcp');
const rowLabels: [string, number, number][] = [
  ['SDA', (G.dh + G.dl) / 2 - 2, 1],
  ['SCL', (G.dh + G.dl) / 2 + 14, 0.5],
  ['数据', (G.bt + G.bb) / 2 + 5, 1],
  ['可选组', G.grp + 4, 1],
];
</script>

<template>
  <section class="band" style="padding-top:0">
    <div class="wrap panel wv">
      <div class="wvh">
        <h2>匹配模板</h2>
        <span class="meta">{{ S.pat.length }} 项 · {{ dataCount }} 个数据项</span>
        <button class="btn" type="button" @click="copyWave">复制 WaveJSON</button>
        <span v-if="ui.wcp" class="meta">{{ ui.wcp }}</span>
      </div>
      <div class="wvb">
        <svg class="lab" width="52" :height="H" :viewBox="`0 0 52 ${H}`" aria-hidden="true">
          <text v-for="[t, y, o] in rowLabels" :key="t" x="8" :y="y" :fill-opacity="o">{{ t }}</text>
        </svg>
        <div ref="scrollerEl" class="scr">
          <div class="scrin" @pointerleave="onLeave">
            <canvas
              ref="canvasEl"
              class="cv"
              tabindex="0"
              role="img"
              :aria-label="`I2C 匹配模板波形，表达式 ${expr}。方向键选择，Shift 加方向键扩展，Delete 删除`"
              @pointerdown="onDown"
              @pointermove="onMove"
              @pointerup="onUp"
              @pointercancel="onCancel"
            />
            <button
              v-for="p in pluses"
              :key="'p' + p.pos + p.where"
              :class="['plus', p.side]"
              type="button"
              :style="{ left: p.x + 'px', top: PLUS.y + 'px', '--d': PLUS.d + 'px', '--gap': PLUS.gap + 'px' }"
              :aria-label="`在第 ${p.n} 项${p.where}插入`"
              :title="`在此${p.where}插入`"
              @pointerenter="cancelSwitch"
              @click="ed.openInsert(p.pos)"
            >+</button>
            <div class="grow" :style="{ top: G.grp - CHIP_H / 2 + 'px', height: CHIP_H + 'px' }">
              <button
                v-for="c in chips"
                :key="'g' + c.open"
                :class="['gchip', { on: c.on }]"
                type="button"
                :style="{ left: c.x + c.w / 2 + 'px', minWidth: c.w + 'px' }"
                :aria-label="`可选组（第 ${c.open + 1} 项起）：${c.text}，点开修改`"
                title="点这里改这个可选组"
                @pointerenter="cancelSwitch(); ui.hov = null"
                @pointerdown="clearTextSel"
                @click="ed.pickGroup(c.open)"
              >{{ c.text }}</button>
            </div>
          </div>
        </div>
      </div>
      <!-- legend: the purple optional group; the swatch uses the same colour variable as the canvas tint -->
      <div class="legend" aria-label="图例">
        <span class="lg">
          <span class="grp-bg" aria-hidden="true" />
          <span><b class="grp-text">紫色</b>：可选组，紫底里的项可以没有。数据下面「可选组」一行写次数，点它改这个组：「{{ GROUP_Q['?'] }}」是 <code>( … )?</code>，「{{ GROUP_Q['*'] }}」是 <code>( … )*</code>；「优先」：组匹配上了的帧先用，都没有才用别的帧（回退）</span>
        </span>
      </div>
      <div class="expr"><b>表达式</b>{{ expr }}</div>
      <div class="wvf meta">
        点 ACK 位在 ACK / NACK / 任意之间切换 · 拖选字节编辑，拖到边缘自动滚动 · 悬停字节两侧的 + 插入 ·
        点「可选组」一行的紫字改可选组 · 斜纹眼图（0xAA 叠 0x55，对称交叉）表示 don't care · Ctrl+C / X / V / Z / Y
      </div>
    </div>
  </section>
</template>

<style scoped>
.wv{padding:0;overflow:hidden}
.wvh{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;padding:10px 16px;border-bottom:1px solid var(--ln)}
.wvh h2{margin-right:auto}
.wvb{display:grid;grid-template-columns:52px minmax(0,1fr)}
.lab{display:block;fill:var(--mu);font:600 13px Inter,"Noto Sans SC",sans-serif}
.scr{overflow-x:auto;border-left:1px solid var(--ln);overscroll-behavior-x:contain}
.scrin{position:relative;width:max-content}
.cv{display:block;cursor:pointer;user-select:none;-webkit-user-select:none;touch-action:pan-x}
.plus{position:absolute;width:var(--d);height:var(--d);margin:calc(var(--d) / -2) 0 0 calc(var(--d) / -2);border-radius:50%;border:1.5px solid var(--sel);background:var(--pn);color:var(--sel);font:600 18px/1 Inter,sans-serif;cursor:pointer;display:grid;place-items:center;padding:0;box-shadow:0 2px 6px rgb(0 0 0/.18)}
.plus:hover{background:var(--sel);color:#fff}
/* Invisible hit area: bridges the gap to the item (so there is no dead strip to cross) and pads the other sides. */
.plus::before{content:'';position:absolute;top:-6px;bottom:-6px;left:-4px;right:-4px}
.plus.l::before{right:calc(-1 * (var(--gap) + 2.5px))}
.plus.r::before{left:calc(-1 * (var(--gap) + 2.5px))}
/* 「可选组」 row: only the buttons take the pointer, the gaps between them still reach the canvas */
.grow{position:absolute;left:0;right:0;pointer-events:none}
.gchip{position:absolute;top:0;height:100%;transform:translateX(-50%);padding:0 8px;pointer-events:auto;border:1px solid transparent;border-radius:4px;background:transparent;color:var(--grp);cursor:pointer;white-space:nowrap;font:12px/1 Inter,"Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif}
.gchip:hover{background:color-mix(in srgb,var(--grp) 12%,transparent)}
.gchip.on{border-color:var(--grp);background:color-mix(in srgb,var(--grp) 12%,transparent);font-weight:600}
.gchip:focus-visible{outline:2px solid var(--sel);outline-offset:1px}
.legend{display:flex;flex-wrap:wrap;gap:6px 16px;align-items:center;padding:10px 16px;border-top:1px solid var(--ln);font-size:13px}
.lg{display:inline-flex;align-items:center;gap:6px}
.lg code{font:13px "JetBrains Mono",ui-monospace,monospace}
.grp-text{color:var(--grp)}
.grp-bg{flex:none;width:40px;height:18px;border-radius:3px;background:color-mix(in srgb,var(--grp) 10%,transparent)}
.expr{padding:10px 16px;border-top:1px solid var(--ln);font:14px/1.5 "JetBrains Mono",monospace;overflow-wrap:anywhere}
.expr b{font-weight:600;color:var(--mu);font-family:Inter,"Noto Sans SC",sans-serif;margin-right:8px}
.wvf{padding:8px 16px;border-top:1px solid var(--ln)}
</style>
