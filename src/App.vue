<script setup lang="ts">
import { provideEditor } from './composables/useEditor';
import { useShortcuts } from './composables/useShortcuts';
import AppToolbar from './components/AppToolbar.vue';
import WaveformPanel from './components/WaveformPanel.vue';
import TestFramePanel from './components/TestFramePanel.vue';
import ConfigOutput from './components/ConfigOutput.vue';
import EditPopover from './components/EditPopover.vue';

useShortcuts(provideEditor());
</script>

<template>
  <header class="band">
    <div class="wrap">
      <h1>I²C 读写数据匹配</h1>
      <p>波形就是匹配模板：点 ACK 位切换应答，拖选字节设定值，悬停字节两侧的 + 插入新的匹配项。下方用示例帧实时检验。</p>
    </div>
  </header>
  <AppToolbar />
  <WaveformPanel />
  <TestFramePanel />
  <ConfigOutput />
  <EditPopover />
</template>

<style scoped>
header{padding-bottom:6px}
h1{font-size:clamp(30px,4.2vw,46px)}
p{margin:8px 0 0;color:var(--mu);max-width:76ch}
</style>
