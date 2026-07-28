<img width="200px" src="public/icon.svg" align="left"/>

# Verto

> **Verto** — from the Latin *vertō*, "to turn, to translate".
> A cross-platform translation & OCR tool, continued from [Pot](https://github.com/pot-app/pot-desktop): **translate what you select, recognize what you capture, run multiple engines in parallel.**

![License](https://img.shields.io/github/license/dreambocn/neo-pot.svg)
![Tauri](https://img.shields.io/badge/Tauri-2.11-blue?logo=tauri)
![JavaScript](https://img.shields.io/badge/-JavaScript-yellow?logo=javascript&logoColor=white)
![Rust](https://img.shields.io/badge/-Rust%202021-orange?logo=rust&logoColor=white)
![Windows](https://img.shields.io/badge/-Windows-blue?logo=windows&logoColor=white)
![MacOS](https://img.shields.io/badge/-macOS-black?&logo=apple&logoColor=white)
![Linux](https://img.shields.io/badge/-Linux-yellow?logo=linux&logoColor=white)

<br/>
<hr/>
<div align="center">

<h3><a href='./README.md'>中文</a> | English | <a href='./README_KR.md'> 한글 </a></h3>

<table>
<tr>
    <td> <img src="asset/1.png">
    <td> <img src="asset/2.png">
    <td> <img src="asset/3.png">
</table>

# Table of Contents

</div>

-   [Usage](#usage)
-   [Features](#features)
-   [Supported Services](#supported-services)
-   [Plugin System](#plugin-system)
-   [Installation](#installation)
-   [External Calls](#external-calls)
-   [Wayland Support](#wayland-support)
-   [Internationalization](#internationalizationweblate)
-   [Contributors](#contributors)
-   [Thanks](#thanks)

<div align="center">

# Usage

</div>

| Translation by selection                        | Translate by input                                                    | External calls                                                                           |
| ----------------------------------------------- | --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Select text and press the shortcut to translate | Press shortcut to open translation window, translate by hitting Enter | More efficient workflow by integrating other apps, see [External Calls](#external-calls) |
| <img src="asset/eg1.gif"/>                      | <img src="asset/eg2.gif"/>                                            | <img src="asset/eg3.gif"/>                                                               |

| Clipboard Listening                                                                                                          | Screenshot OCR                     | Screenshot Translation                   |
| ---------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- | ---------------------------------------- |
| Click the top left icon on any translation panel to start clipboard listening. Copied text will be translated automatically. | Press shortcut, select area to OCR | Press shortcut, select area to translate |
| <img src="asset/eg4.gif"/>                                                                                                   | <img src="asset/eg5.gif"/>         | <img src="asset/eg6.gif"/>               |

<div align="center">
## Features

- [X] Parallel translation across multiple services ([Supported Services](#supported-services))
- [X] OCR across multiple services ([Supported Services](#supported-services))
- [X] Text-to-Speech across multiple services ([Supported Services](#supported-services))
- [X] Export to vocabulary apps ([Supported Services](#supported-services))
- [X] External calls ([External Calls](#external-calls))
- [X] Plugin system ([Plugin System](#plugin-system))
- [X] Windows, macOS and Linux
- [X] Wayland support (tested on KDE, Gnome and Hyprland)
- [X] Multi-language UI

## Supported Services

### Translation

- [X] [OpenAI](https://platform.openai.com/)
- [X] [ChatGLM](https://www.zhipuai.cn/)
- [X] [Gemini Pro](https://gemini.google.com/)
- [X] [Ollama](https://www.ollama.com/) (Offline)
- [X] [Ali Translate](https://www.aliyun.com/product/ai/alimt)
- [X] [Baidu Translate](https://fanyi.baidu.com/)
- [X] [Caiyun](https://fanyi.caiyunapp.com/)
- [X] [Tencent Transmart](https://transmart.qq.com/)
- [X] [Volcengine Translate](https://translate.volcengine.com/)
- [X] [NiuTrans](https://niutrans.com/)
- [X] [Google Translate](https://translate.google.com)
- [X] [Bing Translate](https://learn.microsoft.com/zh-cn/azure/cognitive-services/translator/)
- [X] [Bing Dictionary](https://www.bing.com/dict)
- [X] [DeepL](https://www.deepl.com/)
- [X] [Youdao](https://ai.youdao.com/)
- [X] [Cambridge Dictionary](https://dictionary.cambridge.org/)
- [X] [Yandex](https://translate.yandex.com/)

More services via the [Plugin System](#plugin-system)

### Text Recognition

- [X] System OCR (Offline)
  - [X] [Windows.Media.OCR](https://learn.microsoft.com/en-us/uwp/api/windows.media.ocr.ocrengine?view=winrt-22621) on Windows
  - [X] [Apple Vision Framework](https://developer.apple.com/documentation/vision/recognizing_text_in_images) on macOS
  - [X] [Tesseract OCR](https://github.com/tesseract-ocr) on Linux
- [X] [Tesseract.js](https://tesseract.projectnaptha.com/) (Offline)
- [X] [Baidu](https://ai.baidu.com/tech/ocr/general)
- [X] [Tencent](https://cloud.tencent.com/product/ocr-catalog)
- [X] [Volcengine](https://www.volcengine.com/product/OCR)
- [X] [iFlytek](https://www.xfyun.cn/services/common-ocr)
- [X] [Tencent Image Translate](https://cloud.tencent.com/document/product/551/17232)
- [X] [Baidu Image Translate](https://fanyi-api.baidu.com/product/22)
- [X] [Simple LaTeX](https://simpletex.cn/)

More services via the [Plugin System](#plugin-system)

### Text-to-Speech

- [X] System TTS

More services via the [Plugin System](#plugin-system)

### Collection

- [X] [Anki](https://apps.ankiweb.net/)
- [X] [Eudic](https://dict.eudic.net/)

More services via the [Plugin System](#plugin-system)

## Plugin System

The built-in services are limited, but you can extend Verto through the plugin system.

### Installing a Plugin

Plugin files use the `.potext` extension. After downloading a `.potext` file, go to `Preferences - Service Settings - Add External Plugin - Install External Plugin` and select the file. Once installed, it appears in the service list and works like a built-in service.

### Troubleshooting

- **The specified module could not be found (Windows)**: the system is missing C++ libraries. Install them from [here](https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist?view=msvc-170#visual-studio-2015-2017-2019-and-2022).
- **Not a valid Win32 application (Windows)**: the plugin does not match your system architecture. Download the plugin for the correct architecture.

## Installation

> Verto is currently published only via GitHub Releases. Download the package for your platform from the [Release](https://github.com/dreambocn/neo-pot/releases/latest) page.

### Windows

1. Download the latest `.exe` installer from the [Release](https://github.com/dreambocn/neo-pot/releases/latest) page:
   - x64: `Verto_{version}_x64-setup.exe`
   - arm64: `Verto_{version}_arm64-setup.exe`
2. Double-click the installer to install.

> **No window on launch / tray icon unresponsive**: check whether WebView2 was uninstalled or disabled, and reinstall/restore it. Alternatively download the build with a bundled WebView2 runtime: `Verto_{version}_{arch}_fix_webview2_runtime-setup.exe`.

### macOS

1. Download the latest `.dmg` from the [Release](https://github.com/dreambocn/neo-pot/releases/latest) page (Apple Silicon: `Verto_{version}_aarch64.dmg`, Intel: `Verto_{version}_x64.dmg`).
2. Drag Verto into the `Applications` folder.

> **"cannot be opened because the developer cannot be verified" or "file is damaged"**: open Terminal, run the command below, then restart the app:
>
> ```bash
> sudo xattr -d com.apple.quarantine /Applications/Verto.app
> ```
>
> If you are repeatedly prompted for Accessibility permission, or selection translation stops working, go to `System Settings - Privacy & Security - Accessibility`, remove "Verto", and add it again.

### Linux (Debian / Ubuntu)

1. Download the `.deb` for your architecture from the [Release](https://github.com/dreambocn/neo-pot/releases/latest) page.
2. Install with `apt-get`:

   ```bash
   sudo apt-get install ./Verto_{version}_amd64.deb
   ```

> **Arch-based distros**: recent [Webkit2Gtk](https://archlinux.org/packages/extra/x86_64/webkit2gtk) versions can fail to start or crash with proprietary Nvidia drivers due to incomplete DMABUF support. Add `WEBKIT_DISABLE_DMABUF_RENDERER=1` to `/etc/environment` to disable DMABUF.

## External Calls

Verto exposes a complete HTTP interface so it can be driven by other software. Send HTTP requests to `127.0.0.1:port`, where `port` is Verto's listening port (default `60828`, configurable in settings).

### API Docs

```bash
POST "/"                                => Translate given text (body is the text)
GET  "/config"                          => Open settings
POST "/translate"                       => Translate given text (same as "/")
GET  "/selection_translate"             => Translate selected text
GET  "/input_translate"                 => Open input translation
GET  "/ocr_recognize"                   => Run OCR on a screenshot
GET  "/ocr_translate"                   => Translate a screenshot
GET  "/ocr_recognize?screenshot=false"  => OCR without taking a screenshot
GET  "/ocr_translate?screenshot=false"  => Translate without taking a screenshot
```

### Example

To trigger selection translation, send a request to `127.0.0.1:port`, e.g. with curl:

```bash
curl "127.0.0.1:60828/selection_translate"
```

### OCR Without Built-in Screenshot

Use your own screenshot tool for OCR / translation. This also works around platforms where the built-in screenshot fails.

1. Take a screenshot with another tool.
2. Save it to `$CACHE/com.verto.desktop/pot_screenshot_cut.png`.
3. Send a request to `127.0.0.1:port/ocr_recognize?screenshot=false`.

> `$CACHE` is the system cache dir, e.g. on Windows `C:\Users\{username}\AppData\Local\com.verto.desktop\pot_screenshot_cut.png`.

Example using Flameshot on Linux:

```bash
rm ~/.cache/com.verto.desktop/pot_screenshot_cut.png && flameshot gui -s -p ~/.cache/com.verto.desktop/pot_screenshot_cut.png && curl "127.0.0.1:60828/ocr_recognize?screenshot=false"
```

## ~~Existing Usages (Quick selection translation)~~

> ~~These integrations rely on upstream Pot's Release extension assets (`pot.pbar` / `pot.popclipextz`), which Verto does not yet provide — kept here struck through.~~

### ~~SnipDo (Windows)~~

1. ~~Install SnipDo from the [Microsoft Store](https://apps.microsoft.com/store/detail/snipdo/9NPZ2TVKJVT7)~~
2. ~~Download the SnipDo extension (`pot.pbar`) from the Release page~~
3. ~~Double-click the file to install it~~
4. ~~Select some text; a Verto icon appears at the top-right of the selection — click it to translate~~

### ~~PopClip (macOS)~~

1. ~~Install PopClip from the [App Store](https://apps.apple.com/us/app/popclip/id445189367?mt=12)~~
2. ~~Download the PopClip extension (`pot.popclipextz`) from the Release page~~
3. ~~Double-click the file to install it~~
4. ~~Enable the extension in PopClip settings, then translate by selecting text~~

### ~~Starry (Linux)~~

- ~~Github: [ccslykx/Starry](https://github.com/ccslykx/Starry) (still in development, compile manually)~~

## Wayland Support

Support for Wayland varies across distributions. Here are solutions to common issues.

### Shortcuts don't work

Due to Tauri's limited Wayland support, the in-app shortcut scheme does not work under Wayland. Set a system shortcut that calls Verto via `curl`, see [External Calls](#external-calls).

### Screenshot doesn't work

On some pure Wayland environments (e.g. Hyprland) the built-in screenshot is unavailable. Use another screenshot tool instead, see [OCR Without Built-in Screenshot](#ocr-without-built-in-screenshot). Example config for Hyprland using `grim` and `slurp`:

```conf
bind = ALT, X, exec, grim -g "$(slurp)" ~/.cache/com.verto.desktop/pot_screenshot_cut.png && curl "127.0.0.1:60828/ocr_recognize?screenshot=false"
bind = ALT, C, exec, grim -g "$(slurp)" ~/.cache/com.verto.desktop/pot_screenshot_cut.png && curl "127.0.0.1:60828/ocr_translate?screenshot=false"
```

### Translation window follows the mouse

Verto cannot get accurate mouse coordinates under Wayland, so the built-in behavior does not work. For some environments you can use window rules, e.g. Hyprland:

```conf
windowrulev2 = float, class:(verto), title:(Translator|OCR|PopClip|Screenshot Translate)
windowrulev2 = move cursor 0 0, class:(verto), title:(Translator|PopClip|Screenshot Translate)
```

## Manual Compilation

### Requirements

- Node.js >= 24.0.0
- pnpm >= 10.0.0
- Rust >= 1.80.0

### Steps

1. Clone the repository

   ```bash
   git clone https://github.com/dreambocn/neo-pot.git
   ```
2. Install dependencies

   ```bash
   cd neo-pot
   pnpm install
   ```
3. Install system dependencies (Linux only)

   ```bash
   sudo apt-get install -y libgtk-3-dev libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev patchelf libxdo-dev libxcb1 libxrandr2 libdbus-1-3
   ```
4. Develop (optional)

   ```bash
   pnpm tauri dev
   ```
5. Build

   ```bash
   pnpm tauri build
   ```

## ~~Internationalization~~

> ~~Translations were hosted on upstream Pot's [Weblate](https://hosted.weblate.org/engage/pot-app/) project; Verto has no dedicated translation platform yet.~~

## Thanks

- [Pot](https://github.com/pot-app/pot-desktop) — the upstream project Verto continues from
- [Tauri](https://github.com/tauri-apps/tauri) — a lightweight, friendly cross-platform GUI framework
- [Bob](https://github.com/ripperhe/Bob) — inspiration
