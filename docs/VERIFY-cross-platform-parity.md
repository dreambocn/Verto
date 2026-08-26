---
title: 三端齐平改动的实测清单
status: active
created: 2026-08-24
---

# 三端齐平改动的实测清单

对应提交 `dd37f27` → `ee9caab` 五个提交。本文分两部分：

- **第一部分：验收本次修复**。已经改完的 8 项，每项列出在哪个端怎么验、期望看到什么、失败了往哪退。
- **第二部分：待定性的存疑结论**。审计里标 ⚠️ 的发现，本机无法证实，需要实测才能决定要不要继续修。

标注含义：

| 标注 | 含义 |
|---|---|
| ✅ 已实证 | 已经在本机用工具/编译器证实，**不需要**再手工测 |
| 🔴 必测 | 没有这条通过就不该发布 |
| 🟡 建议测 | 影响体验，不阻断发布 |
| ⚠️ 待定性 | 结论本身还没坐实，测完才知道要不要修 |

本机（macOS aarch64）已跑通的门禁，无需重复：`cargo clippy --all-targets` 0 error、
`cargo test` 16 passed、`pnpm lint` 0 error、`pnpm typecheck` 干净、`pnpm test` 36 passed。

## 本地起各端环境

```bash
pnpm install
pnpm tauri dev                      # 当前平台调试
pnpm tauri build                    # 当前平台出包（走 tauri.conf.json 的 targets: all）
```

Linux 侧构建依赖见 `.github/actions/build-for-linux/entrypoint.sh:43`（含 `libpipewire-0.3-dev`、`libgbm-dev`）。
日志落点用应用内「打开日志目录」，或看 `pnpm tauri dev` 的终端输出；下面提到的
`warn!` 行都在那里。

---

# 第一部分：验收本次修复

## 1. 插件系统（`fs:allow-read-text-file`）

🔴 **必测，三端各一次。这是本批改动里影响面最大的一条。**

改之前 `readTextFile` 走的 `plugin:fs|read_text_file` 在三端一律被 ACL 拒绝，
所有第三方插件（翻译/识别/TTS/收藏）都加载不出来。内置的 21 个翻译服务不碰这条
路径，所以这个故障一直没被发现。

- ✅ 已实证：重新生成的 `src-tauri/gen/schemas/capabilities.json` 里
  `read-text-file` 从零命中变为命中。**权限层确定修上了**，下面测的是端到端。

测法：

1. 装一个第三方 `.potext` 插件（设置 → 服务 → 添加外部插件）。
2. 期望：插件出现在服务列表里，图标和名字正常（说明 `info.json` 读到了）。
3. 选它做一次翻译/识别。期望：正常返回结果（说明插件 `main.js` 本体读到了）。
4. 打开 devtools 控制台，期望**不再**出现 `fs.read_text_file not allowed` 一类的 ACL 拒绝。
5. 顺带看两处同样用 `readTextFile` 的地方：设置 → 备份页能正常打开；若配了插件版 TTS，
   点朗读不报读 `info.json` 的错。

失败信号：插件列表为空、或控制台仍有 ACL 拒绝 → 说明 `migrated.json` 的改动
没生效，检查是否需要清 `src-tauri/gen/` 重新构建。

## 2. CI 门禁

🟡 **建议测，需要推一次远程才能看到。**（本仓库默认不推远程，等你决定推的时候顺手验。）

- ✅ 已实证：YAML 能解析，逐 job 打印确认四个 build job 的 `needs` 都变成了
  `[lint-and-test, change-version]`，`change-version` / `build-extension` 带
  `event_name == 'push'`。

测法：

1. 开一个 PR。期望：**只有** `Lint & Test` 一个 job 跑起来，四个 build job 与
   `build-extension` 全部不触发。
2. 在分支上故意制造一个 lint 错误（例如加一个未使用的变量并让它成为 error 级），
   push 到 master。期望：`Lint & Test` 红，四个 build job 全部 skipped，**没有产物发布**。
3. 记得把故意制造的错误撤掉。

## 3. Linux 包依赖名

🔴 **必测（rpm 尤其）。** 改之前 rpm 填的是 Debian 包名，在任何 RPM 发行版上都装不上，
而 CI 每次 tag 都无条件上传 rpm —— CI 全绿、用户装不了。

现在：deb = `libxdo3 libxcb1 libxrandr2 tesseract-ocr`，rpm = `libxdo libxcb libXrandr tesseract`。

测法：

```bash
# deb：先看声明，再在干净容器里真装
dpkg -I Verto_*_amd64.deb | grep -i depends
docker run --rm -it -v "$PWD:/pkg" ubuntu:24.04 bash -c \
  'apt-get update && apt-get install -y /pkg/Verto_*_amd64.deb && echo INSTALL_OK'

# rpm：Fedora
rpm -qpR Verto-*.x86_64.rpm
docker run --rm -it -v "$PWD:/pkg" fedora:41 bash -c \
  'dnf install -y /pkg/Verto-*.x86_64.rpm && echo INSTALL_OK'
```

期望：两条 `INSTALL_OK` 都出现。

**已知未覆盖**：rpm 的包名我按 Fedora 命名填的。openSUSE 用的是
`libxdo3` / `libxcb1` / `libXrandr2` / `tesseract-ocr`，与 Fedora 冲突，
一份 `depends` 不可能同时满足。如果 openSUSE 是目标发行版，需要另想办法
（拆两套 rpm，或干脆把这些降级为弱依赖）。测的时候请确认你实际要支持哪些发行版。

## 4. Linux arm64 的 AppImage 与自动更新

🔴 **必测。这是本批唯一带落空可能的赌注。**

改之前 arm64 只出 deb/rpm，`linux-aarch64` 不在更新清单里，该架构永远收不到更新；
同时 `createUpdaterArtifacts` 全局开启而 arm64 一个 updater-enabled target 都没有。

**我无法在本机证实 tauri bundler 支持 arm64 AppImage，也无法证实它的文件名**。
`@tauri-apps/cli` 是预编译 `.node`，`strings` 连 x86_64 在用的 `amd64` 都探不到，
说明文件名模板不在明文里。所以 `updater.mjs` 没有硬编码猜地址，而是从 release
资产列表按 `/(aarch64|arm64)\.AppImage\.tar\.gz$/` 解析，匹配不到就抛错。

两种失败都是响的，不会静默发出坏清单：

| 失败点 | 现象 | 处置 |
|---|---|---|
| arm64 不支持 AppImage | `build-for-linux` 的 aarch64 矩阵项红，`release-update` 被 skip，**本次不发布** | 回滚 `.github/actions/build.sh` 为 `-b deb rpm`（见下） |
| 资产名不是 aarch64/arm64 | `release-update` 红，报 `no release asset matching ...` 并**打印全部资产名** | 按打印出的真实名字改 `updater.mjs` 的正则 |

