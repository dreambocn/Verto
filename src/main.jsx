import { ThemeProvider as NextThemesProvider } from 'next-themes';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { HeroUIProvider } from '@heroui/react';
import ReactDOM from 'react-dom/client';
import React from 'react';

import { initStore, loadConfigSnapshot, readConfigSync, startConfigWatch } from './utils/store';
import { applyFont, applyThemeClass } from './utils/appearance';
import { prefetchInitialText } from './utils/tauri-commands';
import { WINDOW_LOADERS } from './window/loaders';
import { initEnv, isPrecreatedWindow } from './utils/env';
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
// 预取只是提速，失败不该变成一条无人处理的 rejection —— App.jsx 的 lazy() 命中同一个
// module promise，真正的报错由那边的 Suspense 边界处理。
WINDOW_LOADERS[windowLabel]?.()?.catch((e) => console.error('prefetch window chunk failed:', e));
// 只有翻译窗口用得上，而划词并行建窗时这个调用会一直等到取词落定（见 cmd::get_text），
// 别让其它窗口白占一个阻塞线程池的槽位。
//
// 预热建出来的窗口必须跳过这次预取，SourceArea 才能拉到正确的值：预热发生在启动那一刻，
// 此时没有在途取词、StringWrapper 是空串，预取会立刻定格在这个空值上。而预热窗口的前端
// 还要加载一两秒，这期间落下的热键要靠 SourceArea 那次拉取取回（它的 new_text 早于
// listener 注册，事件已被丢弃）—— 预取过的话拉到的是定格的空串，热键就白按了。
// 预热窗口拉到空文本时不显示窗口，判断在 SourceArea。
if (windowLabel === 'translate' && !isPrecreatedWindow()) {
    prefetchInitialText();
}
const envReady = initEnv();

// 启动路径上只保留渲染首屏必需的事：解析出 config.json 路径、把配置读进来、拉当前
// 语言的语言包。语言包要先知道 app_language 才能拉，只能排在快照之后。
// config.json 的文件监听挪到渲染之后，不占首屏时间。
initStore()
    .then(() => loadConfigSnapshot())
    .then(() => Promise.all([initI18n(readConfigSync('app_language')), envReady]))
    // 启动链任何一环失败都不能停在这里。render 直接挂在 then 上的话，一次语言包 chunk
    // 加载失败或 IPC 异常就是一个永远空白的窗口 —— 连右键 Inspect Element 都没得点，
    // 用户只看到"打开没反应"。记下原因，然后带着默认值照常渲染。
    .catch((e) => {
        console.error('startup init failed, rendering with defaults:', e);
    })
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
    })
    .catch((e) => {
        // 连渲染本身都炸了，至少把原因留在控制台，别只剩一个白窗口
        console.error('render failed:', e);
    });
