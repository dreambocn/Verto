import { initReactI18next } from 'react-i18next';
import i18n from 'i18next';
import en_US from './locales/en_US.json';

// http://www.lingoes.net/zh/translator/langcode.htm
//
// i18next 语言代码 → locale 文件名。19 份语言包原来全是静态 import，
// 165KB 的 JSON 会打进入口 chunk，每开一个窗口都要解析一遍、常驻一份堆内存，
// 而运行时只用得上其中一份。改成按需 import()：
// en 作为最终兜底静态打包（保证 t() 任何时候都有值、不会闪出原始 key），其余懒加载。
const LOCALE_FILES = {
    en: 'en_US',
    zh_cn: 'zh_CN',
    zh_tw: 'zh_TW',
    ja: 'ja_JP',
    ko: 'ko_KR',
    fr: 'fr_FR',
    es: 'es_ES',
    ru: 'ru_RU',
    de: 'de_DE',
    it: 'it_IT',
    tr: 'tr_TR',
    pt_pt: 'pt_PT',
    pt_br: 'pt_BR',
    nb_no: 'nb_NO',
    nn_no: 'nn_NO',
    fa: 'fa_IR',
    uk: 'uk_UA',
    ar: 'ar_AE',
    he: 'he_IL',
};

const localeLoaders = import.meta.glob('./locales/*.json');

const lazyLocaleBackend = {
    type: 'backend',
    init() {},
    read(language, namespace, callback) {
        const load = localeLoaders[`./locales/${LOCALE_FILES[language]}.json`];
        if (!load) {
            callback(null, {});
            return;
        }
        load().then(
            (mod) => callback(null, mod.default[namespace] ?? {}),
            (e) => callback(e, null)
        );
    },
};

i18n.use(lazyLocaleBackend)
    .use(initReactI18next)
    .init({
        lng: 'en',
        fallbackLng: {
            zh_tw: ['zh_cn'],
            zh_cn: ['zh_tw'],
            pt_pt: ['pt_br'],
            pt_br: ['pt_pt'],
            nb_no: ['nn_no'],
            nn_no: ['nb_no'],
            default: ['en'],
        },
        debug: false,
        interpolation: {
            escapeValue: false,
        },
        // resources 里已经有 en，但其余语言仍要走 backend 拉
        partialBundledLanguages: true,
        resources: {
            en: en_US,
        },
    });

// 在首帧之前把用户语言（含 fallback 链）加载好。必须放在 render 前面，
// 否则非英语用户会先看到一帧英文再跳变。
export async function initI18n(language) {
    if (language && language !== 'en') {
        await i18n.changeLanguage(language);
    }
}

export default i18n;