测法：

1. 打 tag 触发发布，盯 `build-for-linux` 的 `aarch64-unknown-linux-gnu` 矩阵项。
   期望：`src-tauri/target/aarch64-unknown-linux-gnu/release/bundle/appimage/` 有产物。
2. 看 GitHub Release 资产里有 arm64 的 `*.AppImage.tar.gz` 和同名 `.sig`。
3. 看发出的 `update.json`：`platforms['linux-aarch64']` 存在，`signature` 非空，
   `url` 能直接下载到。
4. 在 arm64 Linux 机器上装 AppImage，从旧版本触发一次「检查更新」，期望能拉到新版。

回滚（如果 arm64 AppImage 走不通）：

```sh
# .github/actions/build.sh 恢复架构特例
if [ "$INPUT_TARGET" = "x86_64-unknown-linux-gnu" ]; then
    pnpm tauri build --target $INPUT_TARGET
else
    pnpm tauri build --target $INPUT_TARGET -b deb rpm
fi
```

同时把 `updater/updater.mjs` 里 `linux_aarch64` 两行和 `platforms` 里的
`'linux-aarch64'` 条目去掉。注意：回滚后 arm64 会重新踩
`createUpdaterArtifacts` 没有 updater-enabled target 的问题——那条当初是否真的
报错，本机同样无法证实（见第二部分）。

## 5. 系统 OCR 的 `pt_pt` 语言键

🔴 **必测，三端各一次。** 改之前三张平台映射表的键写成 `pt`，而 `info.ts` 声明的是
`pt_pt`，查表得 `undefined` 并当语言参数送进 Rust。

测法（每端）：

1. 识别语言选 **葡萄牙语（葡萄牙）**，服务选「系统 OCR」，识别一张葡语图。
   期望：正常出文本。改之前是一条 IPC 参数错误。
2. 回归：**葡萄牙语（巴西）** 仍然正常（`pt_br` 这次没动）。
3. 回归：中文、英文、日文各测一次，确认没有连带影响。

顺带知悉（本次未改）：三张表里的 `yue`（粤语）是反向死键，`info.ts` 里没有这一项，
永远取不到，属既有情况。

## 6. Windows 系统 OCR 的错误处理

🔴 **必测（Windows）。这段代码本机编译器没能验证过。**

改之前 Windows 分支整条链路是 `unwrap`，截图文件不存在就 panic 在 tokio worker 上，
前端 Promise 永久 pending，识别窗卡在 loading 且看不到原因。改成了 `map_err(...)?`，
与 macOS / Linux 两个分支的错误契约对齐。

**注意验证边界**：我 `rustup target add x86_64-pc-windows-msvc` 后跑
`cargo check --target`，卡在 `ring` 的 build script（交叉编 C 代码时找不到
`assert.h`，本机没有 Windows SDK 头文件），构建止于依赖、根本没走到本 crate；
mingw 也没装。所以这段只做了人工类型推演，**没有过编译器**。

第一道验收就是 CI：**盯 `build-for-windows` job**。类型错会在那里失败，发布前
就会挡住，不会静默上线。

功能测法（Windows）：

1. 正常路径：按 OCR 热键 → 框选一块有字的区域。期望：正常识别。
2. 异常路径：按 OCR 热键 → **直接按 Esc 取消框选**，或让截图文件缺失，再触发一次
   `system_ocr`。期望：界面上出现一条可读的错误，**而不是**一直转圈。
3. 语言包缺失路径：选一个未安装语言包的语言。期望：仍然给出原来那条带微软文档
   链接的提示（这段逻辑没改）。

## 7. 窗口 setter 不再 panic

🟡 **建议测（Linux/Wayland 最相关）。**

`window.rs` 里 6 处窗口 setter 的 `unwrap` 换成了 `set_or_warn` 记日志。调用方包括
全局热键回调、托盘回调和 HTTP server 线程，而 `set_fullscreen` /
`set_always_on_top` / `set_skip_taskbar` 在 Linux 上走的是 X11 hint，Wayland 下有
真实失败可能，原来 panic 会打挂发起线程。

测法（Linux Wayland）：

1. 按 OCR 热键触发截图。
2. 期望：即使遮罩层没能置顶/没能全屏，**应用不崩**，日志里出现
   `Failed to set_fullscreen on screenshot: ...` 这类行。
3. 反复触发 5 次，期望热键一直有响应（说明发起线程没被打挂）。

## 8. 失焦自动关闭与 Wayland 窗口规则

🔴 **必测（Linux）**，并且**三端都要做一次拖窗回归**。

`patches/hyprland.patch` 早就 apply 不上了（`git apply --check` 报
`patch does not apply`），它指向重构前的 `Translate/index.jsx`，而那段
`tauri://move` 取消关窗的逻辑已经搬进 `utils/close_on_blur.js` 且无条件对三端生效。
现在按 `osType` 把 `move` 监听门在非 Linux；补丁文件已删除。

测法：

1. **Linux（尤其 Hyprland 等持续投递 move 事件的合成器）**：设置里开启
   「翻译窗口失焦后自动关闭」，触发划词翻译，然后点击别处。
   期望：窗口在约 100ms 后关闭。改之前永不关闭。
2. **Linux 回归（这是本次接受的代价）**：拖动翻译窗口标题栏。
   期望：窗口**不**在拖动中被关掉。如果被关掉了，说明该合成器拖窗也会先 blur ——
   处置见 `src/utils/close_on_blur.js` 里那段注释（放开 `osType !== 'Linux'` 条件），
   **不要**去改 blur 的防抖时长。
3. **Windows / macOS 回归**：拖动翻译窗口。期望：不关闭（这两端的 `move` 监听还在）。
4. **Hyprland 窗口规则**：README 里那两条 `windowrulev2` 的标题原来写的是
   `Translator|OCR|PopClip|Screenshot Translate`，与代码实际设的
   `Translate` / `Recognize` / `Screenshot` 一个都对不上，规则从来没命中过。
   现在已改正，按 README 抄进 Hyprland 配置，期望：翻译窗浮动、且跟随鼠标位置。

## 9. Linux 划词兜底 + 剪贴板闸门 + 二次启动入口

🔴 **必测（Linux 两种会话各一次）。**

改之前：`selection` crate 三端能力不对等（macOS 是 AX → osascript 发 Cmd+C 两级，
Windows 是 UIAutomation → 模拟 Ctrl+C 两级），而 Linux 只读 X11 PRIMARY /
Wayland primary-selection，一条路走不通就返回空串，调用方只收到空串 —— 表现是
翻译窗弹出来但完全空白、没有任何提示。

现在 Linux 上主选区为空时用 `xdotool key --clearmodifiers ctrl+c` 兜底，从剪贴板取，
取完复原剪贴板。

