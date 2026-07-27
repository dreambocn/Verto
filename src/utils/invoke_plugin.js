import { appCacheDir, appConfigDir, join } from "@tauri-apps/api/path";
import { readFile as readBinaryFile, readTextFile } from "@tauri-apps/plugin-fs";
import { runBinary } from "./tauri-commands";
import Database from "@tauri-apps/plugin-sql";
import CryptoJS from "crypto-js";
import { osType } from "./env";
// 注入 v1 兼容 http 层（保持外部插件既有的 fetch/Body API）
import * as http from "./tauri-http"

export async function invoke_plugin(pluginType, pluginName) {
    let configDir = await appConfigDir();
    let cacheDir = await appCacheDir();
    let pluginDir = await join(configDir, "plugins", pluginType, pluginName);
    let entryFile = await join(pluginDir, "main.js");
    let script = await readTextFile(entryFile);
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