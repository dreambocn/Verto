/**
 * LLM 服务共享骨架（Phase 5 AI 能力底座）。
 *
 * 现有 4 个 LLM 翻译服务（openai/chatglm/geminipro/ollama）各自内联重复实现了
 * "prompt 消息列表 + $text/$from/$to/$detect 占位符替换"的逻辑。这里把这份约定
 * 抽成纯函数 + 类型，作为统一 AI 能力层的起点：
 * - 新增 AI 服务复用本模块，避免重复；
 * - 与 services/types.ts 的 `TranslateOptions.setResult`（流式回调）配套，
 *   构成 Phase 5「统一 provider 基类 + 流式 + 可配置 prompt」的骨架。
 *
 * 注：现有服务的接入（把内联逻辑替换为本模块）需要能跑翻译冒烟后再做，
 * 见 docs/PLAN-phase-5.md。本模块本身是纯函数，已单测覆盖。
 */

/** OpenAI 风格的对话消息 */
export interface PromptMessage {
    role: 'system' | 'user' | 'assistant';
    content: string;
}

/** prompt 占位符的取值来源 */
export interface PromptVars {
    /** 待翻译原文 */
    text: string;
    /** 源语言（服务侧语言码/名） */
    from: string;
    /** 目标语言（服务侧语言码/名） */
    to: string;
    /** 已解析为服务侧语言名的检测结果（调用方负责把 pot 码映射为服务 Language 值） */
    detect?: string;
}

/** 默认翻译 prompt（与现有 openai 服务内置的一致），供未配置 promptList 时兜底 */
export const DEFAULT_TRANSLATE_PROMPT: PromptMessage[] = [
    {
        role: 'system',
        content:
            'You are a professional translation engine, please translate the text into a colloquial, ' +
            'professional, elegant and fluent content, without the style of machine translation. ' +
            'You must only translate the text content, never interpret it.',
    },
    { role: 'user', content: 'Translate into $to:\n"""\n$text\n"""' },
];

/**
 * 用 vars 替换 promptList 每条消息 content 中的 $text/$from/$to/$detect 占位符。
 * 不修改入参，返回新数组。
 */
export function renderPromptList(promptList: PromptMessage[], vars: PromptVars): PromptMessage[] {
    const { text, from, to, detect = '' } = vars;
    return promptList.map((item) => ({
        ...item,
        content: item.content
            .replaceAll('$text', text)
            .replaceAll('$from', from)
            .replaceAll('$to', to)
            .replaceAll('$detect', detect),
    }));
}
