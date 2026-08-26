import { describe, it, expect, vi } from 'vitest';

vi.mock('@tauri-apps/plugin-store', () => ({ LazyStore: class {} }));
vi.mock('@tauri-apps/api/path', () => ({ appConfigDir: vi.fn(), join: vi.fn() }));
vi.mock('@tauri-apps/plugin-fs', () => ({ watch: vi.fn() }));
vi.mock('@tauri-apps/api/event', () => ({ emit: vi.fn() }));

const { diffConfigEntries, configEventKey } = await import('./store');

const map = (obj) => new Map(Object.entries(obj));

describe('configEventKey', () => {
    // useConfig 的事件名转义规则只能有一份：两处各写一份、其中一处漏改的话，
    // 跨窗口同步会对某些 key 静默失效，而这种失效没有任何报错。
    it('把 . 换成 _、@ 换成 :，与 useConfig 的监听名一致', () => {
        expect(configEventKey('translate_close_on_blur')).toBe('translate_close_on_blur_changed');
        expect(configEventKey('deepl@1')).toBe('deepl:1_changed');
        expect(configEventKey('a.b.c')).toBe('a_b_c_changed');
    });
});

describe('diffConfigEntries', () => {
    it('没有变化时不产出任何项', () => {
        const prev = map({ a: 1, b: 'x', c: { k: [1, 2] } });
        const next = map({ a: 1, b: 'x', c: { k: [1, 2] } });
        expect(diffConfigEntries(prev, next)).toEqual([]);
    });

    it('只产出真正变了的项', () => {
        const prev = map({ a: 1, b: 'x' });
        const next = map({ a: 2, b: 'x' });
        expect(diffConfigEntries(prev, next)).toEqual([['a', 2]]);
    });

    it('新增的键算变化', () => {
        expect(diffConfigEntries(map({ a: 1 }), map({ a: 1, b: true }))).toEqual([['b', true]]);
    });

    // 恢复备份、手改 config.json 都可能把某一项删掉。发 null 让 useConfig 走
    // store.get 兜底，重新落回默认值，而不是把旧值一直挂在界面上。
    it('被删掉的键产出 null', () => {
        expect(diffConfigEntries(map({ a: 1, b: 2 }), map({ a: 1 }))).toEqual([['b', null]]);
    });

    it('对象/数组按内容比较，不按引用', () => {
        const prev = map({ list: ['deepl', 'bing'] });
        expect(diffConfigEntries(prev, map({ list: ['deepl', 'bing'] }))).toEqual([]);
        expect(diffConfigEntries(prev, map({ list: ['bing', 'deepl'] }))).toEqual([
            ['list', ['bing', 'deepl']],
        ]);
    });

    it('false / 0 / 空串这些假值不会被当成未设置', () => {
        expect(diffConfigEntries(map({ a: true }), map({ a: false }))).toEqual([['a', false]]);
        expect(diffConfigEntries(map({ a: 1 }), map({ a: 0 }))).toEqual([['a', 0]]);
        expect(diffConfigEntries(map({ a: 'x' }), map({ a: '' }))).toEqual([['a', '']]);
    });
});
