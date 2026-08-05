// 各物理窗口的组件 loader。单独成表是为了让 main.jsx 能在启动最开头就按窗口 label
// 预取自己那份 chunk（翻译窗口连带依赖约 1MB），与配置读取、语言包加载并行；
// App.jsx 的 lazy() 复用同一个 loader，命中同一份 module promise，不会重复请求。
export const WINDOW_LOADERS = {
    translate: () => import('./Translate'),
    screenshot: () => import('./Screenshot'),
    recognize: () => import('./Recognize'),
    config: () => import('./Config'),
    updater: () => import('./Updater'),
};
