<img width="200px" src="public/icon.svg" align="left"/>

# Verto

> **Verto** — 라틴어 *vertō*「돌리다, 번역하다」에서 따온 이름입니다.
> [Pot](https://github.com/pot-app/pot-desktop)을 이어받아 개발한 크로스 플랫폼 선택 번역 & OCR 도구입니다: **선택하면 번역, 캡처하면 인식, 여러 엔진 병렬 실행.**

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

<h3><a href='./README.md'>中文</a> | <a href='./README_EN.md'> English </a> | 한글</h3>

<table>
<tr>
    <td> <img src="asset/1.png">
    <td> <img src="asset/2.png">
    <td> <img src="asset/3.png">
</table>

# 목차

</div>

-   [사용법](#usage)
-   [기능](#features)
-   [지원 서비스](#supported-services)
-   [플러그인 시스템](#plugin-system)
-   [설치](#installation)
-   [외부호출](#external-calls)
-   [Wayland 지원](#wayland-support)
-   [다국어](#internationalizationweblate)
-   [기여자](#contributors)
-   [감사한 사람들](#thanks)

<div align="center">

# 사용법

</div>

| 선택영역 자동번역                       | 입력단어 번역                           | 외부호출                                                                                   |
| --------------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------ |
| 문장을 선택하고 *번역단축키*를 누릅니다 | 번역창을 열고, 번역할 문장을 입력합니다 | 다른 프로그램과 연동하여 효율적으로 사용가능합니다, [External Calls](#external-calls) 참고 |
| <img src="asset/eg1.gif"/>              | <img src="asset/eg2.gif"/>              | <img src="asset/eg3.gif"/>                                                                 |

| 클립보드 자동인식                                                    | 스크린샷 OCR언어인식              | 스크린샷 자동번역                        |
| -------------------------------------------------------------------- | --------------------------------- | ---------------------------------------- |
| 클립보드 모니터링 옵션을 통해, 텍스트를 복사하면 자동으로 번역합니다 | 화면캡쳐를 통해 문자를 인식합니다 | 화면을 캡쳐하면 인식한 문장을 번역합니다 |
| <img src="asset/eg4.gif"/>                                           | <img src="asset/eg5.gif"/>        | <img src="asset/eg6.gif"/>               |

<div align="center">
## 기능

- [X] 여러 서비스 병렬 번역 ([지원 서비스](#지원-서비스))
- [X] 여러 서비스 문자 인식 ([지원 서비스](#지원-서비스))
- [X] 여러 서비스 음성 합성 ([지원 서비스](#지원-서비스))
- [X] 단어장으로 내보내기 ([지원 서비스](#지원-서비스))
- [X] 외부 호출 ([외부 호출](#외부-호출))
- [X] 플러그인 시스템 ([플러그인 시스템](#플러그인-시스템))
- [X] Windows, macOS, Linux 지원
- [X] Wayland 지원 (KDE, Gnome, Hyprland에서 테스트)
- [X] 다국어 지원

## 지원 서비스

### 번역

- [X] [OpenAI](https://platform.openai.com/)
- [X] [ChatGLM](https://www.zhipuai.cn/)
- [X] [Gemini Pro](https://gemini.google.com/)
- [X] [Ollama](https://www.ollama.com/) (오프라인)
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

더 많은 서비스는 [플러그인 시스템](#플러그인-시스템) 참고

### 문자 인식

- [X] 시스템 OCR (오프라인)
  - [X] [Windows.Media.OCR](https://learn.microsoft.com/en-us/uwp/api/windows.media.ocr.ocrengine?view=winrt-22621) on Windows
  - [X] [Apple Vision Framework](https://developer.apple.com/documentation/vision/recognizing_text_in_images) on macOS
  - [X] [Tesseract OCR](https://github.com/tesseract-ocr) on Linux
- [X] [Tesseract.js](https://tesseract.projectnaptha.com/) (오프라인)
- [X] [Baidu](https://ai.baidu.com/tech/ocr/general)
- [X] [Tencent](https://cloud.tencent.com/product/ocr-catalog)
- [X] [Volcengine](https://www.volcengine.com/product/OCR)
- [X] [iFlytek](https://www.xfyun.cn/services/common-ocr)
- [X] [Tencent Image Translate](https://cloud.tencent.com/document/product/551/17232)
- [X] [Baidu Image Translate](https://fanyi-api.baidu.com/product/22)
- [X] [Simple LaTeX](https://simpletex.cn/)

더 많은 서비스는 [플러그인 시스템](#플러그인-시스템) 참고

### 음성 합성

- [X] 시스템 TTS

더 많은 서비스는 [플러그인 시스템](#플러그인-시스템) 참고

### 단어장

- [X] [Anki](https://apps.ankiweb.net/)
- [X] [Eudic](https://dict.eudic.net/)

더 많은 서비스는 [플러그인 시스템](#플러그인-시스템) 참고

## 플러그인 시스템

내장 서비스는 제한적이지만, 플러그인 시스템으로 기능을 확장할 수 있습니다.

### 플러그인 설치

플러그인 파일의 확장자는 `.potext`입니다. `.potext` 파일을 내려받은 뒤 `환경설정 - 서비스 설정 - 외부 플러그인 추가 - 외부 플러그인 설치`에서 해당 파일을 선택하면 설치됩니다. 설치 후에는 서비스 목록에 추가되어 내장 서비스처럼 사용할 수 있습니다.

### 문제 해결

- **지정된 모듈을 찾을 수 없음 (Windows)**: 시스템에 C++ 라이브러리가 없어 발생합니다. [여기](https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist?view=msvc-170#visual-studio-2015-2017-2019-and-2022)에서 설치하세요.
- **유효한 Win32 응용 프로그램이 아님 (Windows)**: 플러그인이 시스템 아키텍처와 맞지 않습니다. 올바른 아키텍처의 플러그인을 내려받으세요.

## 설치

> Verto는 현재 GitHub Release로만 배포됩니다. [Release](https://github.com/dreambocn/neo-pot/releases/latest) 페이지에서 플랫폼에 맞는 설치 파일을 내려받으세요.

### Windows

1. [Release](https://github.com/dreambocn/neo-pot/releases/latest) 페이지에서 최신 `.exe` 설치 파일을 내려받습니다.
   - x64: `Verto_{version}_x64-setup.exe`
   - arm64: `Verto_{version}_arm64-setup.exe`
2. 설치 파일을 더블 클릭해 설치합니다.

> **실행 후 창이 없거나 트레이 아이콘이 반응하지 않음**: WebView2가 제거/비활성화되었는지 확인하고 다시 설치/복원하세요. 또는 WebView2 런타임이 포함된 빌드 `Verto_{version}_{arch}_fix_webview2_runtime-setup.exe`를 내려받으세요.

### macOS

1. [Release](https://github.com/dreambocn/neo-pot/releases/latest) 페이지에서 최신 `.dmg`를 내려받습니다 (Apple Silicon: `Verto_{version}_aarch64.dmg`, Intel: `Verto_{version}_x64.dmg`).
2. Verto를 `Applications` 폴더로 드래그하면 설치가 완료됩니다.

> **"개발자를 확인할 수 없음" 또는 "파일이 손상됨" 안내가 뜰 때**: 터미널에서 아래 명령을 실행한 뒤 앱을 다시 실행하세요:
>
> ```bash
> sudo xattr -d com.apple.quarantine /Applications/Verto.app
> ```
>
> 접근성 권한을 반복해서 요구하거나 선택 번역이 되지 않으면 `시스템 설정 - 개인정보 보호 및 보안 - 손쉬운 사용`에서 "Verto"를 제거한 뒤 다시 추가하세요.

### Linux (Debian / Ubuntu)

1. [Release](https://github.com/dreambocn/neo-pot/releases/latest) 페이지에서 아키텍처에 맞는 `.deb`를 내려받습니다.
2. `apt-get`으로 설치합니다:

   ```bash
   sudo apt-get install ./Verto_{version}_amd64.deb
   ```

> **Arch 계열**: 최신 [Webkit2Gtk](https://archlinux.org/packages/extra/x86_64/webkit2gtk) 버전은 Nvidia 독점 드라이버의 불완전한 DMABUF 구현 때문에 실행 실패나 크래시가 발생할 수 있습니다. `/etc/environment`에 `WEBKIT_DISABLE_DMABUF_RENDERER=1`을 추가해 DMABUF를 비활성화하세요.

## 외부 호출

Verto는 다른 소프트웨어에서 호출할 수 있도록 완전한 HTTP 인터페이스를 제공합니다. `127.0.0.1:port`로 HTTP 요청을 보내면 호출되며, `port`는 Verto의 수신 포트(기본값 `60828`, 설정에서 변경 가능)입니다.

### API 문서

```bash
POST "/"                                => 주어진 텍스트 번역 (body가 대상 텍스트)
GET  "/config"                          => 설정 열기
POST "/translate"                       => 주어진 텍스트 번역 ("/"와 동일)
GET  "/selection_translate"             => 선택한 텍스트 번역
GET  "/input_translate"                 => 입력 번역 열기
GET  "/ocr_recognize"                   => 스크린샷 OCR 실행
GET  "/ocr_translate"                   => 스크린샷 번역 실행
GET  "/ocr_recognize?screenshot=false"  => 스크린샷 없이 OCR
GET  "/ocr_translate?screenshot=false"  => 스크린샷 없이 번역
```

### 예시

선택 번역을 호출하려면 `127.0.0.1:port`로 요청을 보내면 됩니다. 예를 들어 curl 사용 시:

```bash
curl "127.0.0.1:60828/selection_translate"
```

### 내장 스크린샷을 사용하지 않기

직접 준비한 스크린샷 도구로 OCR / 번역을 수행할 수 있습니다. 일부 플랫폼에서 내장 스크린샷이 동작하지 않는 문제도 해결됩니다.

1. 다른 도구로 스크린샷을 찍습니다.
2. `$CACHE/com.verto.desktop/pot_screenshot_cut.png`에 저장합니다.
3. `127.0.0.1:port/ocr_recognize?screenshot=false`로 요청을 보냅니다.

> `$CACHE`는 시스템 캐시 디렉터리입니다. 예: Windows에서는 `C:\Users\{username}\AppData\Local\com.verto.desktop\pot_screenshot_cut.png`.

Linux에서 Flameshot을 사용하는 예시:

```bash
rm ~/.cache/com.verto.desktop/pot_screenshot_cut.png && flameshot gui -s -p ~/.cache/com.verto.desktop/pot_screenshot_cut.png && curl "127.0.0.1:60828/ocr_recognize?screenshot=false"
```

## ~~기존 사용법 (빠른 선택 번역)~~

> ~~이 연동들은 상위 Pot의 Release 확장 자산(`pot.pbar` / `pot.popclipextz`)에 의존하며, Verto는 아직 제공하지 않아 취소선으로 남겨 둡니다.~~

### ~~SnipDo (Windows)~~

1. ~~[Microsoft Store](https://apps.microsoft.com/store/detail/snipdo/9NPZ2TVKJVT7)에서 SnipDo 설치~~
2. ~~Release 페이지에서 SnipDo 확장(`pot.pbar`) 내려받기~~
3. ~~파일을 더블 클릭해 설치~~
4. ~~텍스트를 선택하면 우상단에 Verto 아이콘이 나타나며, 클릭하면 번역~~

### ~~PopClip (macOS)~~

1. ~~[App Store](https://apps.apple.com/us/app/popclip/id445189367?mt=12)에서 PopClip 설치~~
2. ~~Release 페이지에서 PopClip 확장(`pot.popclipextz`) 내려받기~~
3. ~~파일을 더블 클릭해 설치~~
4. ~~PopClip 설정에서 확장을 활성화한 뒤 텍스트를 선택해 번역~~

### ~~Starry (Linux)~~

- ~~Github: [ccslykx/Starry](https://github.com/ccslykx/Starry) (개발 중, 수동 빌드 필요)~~

## Wayland 지원

Wayland 지원 수준은 배포판마다 다릅니다. 아래는 자주 겪는 문제의 해결책입니다.

### 단축키가 동작하지 않음

Tauri의 제한적인 Wayland 지원 때문에 앱 내부 단축키 방식은 Wayland에서 동작하지 않습니다. `curl`로 Verto를 호출하는 시스템 단축키를 설정하세요. [외부 호출](#외부-호출)을 참고하세요.

### 스크린샷이 동작하지 않음

일부 순수 Wayland 환경(예: Hyprland)에서는 내장 스크린샷을 사용할 수 없습니다. 다른 스크린샷 도구를 사용하세요. [내장 스크린샷을 사용하지 않기](#내장-스크린샷을-사용하지-않기)를 참고하세요. `grim`과 `slurp`를 사용하는 Hyprland 설정 예시:

```conf
bind = ALT, X, exec, grim -g "$(slurp)" ~/.cache/com.verto.desktop/pot_screenshot_cut.png && curl "127.0.0.1:60828/ocr_recognize?screenshot=false"
bind = ALT, C, exec, grim -g "$(slurp)" ~/.cache/com.verto.desktop/pot_screenshot_cut.png && curl "127.0.0.1:60828/ocr_translate?screenshot=false"
```

### 번역 창이 마우스를 따라감

Wayland에서는 정확한 마우스 좌표를 얻을 수 없어 내장 동작이 정상적으로 작동하지 않습니다. 일부 환경에서는 창 규칙으로 구현할 수 있습니다. Hyprland 예시:

```conf
windowrulev2 = float, class:(verto), title:(Translator|OCR|PopClip|Screenshot Translate)
windowrulev2 = move cursor 0 0, class:(verto), title:(Translator|PopClip|Screenshot Translate)
```

## 수동 빌드

### 요구 사항

- Node.js >= 24.0.0
- pnpm >= 10.0.0
- Rust >= 1.80.0

### 빌드 절차

1. 저장소 클론

   ```bash
   git clone https://github.com/dreambocn/neo-pot.git
   ```
2. 의존성 설치

   ```bash
   cd neo-pot
   pnpm install
   ```
3. 시스템 의존성 설치 (Linux 전용)

   ```bash
   sudo apt-get install -y libgtk-3-dev libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev patchelf libxdo-dev libxcb1 libxrandr2 libdbus-1-3
   ```
4. 개발 실행 (선택)

   ```bash
   pnpm tauri dev
   ```
5. 빌드

   ```bash
   pnpm tauri build
   ```

## ~~다국어화~~

> ~~번역은 상위 Pot의 [Weblate](https://hosted.weblate.org/engage/pot-app/) 프로젝트에서 관리되었으며, Verto는 아직 독립적인 번역 플랫폼이 없습니다.~~

## 감사의 말

- [Pot](https://github.com/pot-app/pot-desktop) — Verto가 이어받아 개발하는 상위 프로젝트
- [Tauri](https://github.com/tauri-apps/tauri) — 가볍고 친화적인 크로스 플랫폼 GUI 프레임워크
- [Bob](https://github.com/ripperhe/Bob) — 영감을 준 프로젝트
