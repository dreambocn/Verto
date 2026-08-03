import { ThemeProvider as NextThemesProvider } from 'next-themes';
import { HeroUIProvider } from '@heroui/react';
import ReactDOM from 'react-dom/client';
import React from 'react';

import { initStore, loadConfigSnapshot, startConfigWatch } from './utils/store';
import { initEnv } from './utils/env';
import App from './App';

if (import.meta.env.PROD) {
    document.addEventListener('contextmenu', (e) => {
        e.preventDefault();
    });
}

// 启动路径上只保留渲染首屏必需的两件事：解析出 config.json 路径、把配置和环境读进来。
// 两者互不依赖，并行拿；config.json 的文件监听挪到渲染之后，不占首屏时间。
initStore()
    .then(() => Promise.all([loadConfigSnapshot(), initEnv()]))
    .then(() => {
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
