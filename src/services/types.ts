/**
 * 服务插件契约类型（Phase 2 工程底座）。
 *
 * 四类内置服务（translate/recognize/tts/collection）都遵循"每服务一子目录"的插件式结构：
 *   index.jsx  —— 导出主函数（下面的 *Fn）
 *   info.ts    —— 导出 `info`（ServiceInfo）；translate/recognize 额外导出 `Language`（LanguageMap）
 *   Config.jsx —— 该服务在设置页的配置表单组件
 *
 * 这里把主函数的隐式约定显式化，作为：
 * 1. 编写/校对服务实现时的类型参照；
 * 2. Phase 5 统一 LLM/AI 能力层（流式 setResult、可配置 prompt）的骨架。
 *
 * 注：现有服务多为 .jsx 且用 `export * from`，尚未静态实现这些接口；随 .tsx 增量迁移逐步落到实处。
 */

/** pot 内部语言码 → 具体服务的语言码映射（各服务 info.ts 里的 `Language` enum/对象） */
export type LanguageMap = Record<string, string>;

/** 服务元信息（各服务 info.ts 的 `info`） */
export interface ServiceInfo {
    name: string;
    /** 图标资源（import 得到的 URL 字符串） */
    icon: string;
}

// ── translate ────────────────────────────────────────────────
export interface TranslateOptions {
    /** 用户为该服务实例保存的配置 */
    config: Record<string, any>;
    /** 已检测出的源语言（pot 内部语言码） */
    detect?: string;
    /**
     * 流式结果回调：LLM 类服务（openai/ollama/geminipro/chatglm 等）在开启 stream 时
     * 会持续调用它推送结果。非流式服务不调用。Phase 5 AI 能力层以此为统一约定。
     */
    setResult?: (result: string) => void;
}

/** 普通服务返回译文字符串；词典类服务（bing_dict/cambridge_dict 等）返回结构化对象 */
export type TranslateResult = string | Record<string, any>;

export type TranslateFn = (text: string, from: string, to: string, options: TranslateOptions) => Promise<TranslateResult>;

// ── recognize（OCR）──────────────────────────────────────────
export interface RecognizeOptions {
    config: Record<string, any>;
}

/** base64 为待识别图片（不含 data: 前缀），language 为 pot 内部语言码 */
export type RecognizeFn = (base64: string, language: string, options: RecognizeOptions) => Promise<string>;

// ── tts ──────────────────────────────────────────────────────
export interface TtsOptions {
    config: Record<string, any>;
}

/** 返回音频数据（base64 或 URL），无结果时可能为 undefined */
export type TtsFn = (text: string, lang: string, options: TtsOptions) => Promise<string | undefined>;

// ── collection（生词本收藏）──────────────────────────────────
export interface CollectionOptions {
    config?: Record<string, any>;
}

export type CollectionFn = (source: string, target: string, options: CollectionOptions) => Promise<unknown>;

// ── 聚合的服务模块形态（供 index.jsx→.tsx 迁移时对齐）────────
export interface TranslateServiceModule {
    info: ServiceInfo;
    Language: LanguageMap;
    translate: TranslateFn;
}

export interface RecognizeServiceModule {
    info: ServiceInfo;
    Language: LanguageMap;
    recognize: RecognizeFn;
}

export interface TtsServiceModule {
    info: ServiceInfo;
    tts: TtsFn;
}

export interface CollectionServiceModule {
    info: ServiceInfo;
    collection: CollectionFn;
}
