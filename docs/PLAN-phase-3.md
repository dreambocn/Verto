---
title: PLAN — Phase 3 Tauri v1 → v2 迁移
status: compiled-pending-smoke
phase: 3
created: 2026-07-27
updated: 2026-07-27
note: >-
  原 static.crates.io 不可达的阻塞已通过配置 rsproxy.cn 镜像解决。迁移已执行完成，
  cargo build/test + vite build/tsc/lint/vitest 全绿。剩余为运行时手工冒烟。
  本 PLAN 保留作为迁移记录与冒烟检查依据。
---

# Phase 3 — Tauri v1 → v2 迁移（可执行 PLAN）

> ✅ 已执行至编译通过（前后端）。剩余：按本文件 + `docs/smoke-checklist.md` 手工冒烟。
> （历史备注：原环境 static.crates.io 不可达，已用 rsproxy.cn 镜像解锁）
> 强烈建议在 **独立分支 / git worktree** 进行，分子系统小步提交，每步过 `docs/smoke-checklist.md` 对应项。
> 迁移前先在 v1 状态跑一遍完整冒烟清单，记录为基线。

## 官方迁移工具（先跑）

```bash
# Tauri 官方自动迁移（改 Cargo.toml/package.json/tauri.conf.json 的大部分骨架）
pnpm add -D @tauri-apps/cli@latest
pnpm tauri migrate
```
`tauri migrate` 会自动完成很大一部分；下面逐项是**它做不全、需人工确认**的点。

## 成功标准

- [ ] `cargo build`（src-tauri）通过
- [ ] `pnpm build` + `pnpm typecheck` 通过
- [ ] `pnpm tauri dev` 启动，五窗口正常
- [ ] 完整冒烟清单三平台（至少 macOS + CI 触发 Win/Linux）对比基线无回归
- [ ] updater 端到端验证（manifest v2 格式）

---

## 1. 依赖变更

### 1.1 Rust（src-tauri/Cargo.toml）

```toml
[build-dependencies]
tauri-build = { version = "2", features = [] }

[dependencies]
tauri = { version = "2", features = ["tray-icon", "image-png", "devtools"] }
# v1 的能力 features（fs-all/shell-all/...）在 v2 全部移除，改由下列插件 + capabilities 提供
tauri-plugin-single-instance = "2"
tauri-plugin-autostart = "2"
tauri-plugin-store = "2"
tauri-plugin-log = "2"
tauri-plugin-sql = { version = "2", features = ["sqlite"] }
tauri-plugin-shell = "2"
tauri-plugin-http = "2"
tauri-plugin-clipboard-manager = "2"
tauri-plugin-global-shortcut = "2"
tauri-plugin-notification = "2"
tauri-plugin-dialog = "2"
tauri-plugin-os = "2"
tauri-plugin-fs = "2"
tauri-plugin-process = "2"
tauri-plugin-updater = "2"
# fs-watch 插件在 v2 已移除 → 见 §4 store.js 文件监听替代
```

平台依赖：
- `window-shadows = "0.2"`（已归档）→ 换 `window-vibrancy`（v2 生态）或 v2 window 内建 `set_shadow`。
- `macos-accessibility-client`、`windows`、`mouse_position`、`selection`、`arboard`、`screenshots`(→`xcap`) 与 Tauri 版本无关，可保留；**顺带完成 Phase 1 顺延的 `screenshots→xcap` 和 `reqwest_dav` 升级**。

### 1.2 前端（package.json）

```
@tauri-apps/api@2
@tauri-apps/cli@2 (dev)
@tauri-apps/plugin-shell @tauri-apps/plugin-http @tauri-apps/plugin-clipboard-manager
@tauri-apps/plugin-global-shortcut @tauri-apps/plugin-notification @tauri-apps/plugin-dialog
@tauri-apps/plugin-os @tauri-apps/plugin-fs @tauri-apps/plugin-process @tauri-apps/plugin-updater
@tauri-apps/plugin-store @tauri-apps/plugin-sql @tauri-apps/plugin-log @tauri-apps/plugin-autostart
```
移除：`tauri-plugin-*-api`（github v1 分支）。

---

## 2. 配置结构（tauri.conf.json，v2 大改）

