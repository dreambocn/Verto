/**
 * 类型化的 Rust 命令调用边界（Phase 2 工程底座）。
 *
 * 目的：
 * 1. 为所有 20 个 `#[tauri::command]` 提供参数/返回值类型，把"运行时才炸"变成"编译期拦截"。
 * 2. 收敛 `invoke` 的导入——全库只有这里 import 底层 invoke（已迁移到 Tauri v2 的 `@tauri-apps/api/core`）。
 *
 * 约定：Tauri 自动把 JS 侧 camelCase 参数键映射到 Rust 侧 snake_case，故此处统一用 camelCase。
 */
import { invoke } from '@tauri-apps/api/core';

// ── 截图 / OCR ───────────────────────────────────────────────
export const screenshot = (x: number, y: number): Promise<void> => invoke('screenshot', { x, y });

export const cutImage = (left: number, top: number, width: number, height: number): Promise<void> =>
    invoke('cut_image', { left, top, width, height });

export const getBase64 = (): Promise<string> => invoke('get_base64');

export const copyImg = (width: number, height: number): Promise<void> => invoke('copy_img', { width, height });

export const systemOcr = (lang: string): Promise<string> => invoke('system_ocr', { lang });

// ── 文本 / 语言 ──────────────────────────────────────────────
export const getText = (): Promise<string> => invoke('get_text');

export const langDetect = (text: string): Promise<string> => invoke('lang_detect', { text });

// ── 配置 / 代理 / 存储 ───────────────────────────────────────
export const reloadStore = (): Promise<void> => invoke('reload_store');

export const setProxy = (): Promise<boolean> => invoke('set_proxy');

export const unsetProxy = (): Promise<boolean> => invoke('unset_proxy');

// ── 窗口 / 托盘 / 快捷键 ─────────────────────────────────────
export const updaterWindow = (): Promise<void> => invoke('updater_window');

export const updateTray = (language: string, copyMode: string): Promise<void> =>
    invoke('update_tray', { language, copyMode });

export const registerShortcutByFrontend = (name: string, shortcut: string): Promise<void> =>
    invoke('register_shortcut_by_frontend', { name, shortcut });

export const openDevtools = (): Promise<void> => invoke('open_devtools');

/** 打开应用的日志 / 配置目录。路径由后端算出，避免 shell.open 的 URL-only 作用域限制。 */
export const openAppDir = (kind: 'log' | 'config'): Promise<void> => invoke('open_app_dir', { kind });

// ── 插件系统 ─────────────────────────────────────────────────
export const installPlugin = (pathList: string[]): Promise<number> => invoke('install_plugin', { pathList });

export interface RunBinaryResult {
    stdout: string;
    stderr: string;
    status: number;
}

export const runBinary = (
    pluginType: string,
    pluginName: string,
    cmdName: string,
    args: string[]
): Promise<RunBinaryResult> => invoke('run_binary', { pluginType, pluginName, cmdName, args });

export const fontList = (): Promise<string[]> => invoke('font_list');

// ── 备份 / 恢复 ──────────────────────────────────────────────
export type BackupOperate = 'list' | 'get' | 'put' | 'delete';

export const webdav = (
    operate: BackupOperate,
    url: string,
    username: string,
    password: string,
    name?: string
): Promise<string> => invoke('webdav', { operate, url, username, password, name });

export const local = (operate: BackupOperate, path: string): Promise<string> => invoke('local', { operate, path });

export const aliyun = (operate: BackupOperate, path: string, url: string): Promise<string> =>
    invoke('aliyun', { operate, path, url });
