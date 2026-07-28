# 上游服务可用性留档

> 探测日期：**2026-07-28**
> 探测环境：开发者本机网络（curl 直连，`--connect-timeout 8 --max-time 15`）
> 目的：Tauri v2 迁移 smoke 阶段发现部分服务无响应，逐个探测上游端点，区分「我方代码/兼容层问题」与「上游服务不可用」，留档供后续处理。

## 结论速览：当前明确不可用的上游

| 服务 | 类型 | 上游端点 | 探测结果 | 性质 | 代码能否修复 |
|------|------|---------|---------|------|:---:|
| **Lingva 翻译** | translate | `lingva.pot-app.com` | DNS 无 A 记录（No answer） | pot-app 代理服务**已下线** | ❌ 不能 |
| **Lingva TTS** | tts | `lingva.pot-app.com` | DNS 无 A 记录（No answer） | 同上（同一域名） | ❌ 不能 |
| **ECDict（在线）** | translate | `pot-app.com/api/dict` | POST 405 / GET 404（nginx 默认页） | 后端端点**已失效**（nginx 在，路由无后端） | ❌ 不能 |
| **Transmart** | translate | `transmart.qq.com` | 连接 443 超时 | 当前网络**不可达**（疑似网络环境限制或服务变更） | ⚠️ 需换网络确认 |

以上 4 项无响应**不是** v2 迁移或 HTTP 兼容层的 bug，是上游本身的问题，改代码无法解决。后续只能：等上游恢复 / 换自建代理地址 / 从默认服务列表下线。

## 免费/开箱即用服务：上游探测明细

这些服务无需用户配置凭证，可用性完全取决于上游。

| 服务 | 探测端点 | HTTP 状态 | 判定 | 备注 |
|------|---------|:---:|:---:|------|
| Bing 翻译 | `edge.microsoft.com/translate/auth` | 200 | ✅ 可用 | token 端点正常；配合兼容层裸 Body 修复（commit `6a90598`）后翻译恢复 |
| Bing 翻译 API | `api-edge.cognitive.microsofttranslator.com/translate` | 405（GET 探测，实际 POST） | ✅ 可用 | 端点存活 |
| Google 翻译 | `translate.google.com` | 200 | ✅ 可用 | |
| Yandex 翻译 | `translate.yandex.net` | 404（根路径，实际 API 路径不同） | ✅ 可用 | 端点存活；配合 form 编码修复（commit `475b5eb`） |
| Bing 词典 | `www.bing.com/dict/search` | 200 | ✅ 可用 | |
| Cambridge 词典 | `dictionary.cambridge.org` | 403 | ⚠️ 存活但反爬 | 服务器在，需正确 UA/header，实测翻译时再验证 |
| DeepL（免费网页） | `www2.deepl.com` | 404（根路径） | ⚠️ 待实测 | 端点存活，实际 API 路径未探；DeepL 官方 API 模式需 key |
| **Lingva 翻译** | `lingva.pot-app.com` | DNS 失败 | ❌ **下线** | 见上表 |
| **ECDict** | `pot-app.com/api/dict` | 405/404 | ❌ **失效** | 见上表 |
| **Transmart** | `transmart.qq.com` | 超时 | ❌ **不可达** | 见上表 |

pot-app 官方主站 `pot-app.com` 根路径返回 200，主站本身正常——失效的只是 `/api/dict` 子路由和独立的 `lingva.` 子域。

## 需配置凭证的第三方服务（不在本次探测范围）

以下服务需用户在偏好设置里填 API Key / Token / AppID 才能用。**未配置时「不能用」属于预期，不是上游故障**，后续排查这类服务前先确认凭证已填。

- **translate**：baidu、baidu_field、caiyun、niutrans、youdao、alibaba、tencent、volcengine、deepl（官方 API 模式）、openai、chatglm（智谱）、geminipro
- **recognize**：baidu、baidu_accurate、baidu_img、iflytek、iflytek_intsig、iflytek_latex、tencent、tencent_accurate、tencent_img、volcengine、volcengine_multi_lang、simple_latex
- **collection**：eudic（`api.frdic.com`，需 token）

> 注：腾讯/讯飞/火山/必应等使用「裸 v1 Body 结构」的服务，其 HTTP body 序列化缺陷已在 commit `6a90598` 修复；这些服务若仍失败，应先排查凭证与上游签名，而非兼容层。

## 本地/系统服务（不依赖公网上游）

| 服务 | 类型 | 依赖 |
|------|------|------|
| system | recognize | 系统原生 OCR（macOS Vision / Windows OCR） |
| qrcode | recognize | 本地二维码解码 |
| tesseract | recognize | 离线 OCR，需下载语言包（`pub-*.r2.dev`，一次性） |
| ollama | translate | 本地 `localhost:11434` 大模型服务 |
| anki | collection | 本地 `127.0.0.1:8765`（AnkiConnect） |

## 后续待办

- [ ] **Lingva / ECDict**：上游已下线/失效，考虑从默认服务列表移除或标记「已停用」，避免用户误选后报错。若 pot-app 官方后续恢复或提供新地址，更新服务配置。
- [ ] **Transmart**：换不同网络环境二次确认是否为本地网络限制；若全网不可达则同 Lingva 处理。
- [ ] **Cambridge / DeepL-free**：smoke 阶段实际点一次翻译，确认反爬 header / API 路径是否仍有效。
- [ ] 探测脚本可复用：见本次探测命令（curl 直连各端点，看 DNS 解析 + HTTP 状态码）。建议后续做成一个可重跑的 `scripts/probe-upstream.sh` 定期核对。
