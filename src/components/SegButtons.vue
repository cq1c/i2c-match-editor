<script setup lang="ts" generic="T extends string | number | boolean">
// Segmented button group: one pressed option at a time.
defineProps<{ options: readonly (readonly [T, string])[]; label: string }>();
const model = defineModel<T>({ required: true });
</script>

<template>
  <div class="seg" role="group" :aria-label="label">
    <button
      v-for="[v, text] in options"
      :key="String(v)"
      type="button"
      :aria-pressed="v === model"
      @click="model = v"
    >{{ text }}</button>
  </div>
</template>

<style scoped>
.seg{display:inline-flex;flex-wrap:wrap;border:1px solid var(--ln);border-radius:8px;overflow:hidden;background:var(--pn)}
.seg button{min-height:40px;min-width:40px;padding:6px 11px;border:0;border-right:1px solid var(--ln);background:transparent;cursor:pointer;font-size:15px}
.seg button:last-child{border-right:0}
.seg button[aria-pressed=true]{background:var(--ink);color:var(--pn)}
</style>