- 顶层 `tauri.*` 拆分：`tauri.allowlist` **删除**；`tauri.windows`→顶层 `app.windows`；
  `tauri.security`→`app.security`；`tauri.systemTray`→`app.trayIcon`；`tauri.bundle`→顶层 `bundle`；
  `tauri.updater`→`plugins.updater`；`build.distDir`→`build.frontendDist`，`build.devPath`→`build.devUrl`。
- **权限模型**：新建 `src-tauri/capabilities/default.json`，声明各窗口所需 permission。对应 v1 allowlist：
  - shell open `.*` → `shell:allow-open`（scope 收紧到实际域名）
  - http scope http(s)://** → `http:default` + scope
  - fs $APPCONFIG/$APPCACHE → `fs:allow-*` + scope
  - clipboard-all → `clipboard-manager:allow-read-text/write-text/write-image`
  - global-shortcut-all → `global-shortcut:allow-*`
  - notification/dialog/os/path/window → 对应 `*:default`
  - protocol asset $CACHE/$CONFIG → `app.security.assetProtocol.scope`
- 三平台 override（`tauri.macos/windows/linux.conf.json`）+ `webview.*.json` 按新结构同步改。
- `additionalBrowserArgs: "--disable-web-security"`（daemon + 动态窗口）在 v2 仍可用，位置调整。
- CSP（`app.security.csp`）保持宽松以兼容 eval 插件（见 D4，安全债另案）。

---

## 3. Rust 后端 API 迁移（逐文件）

| 文件 | v1 → v2 关键改动 |
|---|---|
| `main.rs` | `.plugin(tauri_plugin_xxx::init())` 逐个注册新插件；`SystemTray`→`TrayIconBuilder`；`.system_tray()`/`.on_system_tray_event` 移除，托盘在 setup 内建；`RunEvent::ExitRequested` 保持；`Manager`/`AppHandle` API 微调 |
| `tray.rs`(633) | **改动最大**：`SystemTrayMenu/MenuItem`→v2 `Menu/MenuItem/MenuItemBuilder`；`tray_handle().set_menu()`→`TrayIcon::set_menu()`；`SystemTrayEvent`→`TrayIconEvent` + `MenuEvent`；11 语言菜单构造函数逐个迁移 |
| `window.rs`(411) | `WindowBuilder`→`WebviewWindowBuilder`；`Window`→`WebviewWindow`；`window_shadows::set_shadow`→`window-vibrancy` 或内建；多显示器 `available_monitors`/`current_monitor` API 微调 |
| `hotkey.rs` | `GlobalShortcutManager`（core）→ `tauri_plugin_global_shortcut` 的 `GlobalShortcutExt`；注册/注销 API 变化 |
| `clipboard.rs` | `ClipboardManager`（core）→ `tauri_plugin_clipboard_manager`；`arboard` 图片路径保留 |
| `updater.rs` | `tauri::updater::builder`→ `tauri_plugin_updater::UpdaterExt`；`check()` API 变化 |
| `cmd.rs` | `open_devtools`：`window.is_devtools_open()` 在 v2 仅 debug 可用，注意 cfg；其余命令基本不变 |
| `config.rs` | `tauri_plugin_store` v2 的 `StoreExt`/`with_store` API 变化；`app.config().tauri.bundle.identifier`→`app.config().identifier` |
| `system_ocr.rs` | 逻辑不变；`app_handle.config().tauri.bundle.identifier`→`.identifier` |
| `backup.rs` | 同上 identifier 路径；顺带 reqwest_dav 升级 |
| `server.rs`/`lang_detect.rs`/`screenshot.rs`/`error.rs` | 基本不变（screenshot 顺带换 xcap）|

> `app.config().tauri.bundle.identifier` → v2 `app.config().identifier` 是全局高频改动点，全仓库 grep 替换。

---

## 4. 前端 API 迁移（~140 处 import）

核心收敛点已就绪：`src/utils/tauri-commands.ts` 里 `import { invoke } from '@tauri-apps/api/tauri'` → **改这一处**为 `@tauri-apps/api/core`。其余按模块换包：

