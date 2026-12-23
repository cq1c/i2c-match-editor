<script setup lang="ts">
import { computed } from 'vue';
import { SAMPLES } from '../core';
import { useEditor } from '../composables/useEditor';

const ed = useEditor();
const { ui, S, res, canUndo, canRedo } = ed;
const sampleName = computed(() => (S.sample === 'custom' ? '自定义帧' : SAMPLES[S.sample].name));
const ok = computed(() => !!res.value?.ok);
/** Matched, but some preferred groups were not taken: a fallback match. */
const fallback = computed(() => (res.value?.ok ? res.value.rank : 0));
</script>

<template>
  <section class="band" style="padding-top:6px">
    <div class="wrap tbw">
      <div class="src">
        <button class="btn" type="button" title="Ctrl+Z" :disabled="!canUndo" @click="ed.undo">撤销</button>
        <button class="btn" type="button" title="Ctrl+Shift+Z / Ctrl+Y" :disabled="!canRedo" @click="ed.redo">重做</button>
        <button class="btn" type="button" title="Ctrl+C" :disabled="!ui.sel" @click="ed.copy">复制</button>
        <button class="btn" type="button" title="Ctrl+X" :disabled="!ui.sel" @click="ed.cut">剪切</button>
        <button class="btn" type="button" title="Ctrl+V，粘贴到所选之后" @click="ed.paste">粘贴</button>
        <button class="btn" type="button" title="Delete" :disabled="!ui.sel" @click="ed.del">删除</button>
        <span v-if="ui.msg" class="meta" role="status">{{ ui.msg }}</span>
      </div>
      <div class="verdict">
        <div class="vd" :class="{ no: !ok, fb: fallback }">{{ ok ? (fallback ? '匹配 · 回退' : '匹配') : '不匹配' }}</div>
        <div class="meta">测试帧：{{ sampleName }}{{ fallback ? ` · ${fallback} 个优先组没匹配上` : '' }}</div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.tbw{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:12px 32px;align-items:end}
.verdict{display:grid;justify-items:end;gap:2px}
.vd{font:600 clamp(34px,5vw,56px)/1 "Inter Tight","Noto Sans SC",sans-serif}
.vd.no{color:var(--red)}
.vd.fb{color:var(--warn)}
@media(max-width:640px){.tbw{grid-template-columns:minmax(0,1fr)}.verdict{justify-items:start}}
</style>