- ✅ 已实证：这段代码在 `#[cfg(target_os = "linux")]` 后面，macOS 编译器看不到，
  所以我临时翻转 cfg 让它在本机参与编译，`cargo check` 干净通过；再故意把
  `let clipboard` 标成 `i32`，编译器报 `E0308: expected i32, found
  &Clipboard<Wry<...>>` —— 证明编的确实是那一份。**类型是验过的**，下面测行为。

测法：

**9a. X11 / XWayland 会话（`echo $XDG_SESSION_TYPE` = x11）**

先确认装了 xdotool（`which xdotool`）。

1. 找一个改之前划词取不到文本的应用（此前的排查指向 Chromium/Electron 系与部分
   GTK4/Qt 应用，**具体哪个应用不导出主选区需要你实测确认**）。选中一段文字，按划词热键。
   期望：能取到文本并翻译。
2. **剪贴板必须被复原**：先复制一段特征串（例如 `KEEP-ME-1234`），再对别处的文字
   划词翻译，然后粘贴。期望：粘出来的还是 `KEEP-ME-1234`。
3. **不能重复翻译**：打开「剪贴板监听」，再用划词热键。
   期望：只翻译一次。改之前 500ms 轮询可能采到兜底过程的中间态，把选中文本再翻一遍。
   （这一条同时覆盖 macOS/Windows —— 那两端的兜底路径本来也会读旧值→发按键→写回，
   同一个竞态一并盖住了，所以**三端都值得测一次**。）
4. **xdotool 缺失路径**：临时把 xdotool 从 PATH 里挪走，在一个取不到主选区的应用上
   按划词热键。期望：弹出一次标题为 `Selection translate got no text` 的通知，
   日志里有 `Cannot run xdotool (...)`。**再按几次热键，通知不应重复出现**
   （整个进程生命周期只提示一次）。

**9b. 纯 Wayland 会话（Hyprland / GNOME Wayland）**

1. 在取不到主选区的应用上按划词热键。
   期望：仍然取不到（xdotool 是 X11 工具，纯 Wayland 下发不出按键），日志里有
   `Selection fallback via xdotool got nothing` 或 `xdotool exited with ...`，
   **应用不崩、不刷屏**。
2. 这种环境的正路是外部调用，见 README 的 Wayland 章节。

**9c. 二次启动叫回窗口（三端都测）**

改之前单实例回调只弹一条「已在运行」的通知，配合 `prevent_exit`（关窗不退进程），
在托盘不可见、热键又注册不上的桌面环境里用户会彻底失去入口，只能 kill 进程。

1. 启动应用，把所有窗口都关掉（进程仍在，托盘里还有）。
2. 再从桌面图标/命令行启动一次。
   期望：**设置窗口被带到最前**。改之前只弹一条通知，什么窗口都不出来。
3. 三端各做一次。Linux 上这条最关键（它是托盘和热键都失效时的最后入口）。

## 10. 复用窗口被钉在旧桌面（macOS Space / Windows 虚拟桌面 / Linux 工作区）

✅ **macOS 已实测通过（2026-08-25，本机）**；🔴 **Windows 必测**；🔴 **Linux 必测**。

`translate` / `recognize` / `screenshot` 关闭时只 hide 不 destroy（`REUSABLE_WINDOWS`），
而 macOS 的 `NSWindow` 默认被绑在它上次显示时所在的那个 Space 上。位置计算本身没问题
（`translate_window_position` 用的是鼠标所在屏），但 `show()` 只是 orderFront，窗口会
被摆回原来那个桌面 —— 表现为「划词弹窗永远出现在另一个桌面」。

三端各自的实现（能力天然不齐，落点不同）：

| 端 | 跟随当前桌面 | 全屏应用之上 |
|---|---|---|
| macOS | `CanJoinAllSpaces`（builder 的 `visible_on_all_workspaces`） | `FullScreenAuxiliary` + 层级提到 floating |
| Windows | `IVirtualDesktopManager` 每次唤起搬一次（`move_to_current_desktop`） | 层级提到 always-on-top |
| Linux | 窗管 stick 请求（同 `visible_on_all_workspaces`） | 层级提到 always-on-top（Wayland 无效，见下） |

- macOS 的 `FullScreenAuxiliary` 这一位 tao 没暴露，靠 `ns_window()` 自己改
  `collectionBehavior`（`allow_over_fullscreen`）。
- Windows 没有「窗口待在所有虚拟桌面」的能力，tao 也未实现
  `visible_on_all_workspaces`（`tao/src/window.rs:1227` 只在 macos/linux 分支调用），
  所以改成搬：`IsWindowOnCurrentVirtualDesktop` 判断 → `MoveWindowToDesktop` 搬过去。
  「当前是哪个桌面」没有公开 API，借前台窗口 `GetWindowDesktopId` 反查，成立的前提是
  调用发生在 Verto 激活之前（`build_window` 全程不碰焦点）。**每步失败只记日志**，
  退化成改造前的行为。
- 提层只对「失焦即关」的瞬态弹窗生效（`transient_popup`）：这种窗口在失焦那一刻就没了，
  层级高低观察不到，所以可观察行为不变。按前端默认值，**翻译窗命中、识别窗不命中**。

测法：

1. **macOS 普通多桌面**：桌面 1 划词翻译一次 → 切到桌面 2 → 再划词。
   期望：窗口出现在**桌面 2**。改之前出现在桌面 1，或整个桌面被切走。
2. **macOS 全屏应用**：进入某个 app 的全屏，划词翻译。
   期望：弹窗压在全屏内容之上。仍不显示的话，下一级手段是把层级从 `floating` 提到
   `statusBar`（`set_always_on_top` 给不到，需要自己设 `NSWindow.level`）。
3. **macOS 回归**：翻译窗点击别处仍自动关闭（提层不影响失焦关闭）；图钉置顶/取消置顶正常；
   把「关窗行为」改成**立即销毁**后行为不变（这条路径每次新建窗口，本来就没这个 bug ——
   也正是当初用来反证「问题出在复用而不是定位」的判据）。
4. **Windows 必测（虚拟桌面用 Win+Ctrl+D 新建、Win+Ctrl+←/→ 切换）**：
   桌面 1 划词翻译一次 → 关掉窗口（进程还在，托盘可见）→ 切到桌面 2 → 再划词。
   期望：窗口出现在**桌面 2**。失败信号有两种，要分清：
   - 窗口出现在桌面 1、你还留在桌面 2 → 搬没成功；
   - 你被整个切到桌面 1 → 搬没成功且 `set_focus` 抢了桌面（改造前就是这个表现）。

   日志（`TargetKind::LogDir`，Windows 上即 `%LOCALAPPDATA%\com.verto.verto\logs`）里会有线索，逐条对应
   `move_to_current_desktop` 的失败分支：`Failed to create IVirtualDesktopManager` /
   `IsWindowOnCurrentVirtualDesktop failed` / `No usable foreground window` /
   `GetWindowDesktopId failed` / `MoveWindowToDesktop failed`。一行都没有说明走了
   「已在当前桌面」的早退分支。
