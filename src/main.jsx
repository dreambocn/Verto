import { ThemeProvider as NextThemesProvider } from 'next-themes';
import { HeroUIProvider } from '@heroui/react';
import ReactDOM from 'react-dom/client';
import React from 'react';

import { initStore, loadConfigSnapshot, readConfigSync, startConfigWatch } from './utils/store';
import { applyFont, applyThemeClass } from './utils/appearance';
import { initEnv } from './utils/env';
import { initI18n } from './i18n';
import App from './App';

if (import.meta.env.PROD) {
    document.addEventListener('contextmenu', (e) => {
        e.preventDefault();
    });
}

// 启动路径上只保留渲染首屏必需的事：解析出 config.json 路径、把配置和环境读进来、
// 拉当前语言的语言包。前两者互不依赖，并行拿；语言包要先知道 app_language 才能拉，
// 只能排在快照之后。config.json 的文件监听挪到渲染之后，不占首屏时间。
initStore()
    .then(() => Promise.all([loadConfigSnapshot(), initEnv()]))
    .then(() => initI18n(readConfigSync('app_language')))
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
