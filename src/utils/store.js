import { LazyStore } from '@tauri-apps/plugin-store';
import { appConfigDir, join } from '@tauri-apps/api/path';
import { watch } from '@tauri-apps/plugin-fs';
import { reloadStore } from './tauri-commands';

// v2 plugin-store：Store 的构造函数是私有的（new Store() 会在运行时抛错，导致白屏），
// 用 LazyStore（公开构造、同步不抛、首次访问懒加载）。initStore 用真实路径重建实例。
export let store = new LazyStore('config.json');

export async function initStore() {
    const appConfigDirPath = await appConfigDir();
    const appConfigPath = await join(appConfigDirPath, 'config.json');
    store = new LazyStore(appConfigPath);
    // 监听 config.json 外部变更以跨实例同步；watch 失败（如权限缺失）不应阻塞应用启动
    try {
        await watch(appConfigPath, async () => {
            await store.reload();
            await reloadStore();
        });
    } catch (e) {
        console.error('watch config.json failed:', e);
    }
}
