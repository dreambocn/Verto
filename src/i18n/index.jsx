import { initReactI18next } from 'react-i18next';
import i18n from 'i18next';
import en_US from './locales/en_US.json';

// http://www.lingoes.net/zh/translator/langcode.htm
//
// i18next 语言代码 → locale 文件名。19 份语言包原来全是静态 import，
// 165KB 的 JSON 会打进入口 chunk，每开一个窗口都要解析一遍、常驻一份堆内存，
// 而运行时只用得上其中一份。改成按需 import()：
// en 作为最终兜底静态打包（保证 t() 任何时候都有值、不会闪出原始 key），其余懒加载。
// 逐条写死 import()，不用 import.meta.glob('./locales/*.json')：glob 会为目录下
// 每个文件都产出一个 chunk，包括没有接入的 ta_IN / tk_TM —— 那是 23KB 谁也请求不到的
// dist 体积。这张表既是"支持哪些语言"的唯一清单，也是打包边界。
export const LOCALE_LOADERS = {
    en: () => import('./locales/en_US.json'),
    zh_cn: () => import('./locales/zh_CN.json'),
    zh_tw: () => import('./locales/zh_TW.json'),
    ja: () => import('./locales/ja_JP.json'),
    ko: () => import('./locales/ko_KR.json'),
    fr: () => import('./locales/fr_FR.json'),
    es: () => import('./locales/es_ES.json'),
    ru: () => import('./locales/ru_RU.json'),
    de: () => import('./locales/de_DE.json'),
    it: () => import('./locales/it_IT.json'),
    tr: () => import('./locales/tr_TR.json'),
    pt_pt: () => import('./locales/pt_PT.json'),
    pt_br: () => import('./locales/pt_BR.json'),
    nb_no: () => import('./locales/nb_NO.json'),
    nn_no: () => import('./locales/nn_NO.json'),
    fa: () => import('./locales/fa_IR.json'),
    uk: () => import('./locales/uk_UA.json'),
    ar: () => import('./locales/ar_AE.json'),
    he: () => import('./locales/he_IL.json'),
};

const lazyLocaleBackend = {
    type: 'backend',
    init() {},
    read(language, namespace, callback) {
        const load = LOCALE_LOADERS[language];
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
        // 每条链末尾都要显式带上 'en'。i18next 的 getFallbackCodes 命中 fallbacks[code]
        // 之后就直接返回那一条，**不会**再把 default 接在后面 —— 只写 ['pt_br'] 的话，
        // pt_br 里也没有的键就直接以原始 key 的形式显示出来（新加的设置项在这几种语言下
        // 全是 config.general.window_keep_alive.title 这样的字面量）。
        fallbackLng: {
            zh_tw: ['zh_cn', 'en'],
            zh_cn: ['zh_tw', 'en'],
            pt_pt: ['pt_br', 'en'],
            pt_br: ['pt_pt', 'en'],
            nb_no: ['nn_no', 'en'],
            nn_no: ['nb_no', 'en'],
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
