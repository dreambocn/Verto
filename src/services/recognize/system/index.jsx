import detect from '../../../utils/lang_detect';
import { osType } from '../../../utils/env';
import { systemOcr } from '../../../utils/tauri-commands';
import { Language } from './info';

export async function recognize(_, lang) {
    const linuxLangMap = {
        auto: 'auto',
        zh_cn: 'chi_sim',
        zh_tw: 'chi_tra',
        en: 'eng',
        yue: 'chi_sim',
        ja: 'jpn',
        ko: 'kor',
        fr: 'fra',
        es: 'spa',
        ru: 'rus',
        de: 'deu',
        it: 'ita',
        tr: 'tur',
        pt_pt: 'por',
        pt_br: 'por',
        vi: 'vie',
        id: 'ind',
        th: 'tha',
        ms: 'msa',
        ar: 'ara',
        hi: 'hin',
        uk: 'ukr',
        he: 'heb',
    };
    const windowsLangMap = {
        auto: 'auto',
        zh_cn: 'zh-CN',
        zh_tw: 'zh-TW',
        en: 'en-US',
        yue: 'zh-HK',
        ja: 'ja-JP',
        ko: 'ko-KR',
        fr: 'fr-FR',
        es: 'es-ES',
        ru: 'ru-RU',
        de: 'de-DE',
        it: 'it-IT',
        tr: 'tr-TR',
        pt_pt: 'pt-PT',
        pt_br: 'pt-BR',
        vi: 'vi-VN',
        id: 'id-ID',
        th: 'th-TH',
        ms: 'ms-MY',
        ar: 'ar-SA',
        hi: 'hi-IN',
        uk: 'uk-UA',
        he: 'he-IL',
    };
    const macOSLangMap = {
        auto: 'auto',
        zh_cn: 'zh-Hans',
        zh_tw: 'zh-Hant',
        en: 'en-US',
        yue: 'zh-Hans',
        ja: 'ja-JP',
        ko: 'ko-KR',
        fr: 'fr-FR',
        es: 'es-ES',
        ru: 'ru-RU',
        de: 'de-DE',
        it: 'it-IT',
        tr: 'tr-TR',
        pt_pt: 'pt-PT',
        pt_br: 'pt-BR',
        vi: 'vi-VN',
        id: 'id-ID',
        th: 'th-TH',
        ms: 'ms-MY',
        ar: 'ar-SA',
        hi: 'hi-IN',
        uk: 'uk-UA',
        he: 'he-IL',
    };
    let result = '';
    switch (osType) {
        case 'Linux':
            result = await systemOcr(linuxLangMap[lang]);
            if (lang === Language.auto && (await detect(result)) === Language.zh_cn) {
                result = result.replaceAll(' ', '');
            } else {
                if (lang === Language.zh_cn || lang === Language.zh_tw) {
                    result = result.replaceAll(' ', '');
                }
            }
            return result.trim();
        case 'Darwin':
            result = await systemOcr(macOSLangMap[lang]);
            return result.trim();
        case 'Windows_NT':
            result = await systemOcr(windowsLangMap[lang]);
            if (lang === Language.auto && (await detect(result)) === Language.zh_cn) {
                result = result.replaceAll(' ', '');
            } else {
                if (lang === Language.zh_cn || lang === Language.zh_tw || lang === Language.ja) {
                    result = result.replaceAll(' ', '');
                }
            }
            return result.trim();
        default:
            // osType 只可能是这三个值（见 src/utils/env.ts 的归一化）。落到这里
            // 说明 initEnv() 没跑成（例如 plugin-os 未注入），此时所有平台判断
            // 都失效；原来这里静默返回 undefined，用户只看到空结果。
            throw new Error(`system OCR: unsupported platform "${osType}"`);
    }
}

export * from './info';
