import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { resolve } from 'path';

// https://vitejs.dev/config/
export default defineConfig(async () => ({
    plugins: [react()],

    // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
    // prevent vite from obscuring rust errors
    clearScreen: false,
    // tauri expects a fixed port, fail if that port is not available
    server: {
        port: 1420,
        strictPort: true,
        // 忽略 Rust 构建输出目录，避免监听被锁定的 verto.exe 触发 EBUSY 崩溃
        watch: {
            ignored: ['**/src-tauri/target/**'],
        },
    },
    // to make use of `TAURI_DEBUG` and other env variables
    // https://tauri.studio/v1/api/config#buildconfig.beforedevcommand
    envPrefix: ['VITE_', 'TAURI_'],
    build: {
        rollupOptions: {
            input: {
                index: resolve(__dirname, 'index.html'),
            },
            output: {
                // 只把与 React 生态无反向耦合的重量级叶子依赖拆成独立 chunk。
                //
                // 不要再按 react / @heroui / framer-motion 分组：这些包（含 @react-aria、
                // @react-stately、@emotion、react-router 的 @remix-run/router 等传递依赖）
                // 构成一个强连通分量，手动切开会让切口两侧互相 import，产生 chunk 级循环
                // 依赖。ESM 按环执行时必有一方在依赖初始化完成前先执行，表现为运行时
                // `undefined is not an object (evaluating 'y.createContext')`——且只在
                // 打包后的 release 出现，dev 走原生 ESM 真实依赖图不会复现。
                // 这部分交给 rollup 依真实依赖图自动分块。
                //
                // 也不要再手工分 crypto-js / tesseract.js / jsqr / jose：它们现在都是
                // 「少量子模块静态用 + 完整包只在插件或 OCR 路径动态用」。手工归组会把
                // 动态那部分焊死在静态子模块所在的 chunk 上，反而把整包拖进静态依赖
                // ——vendor-crypto 就曾因此让翻译窗口白背 248KB 的全量 crypto-js。
                manualChunks(id) {
                    if (!id.includes('node_modules')) return undefined;
                    if (/[\\/]node_modules[\\/](i18next|react-i18next)[\\/]/.test(id)) return 'vendor-i18n';
                    return undefined;
                },
            },
        },
        // Tauri supports es2021；HeroUI 2.8 的依赖使用 BigInt 字面量（ES2020），
        // 故非 Windows 目标从 safari11 提到 safari14（BigInt 起始支持版本）
        target: process.env.TAURI_PLATFORM == 'windows' ? 'chrome105' : 'safari14',
        // don't minify for debug builds
        minify: !process.env.TAURI_DEBUG ? 'esbuild' : false,
        // produce sourcemaps for debug builds
        sourcemap: !!process.env.TAURI_DEBUG,
    },
    // Vitest 配置（与 Vite 共用）
    test: {
        environment: 'node',
        include: ['src/**/*.{test,spec}.{js,jsx,ts,tsx}'],
        // 组件测试按需在文件顶部用 // @vitest-environment jsdom 切换
    },
}));
