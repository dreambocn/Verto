---
title: Verto 重构路线图
status: draft
owner: mengze.song@tuya.com
created: 2026-07-27
scope: 重构 / 依赖升级 / 性能优化 / TypeScript 工程底座 / Tauri v1→v2 迁移 / AI 产品能力底座
---

# Verto 重构路线图（Roadmap）

> 本文是**方案文档**，不是实施。经确认后按阶段推进，每阶段单独出 PLAN + 单独验证 + 单独提交（本地）。
> 目标（用户已确认）：**工程底座 + AI 产品能力都要**、**Tauri v2 迁移作为核心目标**。

## 执行状态（2026-07-27，分支 `refactor/modernization`）

| Phase | 状态 | 说明 | commit |
|---|---|---|---|
| 0 基线护栏 | ✅ 完成 | tsconfig/eslint/vitest/clippy/CI 门禁；顺带修 backup.rs 备份损坏 bug | ac55cf6 |
| 1 换库+升级 | ✅ 完成 | dnd→hello-pangea、NextUI→HeroUI、前端小版本升级、**xcap/reqwest_dav 已编译验证**（经 rsproxy 镜像解锁 crates.io） | 794283c, 34213c8, 5348a10 |
| 2 TS 底座 | ✅ 完成 | 类型化 invoke 边界 + 服务契约 + strict + env.ts；组件 .tsx 增量推进 | 5eba64b, 290b558 |
| 3 Tauri v2 | ✅ 编译通过（待冒烟） | 环境经 rsproxy.cn 镜像解锁；`tauri migrate` 打底 + 前后端全量迁移：**cargo build/test + vite build/tsc/lint/vitest 全绿**。运行时行为待手工冒烟 | 1959240, 67e0a78, 0fb6824, bed6759, bd776b9 |
| 4 性能 | ✅ 前端完成 | bundle 拆分 2137→439kB + 按窗口懒加载；Rust/度量项顺延（需运行 app / 产品决策）| 607837f |
| 5 AI 底座 | ✅ 骨架完成 | LLM prompt 模板骨架 + 单测 + 设计文档；完整功能按 D5 待单独需求 | 6563115 |

**环境突破**：原 `static.crates.io` 不可达的硬阻塞已通过配置 `rsproxy.cn` 镜像（`.cargo/config.toml`，环境相关不入库）解决，Phase 3 Rust 侧得以真实编译验证。

**Phase 3 剩余（运行时，非编译）**：需按 `docs/smoke-checklist.md` 手工冒烟验证托盘菜单/全局快捷键/剪贴板/更新/窗口/各服务 http 请求；已知待办：window-shadows→window-vibrancy（v2 依赖冲突暂注释 set_shadow）、macOS 托盘模板图标、http scope 与插件权限的运行时确认。详见 `docs/PLAN-phase-3.md`。

---

## 0. 现状快照（事实基线）

| 维度 | 现状 | 结论 |
|---|---|---|
| 产品 | pot-app fork（翻译/OCR 桌面应用），v3.0.7 | — |
| 前端 | React 18 + Vite 5 + NextUI 2 + Tailwind 3；136 `.jsx` + 41 `.ts`（仅枚举/数据）+ 5 `.js`；**无 tsconfig、无 tests、无 eslint** | 工程底座薄 |
| 状态 | Tauri store 插件持久化配置（`useConfig`，跨窗口 event 同步）+ jotai 10 个瞬时 atom | 两套并存 |
| 服务插件体系 | translate 21 / recognize 15 / tts 1 / collection 2，均"每服务一子目录 + `index.jsx`+`Config.jsx`+`info.ts`"的插件式结构；另有 `eval()` 加载的外部插件系统 | 重构与类型化重点 |
| 前端 Tauri API | `@tauri-apps/api` 各子模块散布 ~140 处 import；调用 20 个 Rust invoke 命令 | v2 迁移前端改动面 |
| 后端 | Tauri **1.8** + Rust，14 文件 ~2388 行；20 个 invoke 命令；5 个官方插件锁 `branch="v1"` | v2 迁移主体 |
| 老旧/停更依赖 | 前端：`react-beautiful-dnd`(废弃，5 文件)、`@nextui-org`(已改名 HeroUI，81 文件深耦合)；Rust：`screenshots=0.7.2`(停更→xcap)、`reqwest_dav=0.1.5`、`macos-accessibility-client 0.0.1`、`window-shadows 0.2`(归档) | 分批换 |
| CI | 仅 `package.yml`（多平台 `tauri build`）；**无 lint/test job**；Linux 用 webkit2gtk **4.0**（v2 需 4.1） | 验证护栏缺失 |
| 安全 | CSP `default-src *` + `unsafe-eval`；所有窗口 `--disable-web-security`；插件走 `eval()` | 已知风险，单列 |

