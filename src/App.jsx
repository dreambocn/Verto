import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { useTranslation } from 'react-i18next';
import { warn } from '@tauri-apps/plugin-log';
import React, { lazy, Suspense, useEffect } from 'react';
import { useTheme } from 'next-themes';

import { openDevtools } from './utils/tauri-commands';
import { applyFont, resolveTheme } from './utils/appearance';
import { useConfig } from './hooks';
import './style.css';
import './i18n';
const appWindow = getCurrentWebviewWindow()

// 按窗口懒加载：每个物理窗口只下载自身组件 chunk，而非整个 bundle
const Screenshot = lazy(() => import('./window/Screenshot'));
const Translate = lazy(() => import('./window/Translate'));
const Recognize = lazy(() => import('./window/Recognize'));
const Updater = lazy(() => import('./window/Updater'));
const Config = lazy(() => import('./window/Config'));

const windowMap = {
    translate: <Translate />,
    screenshot: <Screenshot />,
    recognize: <Recognize />,
    config: <Config />,
    updater: <Updater />,
};

export default function App() {
    const [devMode] = useConfig('dev_mode', false);
    const [appTheme] = useConfig('app_theme', 'system');
    const [appLanguage] = useConfig('app_language', 'en');
    const [appFont] = useConfig('app_font', 'default');
    const [appFallbackFont] = useConfig('app_fallback_font', 'default');
    const [appFontSize] = useConfig('app_font_size', 16);
    const { setTheme } = useTheme();
    const { i18n } = useTranslation();

    useEffect(() => {
        if (devMode !== null && devMode) {
            document.addEventListener('keydown', async (e) => {
                let allowKeys = ['c', 'v', 'x', 'a', 'z', 'y'];
                if (e.ctrlKey && !allowKeys.includes(e.key.toLowerCase())) {
                    e.preventDefault();
                }
                if (e.key === 'F12') {
                    await openDevtools();
                }
                if (e.key.startsWith('F') && e.key.length > 1) {
                    e.preventDefault();
                }
                if (e.key === 'Escape') {
                    await appWindow.close();
                }
            });
        } else {
            document.addEventListener('keydown', async (e) => {
                let allowKeys = ['c', 'v', 'x', 'a', 'z', 'y'];
                if (e.ctrlKey && !allowKeys.includes(e.key.toLowerCase())) {
                    e.preventDefault();
                }
                if (e.key.startsWith('F') && e.key.length > 1) {
                    e.preventDefault();
                }
                if (e.key === 'Escape') {
                    await appWindow.close();
                }
            });
        }
    }, [devMode]);

    useEffect(() => {
        if (appTheme === null) return;
        // 和 main.jsx 首帧那次走同一个 resolveTheme，避免两处各算一遍导致闪色
        setTheme(resolveTheme(appTheme));
        if (appTheme !== 'system') return;
        try {
            const media = window.matchMedia('(prefers-color-scheme: dark)');
            const onChange = (e) => setTheme(e.matches ? 'dark' : 'light');
            media.addEventListener('change', onChange);
            return () => media.removeEventListener('change', onChange);
        } catch {
            warn("Can't detect system theme.");
        }
    }, [appTheme]);

    useEffect(() => {
        // main.jsx 在 render 前已经按 app_language 加载好了，首帧这里是同一个值。
        // i18next 的 changeLanguage 不会因为语言没变就短路，会白跑一遍解析并广播
        // languageChanged，让所有 useTranslation 的组件多渲染一次。
        if (appLanguage !== null && appLanguage !== i18n.language) {
            i18n.changeLanguage(appLanguage);
        }
    }, [appLanguage]);

    useEffect(() => {
        applyFont(appFont, appFallbackFont, appFontSize);
    }, [appFont, appFallbackFont, appFontSize]);

    // 路由只有设置窗口用得上，BrowserRouter 放在这里会把 react-router + @remix-run/router
    // （合计 46KB）打进入口 chunk，翻译、识别、截图窗口都得白背。挪进 Config 窗口自己的 chunk。
    return <Suspense fallback={null}>{windowMap[appWindow.label]}</Suspense>;
}
