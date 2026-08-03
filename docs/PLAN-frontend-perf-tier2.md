---
title: PLAN — 前端性能优化第二梯队（待实施）
status: deferred
created: 2026-08-03
note: 第一梯队（首帧 IPC 解除门控、service 拆分、locale 懒加载、重依赖按需引入、router 下沉、首帧样式同步）已实施；本文记录暂缓的三项及其取舍依据。
---

# 前端性能优化 · 第二梯队

## 背景与已完成部分

2026-08-03 对前端做了一轮基于 rollup 模块级构建数据的排查。翻译窗口（350×420 弹窗）
当时静态加载 **1.54 MB JS + 243 KB CSS**，其中相当一部分是这个弹窗根本用不到的。

第一梯队已实施，翻译窗口静态依赖闭包 **1 543 KB → 1 034 KB（−33%）**：

| 项 | 做法 | 收益 |
|---|---|---|
| 首帧 IPC 门控 | `loadServiceInstanceConfigMap` 改读启动快照；插件目录扫描并行化并抽到 `utils/plugin.js`；只有真配了插件服务才等扫描 | 首帧不再等文件系统 |
| service 拆分 | 各 service `index.jsx` 去掉 `export * from './Config'`，新增 `configs.jsx` 桶 | −216 KB |
| locale 懒加载 | 自定义 i18next backend + `import.meta.glob`，仅 en 常驻 | −145 KB |
| 重依赖按需 | tesseract.js / jsqr / jose / 全量 crypto-js 改动态 import；4 处 crypto-js 改子模块 | −180 KB |
| manualChunks 修正 | 去掉 `vendor-ocr` / `vendor-crypto` 分组 | 见下方说明 |
| router 下沉 | `BrowserRouter` 从 `App.jsx` 移进 Config 窗口 | −17 KB |
| 首帧样式 | 主题 class 与 font-size 在 render 前从快照同步应用 | 消除首帧闪色/跳字号 |

> **manualChunks 的教训**：`vendor-crypto` 曾把「少量子模块静态用」和「完整包只在插件
> 路径动态用」焊死在同一个 chunk 里，结果整包 248 KB 变成静态依赖。手工分组只适合
> 「整包都是静态用」或「整包都是动态用」的依赖，不要用在混合场景。

---

## 待实施项

### 1. `@hello-pangea/dnd` —— 223 KB，翻译窗口最大的单点

**现状**：`src/window/Translate/index.jsx` 用 `DragDropContext` / `Droppable` / `Draggable`
让用户拖拽给翻译结果卡片排序。代价是 dnd 190 KB + react-redux 26 KB + redux 6.6 KB，
占优化后翻译窗口静态闭包的约 **22%**，只为一个低频交互。

**候选方案**

- **A. 懒加载 DnD 外壳**：首帧渲染不可拖版本，chunk 到位后换成可拖版本。
  - 障碍：`DragDropContext` / `Droppable` 会改变 DOM 树结构，切换时 `TargetArea` 整棵
    重挂载，而 `TargetArea` 挂载即触发翻译请求 —— 会重复发一遍请求、重复计费。
  - 前置条件：先把「翻译触发」从 `TargetArea` 的挂载生命周期里解耦出去（例如提到
    父层由 sourceText 变化驱动，结果走 store）。这本身是一次不小的重构。
- **B. 换轻量实现**：用原生 HTML5 drag 事件或体积小得多的库重写排序。
  - 障碍：行为改写，拖拽手感、键盘可访问性、自动滚动都要重新验证。
- **C. 不动**：接受这 223 KB。

**倾向**：等第一梯队的实测数据出来后再定。若实测显示 JS 解析在窗口打开耗时中占比很小，
C 是合理选择；若占比明显，优先走 A，并把「TargetArea 挂载即翻译」的解耦当作独立任务。

### 2. `useConfig` 的 `listen()` 数量 —— 约 36 次 IPC

**现状**：`useConfig` 每个 key 在 `useEffect` 里注册一个 `listen(\`${key}_changed\`)`。
翻译窗口整棵树有 30 个 `useConfig`，加上 `App.jsx` 的 6 个，一次开窗约 36 次
`plugin:event|listen` IPC。

**方案**：改成单个 `config_changed` 事件携带 `{ key, value }`，在模块级注册一次，
`useConfig` 向本地注册表订阅。写侧（`useConfig.syncToStore`、`store.setConfig`）
统一 emit 新事件。

