import { readDir, BaseDirectory, readTextFile, exists } from '@tauri-apps/plugin-fs';
import { appConfigDir, join } from '@tauri-apps/api/path';
import { convertFileSrc } from '@tauri-apps/api/core';

export const PLUGIN_SERVICE_TYPES = ['translate', 'tts', 'recognize', 'collection'];

// 没有任何插件时的占位。窗口首帧不等插件扫描，先拿这个渲染；
// 冻结是为了保持引用稳定，别让它变成 memo 的失效源。
export const EMPTY_PLUGIN_LIST = Object.freeze(
    Object.fromEntries(PLUGIN_SERVICE_TYPES.map((serviceType) => [serviceType, {}]))
);

// appConfigDir() 每次都是一次 IPC，而每个带图标的插件都要用它拼绝对路径。取一次缓存住。
// 导出给 invoke_plugin 复用 —— 那条路径每次调用插件服务都要拼一遍绝对路径。
let appConfigDirPromise = null;
export const getAppConfigDir = () => (appConfigDirPromise ??= appConfigDir());

/// 扫一类插件目录，返回 `{ 插件名: info }`。只关心单个类型时直接用它，
/// 不必 loadPluginList([t]) 再把结果拆出来。
export async function loadServiceTypePlugins(serviceType) {
    if (!(await exists(`plugins/${serviceType}`, { baseDir: BaseDirectory.AppConfig }))) {
        return {};
    }
    const plugins = await readDir(`plugins/${serviceType}`, { baseDir: BaseDirectory.AppConfig });
    const entries = await Promise.all(
        plugins.map(async (plugin) => {
            const infoStr = await readTextFile(`plugins/${serviceType}/${plugin.name}/info.json`, {
                baseDir: BaseDirectory.AppConfig,
            });
            const pluginInfo = JSON.parse(infoStr);
            if ('icon' in pluginInfo) {
                const iconPath = await join(
                    await getAppConfigDir(),
                    `/plugins/${serviceType}/${plugin.name}/${pluginInfo.icon}`
                );
                pluginInfo.icon = convertFileSrc(iconPath);
            }
            return [plugin.name, pluginInfo];
        })
    );
    return Object.fromEntries(entries);
}

// 扫描插件目录。原来是四类目录串行 exists，再对每个插件串行 readDir → readTextFile →
// appConfigDir → join，装了几个插件就是十几次串行 IPC，而窗口首帧还挂在它后面等。
// 这些请求之间没有依赖，全部并行。
export async function loadPluginList(serviceTypes = PLUGIN_SERVICE_TYPES) {
    const lists = await Promise.all(serviceTypes.map(loadServiceTypePlugins));
    return Object.fromEntries(serviceTypes.map((serviceType, i) => [serviceType, lists[i]]));
}

/// 单个服务类型下"没有插件"的占位。冻结是为了引用稳定，别让读取方每次渲染都
/// 现造一个 `{}` —— 那正是 EMPTY_PLUGIN_LIST 要避免的失效源。
export const EMPTY_PLUGIN_INFO = Object.freeze({});
