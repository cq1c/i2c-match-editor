<script setup lang="ts">
// Floating menu for editing the selection, editing an optional group, or inserting at a position, placed with Floating
// UI against a virtual reference built from canvas coordinates. A pointer down outside the menu, the canvas, the +
// buttons and the 「可选组」 row's labels closes it.
import { computed, onBeforeUnmount, onMounted, shallowRef } from 'vue';
import { autoUpdate, flip, offset, shift, useFloating, type VirtualElement } from '@floating-ui/vue';
import { ACKS, GROUP_Q, MAX_GROUPS, OPS, hx, isData, isMark, nBytes, type Ack, type CmpOp, type GroupQ, type OpenEl } from '../core';
import { G, PAD, selX } from '../waveform';
import { useEditor, type ByteFmt, type FormTab } from '../composables/useEditor';
import SegButtons from './SegButtons.vue';

const ed = useEditor();
const { S, ui, fm, lay, canvasEl, scrollerEl } = ed;
const popEl = shallowRef<HTMLElement | null>(null);

// Virtual reference: the selected items (or the insert point), clamped to the visible part of the scroller. A selected
// group spans the whole group, down to the 「可选组」 row, so the menu does not cover the group's label.
const reference = computed<VirtualElement | null>(() => {
  const p = ui.pop, s = ui.sel, L0 = lay.value, its = L0.items, cv = canvasEl.value, sc = scrollerEl.value;
  if (!p || !cv || !sc) return null;
  return {
    contextElement: cv,
    getBoundingClientRect() {
      const r = cv.getBoundingClientRect(), sr = sc.getBoundingClientRect();
      let x0: number, x1: number, bottom: number = G.bb;
      if (p.mode === 'insert') {
        const last = its[its.length - 1];
        x0 = x1 = p.pos < its.length ? its[p.pos].x : last ? last.x + last.w : PAD;
      } else {
        const sx = selX(L0, s);
        if (!sx) return r;
        [x0, x1] = sx;
        if (s && s[0] === s[1] && isMark(S.pat[s[0]])) bottom = G.grp + 12;
      }
      const L = Math.min(Math.max(r.left + x0, sr.left), sr.right), R = Math.max(Math.min(r.left + x1, sr.right), L);
      return new DOMRect(L, r.top + G.dh - 8, R - L, bottom - G.dh + 8);
    },
  };
});
const { floatingStyles } = useFloating(reference, popEl, {
  strategy: 'fixed',
  placement: 'bottom',
  middleware: [offset(10), flip({ padding: 8 }), shift({ padding: 8 })],
  whileElementsMounted: autoUpdate,
});

const onOutside = (e: PointerEvent) => {
  if (!ui.pop) return;
  const t = e.target as Element;
  if (popEl.value?.contains(t) || t === canvasEl.value || t.closest?.('.plus, .gchip')) return;
  ui.pop = null;
};
onMounted(() => addEventListener('pointerdown', onOutside));
onBeforeUnmount(() => removeEventListener('pointerdown', onOutside));

const ins = computed(() => ui.pop?.mode === 'insert');
const range = computed(() => (ins.value ? null : ed.sel()));
const data = computed(() => (range.value ? S.pat.slice(range.value[0], range.value[1] + 1).filter(isData) : []));
/** A single selected bracket: the group menu. */
const groupOpen = computed(() => {
  const s = range.value;
  if (!s || s[0] !== s[1]) return null;
  const i = ed.groupOpen(s[0]);
  return i === null ? null : (S.pat[i] as OpenEl);
});
/** The selected element when exactly one byte is selected (shows the bit buttons). */
const oneByte = computed(() => {
  const s = range.value, el = s && s[0] === s[1] ? S.pat[s[0]] : null;
  return el && el.t === 'B' ? el : null;
});
/** The selection contains a bracket: it can neither be wrapped in a group nor replaced as a whole (brackets must pair). */
const hasMark = computed(() => {
  const s = range.value;
  return !!s && S.pat.slice(s[0], s[1] + 1).some(isMark);
});
const title = computed(() => {
  const p = ui.pop, s = range.value;
  if (p?.mode === 'insert') return `在第 ${p.pos + 1} 项${p.pos < S.pat.length ? '之前' : '（末尾）'}插入`;
  if (groupOpen.value) return '可选组';
  if (!s) return '';
  const nb = data.value.reduce((t, e) => t + nBytes(e), 0), open = data.value.some(e => e.t === 'any' && e.n === 'n');
  return `已选 ${s[1] - s[0] + 1} 项 · ${nb}${open ? '+' : ''} 字节`;
});
const tabs = computed<[FormTab, string][]>(() => [
  ...(ins.value ? [['quick', '快捷'] as [FormTab, string]] : []),
  ['byte', '字节'], ['any', '任意'], ['cmp', '比较'], ['or', '或'],
]);
const bits = computed(() => {
  const el = oneByte.value;
  if (!el) return [];
  return Array.from({ length: 8 }, (_, k) => {
    const b = 1 << (7 - k), st: 0 | 1 | 'x' = el.m & b ? (el.v & b ? 1 : 0) : 'x';
    return { k, st, cls: st === 'x' ? 'bx' : st ? 'b1' : 'b0' };
  });
});