5. **Windows 必测（窗口还开着的情形）**：桌面 1 划词、窗口留着不关（关掉「失焦自动关闭」
   或直接按图钉置顶）→ 切到桌面 2 → 再按划词热键。
   期望：窗口被搬到桌面 2，**你不会被切回桌面 1**。这一条专门覆盖
   `WindowState::Visible` 分支 —— 代码刻意不看 state，因为窗口在别的桌面上时
   `is_visible()` 仍然是 true。
6. **Windows 边界**：只有一个虚拟桌面时反复划词，期望行为与改造前完全一致
   （走 `IsWindowOnCurrentVirtualDesktop` 早退，不产生日志、不多余搬动）。
7. **Windows 全屏**：把某个 app 全屏（F11 之类的无边框全屏，不是独占全屏游戏），划词。
   期望：弹窗压在上面。压不住的话先看是不是那个 app 自己置顶了。
8. **Linux 必测**：启动应用后**不要**马上 OCR，先切到另一个工作区，再按 OCR 热键。
   期望：全屏截图遮罩出现在**当前工作区**。改之前预热的遮罩窗口（`precreate_screenshot_window`
   在启动时就建好并隐藏）被钉在启动时那个工作区，表现为按了热键没反应。
   X11 和 Wayland 各测一次：这一位在 Linux 上靠窗管的 stick 支持，Wayland 下有失败可能。
9. **Linux 回归**：翻译窗弹出后切换工作区，窗口会跟着走（sticky 的预期行为）。
   若某个合成器把 sticky 窗口画到了所有工作区的最上层造成干扰，处置方向是把
   `visible_on_all_workspaces` 收窄到 macOS，Linux 改回默认 —— 代价是 Linux 退回原状。
10. **Linux 提层回归（本次新增的三端统一提层）**：X11 下划词，期望翻译窗浮在其它窗口
    之上且点击别处仍会关闭；Wayland 下期望日志里出现
    `Failed to set_always_on_top on translate: ...`（**这是预期的**，Wayland 没有
    keep_above 协议），窗口照常弹出、照常失焦关闭 —— **不崩、不卡热键**才算过。
    置顶效果在 Wayland 靠合成器规则，见 README 的 `windowrulev2`。

### 本条的验证边界（写清楚，别当成已验证）

- macOS：本机实测通过（第 1 条）。
- Windows：**实机行为完全未验证**。代码这 86 行（`com_initialized` +
  `move_to_current_desktop`）是在 macOS 上盲写的，只做到「抽成最小 crate 对着真实
  `windows` 0.58 交叉 `cargo check --target x86_64-pc-windows-msvc` + clippy 干净」。
  整仓交叉编译走不通（`zstd-sys` 需要能编 Windows 目标的 C 编译器），所以调用点那几行
  连类型检查都没过，要靠 CI 的 Windows 构建或实机编译暴露。
- Linux：只过了 macOS 侧编译。本次对 Linux 唯一的新增是提层那一句，类型上与 macOS 同构，
  但行为（stick + keep_above 在各合成器上的支持度）未验证。

## 11. 「关窗行为 = 永久保留」时启动预热翻译窗口

✅ **macOS 已实测通过（2026-08-25，dev 构建）**；🟡 **Windows / Linux 建议各测一次**。

预热本身是平台无关的（配置门槛 + `initialization_script` 注入 + 前端跳过一段启动逻辑），
没有任何 `#[cfg]` 分支，所以三端行为应当一致；列在这里是因为它牵动的是**启动路径**，
一旦出错的表现是"每次开机都凭空弹一个空翻译窗"，很显眼。

背景（这个坑值得留档，因为第一次归因归错了）：翻译窗前端的启动链末端会拉一次待翻译
文本，**窗口的显示就挂在那个回调上**（`main.jsx` 的 `prefetchInitialText` →
`SourceArea` 取初始文本的 effect → `handleNewText`）。那是为「用户按了热键才建窗」
设计的通路；预热窗口背后没有用户请求，却照样走一遍，于是启动一两秒后自己弹出来。

一开始误判成 Rust 侧的 3 秒首屏兜底（`schedule_show_fallback`）。加可见性探针后被推翻：
窗口在 **t=1000~1750ms** 就变可见（随前端加载快慢浮动，不是固定 3 秒），而兜底的
`forcing show` 日志从未出现。排除过程：`setCollectionBehavior` 前后都 `visible=false`；
跳过 Rust 侧和前端的 `setAlwaysOnTop` 后照旧弹出。**教训：3 秒 vs 1~1.75s 这个时间差
一开始就该引起怀疑，"看起来像兜底"不等于是兜底。**

现在的机制是 `BuildIntent { OnDemand, Precreate }`：Precreate 注入
`window.__VERTO_PRECREATED__`，前端据此跳过那条通路；首屏兜底只对 OnDemand 挂，
预热欠的那次记在 `PRECREATED` 里、第一次真正唤起时补上。

测法（三端相同）：

1. 设置里把「关窗行为」选成**永久保留**，重启应用。
   期望：启动后**不出现任何窗口**，一直等到你按热键。日志里应有
   `Creating new window: translate`（证明预热真的跑了），且**没有**
   `Window translate still hidden after 3s, forcing show`。
2. 紧接着按划词热键。期望：秒开（日志是 `Window existence: translate`，说明复用了预热
   那份 WebView，没有约 2 秒的冷启动），文本正常送进去。
3. 把「关窗行为」改成**延时销毁**或**立即销毁**，重启。
   期望：启动时**没有** `Creating new window: translate`（预热只在永久保留时做）。
4. 反例回归（验证兜底没被改坏）：正常按热键触发翻译，把 `SourceArea` 的前端逻辑弄坏
   （或断开 devUrl）模拟"前端起不来"。期望 3 秒后仍出现 `forcing show` 并弹出窗口 ——
   这是异常提示路径，不能因为预热改造被一并禁掉。

### 本条的验证边界

- macOS：第 1、2 步实测通过（窗口计数连续 10 秒恒为 0；随后三个入口都正常）。第 3、4 步未测。
- Windows / Linux：未测。代码无平台分支，但启动路径值得各跑一次第 1、2 步。

---

## 12. 配置生效链路：备份恢复、外部改写、失焦关窗开关

三条都是**纯配置链路**的问题，代码里没有任何 `#[cfg]` / `osType` 分支，三端同一份实现；
用户报的现象也是「Windows / macOS / Linux 都有」。

