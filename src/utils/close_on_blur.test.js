import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// 每个窗口自己的事件监听表：label -> event -> handler[]。
// 关键在于「窗口作用域」：appWindow.listen 只该收到本窗口的事件，
// 全局 listen 会连别的窗口的 tauri://blur 一起收（见 close_on_blur.js 的说明）。
const handlers = new Map();
const closeSpy = vi.fn();

const record = (label, event, handler) => {
    const key = `${label}:${event}`;
    const list = handlers.get(key) ?? [];
    list.push(handler);
    handlers.set(key, list);
    return Promise.resolve(() => {
        const cur = handlers.get(key) ?? [];
        handlers.set(
            key,
            cur.filter((h) => h !== handler)
        );
    });
};

const fire = (label, event) => {
    (handlers.get(`${label}:${event}`) ?? []).slice().forEach((h) => h({ payload: null }));
};
const countOf = (label, event) => (handlers.get(`${label}:${event}`) ?? []).length;

vi.mock('@tauri-apps/api/webviewWindow', () => ({
    getCurrentWebviewWindow: () => ({
        label: 'translate',
        listen: (event, handler) => record('translate', event, handler),
        close: closeSpy,
    }),
}));

// 全局 listen 一旦被用上就立刻失败：它收得到别的窗口的窗口事件。
vi.mock('@tauri-apps/api/event', () => ({
    listen: () => {
        throw new Error('close_on_blur 必须用窗口作用域的 appWindow.listen，不能用全局 listen');
    },
}));

vi.mock('@tauri-apps/plugin-log', () => ({ info: vi.fn() }));
vi.mock('./env', () => ({ osType: 'Darwin' }));

const { createCloseOnBlur } = await import('./close_on_blur');

describe('createCloseOnBlur', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        handlers.clear();
        closeSpy.mockClear();
    });
    afterEach(() => vi.useRealTimers());

    it('默认不挂监听，sync(true) 之后失焦才关窗', async () => {
        const closeOnBlur = createCloseOnBlur({ delay: 100 });
        fire('translate', 'tauri://blur');
        vi.advanceTimersByTime(100);
        expect(closeSpy).not.toHaveBeenCalled();

        closeOnBlur.sync(true);
        await vi.runAllTicks();
        fire('translate', 'tauri://blur');
        vi.advanceTimersByTime(100);
        expect(closeSpy).toHaveBeenCalledTimes(1);
    });

    it('sync(false) 之后失焦不再关窗', async () => {
        const closeOnBlur = createCloseOnBlur({ delay: 100 });
        closeOnBlur.sync(true);
        await vi.runAllTicks();
        closeOnBlur.sync(false);
        await vi.runAllTicks();

        fire('translate', 'tauri://blur');
        vi.advanceTimersByTime(100);
        expect(closeSpy).not.toHaveBeenCalled();
    });

    // 这条是问题 3 的回归：识别窗默认关闭 → 建窗即摘监听；用户在设置里打开后，
    // 必须能重新挂上，否则开关怎么切都不生效。
    it('关掉再打开能重新生效', async () => {
        const closeOnBlur = createCloseOnBlur({ delay: 100 });
        closeOnBlur.sync(false);
        await vi.runAllTicks();
        closeOnBlur.sync(true);
        await vi.runAllTicks();

        fire('translate', 'tauri://blur');
        vi.advanceTimersByTime(100);
        expect(closeSpy).toHaveBeenCalledTimes(1);
    });

    it('重复同向 sync 是空操作，不会挂重复监听', async () => {
        const closeOnBlur = createCloseOnBlur({ delay: 100 });
        closeOnBlur.sync(true);
        closeOnBlur.sync(true);
        closeOnBlur.sync(true);
        await vi.runAllTicks();
        expect(countOf('translate', 'tauri://blur')).toBe(1);

        closeOnBlur.sync(false);
        closeOnBlur.sync(false);
        await vi.runAllTicks();
        expect(countOf('translate', 'tauri://blur')).toBe(0);
    });

    it('重新获得焦点会取消待执行的关闭', async () => {
        const closeOnBlur = createCloseOnBlur({ delay: 100 });
        closeOnBlur.sync(true);
        await vi.runAllTicks();

        fire('translate', 'tauri://blur');
        vi.advanceTimersByTime(50);
        fire('translate', 'tauri://focus');
        vi.advanceTimersByTime(100);
        expect(closeSpy).not.toHaveBeenCalled();
    });

    it('非 Linux 上拖动窗口（move）会取消待执行的关闭', async () => {
        const closeOnBlur = createCloseOnBlur({ delay: 100 });
        closeOnBlur.sync(true);
        await vi.runAllTicks();

        fire('translate', 'tauri://blur');
        vi.advanceTimersByTime(50);
        fire('translate', 'tauri://move');
        vi.advanceTimersByTime(100);
        expect(closeSpy).not.toHaveBeenCalled();
    });
});