**核心判断：当前"零测试、零类型"，任何大重构（尤其 Tauri v2）都是盲飞。因此 Phase 0 立护栏是一切的前提，不可跳过。**

---

## 1. 阶段总览与依赖关系

```
Phase 0  基线与护栏（tsconfig/eslint/vitest/冒烟清单/CI 门禁）   ← 必须最先
   │
   ├────────────┬───────────────────────────────┐
   ▼            ▼                                 ▼
Phase 1      Phase 2                          （可与 1 并行的 Rust 侧
低风险依赖    TypeScript 工程底座               非 v2 耦合升级并入 P1）
升级+换废弃库  （类型化 invoke 边界 + 服务契约）
   │            │
   └─────┬──────┘
         ▼
      Phase 3  ★ Tauri v1 → v2 迁移（核心）
         │
         ├──────────────┐
         ▼              ▼
      Phase 4        Phase 5
      性能优化        AI 产品能力底座
      （先度量）      （统一 LLM/流式/agent）
```

**排序理由**
- **P2（TS）放在 P3（v2）之前**：先把 20 个 invoke 命令的调用边界类型化，v2 迁移时 API 签名一变，编译器直接报错，把"运行时才炸"变成"编译期拦截"。这是 TS 对 v2 迁移的最大价值。
- **P1 换 NextUI→HeroUI / react-beautiful-dnd 放在 v2 之前**：这些是纯前端改动，与 v2 无耦合，趁早做能缩小 v2 阶段的 diff 噪音。
- **P4 性能、P5 AI 放最后**：都需要 P0 的度量基线 + P2 的类型底座才能安全展开。

---

## 2. Phase 0 — 基线与护栏（前置，不可跳过）

**目标**：在动任何重构前，建立"改坏了能立刻发现"的能力。

**具体改动**
1. 新增 `tsconfig.json`（先 `allowJs: true` + 宽松模式，兼容现有 .jsx，逐步收紧）。
2. 新增 ESLint（flat config）+ 接入现有 prettier，只做"不阻塞现有代码"的基础规则起步。
3. 引入 **Vitest** + `@testing-library/react`，为纯逻辑模块补第一批单测：`src/utils/language.ts`、`service_instance.ts`、`debounce`、`useConfig` 的同步逻辑、几个代表性 translate 服务的 URL/签名构造（crypto-js/md5/jose 三家各一个）。
4. Rust 侧：接入 `cargo clippy` + `cargo test`，为纯函数模块补最小测试（`lang_detect`、`config` 的服务白名单校验、`error` 序列化）。
5. **手工冒烟清单**（写成 `docs/smoke-checklist.md`）：5 个窗口 + 划词翻译 / 输入翻译 / OCR / 全局快捷键 / 托盘 / 剪贴板监听 / 配置备份恢复 / 自动更新——每次大改后人工过一遍。这是 v2 迁移唯一可靠的回归手段。
6. CI：给 `package.yml` 增加 `lint-and-test` job（前端 eslint+vitest、Rust clippy+test），作为构建前门禁。
7. 锁工具链：`.node-version` 已有（21），补 `rust-toolchain.toml` 固定 Rust 版本。

**验证**：`pnpm lint && pnpm test` 与 `cargo clippy && cargo test` 全绿并进 CI；冒烟清单跑通一遍作为"迁移前基线"。

**风险**：低。纯增量，不碰业务逻辑。
**工作量（粗估，AI 辅助）**：3–5 人日。

---

## 3. Phase 1 — 低风险依赖升级 + 替换废弃库

**目标**：清掉停更/废弃依赖，把风险最低、收益直接的升级先落地。

**具体改动**
1. **`react-beautiful-dnd` → `@hello-pangea/dnd`**：后者是前者的社区维护 fork，API 几乎 drop-in。改 5 个文件的 import（Translate 结果排序 + 4 个 Service 设置页排序）。
   - 备选：`@dnd-kit`（更现代但 API 不兼容，改动大）——**建议先用 hello-pangea 低成本换，dnd-kit 留待 P4/后续**。