const setTab = (v: FormTab) => { fm.tab = v; ui.perr = ''; };
const setAck = (v: Ack) => { fm.ack = v; if (!ins.value) ed.setAckSel(v); };

const BYTE_FMTS: [ByteFmt, string][] = [['hex', '十六进制'], ['ascii', 'ASCII'], ['bin', '二进制'], ['int', '整数']];
const TIPS: Record<ByteFmt, string> = {
  hex: '空格可省略；? 或 x 为任意半字节，如 4? 0D 0A',
  ascii: '逐字节生成；支持 \\r \\n \\t \\0 \\xHH',
  bin: '8 位一组，x 为任意位，如 10010xx1',
  int: '默认 u8；可混写 u16:0x1234 i8:-2 u32le:7 i16:-200',
};
const OP_OPTS = Object.entries(OPS) as [CmpOp, string][];
const RW_OPTS: ['w' | 'r' | 'x', string][] = [['w', '写'], ['r', '读'], ['x', '读/写']];
const Q_OPTS = Object.entries(GROUP_Q) as [GroupQ, string][];
</script>

<template>
  <div v-if="ui.pop" ref="popEl" class="pop" role="dialog" :aria-label="title" :style="floatingStyles">
    <div class="hd">
      <h3>{{ title }}</h3>
      <button class="x" type="button" aria-label="关闭" @click="ed.closePop">×</button>
    </div>

    <template v-if="groupOpen">
      <div class="row">
        <span class="lb">次数</span>
        <SegButtons :options="Q_OPTS" :model-value="groupOpen.q" label="次数" @update:model-value="q => ed.setGroup({ q })" />
      </div>
      <label class="chk">
        <input type="checkbox" :checked="groupOpen.prefer" @change="ed.setGroup({ prefer: ($event.target as HTMLInputElement).checked })">
        优先：这个组匹配上了的帧先用，都没匹配上再用别的
      </label>
      <span class="meta">{{ groupOpen.q === '?' ? '组里的项可以没有，有的话出现一次' : '组里的项可以没有，也可以连着出现多次' }}。组不能套组，最多 {{ MAX_GROUPS }} 组。</span>
      <div class="fl">
        <button class="btn" type="button" @click="ed.ungroup">解除分组</button>
      </div>
    </template>

    <template v-else>
      <div v-if="oneByte" class="row">
        <span class="lb">位模式 · 点一下在 0 / 1 / x 之间切换 · {{ hx(oneByte.v) }}{{ oneByte.m === 255 ? '' : ' 掩码 ' + hx(oneByte.m) }}</span>
        <div class="bits">
          <button
            v-for="b in bits"
            :key="b.k"
            type="button"
            :class="b.cls"
            :aria-label="`第 ${7 - b.k} 位，当前 ${b.st}`"
            @click="ed.setBit(b.k)"
          >{{ b.st }}</button>
        </div>
      </div>

      <div v-if="fm.tab !== 'quick' && (ins || data.length > 0)" class="fl">
        <span class="lb">应答</span>
        <SegButtons :options="ACKS" :model-value="fm.ack" label="应答" @update:model-value="setAck" />
      </div>
      <SegButtons :options="tabs" :model-value="fm.tab" label="匹配类型" @update:model-value="setTab" />

      <div v-if="fm.tab === 'quick'" class="row">
        <div class="qk">
          <button v-for="([t, tip], k) in ed.QK" :key="t" class="btn" type="button" :title="tip" @click="ed.quick(k)">{{ t }}</button>
        </div>
        <div class="fl">
          <span class="lb">从机地址</span>
          <input v-model="fm.qa" class="inp" aria-label="7 位从机地址">
          <SegButtons v-model="fm.qrw" :options="RW_OPTS" label="读写位" />
        </div>
      </div>

      <div v-else-if="fm.tab === 'byte'" class="row">
        <SegButtons v-model="fm.fmt" :options="BYTE_FMTS" label="字节格式" />
        <input v-model="fm.val" class="inp" spellcheck="false" aria-label="字节序列" @keydown.enter="ed.applyForm">
        <label v-if="fm.fmt === 'ascii'" class="chk"><input v-model="fm.wrap" type="checkbox">包含（前后各加一个任意 ×n）</label>
        <span class="meta">{{ TIPS[fm.fmt] }}</span>
      </div>

      <div v-else-if="fm.tab === 'any'" class="row">
        <div class="fl">
          <span class="lb">字节数</span>
          <input v-model="fm.anyN" class="inp" aria-label="任意字节数" @keydown.enter="ed.applyForm">
          <button class="btn" type="button" @click="fm.anyN = 'n'">n 不限</button>
        </div>
        <span class="meta">填 1–255 的整数；n 表示长度不限（可为 0）。</span>
      </div>

      <div v-else-if="fm.tab === 'cmp'" class="row">
        <SegButtons v-model="fm.op" :options="OP_OPTS" label="比较方式" />
        <div class="fl">
          <input v-model="fm.cv" class="inp" :aria-label="fm.op === 'in' ? '下限' : '比较值'">
          <template v-if="fm.op === 'in'">
            <span>至</span>
            <input v-model="fm.cv2" class="inp" aria-label="上限">
          </template>
        </div>
        <div class="fl">
          <span class="lb">字节数</span>
          <select v-model.number="fm.clen" aria-label="字节数">
            <option v-for="n in 8" :key="n" :value="n">{{ n }}</option>
          </select>
          <SegButtons v-model="fm.csg" :options="[[false, '无符号'], [true, '有符号']]" label="符号" />
          <SegButtons v-model="fm.cbe" :options="[[true, '大端'], [false, '小端']]" label="字节序" />
        </div>
        <div class="fl">
          <span class="lb">值格式</span>
          <SegButtons v-model="fm.cfmt" :options="[['dec', '十进制'], ['hex', '十六进制'], ['bin', '二进制']]" label="值格式" />
        </div>
        <span class="meta">有符号时十六进制/二进制按补码解释，如 s16 的 FF38 = -200。</span>
      </div>

      <div v-else class="row">
        <SegButtons v-model="fm.orFmt" :options="[['ascii', 'ASCII'], ['hex', '十六进制']]" label="候选格式" />
        <input v-model="fm.orVal" class="inp" spellcheck="false" aria-label="候选" @keydown.enter="ed.applyForm">
        <span class="meta">用 | 分隔候选，如 OK|ERR 或 4F 4B|45 52；长度可以不同。</span>
      </div>

      <div class="fl">
        <button v-if="fm.tab !== 'quick'" class="btn pri" type="button" :disabled="!ins && hasMark" @click="ed.applyForm">{{ ins ? '插入' : '替换所选' }}</button>
        <template v-if="!ins">
          <button class="btn" type="button" :disabled="hasMark" title="把选中的这一段包成可选组" @click="ed.wrapGroup">包成可选组</button>
          <button class="btn" type="button" @click="ed.copy">复制</button>
          <button class="btn" type="button" @click="ed.del">删除</button>
        </template>
      </div>
    </template>
    <div v-if="ui.perr" class="err" role="alert">{{ ui.perr }}</div>
  </div>
