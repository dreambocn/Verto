import { describe, it, expect } from 'vitest';
import i18n, { initI18n, LOCALE_LOADERS } from './index';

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

    // getFallbackCodes 命中 fallbacks[code] 后就直接返回那一条，不会再接上 default，
    // 所以每条自定义 fallback 链末尾都必须显式带 'en'，否则两种语言都缺的键会以
    // 原始 key 的形式显示给用户。
    it('自定义 fallback 链最终仍回落到英文', async () => {
        for (const lng of ['pt_pt', 'pt_br', 'nb_no', 'nn_no', 'zh_tw']) {
            await initI18n(lng);
            const text = i18n.t('config.backup.auto_backup.title');
            expect(text, `${lng} 显示了原始 key`).not.toBe('config.backup.auto_backup.title');
        }
    });

    // 直接遍历 LOCALE_LOADERS，别手抄一份语言码 —— 手抄的那份漏了 tr / nb_no / nn_no，
    // 而"新加的语言静默回落英文"正是这条用例要挡的情况。
    it('每个可选语言都能加载出非空文案', async () => {
        for (const lng of Object.keys(LOCALE_LOADERS).filter((l) => l !== 'en')) {
            await initI18n(lng);
            expect(i18n.hasResourceBundle(lng, 'translation'), `${lng} 未加载`).toBe(true);
        }
    });
});