### 12.1 备份恢复后必须重启才生效（🟡 三端均未实测）

原因：`restore_from_webdav` / `local` / `aliyun` 的 `"get"` 只把 zip 解到磁盘就返回。

- Rust 侧 `StoreWrapper` 持有的内存 store 没有 reload —— 之后**任何**一次
  `store.save()`（拖一下翻译窗就会回写窗口几何）都会把恢复前的旧内存整份写回
  config.json，恢复结果被静默回滚。
- 托盘菜单、全局热键、代理、剪贴板监听都是启动时按配置一次性建好的，Rust 侧没有重建
  通路（`tray::update_tray` 只有前端改语言/自动复制时才会被调）。所以「关掉窗口重开只有
  窗口样式变了、托盘还是旧的」。

现在三条恢复路径统一走 `config::reload_store_and_restart()` —— 与老用户迁移
（`migrate_legacy`）**完全相同**的既有实现：先 reload 内存 store，再 `app.restart()`。
前端提示改成在 invoke **之前**弹（`config.backup.restoring`），因为重启之后那次
invoke 的 Promise 永远不会 resolve。

测法（三端相同，三条入口各测一次）：

1. 在 A 机备份到 WebDav，改几项一眼能看出来的配置（**应用语言**最直观，托盘菜单会跟着变）。
2. 在 B 机「恢复备份」→ 选中那份 zip。
   期望：先弹「正在恢复备份，完成后将自动重启…」，随后应用自行重启；重启后**托盘菜单
   语言**、热键、窗口样式全部是备份里的值，不需要人工重启。
3. 「从文件导入」和「阿里云盘恢复」重复一次第 2 步。
4. 反例回归：恢复一个损坏的 zip。期望弹错误 toast 且**不重启**。

### 12.2 外部改写 config.json 不同步到已打开的窗口（✅ macOS 已实测）

`startConfigWatch` 原来只 `store.reload()` + 刷快照。刷快照只让**之后才挂载**的组件拿到
新值，已经在屏幕上的 `useConfig` 还停在旧 state 上 —— 表现为设置页显示的和实际配置对不上。

绕过前端的写入都没有通知：Rust 侧直接 `set`（托盘切剪贴板监听、后台剔除失效服务）、
用户手改 config.json、备份恢复。现在 watch 回调会 diff 新旧快照，只对**真正变了的项**
广播 `${key}_changed`。只挑变化项是必须的：config.json 每次保存都是整份重写，全量广播
会把服务配置弹窗里用户没提交的编辑（`useConfig` 的 `sync:false` 模式）冲掉。

### 12.3 识别窗「失去焦点时关闭窗口」开关失效（✅ macOS 已实测，含 A/B 对照）

两个根因：

1. **单向 disarm**。`Translate/index.jsx` 和 `Recognize/index.jsx` 的 effect 只有
   `if (!closeOnBlur) unlistenBlur()`，没有反向挂回去的分支。而窗口是复用的
   （`REUSABLE_WINDOWS`）：识别窗默认 `recognize_close_on_blur = false`，建窗那一刻就被
   摘掉监听，之后在设置里打开只会改 React state，**没有任何一处会把监听挂回去**。
   「关窗行为 = 永久保留」时窗口永不销毁，于是这个开关**永久失效** —— 正是用户报的现象。
2. **监听没有窗口作用域**。tauri 把 `tauri://blur` 用 `emit_to_window` 发出
   （`manager/window.rs:179`，filter 只匹配 `EventTarget::Window{label}`），但
   `event/listener.rs:310` 的 `match_any_or_filter` 是 `target == Any || filter(target)`，
   而 `@tauri-apps/api` 的全局 `listen()` 注册的正是 `target: Any` —— 结果是**任意一个
   窗口失焦，所有窗口的回调都会被触发**，`tauri://focus` 同理。两个 Verto 窗口同时可见
   时，点另一个窗口会把这个窗口待执行的关闭 cancel 掉，失焦关窗时灵时不灵。

现在机制收敛成 `createCloseOnBlur(...).sync(enabled)`：一律走 `appWindow.listen`
（窗口作用域），挂/摘幂等，组件只保留一个 `useEffect(..., [closeOnBlur, pined])`
调 `sync(closeOnBlur && !pined)`；图钉按钮和「默认置顶」不再各自 arm/disarm。

**macOS A/B 对照实测（2026-08-26，dev 构建）**，同一条判别序列：

```
a) 建窗前把 recognize_close_on_blur 置 false
b) curl /ocr_recognize?screenshot=false   → 建出识别窗（此时 disarmed）
c) 窗口活着时把配置改回 true（外部直接改 config.json）
d) curl /config                            → 配置窗抢焦点，制造 blur
e) curl /ocr_recognize?screenshot=false   → 看日志有没有 "Restoring hidden window"
```

| | 第 e 步日志 | 结论 |
|---|---|---|
| 旧代码 | 只有 `Window existence: recognize` | 窗口还开着 → 开关失效（**bug 复现**）|
| 新代码 | `Window existence` + `Restoring hidden window: recognize` | 窗口已被关掉 → 开关生效 |

这条序列同时验证了 12.2：若外部改写没广播到活着的窗口，第 c 步的 true 根本到不了前端。

### 12.4 图钉的定义、默认值与作用范围（✅ macOS 已实测）

**图钉的定义（只有这一个）：钉住 = 这个窗口不会因为失去焦点而关闭，同时置顶。**
它是对当次弹窗的一次性覆盖：默认关闭、不从任何配置派生、窗口谢幕即复位。

改之前有四处偏离这个定义：

1. **图钉按钮直接写 `appWindow.setAlwaysOnTop(!pined)`**，而 Rust 建窗/复原时也会为
   「失焦即关的瞬态弹窗」写同一个属性（`window.rs` 的 `transient_popup`，读的就是
   `translate_close_on_blur` / `recognize_close_on_blur`）。两个写者抢一个 OS 属性 ——
   取消图钉会把 Rust 那次提层一并撤掉，弹窗在全屏应用之上时会突然掉到后面去。
2. **翻译窗的图钉初值挂在「窗口默认置顶」上**：开着该配置的用户一开窗图钉就是亮的，
   而识别窗根本读不到这个配置、恒定是灰的 —— 同一个按钮两端表现不一致。
3. **「窗口默认置顶」顺手压掉了失焦关窗**。两个设置项在设置页里并排放着却互相否决，
   界面上完全看不出来：同时开着时「失去焦点时关闭窗口」从来没生效过。
4. **图钉状态跨弹窗泄漏**。`pined` 是 React state，而窗口是复用的（WebView 连同 state
   一起留着），除了按钮自己没有任何地方复位 —— 钉过一次之后后续每个弹窗都还是钉住的，
   「关窗行为 = 永久保留」下永远回不来。