2. **`@nextui-org/*` → HeroUI**（`@heroui/react`）：NextUI 已改名 HeroUI，v2.x 基本平滑。81 文件的 import 重命名（可脚本化 codemod），重点回归 Modal/Dropdown/Table 等复合组件。
   - ⚠️ 见「待决策 D1」：此项放 P1 还是 P3 之后。
3. 前端其它依赖 minor/patch 升级（i18next / react-i18next / framer-motion / react-icons 等），逐个升 + 冒烟。
4. **Rust 侧非 v2 耦合的升级**（可并入本阶段）：
   - `screenshots=0.7.2` → **`xcap`**（原作者继任库，截图能力）——影响 `screenshot.rs`。
   - `reqwest_dav 0.1.5` → 最新，影响 `backup.rs` 的 webdav。
   - `macos-accessibility-client`、`window-shadows` **暂不动**（与 v2 窗口/权限强耦合，放 P3 一起处理）。

**验证**：每换一个库单独提交 + 过冒烟清单相关项；P0 的单测保护逻辑不回归。

**风险**：中低。NextUI→HeroUI 面广但机械；xcap 换库需实测多显示器截图。
**工作量**：4–7 人日（HeroUI 占大头）。

---

## 4. Phase 2 — TypeScript 工程底座（"为 AI 开发打基础" 第一支柱）

**目标**：让代码库对 AI/人都"有类型可依"，把隐式约定显式化。这是收益最高的工程投资。

**具体改动**（增量迁移，不追求一次全量 .tsx）
1. **类型化 invoke 边界**：新建 `src/utils/tauri-commands.ts`，为 20 个 Rust 命令定义参数/返回类型，封装 typed `invoke`。以后所有 `invoke('xxx')` 走这层。→ 这是 P3 v2 迁移的"编译期安全网"。
2. **服务插件契约类型化**：定义四类服务的公共 interface（`TranslateService` / `RecognizeService` / `TtsService` / `CollectionService`——统一 `translate/recognize/tts/collection` 主函数签名 + `info` + `Config` 约定）。这是后续 P5 AI 能力扩展的骨架。
3. 类型化 `useConfig` / jotai atoms / `service_instance` / `env`（osType 被大量组件消费，类型化收益大）。
4. `.jsx → .tsx` 增量迁移，按"叶子组件优先、公共 hook/util 优先"推进；tsconfig 逐步收紧到 `strict`。
5. 为 `eval()` 外部插件系统的注入 `utils` 定义类型（`invoke_plugin.js`），降低插件开发心智成本。

**验证**：`tsc --noEmit` 全绿；P0 单测随迁移补充类型断言；冒烟不回归。

**风险**：中。面广但可增量、可随时停在中间状态（allowJs 保证混合可编译）。
**工作量**：8–12 人日（可与 P1 部分并行）。

---

## 5. Phase 3 — ★ Tauri v1 → v2 迁移（核心目标）

**目标**：升级到 Tauri v2，为未来（含移动端、新插件生态、权限模型）打基础。这是全局最大、风险最高的一块，**必须在 P0 护栏 + P2 类型边界就位后再做**。

**改动分解（按子系统）**
1. **配置结构重写**：`tauri.conf.json` 的 `allowlist` → v2 **capabilities/permissions** 模型（新建 `src-tauri/capabilities/*.json`）；`updater`/`systemTray`/`windows` 配置段全部迁移；三个平台 override + `webview.*.json` 同步改。
2. **官方插件迁移**（5→N，逐个换成 v2 crate + JS 包）：
   - `single-instance` / `autostart` / `log` / `sql` / `store` → v2 对应插件。
   - ⚠️ **`fs-watch` 在 v2 已移除**：`store.js` 依赖它监听 config.json 变化触发 `reload_store`——需改用 v2 的 fs watch 能力或 store 内建变更事件（见「待决策 D2」）。
3. **能力从 core 拆成插件**（v2 大变化）：`clipboard` / `global-shortcut` / `notification` / `dialog` / `http` / `os` / `process` / `updater` 在 v2 都成了独立插件，前端 `@tauri-apps/api/xxx` import 要改成 `@tauri-apps/plugin-xxx`。→ P2 的 typed invoke/边界层在此集中收敛改动。
4. **Rust 后端 API 迁移**：`WindowBuilder`（window.rs 411 行）、`SystemTray`（tray.rs 633 行，v2 tray API 大改）、`GlobalShortcutManager`（hotkey.rs）、`ClipboardManager`（clipboard.rs 轮询）、`updater`（updater.rs）、`RunEvent`/`setup` 生命周期（main.rs）。
5. **平台特定代码**：`window-shadows` → v2 内建 `set_shadow` 或 `window-vibrancy`；macOS 辅助功能、Windows OCR（windows crate）、Linux tesseract 分支逐一验证。
6. **前端 API 迁移**：`appWindow`（`@tauri-apps/api/window` → `getCurrentWindow()`）、event、path、fs、convertFileSrc 等 ~140 处 import 全面过一遍（TS 编译器 + typed 边界层辅助定位）。
7. **CI**：Linux Docker `libwebkit2gtk-4.0-dev` → **4.1**；`tauri build` 参数、updater manifest（`updater/updater.mjs` 生成的 `update.json` 格式）适配 v2。

