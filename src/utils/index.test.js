import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { debounce } from './index';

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