现在的模型（`hooks/useWindowPin.jsx`，翻译窗和识别窗共用同一份，是仅有的两个带图钉的窗口）：

| 配置「失焦关闭」 | 图钉 | 实际置顶 | 实际失焦关闭 |
|---|---|---|---|
| 开 | 灰 | 是（瞬态提层，用户观察不到）| **会关** |
| 开 | 亮 | 是 | 不关 |
| 关 | 灰 | 否（除非「窗口默认置顶」开着）| 不关 |

「窗口默认置顶」**两个弹窗各有一项**：翻译窗 `translate_always_on_top`（原有），识别窗
`recognize_always_on_top`（新增，默认关，位于 偏好设置 → 文字识别，排在「失去焦点时关闭
窗口」之后，与翻译设置页的排列一致）。识别窗原来读不到任何置顶默认值，图钉恒定从灰开始，
而翻译窗有 —— 同一个按钮两端表现不一致。

文案没有自己编：16 个语种在 `config.translate.always_on_top` 下已有人工翻译，同一个词
原样复制到 `config.recognize.always_on_top`；其余 6 个语种（fa_IR / ja_JP / nb_NO /
nn_NO / tk_TM / tr_TR）连翻译窗那条都没有，按既有惯例回落英文。
| 关 | 亮 | 是 | 不关 |

- 置顶只在一处写：`setAlwaysOnTop(pined || closeOnBlur || alwaysOnTop)`。取消图钉不再
  撤掉瞬态提层，Rust 侧的三端提层能力（第 10 条、`e9b21c1`）原样保留。
- **「窗口默认置顶」从此只管置顶**，不再压制失焦关窗。⚠️ 这是行为变化：同时开着这两项的
  用户会发现翻译窗开始失焦自动关闭了（以前不会）。想要旧行为就手动点图钉，或关掉
  「失去焦点时关闭窗口」。
- Rust 在 `hide_and_schedule_reclaim` 里 `emit_to` 一个 `window_hidden`，前端收到后复位。
  **必须 `emit_to` 不能 `emit`**：`Manager::emit` 是广播，两个窗口挂着同名监听，广播会让
  另一个窗口跟着复位（同 12.3 那个 `EventTarget::Any` 的坑）。

macOS 实测（2026-08-26，dev 构建）：

1. `window_hidden` 定向 —— 翻译窗与识别窗同时活着，用配置窗抢焦点让识别窗失焦自动关闭，
   临时探针**只在识别窗触发一次**，翻译窗没有收到。
3. 两项互相独立 —— 把 `recognize_always_on_top=false` / `translate_always_on_top=true`
   设成相反值，临时探针打出
   `label=recognize ... alwaysOnTop=false` 与 `label=translate ... alwaysOnTop=true`，
   各读各的（改之前识别窗恒为 `alwaysOnTop=false`，因为它压根没接这个参数）。
4. 实时生效 —— 窗口活着时把 `recognize_always_on_top` 改成 true，识别窗的探针从
   `alwaysOnTop=false` 变成 `alwaysOnTop=true`，翻译窗没有被带偏。这同时又验证了 12.2
   的外部改写广播。
2. 新语义 —— 在 `translate_always_on_top = true` + `translate_close_on_blur = true` 下
   唤起翻译窗再抢焦点，日志出现 `Blur` → `Confirm Blur`，随后
   `Restoring hidden window: translate`，即窗口**确实失焦关闭了**。旧语义下
   `always_on_top` 会把图钉置为亮并压制失焦关窗，不会有 `Confirm Blur`。

`hooks/useWindowPin.test.jsx` 覆盖 8 条：默认关闭、不受「窗口默认置顶」影响、钉住即不关且
置顶、配置为 null 时不动作、`window_hidden` 复位、卸载摘监听等。

未实测：图钉按钮本身要鼠标点击，本机驱动不了 —— **「点图钉 → 关窗 → 再唤起，图钉已复位」
这条完整链路需要你手工走一遍**。逻辑上它只依赖已验证的 `window_hidden` 送达。

### 本条的验证边界

- macOS：12.2 / 12.3 / 12.4 按上表实测通过（dev 构建，A/B 对照）。**12.1 的三条恢复入口都需要
  真实网盘或文件对话框，未实测** —— 只做到「Rust 编译通过 + 与既有 `migrate_legacy`
  共用同一份 `reload_store_and_restart` 实现」，属 ⚠️推断，不是已验证。
- Windows / Linux：全部未实测。三条改动都没有平台分支，但 12.1 牵动**重启**、12.3 牵动
  **窗口事件**，建议各跑一次上面的测法。
- 12.3 的第 2 个根因（跨窗口事件串扰）只在**两个 Verto 窗口同时可见**时才显形，
  单窗口场景看不出差别；三端各自的窗口管理器对 focus/blur 的投递时机不同，
  Linux（尤其 Wayland）值得单独确认一次。

# 第二部分：待定性的存疑结论

这些是审计里标 ⚠️ 的发现：本机无法证实，**测完才知道要不要修**。每条给出判定方法和
若成立时的处置方向。按端分组，方便你一次开一台机器扫完。

## Linux

