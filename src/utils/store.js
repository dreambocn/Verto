import { LazyStore } from '@tauri-apps/plugin-store';
import { appConfigDir, join } from '@tauri-apps/api/path';
import { watch } from '@tauri-apps/plugin-fs';
import { reloadStore } from './tauri-commands';

// v2 plugin-store：Store 的构造函数是私有的（new Store() 会在运行时抛错，导致白屏），
// 用 LazyStore（公开构造、同步不抛、首次访问懒加载）。initStore 用真实路径重建实例。
export let store = new LazyStore('config.json');

let appConfigPath = null;

// 全量配置快照。启动时用一次 entries() 读齐，useConfig 直接同步取初值。
// 否则每个配置项各发一次 store.get，一个翻译窗口上有 20+ 个 useConfig，
// 首帧全是 null，UI 要等最后一个回包才稳定。
let configSnapshot = new Map();

export async function initStore() {
    const appConfigDirPath = await appConfigDir();
    appConfigPath = await join(appConfigDirPath, 'config.json');
    store = new LazyStore(appConfigPath);
}

export async function loadConfigSnapshot() {
    try {
        configSnapshot = new Map(await store.entries());
    } catch (e) {
        // 读失败不阻塞启动：useConfig 会退回逐项 store.get 的老路径
        console.error('load config snapshot failed:', e);
        configSnapshot = new Map();
    }
}

// 同步读快照。返回 undefined 表示未命中，调用方需自行走异步兜底。
export function readConfigSync(key) {
    return configSnapshot.get(key);
}

// 配置变更后刷新快照，保证之后才挂载的组件拿到的初值不是旧的。
export function updateConfigSnapshot(key, value) {
    configSnapshot.set(key, value);
}

// 写配置。不走 useConfig 的地方用这个，别直接 store.set —— 那样快照会留在旧值上，
// 之后才挂载的组件读 readConfigSync 就拿到过期数据。
export async function setConfig(key, value) {
    updateConfigSnapshot(key, value);
    await store.set(key, value);
    await store.save();
}

// 监听 config.json 外部变更以跨窗口同步。挂 watch 要等文件系统插件握手，
// 放到首屏渲染之后再做，不占启动路径；失败（如权限缺失）也不应影响应用。
export async function startConfigWatch() {
    try {
        await watch(appConfigPath, async () => {
            await store.reload();
            await loadConfigSnapshot();
            await reloadStore();
        });
    } catch (e) {
        console.error('watch config.json failed:', e);
    }
}
