import { type, arch as archFn, version } from '@tauri-apps/plugin-os';
import { getVersion } from '@tauri-apps/api/app';

// v2 plugin-os 的 type() 返回 'macos'/'windows'/'linux'（且为同步函数），
// 而全库既有判断用的是 v1 的 'Darwin'/'Windows_NT'/'Linux'。这里归一化回 v1 值，
// 避免逐处改动 20+ 个 osType === '...' 判断。
const OS_TYPE_MAP: Record<string, string> = {
    macos: 'Darwin',
    windows: 'Windows_NT',
    linux: 'Linux',
};

export let osType = '';
export let arch = '';
export let osVersion = '';
export let appVersion = '';

export async function initEnv(): Promise<void> {
    const t = type();
    osType = OS_TYPE_MAP[t] ?? t;
    arch = archFn();
    osVersion = version();
    appVersion = await getVersion();
}

/**
 * 这个平台能不能挂系统级毛玻璃：macOS 走 NSVisualEffectView、Windows 走 Mica/Acrylic
 * （见 Rust 侧 window.rs 的 apply_window_effects）；Linux 没有对应的系统能力，
 * 模糊与否取决于用户的合成器，窗口底色不能按"背后一定有模糊层"来配。
 */
export function hasWindowBlur(): boolean {
    return osType === 'Darwin' || osType === 'Windows_NT';
}

/**
 * 本窗口是不是 Rust 侧预热建出来的（标记由 window.rs 的 PRECREATE_MARKER 注入，
 * 在文档解析之前就挂在 window 上，读它不存在竞态）。
 *
 * 预热窗口背后**没有用户请求**，所以不能走"启动即拉取待翻译文本、并在回调里显示窗口"
 * 那条通路 —— 那是为「用户按了热键才建窗」设计的。真正的文本一律走 new_text 事件，
 * 而预热窗口的 listener 早在任何热键之前就挂好了，不需要那次拉取兜。
 */
export function isPrecreatedWindow(): boolean {
    return (window as unknown as { __VERTO_PRECREATED__?: boolean }).__VERTO_PRECREATED__ === true;
}
