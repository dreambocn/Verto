---
title: PLAN — Phase 5 AI 产品能力底座
status: skeleton-done
phase: 5
created: 2026-07-27
note: 按路线图 D5，完整 AI 产品功能需单独立需求；本阶段只搭骨架 + 出设计。
---

# Phase 5 — AI 产品能力底座（设计 + 骨架）

## 现状（4 个 LLM 翻译服务）

`src/services/translate/` 下 openai / chatglm / geminipro / ollama 四个服务各自实现了：
- provider 配置解析（requestPath/model/apiKey/service/stream/promptList/requestArguments）
- prompt 消息列表 + `$text/$from/$to/$detect` 占位符替换（**逻辑几乎一致，重复**）
- 鉴权 header 拼装（各家不同）
- 流式解析：通过 `options.setResult(partial)` 回调把增量结果推给 UI（`services/types.ts` 已把此约定类型化）

## 已交付骨架（本阶段）

- `src/services/types.ts`：四类服务契约类型，含 `TranslateOptions.setResult` 流式回调约定。
- `src/utils/llm.ts`：`PromptMessage` 类型、`DEFAULT_TRANSLATE_PROMPT`、纯函数 `renderPromptList()`
  （抽取 4 个服务重复的占位符替换逻辑），`src/utils/llm.test.ts` 单测覆盖。

## 待做（需单独需求 + 能跑翻译冒烟后实施）

### 1. 统一 LLM Provider 基类
把四个服务的重复部分收敛为一个 `createLLMTranslate(providerAdapter)`：
- 输入：provider 适配器（endpoint 构造、header 构造、请求体构造、响应/流解析）。
- 复用：`renderPromptList` + `DEFAULT_TRANSLATE_PROMPT` + 统一错误处理。
- 产出：符合 `TranslateFn` 契约的 `translate`。
- 迁移：openai/chatglm/geminipro/ollama 逐个改为提供 adapter，**每改一个跑翻译冒烟**（本环境无法冒烟，故顺延）。

### 2. 流式输出统一
- 现状 `setResult` 已是事实标准；统一 SSE/分块解析器（注意 Tauri v2 的 `plugin-http` fetch 语义变化，见 PLAN-phase-3 §4，流解析需与 v2 一起适配）。
- 非流式服务保持一次性返回。

### 3. 可配置 prompt / 多轮 / agent 式能力
- promptList 已支持自定义（openai 的 Config 有 promptList 编辑）。
- 扩展：系统提示模板库、上下文/多轮、润色/解释/总结等 agent 式多步——**属新产品功能，必须先出需求文档**（D5）。

### 4. 与 Tauri v2 的顺序关系
LLM 服务都走 `@tauri-apps/api/http` fetch，Phase 3 迁 v2 时该 fetch 语义会变（§4）。
**建议 Provider 基类重构与 Phase 3 http 适配一起做**，避免改两遍。

## 风险 / 边界

- 不在无法冒烟的环境重构 4 个 working 服务（会引入不可验证的回归）。
- agent 式多步、多轮是新功能，先立需求再实施。
- 骨架（types + llm.ts）是纯增量、已单测，可安全先行合入。
