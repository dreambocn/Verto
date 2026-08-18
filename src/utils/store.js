import { LazyStore } from '@tauri-apps/plugin-store';
import { appConfigDir, join } from '@tauri-apps/api/path';
import { watch } from '@tauri-apps/plugin-fs';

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

// 批量读服务实例配置（各服务的 API key、模型等，一个实例一个 key）。
//
// 只读快照不行：在设置窗口里新增或改过的实例配置，要等 config.json 的 watch 回调才会
// 进到本窗口的快照，而 watch 默认有 2 秒防抖 —— 期间新加的服务拿到的是 {}，
// 每次翻译都会因为没有 API key 而失败；更糟的是刷新时机与依赖变化错开之后，
// 那份 {} 会一直用到窗口销毁。
//
// plugin-store 的实例在 Rust 侧跨窗口共享，store.get 读到的一定是最新值。并发拉一遍，
// N 个 key 只花一次往返的时间（原来串行 await 才是 N 次）。
export async function readServiceInstanceConfigs(keys) {
    const entries = await Promise.all(keys.map(async (key) => [key, await store.get(key)]));
    // 读到的都是已落盘的值，顺手校正快照，本窗口其他读者也一起受益
    entries.forEach(([key, value]) => {
        if (value !== null && value !== undefined) {
            updateConfigSnapshot(key, value);
        }
    });
    return Object.fromEntries(entries.map(([key, value]) => [key, value ?? {}]));
}

// 配置变更后刷新快照，保证之后才挂载的组件拿到的初值不是旧的。
export function updateConfigSnapshot(key, value) {
    configSnapshot.set(key, value);
}

// 写配置。不走 useConfig 的地方用这个，别直接 store.set —— 那样快照会留在旧值上，
// 之后才挂载的组件读 readConfigSync 就拿到过期数据。
export async function setConfig(key, value) {
    return setConfigs([[key, value]]);
}

// 一次写多项，只 save 一次。save 会整份重写 config.json，并唤醒**每个**打开的窗口的
// 文件监听 —— 所以成对写入（窗口位置 x/y、窗口尺寸宽/高）必须走这里，
// 否则拖一次窗口就是两次整文件写盘 + 两轮跨窗口重载。
export async function setConfigs(entries) {
    for (const [key, value] of entries) {
        updateConfigSnapshot(key, value);
        await store.set(key, value);
    }
    await store.save();
}

// 监听 config.json 外部变更以跨窗口同步。挂 watch 要等文件系统插件握手，
// 放到首屏渲染之后再做，不占启动路径；失败（如权限缺失）也不应影响应用。
export async function startConfigWatch() {
    try {
        await watch(appConfigPath, async () => {
            // 只 reload 一次。Rust 侧 StoreWrapper 持有的就是同一个 Store 实例 ——
            // tauri-plugin-store 的 StoreBuilder::build_inner 对同一路径直接返回已缓存的
            // Arc，而 Rust 的 config_dir()/identifier/config.json 与 JS 的
            // appConfigDir()+config.json 解析到同一路径。原来还额外调一次 reload_store，
            // 等于每次配置变更在每个打开的窗口里都多读一遍、多解析一遍 config.json。
            await store.reload();
            await loadConfigSnapshot();
        });
    } catch (e) {
        console.error('watch config.json failed:', e);
    }
}
