<script setup lang="ts">
import { computed } from 'vue';
import { toCfg } from '../core';
import { useEditor } from '../composables/useEditor';

const ed = useEditor();
const { S, ui } = ed;
const json = computed(() => JSON.stringify(toCfg(S.pat), null, 2));
</script>

<template>
  <section class="band" style="padding-top:0">
    <div class="wrap">
      <div class="lh">
        <h2>配置输出</h2>
        <span v-if="ui.cp" class="meta">{{ ui.cp }}</span>
        <button class="btn" type="button" @click="ed.copyText(json, 'cp')">复制 JSON</button>
      </div>
      <pre class="json">{{ json }}</pre>
    </div>
  </section>
</template>

<style scoped>
.json{margin:0;padding:14px;background:var(--pn);border:1px solid var(--ln);border-radius:10px;font-size:13px;line-height:1.5;max-height:360px;overflow:auto}
</style>