</template>

<style scoped>
.pop{position:fixed;left:0;top:0;z-index:20;width:min(440px,calc(100vw - 16px));max-height:min(78vh,640px);overflow:auto;background:var(--pn);border:1px solid var(--ink);border-radius:12px;padding:14px;display:grid;gap:12px;box-shadow:0 12px 32px rgb(0 0 0/.22)}
.hd{display:flex;align-items:center;gap:8px}.hd h3{margin-right:auto}
.row{display:grid;gap:6px}.lb{font-size:13px;color:var(--mu);font-weight:500}
.fl{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.inp{flex:1 1 150px;width:150px;font-family:"JetBrains Mono",monospace}
.x{min-width:40px;min-height:40px;border:0;background:transparent;color:var(--mu);font-size:22px;cursor:pointer;border-radius:6px}
.bits{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:4px}
.bits button{min-height:44px;border:1px solid var(--ln);border-radius:6px;background:var(--pn);font:600 17px "JetBrains Mono",monospace;cursor:pointer}
.bits button.b1{background:var(--one)}.bits button.bx{color:var(--mu);background:repeating-linear-gradient(135deg,transparent 0 5px,var(--tint) 5px 10px)}
.qk{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:6px}
.qk .btn{font-size:14px;padding:6px 8px}
.chk{display:flex;align-items:center;gap:8px;font-size:15px;cursor:pointer}
.chk input{width:18px;height:18px;margin:0}
</style>
