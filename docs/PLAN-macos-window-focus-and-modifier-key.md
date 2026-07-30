---
title: PLAN — macOS 配置窗口不置顶 & 快捷键修饰键显示为 Alt
status: planned
created: 2026-07-29
note: 两个独立的 macOS 平台适配缺陷，一个在 Rust 窗口层，一个在前端快捷键录制层，互不耦合。
---

# macOS 窗口置顶与修饰键显示修复

## 一、问题现象

| # | 现象 | 平台 |
|---|------|------|
| P1 | 从托盘点开「配置」，窗口出现了但不在最顶层，仍被当前应用盖住 / 不拿键盘焦点 | 仅 macOS |
| P2 | 快捷键录制框按下 ⌥ 时显示 `Alt`，而 macOS 上该键叫 Option | 仅 macOS |

## 二、根因分析

### P1：Accessory 应用创建窗口时缺少 `activateIgnoringOtherApps`

`src-tauri/src/main.rs:86` 把应用设为菜单栏附属应用：

```rust
app.set_activation_policy(tauri::ActivationPolicy::Accessory);
```

Accessory 应用不在 Dock / Cmd-Tab 中，**不参与常规的应用激活**。这类应用要把窗口带到最前，必须显式调用 `NSApplication.activateIgnoringOtherApps:`，只调 `makeKeyAndOrderFront` 是不够的。

而 tao 0.35.3 的两条路径行为不同：

| 路径 | 实现 | 是否 activate |
|---|---|---|
| 创建窗口时 `.focused(true)` | `platform_impl/macos/window.rs:631-633`，只有 `makeKeyAndOrderFront(None)` | ❌ 否 |
| `Window::set_focus()` | → `util/async.rs:231-238`，`makeKeyAndOrderFront` + `activateIgnoringOtherApps: YES` | ✅ 是 |

`src-tauri/src/window.rs:40-96` 的 `build_window()` 中：

- 窗口已存在 → 走 `v.set_focus()`（第 57 行）→ 有 activate
- 窗口不存在 → 走 builder `.focused(true)`（第 69 行）→ **无 activate**

配置窗口没有任何 `CloseRequested` 拦截，关闭即销毁，所以每次打开都走**新建**分支——正好是缺 activate 的那条路径。

补充：`tao` 的 `Window::set_focus()` 自带守卫 `if !is_minimized && is_visible`（`window.rs:677-685`），窗口处于隐藏或最小化时会静默失败。当前配置窗口不复用实例所以碰不到，但复用路径（如翻译窗口）存在这个隐患。

### P2：`altKey` 分支未做平台判断

`src/window/Config/pages/Hotkey/index.jsx:63-74`：

```js
if (e.ctrlKey)  { newValue = 'Ctrl'; }
if (e.shiftKey) { newValue = `${newValue}+Shift`; }
if (e.metaKey)  { newValue = `${newValue}+${osType === 'Darwin' ? 'Command' : 'Super'}`; }  // ← 已判断平台
if (e.altKey)   { newValue = `${newValue}+Alt`; }                                            // ← 硬编码
```

`metaKey` 分支已经按 `osType` 区分 Command / Super，`altKey` 分支漏了。

**关键约束**：这个字符串既是 UI 显示值，也是持久化到配置、并原样传给 Rust 端注册全局快捷键的值（`Hotkey/index.jsx:101` → `hotkey.rs:78` → `hotkey.rs:29` `on_shortcut(hotkey.as_str(), ...)`）。所以改动前必须确认解析器认得新写法。

已核对 `global-hotkey 0.8.0` 的 `parse_hotkey`（`src/hotkey.rs:198-210`）：

```rust
"OPTION" | "ALT"            => Modifiers::ALT
"CONTROL" | "CTRL"          => Modifiers::CONTROL
"COMMAND" | "CMD" | "SUPER" => Modifiers::SUPER
"SHIFT"                     => Modifiers::SHIFT
```

`Option` 是 `Alt` 的合法别名，两者解析结果完全一致（`Modifiers::ALT`），且大小写不敏感。

**因此不需要数据迁移**：存量配置里的 `Alt+X` 继续能注册成功，只是 UI 上仍显示旧写法，直到用户重新录制该快捷键。这是可接受的，不引入迁移代码。

## 三、影响面

- 仓库：`Verto`（单仓）
- 文件：`src-tauri/src/window.rs`、`src/window/Config/pages/Hotkey/index.jsx`
- 平台：仅 macOS 行为变化，Windows / Linux 走 `#[cfg]` 与 `osType` 判断，行为不变
- 风险：低。P1 的改动限定在 `config_window()` 内，不动 `build_window()` 通用路径，避免影响翻译窗口既有的焦点/失焦自动关闭行为
- 兼容性：无破坏性变更，无需数据迁移（理由见 P2 根因）

## 四、实施步骤

| # | 步骤 | 文件 | 验证 |
|---|------|------|------|
| STEP-1 | `config_window()` 末尾补 `window.set_focus()`，借其内部的 `activateIgnoringOtherApps` 把应用带到前台 | `src-tauri/src/window.rs:98-105` | `cargo check` 通过；构建后从托盘点「配置」，窗口位于最顶层并获得键盘焦点 |
| STEP-2 | `keyDown()` 的 `altKey` 分支按 `osType` 输出 `Option` / `Alt`，与既有 `metaKey` 分支写法保持一致 | `src/window/Config/pages/Hotkey/index.jsx:72-74` | `pnpm lint` 通过；macOS 上录制 ⌥+⌘+A 显示 `Command+Option+A`，点确定能成功注册并触发 |

## 五、验收标准

- [ ] AC-1：macOS 上从托盘菜单点「配置」，配置窗口出现在所有窗口最前，且立即可键盘输入
- [ ] AC-2：macOS 上快捷键录制显示 `Option` 而非 `Alt`
- [ ] AC-3：含 Option 的新快捷键能注册成功并正常触发（验证 `Option` 别名被 global-hotkey 接受）
- [ ] AC-4：升级前录制的 `Alt+X` 存量配置仍能正常注册触发（无需迁移）
- [ ] AC-5：`cargo check` 与 `pnpm lint` 均通过

## 六、有意不做的事

- **不改 `build_window()` 通用路径**：翻译窗口有失焦自动关闭逻辑，强制 activate 可能改变既有交互，超出本次问题范围。
- **不做 ActivationPolicy 动态切换**：另一种方案是打开配置窗口时临时切到 `Regular`（获得 Dock 图标与菜单栏）、关闭后切回 `Accessory`。效果更完整，但会带来 Dock 图标闪现，且改动面大。`set_focus()` 已足以解决当前问题。
- **不改 `Ctrl` 的显示**：macOS 惯例写作 `Control`（或符号 ⌃⌥⌘），当前仍显示 `Ctrl`。本次只处理用户明确提出的 Option，如需统一为符号风格可另开一轮。
- **不做快捷键配置迁移**：理由见 P2 根因，`Alt` 与 `Option` 解析等价。
