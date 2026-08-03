import { describe, it, expect } from 'vitest';
import i18n, { initI18n } from './index';

// 语言包从静态 import 改成按需 import() 后，"某个语言拉不到"不再是编译期错误，
// 只会在运行时静默退回英文。这几条守住懒加载链路。
describe('i18n 懒加载', () => {
    it('未加载任何语言时 en 已可用', () => {
        expect(i18n.t('config.general.app_language')).not.toBe('config.general.app_language');
    });

    it('切到中文能拿到中文文案', async () => {
        await initI18n('zh_cn');
        expect(i18n.language).toBe('zh_cn');
        expect(i18n.t('common.cancel')).toBe('取消');
    });

    it('fallback 链上的语言也会被拉起（zh_tw 缺失项回退 zh_cn）', async () => {
        await initI18n('zh_tw');
        expect(i18n.hasResourceBundle('zh_tw', 'translation')).toBe(true);
        expect(i18n.hasResourceBundle('zh_cn', 'translation')).toBe(true);
    });

    it('每个可选语言都能加载出非空文案', async () => {
        // 与 Config 页语言下拉的 languageName 保持同一批语言码
        const languages = [
            'zh_cn',
            'zh_tw',
            'ja',
            'ko',
            'fr',
            'es',
            'ru',
            'de',
            'it',
            'pt_pt',
            'pt_br',
            'fa',
            'uk',
            'ar',
            'he',
        ];
        for (const lng of languages) {
            await initI18n(lng);
            expect(i18n.hasResourceBundle(lng, 'translation'), `${lng} 未加载`).toBe(true);
        }
    });
});
