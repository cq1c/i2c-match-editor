# I²C 读写数据匹配模板编辑器

用波形图形化地配置 I²C 事务的匹配条件。波形本身就是匹配模板：点 ACK 位切换应答，拖选字节设定值，悬停字节两侧的 `+` 插入新的匹配项，下方用测试帧实时检验，最后导出 JSON 配置。

Vue 3 + TypeScript（`<script setup>` 单文件组件）+ Vite；波形用 canvas 绘制（WaveDrom 风格），浮动菜单用 Floating UI。

> 最初的单文件版本（一个 `index.html`，无需构建、可直接双击打开，含离线版）保留在 `source` 分支。

## 开发

需要 Node 22.12 及以上（Vite 8 / Vitest 5 的要求）。

```bash
npm install
npm run dev          # 开发服务器
npm run build        # 类型检查 + 构建到 dist/
npm run preview      # 本地预览 dist/
npm test             # 运行 tests/ 下的校验
npm run check        # 类型检查 + 测试
```

`dist/` 已包含全部依赖，部署到任意静态服务器即可（`base: './'`，可放在子路径下）。字体从 Google Fonts 加载，断网时回退到系统字体。由于 ES 模块的限制，`dist/index.html` 不能用 `file://` 直接双击打开，需要经由 HTTP 访问。

## 目录

```
i2c-match-editor/
├─ index.html                 Vite 入口
├─ src/
│  ├─ main.ts                 创建并挂载应用
│  ├─ App.vue                 页面骨架；创建编辑器状态并 provide 给子组件
│  ├─ styles.css              全局主题变量与通用样式
│  ├─ core/                   与框架、DOM 无关的核心逻辑
│  │  ├─ types.ts             模板元素、测试帧、匹配结果的类型
│  │  ├─ format.ts            十六进制 / 位串格式化、常量
│  │  ├─ parse.ts             parseFrame、parsePat、parseNum、encodeInts
│  │  ├─ model.ts             mkB/mkC/mkAny/mkCmp/mkOr、DEFPAT、validate、sanitize、dataText、exprText、toCfg、structErr、normStarts
│  │  ├─ match.ts             matchFrame（锚定、回溯、记忆化）、cmpOk、tokDesc
│  │  └─ samples.ts           示例测试帧
│  ├─ waveform/               波形：布局、时序几何、canvas 绘制（不依赖 Vue）
│  │  ├─ geometry.ts          CW / RISE / FALL / SL 等尺寸常量与坐标函数
│  │  ├─ layout.ts            layout、hitAt、indexAtX
│  │  ├─ timing.ts            trace（SCL/SDA 边沿）、sdaLines（高低轨线与 don't care）
│  │  ├─ palette.ts           从 CSS 变量读取画布颜色
│  │  ├─ draw.ts              drawWaveform（canvas 绘制）
│  │  └─ wavejson.ts          WaveJSON 导出
│  ├─ composables/
│  │  ├─ useEditor.ts         编辑器状态与操作：撤销/重做、选择、剪贴板、浮动菜单表单、测试帧
│  │  └─ useShortcuts.ts      全局快捷键与粘贴
│  └─ components/
│     ├─ AppToolbar.vue       撤销/重做/复制…按钮与匹配结论
│     ├─ WaveformPanel.vue    波形画布、指针交互（点选、拖选、自动滚动、+ 插入）、表达式
│     ├─ EditPopover.vue      浮动编辑菜单（Floating UI 定位）
│     ├─ SegButtons.vue       分段按钮（泛型组件，v-model）
│     ├─ TestFramePanel.vue   测试帧输入与匹配详情
│     └─ ConfigOutput.vue     JSON 配置输出
└─ tests/
   ├─ match.test.ts           解析器、匹配引擎、结构规则、输出
   └─ timing.test.ts          波形时序 / 几何校验
```

## 使用

`npm run dev` 后在浏览器中打开终端给出的地址，或部署 `npm run build` 生成的 `dist/`。

| 操作 | 效果 |
|---|---|
| 点 ACK 位（每个字节的第 9 位） | 在 ACK → NACK → 任意 之间循环 |
| 在 SDA 或数据行上按住拖选 | 选中一个或多个匹配项，拖到滚动区边缘自动滚动；松手后弹出编辑菜单 |
| Shift + 点击 / Shift + ← → | 扩展选区 |
| 悬停某一项，点左右的 `+` | 在其前 / 后插入：快捷项、字节序列、任意 n 字节、数值比较、或 |
| 编辑菜单的 8 个位按钮 | 单个比特在 0 / 1 / x（don't care）之间切换 |
| Ctrl+C / X / V | 复制 / 剪切 / 粘贴（粘贴到选区之后；复制内容同时以 JSON 写入系统剪贴板） |
| Ctrl+Z / Ctrl+Shift+Z、Ctrl+Y | 撤销 / 重做 |
| Delete、Esc | 删除选中项；关闭菜单 / 取消选择 |

### 匹配项类型

