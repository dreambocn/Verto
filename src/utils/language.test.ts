import { describe, it, expect } from 'vitest';
import { languageList, LanguageFlag } from './language';

describe('language 数据一致性', () => {
    it('languageList 无重复', () => {
        expect(new Set(languageList).size).toBe(languageList.length);
    });

    it('languageList 中每个语言码都有对应的 LanguageFlag', () => {
        for (const lang of languageList) {
            expect(LanguageFlag[lang as keyof typeof LanguageFlag]).toBeDefined();
        }
    });

    it('LanguageFlag 的键集合与 languageList 完全一致', () => {
        const flagKeys = Object.keys(LanguageFlag);
        expect(new Set(flagKeys)).toEqual(new Set(languageList));
    });
});
