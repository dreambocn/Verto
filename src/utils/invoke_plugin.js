import { appCacheDir, appConfigDir, join } from "@tauri-apps/api/path";
import { readFile as readBinaryFile, readTextFile } from "@tauri-apps/plugin-fs";
import { runBinary } from "./tauri-commands";
import Database from "@tauri-apps/plugin-sql";
import { osType } from "./env";
// 注入 v1 兼容 http 层（保持外部插件既有的 fetch/Body API）
import * as http from "./tauri-http"

export async function invoke_plugin(pluginType, pluginName) {
    let configDir = await appConfigDir();
    let cacheDir = await appCacheDir();
    let pluginDir = await join(configDir, "plugins", pluginType, pluginName);
    let entryFile = await join(pluginDir, "main.js");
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