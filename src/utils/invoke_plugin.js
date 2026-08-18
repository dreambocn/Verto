import { appCacheDir, join } from "@tauri-apps/api/path";
import { readFile as readBinaryFile, readTextFile } from "@tauri-apps/plugin-fs";
import { runBinary } from "./tauri-commands";
import Database from "@tauri-apps/plugin-sql";
import { getAppConfigDir } from "./plugin";
import { osType } from "./env";
// 注入 v1 兼容 http 层（保持外部插件既有的 fetch/Body API）
import * as http from "./tauri-http"

// appCacheDir() 与 appConfigDir() 一样是进程常量，缓存住。
let appCacheDirPromise = null;
const getAppCacheDir = () => (appCacheDirPromise ??= appCacheDir());

// `${pluginType}/${pluginName}` -> { cacheDir, pluginDir, entryFile }。
// 这几个值只取决于插件的类型和名字，算一次就够。原来每次调用插件服务都要串行跑完
// appConfigDir → appCacheDir → join → join 四次 IPC，而插件翻译是每翻一次都要走的路径：
// 配了 3 个插件翻译服务，一次翻译就是 12 次纯属重复的往返。
const pluginPathCache = new Map();

async function resolvePluginPaths(pluginType, pluginName) {
    const key = `${pluginType}/${pluginName}`;
    let cached = pluginPathCache.get(key);
    if (!cached) {
        // 两个目录互不依赖，并行取
        const [configDir, cacheDir] = await Promise.all([getAppConfigDir(), getAppCacheDir()]);
        const pluginDir = await join(configDir, "plugins", pluginType, pluginName);
        cached = { cacheDir, pluginDir, entryFile: await join(pluginDir, "main.js") };
        pluginPathCache.set(key, cached);
    }
    return cached;
}

export async function invoke_plugin(pluginType, pluginName) {
    // 脚本本体每次重读重 eval，不缓存：插件可能带内部状态，共享同一份 eval 结果会
    // 改变插件之间的隔离语义，也会让「装了新版插件」在重启前不生效。
    const { cacheDir, pluginDir, entryFile } = await resolvePluginPaths(pluginType, pluginName);
    let script = await readTextFile(entryFile);
    // 插件拿到的是完整的 CryptoJS（外部插件可能用任意算法，不能裁），
    // 但这里改成调用时才加载：顶层 import 会让 248KB 的 crypto-js 全量
    // 跟着 invoke_plugin 进翻译窗口的静态依赖，而没装插件的用户根本走不到这。
    const { default: CryptoJS } = await import("crypto-js");
    async function run(cmdName, args) {
        return await runBinary(pluginType, pluginName, cmdName, args);
    }
    const utils = {
        tauriFetch: http.fetch,
        http,
        readBinaryFile,
        readTextFile,
        Database,
        CryptoJS,
        run,
        cacheDir, // String
        pluginDir, // String
        osType,// "Windows_NT", "Darwin", "Linux"
    }
    return [eval(`${script} ${pluginType}`), utils];
}