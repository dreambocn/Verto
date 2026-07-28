<img width="200px" src="public/icon.svg" align="left"/>

# Verto

> **Verto** —— 取自拉丁语 *vertō*「转、译」。
> 一款在 [Pot](https://github.com/pot-app/pot-desktop) 基础上延续开发的跨平台划词翻译 & OCR 工具：**划词即译、截图即识、多引擎并行**。

![License](https://img.shields.io/github/license/dreambocn/neo-pot.svg)
![Tauri](https://img.shields.io/badge/Tauri-2.11-blue?logo=tauri)
![JavaScript](https://img.shields.io/badge/-JavaScript-yellow?logo=javascript&logoColor=white)
![Rust](https://img.shields.io/badge/-Rust%202021-orange?logo=rust&logoColor=white)
![Windows](https://img.shields.io/badge/-Windows-blue?logo=windows&logoColor=white)
![MacOS](https://img.shields.io/badge/-macOS-black?&logo=apple&logoColor=white)
![Linux](https://img.shields.io/badge/-Linux-yellow?logo=linux&logoColor=white)

<br/>
<hr/>
<h3>中文 | <a href='./README_EN.md'>English</a> | <a href='./README_KR.md'> 한글 </a></h3>

<table>
<tr>
    <td> <img src="asset/1.png">
    <td> <img src="asset/2.png">
    <td> <img src="asset/3.png">
</table>

# 目录

</div>

-   [使用说明](#使用说明)
-   [特色功能](#特色功能)
-   [支持接口](#支持接口)
-   [插件系统](#插件系统)
-   [安装指南](#安装指南)
-   [外部调用](#外部调用)
-   [Wayland 支持](#wayland-支持)
-   [国际化](#国际化weblate)
-   [贡献者](#贡献者)
-   [感谢](#感谢)

<div align="center">

# 使用说明

| 划词翻译                                             | 输入翻译                                                       | 外部调用                                                             |
| ---------------------------------------------------- | -------------------------------------------------------------- | -------------------------------------------------------------------- |
| 鼠标选中需要翻译的文本，按下设置的划词翻译快捷键即可 | 按下输入翻译快捷键呼出翻译窗口，输入待翻译文本后按下 回车 翻译 | 通过被其他软件调用实现更加方便高效的功能, 详见 [外部调用](#外部调用) |
| <img src="asset/eg1.gif"/>                           | <img src="asset/eg2.gif"/>                                     | <img src="asset/eg3.gif"/>                                           |

| 剪切板监听模式                                                         | 截图 OCR                                          | 截图翻译                                         |
| ---------------------------------------------------------------------- | ------------------------------------------------- | ------------------------------------------------ |
| 在任意翻译面板上点击左上角图标启动剪切板监听默认，复制文字即可完成翻译 | 按下截图 OCR 快捷键后框选需要识别区域即可完成识别 | 按下截图翻译快捷键后框选需要识别区域即可完成翻译 |
| <img src="asset/eg4.gif"/>                                             | <img src="asset/eg5.gif"/>                        | <img src="asset/eg6.gif"/>                       |

</div>

<div align="center">

## 特色功能

- [X] 多接口并行翻译（[支持接口](#支持接口)）
- [X] 多接口文字识别（[支持接口](#支持接口)）
- [X] 多接口语音合成（[支持接口](#支持接口)）
- [X] 导出到生词本（[支持接口](#支持接口)）
- [X] 外部调用（[详情](#外部调用)）
- [X] 支持插件系统（[插件系统](#插件系统)）
- [X] 支持所有 PC 平台（Windows、macOS、Linux）
- [X] 支持 Wayland（在 KDE、Gnome 以及 Hyprland 上测试）
- [X] 多语言支持

## 支持接口

### 翻译

- [X] [OpenAI](https://platform.openai.com/)
- [X] [智谱 AI](https://www.zhipuai.cn/)
- [X] [Gemini Pro](https://gemini.google.com/)
- [X] [Ollama](https://www.ollama.com/)（离线）
- [X] [阿里翻译](https://www.aliyun.com/product/ai/alimt)
- [X] [百度翻译](https://fanyi.baidu.com/)
- [X] [彩云小译](https://fanyi.caiyunapp.com/)
- [X] [腾讯翻译君](https://fanyi.qq.com/)
- [X] [腾讯交互翻译](https://transmart.qq.com/)
- [X] [火山翻译](https://translate.volcengine.com/)
- [X] [小牛翻译](https://niutrans.com/)
- [X] [Google](https://translate.google.com)
- [X] [Bing](https://learn.microsoft.com/zh-cn/azure/cognitive-services/translator/)
- [X] [Bing 词典](https://www.bing.com/dict)
- [X] [DeepL](https://www.deepl.com/)
- [X] [有道翻译](https://ai.youdao.com/)
- [X] [剑桥词典](https://dictionary.cambridge.org/)
- [X] [Yandex](https://translate.yandex.com/)

更多接口支持见 [插件系统](#插件系统)

### 文字识别

- [X] 系统 OCR（离线）
  - [X] [Windows.Media.OCR](https://learn.microsoft.com/en-us/uwp/api/windows.media.ocr.ocrengine?view=winrt-22621) on Windows
  - [X] [Apple Vision Framework](https://developer.apple.com/documentation/vision/recognizing_text_in_images) on macOS
  - [X] [Tesseract OCR](https://github.com/tesseract-ocr) on Linux
- [X] [Tesseract.js](https://tesseract.projectnaptha.com/)（离线）
- [X] [百度](https://ai.baidu.com/tech/ocr/general)
- [X] [腾讯](https://cloud.tencent.com/product/ocr-catalog)
- [X] [火山](https://www.volcengine.com/product/OCR)
- [X] [讯飞](https://www.xfyun.cn/services/common-ocr)
- [X] [腾讯图片翻译](https://cloud.tencent.com/document/product/551/17232)
- [X] [百度图片翻译](https://fanyi-api.baidu.com/product/22)
- [X] [Simple LaTeX](https://simpletex.cn/)

更多接口支持见 [插件系统](#插件系统)

### 语音合成

- [X] 系统 TTS

更多接口支持见 [插件系统](#插件系统)

### 生词本

- [X] [Anki](https://apps.ankiweb.net/)
- [X] [欧路词典](https://dict.eudic.net/)

更多接口支持见 [插件系统](#插件系统)

## 插件系统

软件内置接口数量有限，你可以通过插件系统扩展软件的功能。

### 安装插件

插件的扩展名为 `.potext`，下载得到 `.potext` 文件后，在 `偏好设置 - 服务设置 - 添加外部插件 - 安装外部插件` 中选择对应的 `.potext` 即可安装成功，添加到服务列表后即可像内置服务一样使用。

### 故障排除

- **找不到指定的模块（Windows）**：系统缺少 C++ 库，前往 [此处](https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist?view=msvc-170#visual-studio-2015-2017-2019-and-2022) 安装即可。
- **不是有效的 Win32 应用程序（Windows）**：下载的插件与系统架构不匹配，请下载正确架构的插件。

## 安装指南

> 目前仅通过 GitHub Release 发布，请从 [Release](https://github.com/dreambocn/neo-pot/releases/latest) 页面下载对应平台的安装包。

### Windows

1. 在 [Release](https://github.com/dreambocn/neo-pot/releases/latest) 页面下载最新 `exe` 安装包：
   - 64 位机器下载 `Verto_{version}_x64-setup.exe`
   - arm64 机器下载 `Verto_{version}_arm64-setup.exe`
2. 双击安装包进行安装。

> **启动后无界面 / 点击托盘无反应**：请检查是否卸载或禁用了 WebView2，如有请手动安装或恢复；也可下载内置 WebView2 运行时的版本 `Verto_{version}_{arch}_fix_webview2_runtime-setup.exe`。

### macOS

1. 从 [Release](https://github.com/dreambocn/neo-pot/releases/latest) 页面下载最新 `dmg` 安装包（Apple 芯片下载 `Verto_{version}_aarch64.dmg`，Intel 芯片下载 `Verto_{version}_x64.dmg`）。
2. 双击后将 Verto 拖入 `Applications` 文件夹即可完成安装。

> **提示「无法验证开发者」或「文件已损坏」**：打开「终端」执行以下命令后重启应用：
>
> ```bash
> sudo xattr -d com.apple.quarantine /Applications/Verto.app
> ```
>
> 若每次打开都提示辅助功能权限，或无法划词翻译，请前往 `系统设置 - 隐私与安全性 - 辅助功能`，移除「Verto」后重新添加。

### Linux（Debian / Ubuntu）

1. 从 [Release](https://github.com/dreambocn/neo-pot/releases/latest) 页面下载对应架构的 `deb` 安装包。
2. 使用 `apt-get` 安装：

   ```bash
   sudo apt-get install ./Verto_{version}_amd64.deb
   ```

> **Arch 系用户**：在最新版本的 [Webkit2Gtk](https://archlinux.org/packages/extra/x86_64/webkit2gtk) 中，由于 Nvidia 专有驱动未完全实现 DMABUF，可能导致无法启动或崩溃。请在 `/etc/environment` 中加入 `WEBKIT_DISABLE_DMABUF_RENDERER=1` 环境变量以关闭 DMABUF。

## 外部调用

Verto 提供完整的 HTTP 接口，以便被其他软件调用。向 `127.0.0.1:port` 发送 HTTP 请求即可调用，其中 `port` 为监听端口，默认 `60828`，可在软件设置中修改。

### API 文档

```bash
POST "/"                                   => 翻译给定文本（body 为待翻译文本）
GET  "/config"                             => 打开设置
POST "/translate"                          => 翻译给定文本（同 "/"）
GET  "/selection_translate"                => 翻译选中文本
GET  "/input_translate"                    => 打开输入翻译
GET  "/ocr_recognize"                      => 对截图执行 OCR
GET  "/ocr_translate"                      => 对截图执行翻译
GET  "/ocr_recognize?screenshot=false"     => 不截图，直接 OCR
GET  "/ocr_translate?screenshot=false"     => 不截图，直接翻译
```

### 示例

调用划词翻译，只需向 `127.0.0.1:port` 发送请求，例如使用 curl：

```bash
curl "127.0.0.1:60828/selection_translate"
```

### 不使用内置截图

你可以用自己的截图工具完成 OCR / 翻译，也可解决部分平台内置截图不可用的问题。

1. 使用其他工具截图；
2. 将截图保存到 `$CACHE/com.verto.desktop/pot_screenshot_cut.png`；
3. 向 `127.0.0.1:port/ocr_recognize?screenshot=false` 发送请求即可。

> `$CACHE` 为系统缓存目录，例如 Windows 上为 `C:\Users\{username}\AppData\Local\com.verto.desktop\pot_screenshot_cut.png`。

Linux 上使用 Flameshot 的示例：

```bash
rm ~/.cache/com.verto.desktop/pot_screenshot_cut.png && flameshot gui -s -p ~/.cache/com.verto.desktop/pot_screenshot_cut.png && curl "127.0.0.1:60828/ocr_recognize?screenshot=false"
```

## Wayland 支持

不同发行版对 Wayland 的支持程度不一，以下是常见问题的解决方案。

### 快捷键无法使用

由于 Tauri 对 Wayland 支持有限，应用内的快捷键方案在 Wayland 下不可用。你可以设置系统快捷键并用 `curl` 发送请求来调用 Verto，详见 [外部调用](#外部调用)。

### 截图不可用

在部分纯 Wayland 环境（如 Hyprland）中内置截图不可用，可改用其他截图工具，参考 [不使用内置截图](#不使用内置截图)。以下为 Hyprland 使用 `grim` 和 `slurp` 的配置示例：

```conf
bind = ALT, X, exec, grim -g "$(slurp)" ~/.cache/com.verto.desktop/pot_screenshot_cut.png && curl "127.0.0.1:60828/ocr_recognize?screenshot=false"
bind = ALT, C, exec, grim -g "$(slurp)" ~/.cache/com.verto.desktop/pot_screenshot_cut.png && curl "127.0.0.1:60828/ocr_translate?screenshot=false"
```

### 翻译窗口跟随鼠标

由于 Wayland 下无法获取精确的鼠标坐标，内置实现无法正常工作。对部分环境可通过窗口规则实现，以 Hyprland 为例：

```conf
windowrulev2 = float, class:(verto), title:(Translator|OCR|PopClip|Screenshot Translate)
windowrulev2 = move cursor 0 0, class:(verto), title:(Translator|PopClip|Screenshot Translate)
```

## 手动编译

### 环境要求

- Node.js >= 24.0.0
- pnpm >= 10.0.0
- Rust >= 1.80.0

### 编译步骤

1. 克隆仓库

   ```bash
   git clone https://github.com/dreambocn/neo-pot.git
   ```
2. 安装依赖

   ```bash
   cd neo-pot
   pnpm install
   ```
3. 安装系统依赖（仅 Linux）

   ```bash
   sudo apt-get install -y libgtk-3-dev libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev patchelf libxdo-dev libxcb1 libxrandr2 libdbus-1-3
   ```
4. 开发调试（可选）

   ```bash
   pnpm tauri dev
   ```
5. 构建打包

   ```bash
   pnpm tauri build
   ```

## 致谢

- [Pot](https://github.com/pot-app/pot-desktop) 本项目的上游，Verto 在其基础上延续开发
- [Tauri](https://github.com/tauri-apps/tauri) 轻量友好的跨平台 GUI 框架
- [Bob](https://github.com/ripperhe/Bob) 灵感来源
