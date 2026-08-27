import { LazyStore } from '@tauri-apps/plugin-store';
import { appConfigDir, join } from '@tauri-apps/api/path';
import { watch } from '@tauri-apps/plugin-fs';
import { emit } from '@tauri-apps/api/event';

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
        // 读失败不阻塞启动：useConfig 会退回逐项 store.get 的老路径。
        // 保留上一份快照而不是清空：启动时它本来就是空的，行为不变；而 watch 触发的
        // 重载失败时清空会被 diffConfigEntries 读成"所有配置项都被删了"，
        // 于是给每个 key 广播一条 null，把所有窗口的配置冲回默认值。
        console.error('load config snapshot failed:', e);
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

// useConfig 监听的事件名。转义规则只能有一份 —— 两处各写一份、其中一处漏改的话，
// 带 . 或 @ 的 key（服务实例配置就是 `deepl@1` 这种）跨窗口同步会静默失效。
//
// Tauri 的事件名只接受 alnum / - / : / _（见 tauri 的 is_event_name_valid），其余字符
// 会让 emit 直接以 IllegalEventName 拒绝。. 和 @ 单独列出来只是为了保持已有的映射
// （@ 走 : 而不是 _，免得 `deepl@1` 和 `deepl.1` 撞成同一个事件名）；剩下的一律换成 _，
// 因为 config.json 里真有别的字符 —— 插件配置的 key 就是 `[plugin].com.pot-app.paddle`，
// 而 startConfigWatch 会把每个变化的 key 都发一遍。
export function configEventKey(key) {
    const escaped = key
        .replaceAll('.', '_')
        .replaceAll('@', ':')
        .replace(/[^a-zA-Z0-9\-/:_]/g, '_');
    return `${escaped}_changed`;
}

// 对比两份快照，挑出真正变了的项；被删掉的键产出 null。
//
// 只挑变化项，不是无脑全量广播：config.json 每次保存都是整份重写，拖一次窗口就会触发
// 一轮 watch，全量广播等于把每个窗口的每个配置项都重设一遍，还会把服务配置弹窗里
// 用户没提交的编辑（useConfig 的 sync:false 模式）冲掉。
export function diffConfigEntries(prev, next) {
    const changed = [];
    // 配置值都是 JSON，直接按序列化结果比。键序理论上可能不同导致误判成"变了"，
    // 代价只是多发一次同值事件（useConfig 用同值 setState，React 会自行短路）。
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    for (const [key, value] of next) {
        if (!prev.has(key) || !same(prev.get(key), value)) {
            changed.push([key, value]);
        }
    }
    for (const key of prev.keys()) {
        if (!next.has(key)) {
            // 发 null 而不是跳过：useConfig 收到 null 会重读 store 并回落默认值，
            // 否则界面会一直挂着一个已经不存在的旧值。
            changed.push([key, null]);
        }
    }
    return changed;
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
            const previous = configSnapshot;
            await loadConfigSnapshot();

            // 刷新快照只让**之后才挂载**的组件拿到新值，已经在屏幕上的 useConfig 还停在
            // 旧 state 上 —— 这正是"设置页显示的和实际配置对不上"的来源。写配置的那一方
            // 会自己发 `${key}_changed`，但绕过前端的写入没有任何通知：Rust 侧直接 set
            // （托盘切剪贴板监听、后台剔除失效服务）、用户手改 config.json、备份恢复。
            // 这里补上那条通路。
            //
            // 不会和正常写入重复：写入方在发事件时就更新了自己的快照，收到事件的窗口
            // 也一样，所以 diff 到这里已经是空的，只有真正没人通知过的改动才会广播。
            diffConfigEntries(previous, configSnapshot).forEach(([key, value]) => {
                // 这里的 key 来自文件，不是代码里写死的常量 —— 转义之后仍可能撞上
                // Tauri 的事件名限制，别让它变成一条无人处理的 rejection。
                emit(configEventKey(key), value).catch((e) => {
                    console.error(`emit config change failed: ${key}`, e);
                });
            });
        });
    } catch (e) {
        console.error('watch config.json failed:', e);
    }
}