| 类型 | 波形表示 | 说明 |
|---|---|---|
| `S` / `Sr` / `P` | 起始 / 重复起始 / 停止，红点标出条件发生处 | S 还是 Sr 按位置自动决定：空闲处为 S，事务中间为 Sr；在起始后紧接停止、末尾或另一个起始时，自动补地址占位字节 `xxxxxxx0` |
| 字节 `B` | 逐位电平，x 位画成 don't care | 精确值或位模式（掩码），起始后的第一个字节显示为地址并解码 7 位地址与 R/W |
| 任意 `×n` | don't care；长度大于 1 时压缩成一块，中间写 `×3` / `×n` | `n` 表示长度不限（可为 0） |
| 数值比较 | 所覆盖字节全部 don't care，数据行写关系式 | 1–8 字节，`= ≠ > ≥ < ≤ ∈[a,b]`，有/无符号，大/小端；有符号时十六进制/二进制按补码解释（s16 的 `FF38` = -200） |
| 或 | don't care，数据行写 `'OK' \| 'ERR'` | 候选用 `\|` 分隔，ASCII 或十六进制，长度可不同 |

字节序列的输入格式：
- 十六进制：`4F 4B`，`?` 或 `x` 表示任意半字节，如 `4? 0D 0A`
- ASCII：逐字节，支持 `\r \n \t \0 \xHH`
- 二进制：8 位一组，`x` 为不关心位，如 `10010xx1`
- 整数：默认 u8，可混写 `u16:0x1234 i8:-2 u32le:7 i16:-200`

### 表达式

模板从左到右依次满足（相当于 and），「或」放在单个匹配项内部。页面同步显示一行文字表达式，例如：

```
S 1010000x (u16BE < 0x0100) *n ('ID=' | 'SN=') 'SN' *n 0D 0A·* P
```

`·N` 表示要求 NACK，`·*` 表示应答任意，不写表示要求 ACK；连续的可打印 ASCII 精确字节合并为 `'SN'`。

### 测试帧

格式：`S` 起始、`Sr` 重复起始、`P` 停止、十六进制字节，字节后加 `!` 表示 NACK。例如 `S 90 00 Sr 91 FF 38 5A C3! P`。

匹配是整帧锚定的：模板要从帧头一直对到帧尾；遇到 `任意 ×n` 和「或」会回溯尝试（失败状态做了记忆化）。匹配成功时每一项上方标出对应的帧字节范围；失败时在能走到的最远一项上标红并说明原因。

## 输出

### JSON 配置（「配置输出」区，`toCfg`）

```json
{
  "expression": "S 1010000x (u16BE < 0x0100) *n ...",
  "pattern": [
    { "type": "S" },
    { "type": "B", "value": "A0", "mask": "FE", "bits": "1010000x", "ack": "ack" },
    { "type": "cmp", "bytes": 2, "op": "lt", "format": "hex", "value": "0x0100", "signed": false, "endian": "big", "ack": "ack" },
    { "type": "any", "count": "n", "ack": "ack" },
    { "type": "or", "format": "ascii", "alternatives": ["ID=", "SN="], "ack": "ack" },
    { "type": "P" }
  ]
}
```

字节项的 `mask` / `value` 可直接用于固件里的 `(byte & mask) == value` 判断；`ack` 取 `ack` / `nack` / `any`。

### WaveJSON

「复制 WaveJSON」导出当前模板的 WaveDrom 描述（SCL / SDA / DATA 三条信号），可贴到 WaveDrom 编辑器里查看；don't care 用 `x`，压缩的任意 ×n 用 `|` 间隙。

### 复制 / 粘贴格式

剪贴板内容为 `{"i2cPattern":[ ...内部元素... ]}`，可在不同页面之间粘贴，粘贴时会重新校验每一项。

## 波形绘制规则

| 参数 | 值 | 含义 |
|---|---|---|
| `CW` | 28 px | 每个比特位格宽度，一个字节 = 9 格（8 位 + ACK） |
| `RISE` / `FALL` | 11 / 25 px | SCL 在位格内的上升 / 下降位置，高电平 14 px |
| `SLC` | 1.5 px | SCL 斜边半宽 |
| `SL` | 3 px | SDA 斜边半宽 |

- SCL 用浅色细线画在 SDA 通道内部，不再单独成行；比特数字写在 SCL 高电平正中。
- 每条 SDA 斜边的中点放在 SCL 低电平窗口的中心、高低电平的半高处，所以建立时间 = 保持时间（7 px）。
- don't care 按 0xAA 叠加 0x55 绘制：高低两条线同时存在，相邻 don't care 位之间两条斜边在半高处对称交叉成 X，交叉之间的「眼」用斜纹填充。
- START / Sr / STOP 的 SDA 斜边居中放在 SCL 高电平平坦段内。
- 不画比特分割线。
- 模板始终满足 I²C 结构：数据只能位于 S/Sr 与 P 之间；违反时本次编辑不生效并提示原因。

`tests/timing.test.ts` 对默认模板加 300 个随机合法模板逐条检查上面的规则：斜边之间无接触（最近 3.29 px）、居中、建立/保持对称、don't care 交叉在半高、轨线无悬空端点、每个位在 SCL 高电平中点的电平与设定一致。改动 `src/waveform/` 后先跑一遍 `npm test`。

## 已知限制

- 触屏只能点选单项，多选需用 Shift + 方向键或鼠标。
- 暂不支持多个模板之间的「或」（规则 A 或 规则 B）。
- 10 位地址未做专门解码，可用两个字节项表示。
