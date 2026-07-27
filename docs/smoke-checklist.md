---
title: 冒烟测试清单（手工回归）
status: active
created: 2026-07-27
---

# neo-pot 冒烟测试清单

> 用途：每次大改（尤其 **Tauri v2 迁移**）后手工过一遍。这是当前唯一可靠的端到端回归手段。
> 记录方式：迁移前先跑一遍作为**基线**（勾选并记录行为），迁移后逐项对比。
>
> 平台：至少覆盖开发主力平台（macOS）；Windows / Linux 依赖 CI 构建产物验证。

## 环境准备

- [ ] `pnpm install` 无错
- [ ] `pnpm tauri dev` 能启动，无控制台报错
- [ ] `pnpm tauri build` 能出包

## 1. 五个窗口能正常打开与渲染

- [ ] **Config（设置）窗口**：首次运行自动弹出；八个页面（general/translate/recognize/hotkey/service/history/backup/about）均可切换、无白屏
- [ ] **Translate（翻译）窗口**：能打开，源文本/目标区/语言选择正常
- [ ] **Recognize（识别）窗口**：能打开，图片区/文本区/控制区正常
- [ ] **Screenshot（截图）窗口**：能触发、全屏截图区域可框选
- [ ] **Updater（更新）窗口**：能打开（有更新时）
- [ ] **daemon 窗口**：隐藏后台窗口存在、不可见

## 2. 核心翻译链路

- [ ] **划词翻译**：选中文本 → 快捷键/图标 → 弹出翻译结果
- [ ] **输入翻译**：快捷键唤起输入框 → 输入 → 翻译
- [ ] 多翻译服务并发出结果，结果卡片可**拖拽排序**（react-beautiful-dnd / 迁移后 hello-pangea）
- [ ] 至少验证 3 类服务各一个：
  - [ ] 普通 HTTP（如 google/bing）
  - [ ] 需签名鉴权（如 baidu[md5] / youdao[crypto-js] / chatglm[jose]）
  - [ ] LLM（如 openai / ollama）
- [ ] 语言自动检测（本地 lingua 引擎 + 在线引擎两种配置）
- [ ] 复制结果到剪贴板 / TTS 朗读

## 3. OCR 识别链路

- [ ] **截图 OCR**：快捷键 → 框选 → 识别出文字
- [ ] **OCR 翻译**：截图 → 识别 → 直接翻译
- [ ] 系统 OCR（macOS resources 二进制 / Windows Media.Ocr / Linux tesseract）
- [ ] 至少一个在线识别服务（tencent / baidu 等）
- [ ] tesseract.js 识别
- [ ] 二维码识别（qrcode）

## 4. 全局快捷键

- [ ] 划词翻译 / 输入翻译 / OCR 识别 / OCR 翻译 四个快捷键均生效
- [ ] 在设置页动态修改快捷键后立即生效（`register_shortcut_by_frontend`）
- [ ] 快捷键冲突时有通知提示

## 5. 系统托盘

- [ ] 托盘图标显示（各平台图标正确）
- [ ] 托盘菜单项：输入翻译 / 剪贴板监听 / 自动复制 / OCR / 配置 / 检查更新 / 日志 / 重启 / 退出
- [ ] 菜单语言随配置切换（11 语言）
- [ ] Windows：托盘左键点击行为

## 6. 剪贴板监听

- [ ] 开启剪贴板监听后，复制文本自动触发翻译
- [ ] 关闭后不再触发
- [ ] 自动复制模式

## 7. 配置备份 / 恢复

- [ ] **本地备份/恢复**（zip：config.json + history.db + plugins）
- [ ] **WebDAV 备份/恢复**（reqwest_dav / 迁移后新版本）
- [ ] **阿里云 OSS 备份/恢复**
- [ ] 恢复后配置/历史/插件均生效

## 8. 自动更新

- [ ] 启动时检查更新
- [ ] 有更新时弹 Updater 窗口
- [ ] 下载并安装（updater manifest 格式：v1 → 迁移后 v2 需适配 `updater/updater.mjs`）
- [ ] 安装后自动重启（`relaunch`）

## 9. 外部插件系统

- [ ] 安装 `.potext` 插件包（`install_plugin` 解压）
- [ ] 插件服务在设置页出现、可配置
- [ ] 插件调用（`eval()` 加载 + `run_binary` 调外部二进制）正常
- [ ] 插件内 `utils`（tauriFetch/http/Database/CryptoJS/run 等）注入可用

## 10. 本地 HTTP 服务（浏览器扩展/外部调用）

- [ ] 默认端口 60828 可访问
- [ ] `/translate` `/ocr_recognize` `/ocr_translate` `/selection_translate` `/input_translate` `/config` 路由响应

## 11. 平台差异化 UI

- [ ] macOS：无自绘窗口控制按钮（用系统红绿灯）；窗口阴影
- [ ] Windows/Linux：自绘窗口控制按钮（`WindowControl` 组件）
- [ ] 多显示器：窗口在正确的显示器上定位

---

## Tauri v2 迁移专项验证（Phase 3 后必查）

> 迁移已至编译通过（cargo build/test + vite build/tsc/lint 全绿）。以下为 v2 特有的运行时风险点，
> `pnpm tauri dev` 起来后重点观察控制台是否有 `permission`/`not allowed`/`scope` 报错。

- [ ] **权限（capabilities）**：各窗口能正常调用命令/插件，无 "xxx not allowed" / "URL not allowed"；
      若报错，往 `src-tauri/capabilities/migrated.json` 补对应 permission 或 scope。
- [ ] **http 兼容 shim**（`src/utils/tauri-http.ts`）：翻译/OCR 的网络请求成功——
      重点验证 `Body.json`（openai/deepl 等）、`Body.form` 多部分（simple_latex/baidu OCR 文件上传）、
      `query` 参数（baidu 翻译）、`res.data` 解析、`responseType` binary（tts 音频）。
- [ ] **托盘**：只出现**一个**托盘图标（已删 config trayIcon）；macOS 为单色模板图标；
      11 语言菜单切换、各菜单项动作、Windows 左键点击。
- [ ] **全局快捷键**（plugin-global-shortcut）：四个快捷键注册/触发/动态改。
- [ ] **剪贴板**（plugin-clipboard-manager）：文本读写；图片复制（Rust arboard）。
- [ ] **自动更新**（plugin-updater）：`check()` 判定新版本、`downloadAndInstall` 进度回调、装后 `relaunch`；
      需确认 `updater/updater.mjs` 生成的 v2 manifest（`version` 字段 + 各平台产物文件名）与实际 `tauri build` 产物一致。
- [ ] **store 持久化**（plugin-store）：配置读写、跨窗口同步；`store.js` 用 plugin-fs `watch` 监听 config.json。
- [ ] **fs baseDir**（plugin-fs）：插件列表加载（`readDir`/`readTextFile`，选项已从 `dir` 改 `baseDir`）、
      `readFile`（原 readBinaryFile）、`remove`（原 removeDir）删插件。
- [ ] **窗口阴影**：非 Linux 窗口有阴影（v2 内置 `set_shadow`）。
- [ ] **外部插件系统**：`eval` 插件加载 + 注入的 `http`（走 shim）/`Database`/`readBinaryFile` 可用。
- [ ] **DevTools**：release 下 F12 行为符合预期（Cargo 启用了 devtools feature）。

## 迁移前基线记录（Phase 3 前填写）

| 项 | 平台 | 结果 | 备注 |
|---|---|---|---|
| （示例）划词翻译 | macOS | ✅ | |
