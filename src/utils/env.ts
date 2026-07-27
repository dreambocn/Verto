import { type, arch as archFn, version, type OsType, type Arch } from '@tauri-apps/plugin-os';
import { getVersion } from '@tauri-apps/api/app';

export let osType: OsType | '' = '';
export let arch: Arch | '' = '';
export let osVersion = '';
export let appVersion = '';

export async function initEnv(): Promise<void> {
    osType = await type();
    arch = await archFn();
    osVersion = await version();
    appVersion = await getVersion();
}
