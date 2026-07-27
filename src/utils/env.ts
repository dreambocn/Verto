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