**验证**：分子系统小步提交；每完成一个子系统过对应冒烟项；**全量冒烟清单**跑通三平台（至少当前 macOS + CI 触发 Win/Linux 构建）作为迁移完成门禁；updater 端到端验证。

**风险**：**高**。建议**在独立分支 / worktree** 进行，分子系统 PR，随时可回退。tray（633 行硬编码 11 语言菜单）和 window（多显示器动态建窗）是最难的两块。
**工作量**：15–25 人日（本路线图最大项，建议再拆独立子 PLAN）。

---

## 6. Phase 4 — 性能优化（先度量，再优化）

**目标**：基于 P0 度量基线做**有据可依**的优化，不拍脑袋。

**先建度量**：启动耗时（setup 各步）、包体积（`tauri build` 产物 + 前端 bundle 分析）、Rust 编译时长、翻译/OCR 首字延迟、内存占用。

**候选优化项（度量确认后再做）**
1. **`lingua` 22 语言 feature** 导致二进制体积/编译时间大——评估按需裁剪或懒加载语言检测模型。
2. 前端 **bundle 拆分**：5 窗口共用一个 `index.html`，评估按窗口 code-split，减少各窗口首屏加载。
3. **React 重渲染**：jotai atom 粒度、`SourceArea`/`TargetArea` 大组件、翻译多服务并发结果流。
4. **启动路径**：`main.rs` setup 串行 11 步，评估并行/延后非关键项（如 lang_detect 预热、check_update）。
5. **托盘重建成本**：`update_tray` 每次全量重建 11 语言菜单，评估缓存。
6. 剪贴板 500ms 轮询（clipboard.rs）→ 评估事件驱动。
7. **删除常驻 `daemon` 空白窗口，回收一个 webview 内核实例**（Tauri v1 遗留）。
   现状核查：`daemon.html` 是不加载任何 JS 的空页面，前端 0 引用；全仓唯一消费者是
   `window.rs:get_current_monitor()`，只用到 `available_monitors()` / `primary_monitor()`。
   Tauri 2.11 的 `AppHandle` 已通过 `shared_app_impl!` 直接提供 `available_monitors()` /
   `primary_monitor()` / `monitor_from_point(x, y)` / `cursor_position()`，**不需要任何 window 实例**，
   故 `get_daemon_window()` + `daemon.html` + `tauri.conf.json` 的 daemon 窗口配置可整体删除。
   顺带：`monitor_from_point(x, y)` 可直接替掉 `get_current_monitor()` 手写的坐标遍历循环。
   收益：常驻内存少一个 webview 实例（Windows 下对应一组 `msedgewebview2.exe` 进程）。
   **前置事实**：业务窗口（translate 失焦即 `close()`、config/recognize/screenshot 用户关闭）
   全部走真正的销毁——全仓无 `CloseRequested` 拦截、无 hide 保活，webview 资源本就已释放；
   **daemon 是当前唯一常驻的 webview**，所以"后台隐藏时释放 webview"这件事只剩它一个目标。
   **风险**：删除后应用会首次出现"零窗口"状态（现在 daemon 永远在，从未验证过），
   需在三平台实测 `RunEvent::ExitRequested` + `api.prevent_exit()`（`main.rs:180`）
   是否足以保活进程，以及托盘菜单与全局快捷键是否仍正常。

**验证**：每项优化前后同口径度量对比，回归冒烟。
**风险**：中。可能触碰核心路径，需度量护栏。
**工作量**：5–10 人日（取决于选做项）。

---

## 7. Phase 5 — AI 产品能力底座（"为 AI 开发打基础" 第二支柱）

**目标**：在 P2 类型化服务契约之上，把现有零散的 LLM 服务（openai / chatglm / geminipro / ollama）统一成可扩展的 AI 能力层，为未来 AI 功能打骨架。

