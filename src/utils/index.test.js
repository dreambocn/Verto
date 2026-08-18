import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { clampInput, debounce, normalizeInput } from './index';

describe('debounce', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('延迟窗口内多次调用只触发最后一次', () => {
        const fn = vi.fn();
        const debounced = debounce(fn, 500);
        debounced('a');
        debounced('b');
        debounced('c');
        expect(fn).not.toHaveBeenCalled();
        vi.advanceTimersByTime(500);
        expect(fn).toHaveBeenCalledTimes(1);
        expect(fn).toHaveBeenCalledWith('c');
    });

    it('间隔超过延迟则分别触发', () => {
        const fn = vi.fn();
        const debounced = debounce(fn, 500);
        debounced('x');
        vi.advanceTimersByTime(500);
        debounced('y');
        vi.advanceTimersByTime(500);
        expect(fn).toHaveBeenCalledTimes(2);
    });
});

describe('clampInput', () => {
    it('允许清空，不把空输入折成 0', () => {
        // 折成 0 的话光标一进框删完字符就立刻变成 "0"，只能在它后面接着打
        expect(clampInput('', 3600)).toBe('');
        expect(clampInput(null, 3600)).toBe('');
        expect(clampInput('abc', 3600)).toBe('');
    });

    it('夹住上限，不夹下限', () => {
        expect(clampInput('9999', 3600)).toBe(3600);
        // 下限留给失焦时的 normalizeInput：输 "30" 打到 "3" 就被改写的话没法继续输入
        expect(clampInput('3', 3600)).toBe(3);
        expect(clampInput('-5', 3600)).toBe(0);
    });
});

describe('normalizeInput', () => {
    it('失焦时把值收进 [min, max]', () => {
        expect(normalizeInput('0', 5, 3600)).toBe(5);
        expect(normalizeInput('9999', 5, 3600)).toBe(3600);
        expect(normalizeInput('30', 5, 3600)).toBe(30);
    });

    it('空值取下限，不留下一个后端会忽略的 0', () => {
        expect(normalizeInput('', 1, 1440)).toBe(1);
    });
});