**收益/风险**：这些 listen 在首帧之后执行，不阻塞首屏，省的是主线程时间和 IPC 次数；
风险在于要把所有 emit 点一次性切干净，漏一处就是跨窗口配置不同步 —— 属于「收益中等、
波及面广」，建议独立一次改动，配可复现的跨窗口同步验证。

### 3. CSS 243 KB

**现状**：单个 `index-*.css`，Tailwind + HeroUI 全量。`tailwind.config.js` 的 `content`
含 `./node_modules/@heroui/theme/dist/**`，会生成所有 HeroUI 组件变体的类，
包括翻译窗口用不到的 table / pagination / tabs 等。

**为什么排最低**：gzip 后仅 28 KB，且是本地文件加载，解析成本估计在 10 ms 量级；
而按窗口切分 CSS 需要按入口拆 Tailwind 的 `content` 范围，配置脆弱、容易漏类导致
样式塌掉，收益与风险不成比例。

**若要做**：先量出 CSS 解析在窗口打开耗时中的实际占比，超过 5% 再考虑。

### 4. 拆掉「窗口整体等插件元数据」这层门控

**现状**：翻译和识别窗口现在用 `needsPluginList` 判断——只有真配了插件类服务实例时
才等插件目录扫描。这是把门收窄了，没有拆掉：窗口整体仍然可能被插件元数据挡住，
只是对多数用户不再触发。

**为什么门存在**：约 15 处渲染点直接解引用插件信息且不做存在性判断 ——
`TargetArea`（7 处）、`SourceArea`（2 处）、`ControlArea`（4 处）、`TextArea`（2 处），
形如 `pluginList['translate'][name].icon`。窗口级的门就是为了保证这些解引用不炸。

**深一层的做法**：仓库里已有正确样板 —— `Config/pages/Service/Translate/ServiceItem`
的 `!(serviceName in pluginList) ? <></> : ...`，在需要它的那个条目上处理缺失。
把这个模式（或一个返回占位的 `getPluginInfo(list, type, name)`）铺到那 15 处，
然后窗口级的门、`needsPluginList`、`pluginList === null` 这个哨兵值可以一起删掉，
`pluginList` 从 `EMPTY_PLUGIN_LIST` 起步，任何用户都不再为插件元数据等待。

**为什么先不做**：15 处机械改动，且都在渲染分支里，需要逐个回归验证图标和显示名。
和性能提交混在一起太大。

### 5. `next-themes` 预置而不是绕过

**现状**：首帧的主题 class 由 `utils/appearance.js` 的 `applyThemeClass` 直接写，
稳态由 `next-themes` 的 `setTheme` 管。两套实现要在 class 名、`colorScheme`、
系统主题解析上保持一致 —— 目前靠共用 `resolveTheme()` 保证解析一致，但写 DOM
仍是两条路径。

**深一层的做法**：在 `render` 前把 `next-themes` 的 `storageKey` 按快照写好，
或者把解析结果作为 `defaultTheme` 传给 Provider，让首帧和稳态出自同一实现，
`applyThemeClass` 随之删除。

**为什么先不做**：要依赖 `next-themes` 自身的预水合行为，得先确认它在这套多窗口
Vite SPA 下的表现。当前两条路径已经共用解析函数，漂移风险不大。

### 6. `services/*/configs.jsx` 的注册表重复

**现状**：`index.jsx`（运行时）和 `configs.jsx`（界面）是两份手工维护的服务清单，
加服务要改两处。已经加了 `src/services/configs.test.js` 把「键集合必须相同」变成
测试，漏改会在 CI 挂掉而不是等用户点开设置才炸。

**深一层的做法**：`import.meta.glob('./*/Config.jsx')` 一行取代整份清单。
**但直接用不了** —— glob 的键是目录名，而调用方用的是注册键，识别类里 15 个服务有
12 个两者不同（`baidu_ocr` 对应 `./baidu`）。真要根除，得先让目录名和注册键统一，
那是一次跨 Rust（`config.rs` 的 builtin 列表）和配置迁移的改名。

---

## 不予考虑

**每窗口独立 HTML entry**（`translate.html` / `config.html` / …）。能从机制上根除
「A 窗口拖进 B 窗口依赖」，但第一梯队做完后边际收益不大，而 Rust 侧建窗、Vite 多入口、
`App.jsx` 的窗口分发都要改。除非窗口数量继续增长，否则不做。
