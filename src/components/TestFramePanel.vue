<script setup lang="ts">
// Test frame: pick a sample or write one, and see whether the pattern matches it. On a match, lists which bytes each
// element that is not a fixed byte consumed, and with preferred groups whether this is a preferred match or a
// fallback; on a mismatch, says how far the match got and where in the frame it stopped.
import { computed } from 'vue';
import { SAMPLES, dataText, failReason, isData, spanBytes, spanLabel } from '../core';
import { useEditor } from '../composables/useEditor';

const ed = useEditor();
const { S, ui, res, frame } = ed;

/** On a match: which frame bytes each data element that is not a fixed byte consumed. */
const chips = computed(() => {
  const r = res.value;
  if (!r?.ok) return [];
  return S.pat.flatMap((el, i) => {
    if (!isData(el) || el.t === 'B') return [];
    const bs = spanBytes(r, frame.value, i); // null: inside an optional group that was not taken
    return [{ id: el.id, text: `${dataText(el)} → ${bs ? spanLabel(bs) : '没出现（可选组没取）'}` }];
  });
});
const hasPrefer = computed(() => S.pat.some(e => e.t === '(' && e.prefer));
const verdict = computed(() => {
  const r = res.value;
  if (!r) return { color: 'var(--red)', text: '✗ 模板有问题，无法匹配' };
  if (!r.ok) return { color: 'var(--red)', text: '✗ 模板与测试帧不匹配' };
  if (!hasPrefer.value) return { color: 'var(--ok)', text: '✓ 模板与测试帧匹配' };
  return r.rank
    ? { color: 'var(--warn)', text: `✓ 匹配，但有 ${r.rank} 个优先组没匹配上：没有更好的帧时才用它（回退）` }
    : { color: 'var(--ok)', text: '✓ 匹配，优先组都匹配上了' };
});
/** On a mismatch: where the furthest attempt stopped. */
const failText = computed(() => {
  const r = res.value;
  return r && !r.ok && r.fail ? failReason(S.pat, frame.value, r.fail) + '，这是能走到的最远位置。' : '';
});
const samples = Object.entries(SAMPLES);
</script>

<template>
  <section class="band" style="padding-top:0">
    <div class="wrap tst">
      <div class="panel">
        <div class="lh">
          <h2>测试帧</h2>
          <select aria-label="示例帧" :value="S.sample" @change="ed.pickSample(($event.target as HTMLSelectElement).value)">
            <option v-for="[k, s] in samples" :key="k" :value="k">{{ s.name }}</option>
            <option value="custom">自定义帧</option>
          </select>
        </div>
        <textarea v-model="ui.draft" class="ftxt" spellcheck="false" aria-label="测试帧字节" />
        <div class="src" style="margin-top:8px">
          <button class="btn pri" type="button" @click="ed.applyFrame">应用</button>
          <span class="meta">S 起始 · Sr 重复起始 · P 停止 · 十六进制字节，后加 ! 表示 NACK，?? 表示不完整的字节</span>
        </div>
        <div v-if="ui.ferr" class="err">{{ ui.ferr }}</div>
      </div>
      <div class="panel res">
        <div class="big" :style="{ color: verdict.color }">{{ verdict.text }}</div>
        <div v-if="chips.length" class="chips">
          <span v-for="c in chips" :key="c.id" class="chip">{{ c.text }}</span>
        </div>
        <p v-if="failText" style="margin:0">{{ failText }}</p>
        <div class="meta">整帧锚定匹配：模板要从帧头一直对到帧尾；任意 ×n 可为 0 字节，可选组可以不出现。</div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.tst{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px;align-items:start}
@media(max-width:780px){.tst{grid-template-columns:minmax(0,1fr)}}
.ftxt{width:100%;min-height:96px;padding:10px;border:1px solid var(--ln);border-radius:8px;background:var(--pn);font-size:14px;line-height:1.5}
.res{display:grid;gap:8px}
.res .big{font-weight:600;font-size:17px}
.chips{display:flex;flex-wrap:wrap;gap:6px}
.chip{font:13px/1.4 "JetBrains Mono",monospace;padding:4px 8px;border-radius:6px;background:var(--tint)}
</style>