| # | 存疑结论 | 怎么判定 | 若成立 |
|---|---|---|---|
| L1 | **托盘创建失败是致命的**：`main.rs` 里热键注册失败只降级弹通知，而 `create_tray(app.handle())?` 直接上抛让 setup 失败。Linux 是唯一会真失败的一端（缺 appindicator、无 DBus session） | 在没有 appindicator 的环境、或 GNOME 未装 SNI 扩展的环境启动 | 用户看到的是「应用完全打不开」而不是「托盘没了但还能用」→ 把 `create_tray` 改成 warn 降级，与热键一致 |
| L2 | **deb/rpm 未声明 appindicator 与 pipewire/gbm 运行时依赖**。构建脚本自己写明这些是必需的（`entrypoint.sh:41-45`），但 `depends` 里没有。本次只修了错名，**没有加新包**——每加一个名字都是我无法验证的装包阻断风险 | 干净容器装 deb 后：(a) 进程能否起来（`libpipewire-0.3.so` 是否硬链接）；(b) 托盘图标是否出现；(c) 截图是否可用 | 补 `libayatana-appindicator3-1`、`libpipewire-0.3-0`、`libgbm1`，并在 CI 加一步纯净容器启动断言 |
| L3 | **tesseract 语言包一个都没声明**。代码提供 22 种语言（`linuxLangMap`），`depends` 只有 `tesseract-ocr` 一个包 | deb 装完后选「简体中文 + 系统 OCR」 | 报找不到 `chi_sim.traineddata` → 把 `linuxLangMap` 用到的语言包全加进 depends（或至少在 Linux 上把语言下拉收窄到实际可用集合） |
| L4 | **缺语言包时的提示把人带错**：`system_ocr.rs:165` 拼出的是 `tesseract-ocr-chi_sim`（下划线），Debian 实际是 `chi-sim`（连字符） | 触发 L3，照提示 `apt install tesseract-ocr-chi_sim` | 必然 "Unable to locate package" → 拼包名前把 `_` 换成 `-` |
| L5 | **AppImage 用户 100% 撞 "Tesseract not installed!"**：AppImage 没有依赖机制，而它恰好是唯一有自动更新的 Linux 格式 | 装 AppImage，在一台没有 tesseract 的机器上用系统 OCR | AppImage 内置 tesseract（或改用 `externalBin`），或首启检测并给安装指引 |
| L6 | **`transparent` 配置在 Linux 是假开关**：`apply_window_effects` 的 Linux 分支整个是空的，而窗口无条件 `transparent(true)`，既没有 Windows 的 clear 分支也没有 macOS 的 `background_color` 兜底 | 关掉「透明效果」，看窗口是否仍然透明；再在无合成器的 X11 会话里看 | 让 `transparent = false` 也走 `background_color(...)`，或在设置页把该开关在 Linux 下标注为「仅影响界面半透明度」 |
| L7 | **`app_theme = system` 反而强制浅色**：tao 的 Linux 实现是 `set_gtk_application_prefer_dark_theme(theme == Some(Dark))`，`None` ⇒ `false`；而 macOS 的 `set_ns_theme(None)` 是交回系统。另外 `WindowBuilder::theme()` 在 Linux 被 tao 完全忽略（只读 xdg portal） | `app_theme` 设 system + 系统深色，看滚动条/右键菜单/原生输入控件是否撞色 | 在 Linux 上把 `'system'` 解析成实际的 dark/light 再传给 `setTheme`（前端已有 `resolveTheme`） |
| L8 | **翻译窗定位在 Wayland 失效**：`current_mouse_position()` 取不到就退回 `(0,0)`，`set_position` 在 Linux 最终走 `gtk_window_move`（Wayland 下大概率被忽略） | Wayland 下开「跟随鼠标」，看窗口落在哪 | 至少加一条「拿不到有效鼠标坐标就居中」的 fallback，别静默停在 `(0,0)` |
| L9 | **`auto` 模式给 tesseract 多传两个空字符串参数**：`system_ocr.rs:132` 的 `args = ["", ""]`，实际执行 `tesseract <path> stdout "" ""`，位置参数会被当 config 文件名 | Linux 上用 `auto` 语言做系统 OCR，看是否报 config 读取错误 | 改成 `Vec<&str>`，`auto` 时不追加参数。注意它可能被误判成 "Language data not installed!"（`system_ocr.rs:157` 的 `contains("data")` 分支），把人引到错误方向 |
| L10 | **托盘图标是 512×512 全彩 PNG**，另两端是 16+32 多帧 ico；libappindicator 会写盘再由面板缩放 | 看托盘图标是否发虚/占位偏大 | 换成 `icons/32x32.png` |
| L11 | **AppStream 元数据从未被打包**，且 id（`com.verto.verto` vs 实际 `com.verto.desktop`）、launchable、版本（停在 3.0.7）三处都与实际不符 | `dpkg -L verto \| grep metainfo`；在 GNOME Software / KDE Discover 里看条目 | 通过 `bundle.linux.deb.files` 装到 `/usr/share/metainfo/`，并同步 id/launchable/release |

## Windows

| # | 存疑结论 | 怎么判定 | 若成立 |
|---|---|---|---|
| W1 | **抓图走 GDI BitBlt**：`xcap = "0.9"` 未启用非默认的 `wgc` feature（Windows.Graphics.Capture） | 对硬件解码的视频、全屏游戏、DRM 保护内容框选 OCR | 得到黑块 → Cargo.toml 给 xcap 打开 `features = ["wgc"]`（Win10 1903+） |
| W2 | **热键「一失败即中断」**：`hotkey.rs` 的循环里 `register(...)?` 直接退出，而前端把非 macOS 的 Meta 键一律映射成 `Super`，Windows 上 `Win+X` 系大量被 Explorer 独占 | 把第一项（划词翻译）设成 `Super+X` 之类，看后面 3 个热键还能不能注册 | 循环内改为收集错误、逐项继续，通知里带上哪个热键失败 |
| W3 | **注册成功但被系统吞掉时前端仍提示「设置成功」** | 录一个 `Super` 系组合，看提示与实际是否一致 | 录到 Super 时给平台相关的警示文案 |
| W4 | **`cut_image` 越界**：`sub_image` 不做边界校验，`to_image()` 逐像素越界即 panic；入参来自前端 `imgWidth / screen.width` 的 DPI 换算，125%/150% 缩放下可能超出 1~2px | 在 125% 和 150% 缩放下反复框选到屏幕最右/最下边缘 | `cut_image` 改成返回 `Result` 并先 clamp |
| W5 | **截图按「显示器坐标精确相等」匹配**：`screenshot.rs:29-32` 用 `find(m.x()==x && m.y()==y)`，而 xcap 取的是 `EnumDisplaySettings` 的 `dmPosition`，Tauri 用的是 `MONITORINFO.rcMonitor`，两个来源不同 | 混合 DPI 多屏下按 OCR 热键 | 「按了没反应」（Err 只落 console）→ 改成「包含鼠标点的显示器」判断，并给这条 Err 用户可见提示 |
| W6 | **`recognize` 窗口缺 `set_skip_taskbar`**：translate 和 screenshot 都调了，recognize 没有 | 打开识别窗，看任务栏/Alt-Tab 里有没有它 | 补一次 `set_skip_taskbar(true)`，与 translate 对齐 |

## macOS

