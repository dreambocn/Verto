import { Language } from './info';

export async function recognize(base64, language) {
    // 按需加载：顶层 import 会把 tesseract.js 拴进 services/recognize 桶，
    // 于是翻译窗口一开就要解析它——而它只在真的跑本地 OCR 时才用得上。
    const { default: Tesseract } = await import('tesseract.js');
    const {
        data: { text },
    } = await Tesseract.recognize('data:image/png;base64,' + base64, language, {
        workerPath: '/worker.min.js',
        corePath: '/tesseract-core-simd-lstm.wasm.js',
        langPath: 'https://pub-f6afb74f13c64cd89561b4714dca1c27.r2.dev',
    });
    if (language === Language.zh_cn || language === Language.zh_tw) {
        return text.replaceAll(' ', '').trim();
    } else {
        return text.trim();
    }
}

export * from './info';