**具体改动（先做骨架，不过度设计）**
1. 抽象 **AI/LLM 服务基类**：统一 provider 配置（apiKey/baseURL/model/prompt）、鉴权、错误处理，收敛现在每家各写一套的重复代码。
2. **流式输出**：现有翻译是一次性返回，AI 场景需要 streaming（typed 边界 + 前端逐字渲染）。这是 AI 体验的关键差异点。
3. **可配置 prompt / 多轮**：把翻译从"单次 text-in/text-out"扩展为支持系统提示、上下文、润色/解释等 agent 式多步能力。
4. 复用 P2 的 `TranslateService` 契约，新增 AI 服务时只实现契约，即插即用。

**验证**：新增/改造一个 AI 服务端到端跑通（流式）；旧服务不回归；补契约层单测。
**风险**：中。属于新增能力，向后兼容为主。
**工作量**：6–12 人日（取决于 AI 功能野心，建议单独立需求再细化）。

---

## 8. 待决策事项（需要你拍板，不默认）

| 编号 | 决策点 | 选项 | 我的建议 |
|---|---|---|---|
| **D1** | NextUI→HeroUI 的时机 | (a) P1 现在换 (b) 等 P3 v2 之后再换 | **P1 换**：与 v2 无耦合，早换早减少 v2 阶段 diff 噪音 |
| **D2** | v2 中 `fs-watch` 替代方案 | (a) v2 fs watch 能力 (b) 改用 store 内建变更事件 (c) 去掉文件监听、只靠 event 同步 | 迁移时评估，倾向 (b/c) 简化 |
| **D3** | Tauri v2 是否顺带做**移动端**（Android/iOS） | (a) 只做桌面 v2 (b) 预留移动端结构 | **只做桌面**：移动端是另一个大工程，先不摊大 |
| **D4** | `eval()` 外部插件系统 + 宽松 CSP + `--disable-web-security` 的安全风险 | (a) 维持现状（兼容存量插件） (b) 收紧沙箱 | 迁移中**维持现状**（核心功能依赖），单列安全债后续专项 |
| **D5** | AI 能力（P5）的产品野心 | 仅统一现有 LLM / 加流式 / 做 agent 式多步 | 建议 P5 前**单独立需求**细化，本路线图只搭骨架 |
| **D6** | 截图库 `screenshots`→`xcap` 放 P1 还是 P3 | P1 独立换 / P3 随 v2 窗口一起 | **已顺延 P3**：xcap 的 macOS 依赖 `objc2-av-foundation` 在当前环境 crates.io 网络持续超时无法下载编译验证，连同 `reqwest_dav` 升级一并顺延到 Phase 3（换网络 + 手工冒烟时做），不提交编译不过的改动 |

---

## 9. 建议执行节奏

1. **先做 Phase 0**（护栏），这是后续一切安全的前提，且能立刻看到 CI 门禁生效。
2. Phase 1 与 Phase 2 可交叉推进（前端换库 + 类型化）。
3. Phase 3（v2）在独立分支/worktree，拆成子 PLAN 逐子系统推进。
4. Phase 4/5 在 v2 稳定后启动，各自单独立需求。

> 每个 Phase 启动前，我会按 plan-required 规则单独出该 Phase 的详细 PLAN（含逐文件改动清单 + 验证脚本）再动手。

---

## 附：关键文件索引（供后续 PLAN 引用）

- 前端入口/路由：`src/main.jsx`、`src/App.jsx:17-23,116`、`src/window/Config/routes/index.jsx`
- 配置同步：`src/hooks/useConfig.jsx`、`src/utils/store.js`
- 服务聚合：`src/services/{translate,recognize,tts,collection}/index.jsx`
- 插件系统：`src/utils/invoke_plugin.js`、`src/utils/service_instance.ts`
- 拖拽（待换）：`src/window/Translate/index.jsx:2` + `src/window/Config/pages/Service/{Translate,Recognize,Tts,Collection}/index.jsx:1`
- Rust 入口/命令：`src-tauri/src/main.rs:46-160`、`src-tauri/src/cmd.rs`
- v2 迁移重灾区：`src-tauri/src/window.rs`(411)、`src-tauri/src/tray.rs`(633)、`src-tauri/src/hotkey.rs`、`src-tauri/src/clipboard.rs`、`src-tauri/src/updater.rs`
- 配置：`src-tauri/tauri.conf.json` + 三平台 override + `webview.*.json`
- CI：`.github/workflows/package.yml`、`.github/actions/build-for-linux/`
- Updater：`updater/updater.mjs`