| # | 存疑结论 | 怎么判定 | 若成立 |
|---|---|---|---|
| M1 | **OCR sidecar 的 `chmod +x` 跑在 `tauri build` 之后**（`package.yml:214-215`），来不及进 bundle，只能靠运行期 chmod 兜底；走签名+公证路径时，往已签名 `.app` 内改文件权限会破坏 signature 封印 | **只在配了 `APPLE_CERTIFICATE` 等 secrets 时才会触发**。配好后出一次签名产物，装上、用系统 OCR、再重启应用看 Gatekeeper 是否拦 | 把 `chmod +x` 挪到 `tauri build` **之前**（或 `git update-index --chmod=+x`），删掉运行期兜底 |
| M2 | **系统 OCR 结果缺中文去空格后处理**：Linux 处理 zh_cn/zh_tw，Windows 还多处理 `ja`，macOS 只 `trim()` —— 三端同输入不同输出，且无注释说明是刻意的 | 同一张中日文图在三端各做一次系统 OCR，比对结果里的空格 | 把去空格逻辑提到 switch 之外按 `lang` 统一处理 |
| M3 | **截图无权限与用户取消无法区分**：macOS 走 `screencapture`，`.output()` 的返回被 `let _ =` 丢掉，退出码和 stderr 都不看；全仓唯一的权限检查是辅助功能，不覆盖屏幕录制 | 在系统设置里撤销 Verto 的屏幕录制权限，再按 OCR 热键 | 「什么都不发生」→ 补 `CGPreflightScreenCaptureAccess` 检查并弹引导 |
| M4 | **翻译窗带原生最小化键但点了会先 blur 直接关窗**，按键语义与行为不符 | 点翻译窗的最小化按钮 | 给该窗口 `minimizable(false)` |
| M5 | **首帧底色跟不上系统外观切换**：`SYSTEM_PREFERS_DARK` 是 `Lazy<bool>`，进程内只求值一次（注释里已承认要重启才更新） | `app_theme = system`，运行中切换系统深浅，看新建窗口首帧 | 一次约 1 帧的错色。优先级很低；要修就监听 `NSApplicationDidChangeEffectiveAppearance` 后失效 |

## 三端共通

| # | 存疑结论 | 怎么判定 | 若成立 |
|---|---|---|---|
| C1 | **TTS 整域只剩一个已下线的云服务**：`services/tts/index.jsx` 只导出 `lingva_tts`，而 `docs/upstream-service-status.md:12` 记录该代理已下线、改代码无法修复；全仓无任何系统语音合成（grep `speechSynthesis\|espeak\|SAPI\|AVSpeech\|say` 零命中）。且失败链完全静默：`lingva/index.jsx:17-20` 失败返回 `undefined`，`useVoice.jsx:14` 用的是无失败回调的老式 `decodeAudioData` | 三端各点一次「朗读」 | 无声音、无提示（预期就是这样，这条是**确认结论**而非排查）→ 要么补平台原生 TTS 后端（macOS `say`/AVSpeechSynthesizer、Windows SAPI、Linux `espeak-ng`/`spd-say`），要么先退一步用 WebView 的 `window.speechSynthesis`（Linux 的 WebKitGTK 需 speech-dispatcher，需实测） |
| C2 | **`server.rs` 只绑 IPv4 回环**，且 `:58`/`:93` 两处 `unwrap` 一 panic 就打死唯一的 server 线程，此后所有外部调用静默失效直到重启 | (a) 用 `localhost:60828` 而非 `127.0.0.1:60828` 发请求（Windows 默认 hosts 常同时有 `::1`）；(b) 发一个非 UTF-8 body 或发完立刻断连，再试下一次外部调用 | 同时监听 `::1`，两处 `unwrap` 改成 `if let Err` + warn，`read_to_string` 换 `read_to_end` + `from_utf8_lossy` |
| C3 | **插件二进制的跨端正确性完全甩给插件作者**：`run_binary` 不补 `.exe`、不 canonicalize、不补 Unix 可执行位，而 `current_dir` + 相对程序名在 Rust std 里明确是「平台特定且不稳定」 | 用一个 `run('./xxx')` 写相对路径的插件，在三端各跑一次 | mac/Linux 能跑、Windows 报找不到文件 → 把 `cmd_name` 显式 join 到 `plugin_path` 再传 `Command::new`，Windows 下自动补 `.exe`，Unix 下首次运行补 `0o755` |
| C4 | **插件安装解压不恢复可执行位**：`zip.extract()` 只在 zip 条目带 Unix mode 时才 `set_permissions`，Windows 工具打的包通常不带 | 用一个在 Windows 上打包的跨平台 `.potext`，在 mac/Linux 装上并运行 | `Permission denied`（且错误信息看不出是权限问题）→ 解压后在 `#[cfg(unix)]` 下补 `0o755` |
| C5 | **Win/Linux 安装包完全未签名**（macOS 有完整签名+公证分支）。不影响自动更新（updater 用的是独立的 minisign 密钥） | Windows 上装 NSIS 包 | SmartScreen「未知发布者」警告 → 若要消除，配 `certificateThumbprint` 或 `signCommand` + `timestampUrl`。**也可能是有意取舍，需产品确认** |

---

# 已排除的怀疑（不必再测）

这些是审计中查证为**否**的结论，留档避免重复劳动：

- **`osType` 不存在两套取值混用**。全库只有 `src/utils/env.ts:1` 一处 import
  `@tauri-apps/plugin-os` 并做了归一化；26 处比较全用 `Darwin`/`Windows_NT`/`Linux`，
  没有一处用 tauri 2 的 `macos`/`windows`/`linux`；`public/logo/` 下三个文件名也对得上。
  **前端不存在「某端判断恒为 false」的静默失效。**
  （唯一一处真混用在 `backup.rs:444-449` 的 `other => other`，让 Linux 落到小写
  `linux`，只影响自动备份的文件名前缀，不影响跨端恢复。本次未改。）
- **capabilities 没有任何 `platforms` 平台限制**。全仓只有一个 `migrated.json`，
  `"windows": ["*"]` 是窗口 label 通配不是平台；遍历 ACL 清单全部插件，无一条
  permission 带 `platforms` 约束 →「某个 invoke 只在某端被权限拒绝」这类问题
  在本仓库不存在。除已修的 `read-text-file` 外，前端用到的每个插件命令都有权限覆盖。
- **开机自启动、单实例三端都有真实实现**（autostart 2.5.1 走注册表 / LaunchAgent /
  `~/.config/autostart` 并额外处理 AppImage 路径；single-instance 2.4.3 走
  Windows / zbus DBus / Unix socket），不存在某端没编进去。
- **三端安装包都真实产出并上传**，整个 workflow 零 `continue-on-error`，
  每个 upload 都带 `if-no-files-found: error`。
- **几处 `cfg(not(...))` 是正确的、不是漏端**：`set_shadow` 排除 Linux（上游只有
  Win+mac 分支）、`set_tooltip` 跳过 Linux（gtk 后端是空实现）、`window-vibrancy`
  不引入 Linux（该 crate 只有 macos/windows 两个后端）、macOS 走 `screencapture`
  而无 screenshot 窗口是设计选择。这些代码注释与依赖源码一致。
- **21 个翻译服务 + collection + 13 个云 OCR + qrcode/tesseract(WASM) 全平台无关**，
  无 `osType` 分支、无外部进程。剪贴板三端一致（arboard 已开 `wayland-data-control`）。
- **托盘点击事件配置项只对 Windows 可见**与后端 `#[cfg(target_os = "windows")]`
  是成对的，Linux 属真实平台限制（libappindicator 不下发 click 事件，
  `show_menu_on_left_click` 被上游忽略）。**macOS 技术上支持、疑似误藏**，
  属产品判断而非缺陷。
