<script setup lang="ts">
import { computed } from 'vue';
import { ACKW, SAMPLES, dataText, isCond, spanBytes, spanLabel, tokDesc } from '../core';
import { useEditor } from '../composables/useEditor';

const ed = useEditor();
const { S, ui, res, frame } = ed;

/** On a match: which frame bytes each non-byte element consumed. */
const chips = computed(() => {
  const r = res.value;
  if (!r.ok) return [];
  return S.pat.flatMap((el, i) => {
    if (isCond(el) || el.t === 'B') return [];
    return [{ id: el.id, text: `${dataText(el)} → ${spanLabel(spanBytes(r, frame.value, i) ?? [])}` }];
  });
});
/** On a mismatch: where the furthest attempt stopped. */
const failText = computed(() => {
  const r = res.value, f = r.fail;
  if (r.ok || !f) return '';
  const el = S.pat[f.pi], at = tokDesc(frame.value, f.fi);
  if (!el) return `模板已全部匹配完，但帧在 ${at} 还有内容。`;
  return `第 ${f.pi + 1} 项「${dataText(el)}${isCond(el) ? '' : ' · ' + ACKW[el.ack].toUpperCase()}」在帧的 ${at} 处对不上，这是能走到的最远位置。`;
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
          <span class="meta">S 起始 · Sr 重复起始 · P 停止 · 十六进制字节，后加 ! 表示 NACK</span>
        </div>
        <div v-if="ui.ferr" class="err">{{ ui.ferr }}</div>
      </div>
      <div class="panel res">
        <div class="big" :style="{ color: res.ok ? 'var(--ok)' : 'var(--red)' }">
          {{ res.ok ? '✓ 模板与测试帧匹配' : '✗ 模板与测试帧不匹配' }}
        </div>
        <div v-if="res.ok" class="chips">
          <span v-for="c in chips" :key="c.id" class="chip">{{ c.text }}</span>
        </div>
        <p v-else style="margin:0">{{ failText }}</p>
        <div class="meta">整帧锚定匹配：模板要从帧头一直对到帧尾；任意 ×n 可为 0 字节。</div>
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