| v1 import | v2 import |
|---|---|
| `@tauri-apps/api/tauri` (invoke/convertFileSrc) | `@tauri-apps/api/core` |
| `@tauri-apps/api/window` (`appWindow`) | `@tauri-apps/api/window` 的 `getCurrentWindow()`（`appWindow` 单例移除）|
| `@tauri-apps/api/http` (fetch/Body) | `@tauri-apps/plugin-http`（`fetch` API 变为接近标准 fetch，**Body.json 等需重写**，影响所有 service）|
| `@tauri-apps/api/shell` (open) | `@tauri-apps/plugin-shell` |
| `@tauri-apps/api/fs` | `@tauri-apps/plugin-fs` |
| `@tauri-apps/api/clipboard` | `@tauri-apps/plugin-clipboard-manager` |
| `@tauri-apps/api/notification` | `@tauri-apps/plugin-notification` |
| `@tauri-apps/api/dialog` | `@tauri-apps/plugin-dialog` |
| `@tauri-apps/api/os` (env.ts) | `@tauri-apps/plugin-os`（`type()`→`type()` 同步/异步变化，`OsType` 值可能变）|
| `@tauri-apps/api/globalShortcut` | `@tauri-apps/plugin-global-shortcut` |
| `@tauri-apps/api/app` (getVersion) | `@tauri-apps/api/app`（保留）|
| `@tauri-apps/api/process` (relaunch) | `@tauri-apps/plugin-process` |
| `@tauri-apps/api/updater` | `@tauri-apps/plugin-updater` |
| `@tauri-apps/api/path` | `@tauri-apps/api/path`（保留，API 微调）|
| `@tauri-apps/api/event` | `@tauri-apps/api/event`（保留）|
| `tauri-plugin-*-api`(store/sql/log/fs-watch/autostart) | `@tauri-apps/plugin-*` |

**最大工作量**：`@tauri-apps/api/http` → `@tauri-apps/plugin-http` 的 `fetch` 语义变化，影响 37 处（几乎所有 translate/recognize/tts 服务）。v2 的 fetch 更接近标准 Web fetch，`Body.json(x)` → `JSON.stringify(x)` + headers，响应 `res.data` → `await res.json()`。建议在一个薄封装里适配，减少逐服务改动。

**fs-watch 替代（D2）**：`src/utils/store.js` 用 `tauri-plugin-fs-watch-api` 监听 config.json 变化触发 `reload_store`。v2 无此插件 → 改用 `@tauri-apps/plugin-store` 的 `onKeyChange`/`onChange` 内建监听，或去掉文件监听、仅靠现有的跨窗口 event 同步（`useConfig` 的 `${key}_changed`）。倾向后者（更简单）。

---

## 5. CI（.github/workflows/package.yml）

- Linux 构建依赖 `libwebkit2gtk-4.0-dev` → **`libwebkit2gtk-4.1-dev`**（v2 要求 4.1）；`.github/actions/build-for-linux/{Dockerfile,entrypoint.sh}` 同步改。
- `lint-and-test` job（Phase 0 新增）的 Linux 依赖同样 4.0→4.1。
- `pnpm tauri build` 参数适配 v2（bundle targets 配置位置变化）。

## 6. Updater manifest（updater/updater.mjs）

v2 updater 的 `update.json` 格式与 v1 不同（`platforms` 结构、`signature` 字段）。`updater/updater.mjs` 和 `updater-for-fix-runtime.mjs` 生成逻辑需按 v2 格式重写。

---

## 7. 执行顺序建议（分子系统提交）

1. `pnpm tauri migrate` 打底 → 提交
2. Cargo.toml + capabilities/ + tauri.conf.json 结构 → `cargo build` 能过（可能大量报错，逐个修）
3. Rust：config/identifier 全局替换 → main.rs 插件注册 → window.rs → tray.rs → hotkey/clipboard/updater
4. 前端：tauri-commands.ts 一处 import → 各 plugin 包 import → http fetch 适配（薄封装）→ appWindow→getCurrentWindow
5. store.js fs-watch 替代
6. CI webkit4.1 + updater manifest
7. 全量冒烟三平台对比基线
8. 顺带完成 screenshots→xcap、reqwest_dav 升级（Phase 1 顺延项）

## 8. 风险点

- tray.rs / window.rs 是硬骨头，预留最多时间。
- http fetch 语义变化会波及所有 service，回归面大。
- eval 插件系统在 v2 CSP/权限下仍需能跑（D4），迁移后重点验证插件加载。
- 移动端（D3）不在本次范围，只做桌面。
