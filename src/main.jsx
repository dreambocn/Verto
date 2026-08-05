import { ThemeProvider as NextThemesProvider } from 'next-themes';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { HeroUIProvider } from '@heroui/react';
import ReactDOM from 'react-dom/client';
import React from 'react';

import { initStore, loadConfigSnapshot, readConfigSync, startConfigWatch } from './utils/store';
import { applyFont, applyThemeClass } from './utils/appearance';
import { prefetchInitialText } from './utils/tauri-commands';
import { WINDOW_LOADERS } from './window/loaders';
import { initEnv } from './utils/env';
import { initI18n } from './i18n';
import App from './App';

if (import.meta.env.PROD) {
    document.addEventListener('contextmenu', (e) => {
        e.preventDefault();
    });
}

// 下面三件事都不依赖配置，在启动链的第一时间发出，与配置读取和语言包加载并行：
//
// 1. 本窗口的组件 chunk。label 从 __TAURI_INTERNALS__ 同步读出、不走 IPC，所以这里
//    就能定下预取哪一份。翻译窗口连带依赖约 1MB，原来要等配置和 i18n 都就绪、React
//    渲染到 Suspense 才开始下载解析，纯串行。
// 2. 待翻译文本。窗口显示挂在它的回调上（见 SourceArea），是启动链最末端那次 IPC。
// 3. 运行环境。只有 getVersion() 一次 IPC，与 store 无关，不该排在 initStore 之后。
const windowLabel = getCurrentWebviewWindow().label;
WINDOW_LOADERS[windowLabel]?.();
// 只有翻译窗口用得上，而划词并行建窗时这个调用会一直等到取词落定（见 cmd::get_text），
// 别让其它窗口白占一个阻塞线程池的槽位。
if (windowLabel === 'translate') {
    prefetchInitialText();
}
const envReady = initEnv();

// 启动路径上只保留渲染首屏必需的事：解析出 config.json 路径、把配置读进来、拉当前
// 语言的语言包。语言包要先知道 app_language 才能拉，只能排在快照之后。
// config.json 的文件监听挪到渲染之后，不占首屏时间。
initStore()
    .then(() => loadConfigSnapshot())
    .then(() => Promise.all([initI18n(readConfigSync('app_language')), envReady]))
    .then(() => {
        // 首帧就按用户设置来。next-themes 和 App 的 effect 之后会设成同一个值，不会二次跳变。
        applyThemeClass(readConfigSync('app_theme') ?? 'system');
        applyFont(
            readConfigSync('app_font') ?? 'default',
            readConfigSync('app_fallback_font') ?? 'default',
            readConfigSync('app_font_size') ?? 16
        );

        const rootElement = document.getElementById('root');
        const root = ReactDOM.createRoot(rootElement);
        root.render(
            <HeroUIProvider>
                <NextThemesProvider attribute='class'>
                    <App />
                </NextThemesProvider>
            </HeroUIProvider>
        );
        void startConfigWatch();
    });
