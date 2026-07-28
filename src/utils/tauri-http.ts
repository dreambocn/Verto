/**
 * Tauri v1 → v2 HTTP 兼容层（Phase 3）。
 *
 * v1 的 `@tauri-apps/api/http`（fetch + Body + res.data + query）与 v2 的
 * `@tauri-apps/plugin-http`（Web 标准 fetch）语义不同。为避免逐个改写 ~37 个
 * 服务文件的请求逻辑（高风险），这里在 v2 标准 fetch 之上重实现 v1 的接口，
 * 各服务只需把 import 从 `@tauri-apps/plugin-http` 重定向到本模块即可。
 *
 * 底层已是 v2 plugin-http（真正的 v2 迁移）；本层仅做接口适配。
 * 后续如需彻底去除兼容层、直接用 v2 fetch，可逐服务内联替换。
 *
 * 注：运行时请求需 tauri v2 capabilities 的 http scope 覆盖目标域名（见 capabilities/）。
 */
import { fetch as v2fetch } from '@tauri-apps/plugin-http';

/** 兼容 v1 的 ResponseType（值与 v1 一致） */
export enum ResponseType {
    JSON = 1,
    Text = 2,
    Binary = 3,
}

type FilePart = { file: string | number[] | Uint8Array; mime?: string; fileName?: string };

/** 兼容 v1 的 Body */
export class Body {
    readonly kind: 'json' | 'text' | 'form';
    readonly payload: any;
    private constructor(kind: 'json' | 'text' | 'form', payload: any) {
        this.kind = kind;
        this.payload = payload;
    }
    static json(data: Record<string, any>): Body {
        return new Body('json', data);
    }
    static text(data: string): Body {
        return new Body('text', data);
    }
    /** v1 Body.form 生成 multipart/form-data；值可为字符串或 {file,mime,fileName} 文件片段 */
    static form(data: Record<string, any>): Body {
        return new Body('form', data);
    }
}

export interface FetchOptions {
    method?: string;
    headers?: Record<string, any>;
    query?: Record<string, any>;
    body?: Body | BodyInit | null;
    responseType?: ResponseType;
}

export interface Response<T = any> {
    url: string;
    status: number;
    ok: boolean;
    headers: Record<string, string>;
    data: T;
}

function buildFormData(obj: Record<string, any>): FormData {
    const fd = new FormData();
    for (const [key, value] of Object.entries(obj)) {
        if (value && typeof value === 'object' && 'file' in value) {
            const part = value as FilePart;
            if (typeof part.file === 'string') {
                fd.append(key, part.file);
            } else {
                const bytes = part.file instanceof Uint8Array ? part.file : new Uint8Array(part.file as number[]);
                const blobPart = bytes as unknown as BlobPart;
                const blob = part.mime ? new Blob([blobPart], { type: part.mime }) : new Blob([blobPart]);
                fd.append(key, blob, part.fileName ?? 'file');
            }
        } else {
            fd.append(key, typeof value === 'string' ? value : String(value));
        }
    }
    return fd;
}

function hasHeader(headers: Record<string, any>, name: string): boolean {
    return Object.keys(headers).some((k) => k.toLowerCase() === name.toLowerCase());
}

/** v1 兼容 fetch：query 拼进 URL、Body.* 转真实 body、按 responseType 解析 res.data */
export async function fetch<T = any>(input: string, options: FetchOptions = {}): Promise<Response<T>> {
    const url = new URL(input);
    if (options.query) {
        for (const [k, v] of Object.entries(options.query)) {
            if (v !== undefined && v !== null) url.searchParams.append(k, String(v));
        }
    }

    const headers: Record<string, any> = { ...(options.headers ?? {}) };
    let body: BodyInit | undefined;
    let b: any = options.body;
    // 兼容部分服务手写的 v1 裸 Body 结构 { type: 'Json'|'Text'|'Form'|'Bytes', payload }
    // （v1 的 Body.json/text/form 本就是这个形状，若干服务直接构造字面量而非调用工厂方法）
    if (
        b &&
        typeof b === 'object' &&
        !(b instanceof Body) &&
        'payload' in b &&
        (b.type === 'Json' || b.type === 'Text' || b.type === 'Form' || b.type === 'Bytes')
    ) {
        if (b.type === 'Json') b = Body.json(b.payload);
        else if (b.type === 'Text') b = Body.text(b.payload);
        else if (b.type === 'Form') b = Body.form(b.payload);
        else b = b.payload; // Bytes → 原样二进制
    }
    if (b instanceof Body) {
        if (b.kind === 'json') {
            body = JSON.stringify(b.payload);
            if (!hasHeader(headers, 'content-type')) headers['Content-Type'] = 'application/json';
        } else if (b.kind === 'text') {
            body = b.payload;
        } else {
            // v1 Body.form 语义：Content-Type 显式为 multipart/form-data 时走 multipart，
            // 否则按 application/x-www-form-urlencoded 编码（与 v1 @tauri-apps/api/http 一致）。
            const ctKey = Object.keys(headers).find((k) => k.toLowerCase() === 'content-type');
            const ct = ctKey ? String(headers[ctKey]).toLowerCase() : '';
            const hasFilePart = Object.values(b.payload as Record<string, any>).some(
                (v) => v && typeof v === 'object' && 'file' in v
            );
            if (ct.includes('multipart/form-data') || (!ct.includes('x-www-form-urlencoded') && hasFilePart)) {
                body = buildFormData(b.payload);
                // 调用方声明的 multipart Content-Type 缺 boundary，删除后交由运行时按 FormData 自动补带 boundary 的头
                if (ctKey) delete headers[ctKey];
            } else {
                // 纯文本表单：url-encode（值统一转字符串），匹配声明的 x-www-form-urlencoded
                const params = new URLSearchParams();
                for (const [k, v] of Object.entries(b.payload as Record<string, any>)) {
                    params.append(k, typeof v === 'string' ? v : String(v));
                }
                body = params.toString();
                if (!ctKey) headers['Content-Type'] = 'application/x-www-form-urlencoded';
            }
        }
    } else if (b !== undefined && b !== null) {
        body = b as BodyInit;
    }

    const res = await v2fetch(url.toString(), {
        method: options.method ?? 'GET',
        headers,
        ...(body !== undefined ? { body } : {}),
    });

    let data: any;
    switch (options.responseType) {
        case ResponseType.Text:
            data = await res.text();
            break;
        case ResponseType.Binary:
            data = new Uint8Array(await res.arrayBuffer());
            break;
        default: {
            // v1 默认按 JSON 解析；失败回退纯文本
            const text = await res.text();
            try {
                data = text ? JSON.parse(text) : text;
            } catch {
                data = text;
            }
        }
    }

    const outHeaders: Record<string, string> = {};
    res.headers.forEach((val: string, key: string) => {
        outHeaders[key] = val;
    });

    return { url: res.url, status: res.status, ok: res.ok, headers: outHeaders, data };
}
