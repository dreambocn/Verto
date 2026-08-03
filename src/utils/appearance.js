// 主题 class 和字体是"首帧就得对"的两样东西。
// 原来都只在 App 的 useEffect 里设，首帧固定是浅色 + 16px，随后才跳到用户设置——
// 以前首帧被插件扫描挡着看不见，现在窗口是立刻渲染的，这一跳就会露出来。
// 这里把应用逻辑抽出来，main.jsx 在 render 前调一次，App 的 effect 复用同一份。

export function prefersDark() {
    try {
        return window.matchMedia('(prefers-color-scheme: dark)').matches;
    } catch {
        return false;
    }
}

// appTheme: 'light' | 'dark' | 'system'
export function applyThemeClass(appTheme) {
    const dark = appTheme === 'dark' || (appTheme !== 'light' && prefersDark());
    const root = document.documentElement;
    root.classList.remove(dark ? 'light' : 'dark');
    root.classList.add(dark ? 'dark' : 'light');
    root.style.colorScheme = dark ? 'dark' : 'light';
}

export function applyFont(appFont, appFallbackFont, appFontSize) {
    const root = document.documentElement;
    if (appFont != null && appFallbackFont != null) {
        const primary = appFont === 'default' ? 'sans-serif' : appFont;
        const fallback = appFallbackFont === 'default' ? 'sans-serif' : appFallbackFont;
        root.style.fontFamily = `"${primary}","${fallback}"`;
    }
    if (appFontSize != null) {
        root.style.fontSize = `${appFontSize}px`;
    }
}
