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
    },
    // to make use of `TAURI_DEBUG` and other env variables
    // https://tauri.studio/v1/api/config#buildconfig.beforedevcommand
    envPrefix: ['VITE_', 'TAURI_'],
    build: {
        rollupOptions: {
            input: {
                index: resolve(__dirname, 'index.html'),
                daemon: resolve(__dirname, 'daemon.html'),
            },
            output: {
                // 把重量级第三方库拆成独立 vendor chunk，缩小主 chunk、提升缓存命中
                manualChunks(id) {
                    if (!id.includes('node_modules')) return undefined;
                    if (/[\\/]node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/.test(id))
                        return 'vendor-react';
                    if (/[\\/]node_modules[\\/](@heroui|@react-aria|@react-stately|@react-types|@internationalized)[\\/]/.test(id))
                        return 'vendor-heroui';
                    if (/[\\/]node_modules[\\/](framer-motion|@react-spring|motion-dom|motion-utils|@emotion)[\\/]/.test(id))
                        return 'vendor-motion';
                    if (/[\\/]node_modules[\\/](tesseract\.js|jsqr)[\\/]/.test(id)) return 'vendor-ocr';
                    if (/[\\/]node_modules[\\/](i18next|react-i18next)[\\/]/.test(id)) return 'vendor-i18n';
                    if (/[\\/]node_modules[\\/](crypto-js|jose|md5)[\\/]/.test(id)) return 'vendor-crypto';
                    return 'vendor';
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
