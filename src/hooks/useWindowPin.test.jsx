// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const setAlwaysOnTop = vi.fn();
let hiddenHandler = null;
const unlistenSpy = vi.fn();

vi.mock('@tauri-apps/api/webviewWindow', () => ({
    getCurrentWebviewWindow: () => ({
        label: 'translate',
        setAlwaysOnTop,
        listen: (event, handler) => {
            if (event === 'window_hidden') hiddenHandler = handler;
            return Promise.resolve(unlistenSpy);
        },
    }),
}));

const { useWindowPin } = await import('./useWindowPin');

const makeListener = () => ({ sync: vi.fn() });
const lastArg = (spy) => spy.mock.calls.at(-1)?.[0];

describe('useWindowPin', () => {
    beforeEach(() => {
        setAlwaysOnTop.mockClear();
        unlistenSpy.mockClear();
        hiddenHandler = null;
    });

    // 图钉是一次性的当次覆盖，默认关闭，不从任何配置派生 —— 包括「窗口默认置顶」。
    it('默认未钉住，且不受「窗口默认置顶」影响', () => {
        const listener = makeListener();
        const { result } = renderHook(() => useWindowPin(listener, true, true));
        const [pined] = result.current;
        expect(pined).toBe(false);
    });

    it('未钉住时失焦关窗交回配置', () => {
        const listener = makeListener();
        renderHook(() => useWindowPin(listener, true));
        expect(lastArg(listener.sync)).toBe(true);

        const other = makeListener();
        renderHook(() => useWindowPin(other, false));
        expect(lastArg(other.sync)).toBe(false);
    });

    it('钉住后一定不失焦关闭，且一定置顶', () => {
        const listener = makeListener();
        const { result } = renderHook(() => useWindowPin(listener, true));
        act(() => result.current[1]());

        expect(result.current[0]).toBe(true);
        expect(lastArg(listener.sync)).toBe(false);
        expect(lastArg(setAlwaysOnTop)).toBe(true);
    });

    it('配置关掉失焦关窗时，钉住只影响置顶', () => {
        const listener = makeListener();
        const { result } = renderHook(() => useWindowPin(listener, false));
        expect(lastArg(setAlwaysOnTop)).toBe(false);

        act(() => result.current[1]());
        expect(lastArg(setAlwaysOnTop)).toBe(true);
        expect(lastArg(listener.sync)).toBe(false);
    });

    // 「窗口默认置顶」从此只管置顶：它不再顺手压掉失焦关窗（那是图钉的职责）。
    it('「窗口默认置顶」只置顶，不压制失焦关窗', () => {
        const listener = makeListener();
        renderHook(() => useWindowPin(listener, true, true));
        expect(lastArg(setAlwaysOnTop)).toBe(true);
        expect(lastArg(listener.sync)).toBe(true);
    });

    it('配置还没读到（null）时什么都不做', () => {
        const listener = makeListener();
        renderHook(() => useWindowPin(listener, null));
        expect(listener.sync).not.toHaveBeenCalled();
        expect(setAlwaysOnTop).not.toHaveBeenCalled();
    });

    // 窗口是复用的，不复位的话钉过一次之后每个弹窗都还是钉住的
    it('窗口谢幕时复位为未钉住', () => {
        const listener = makeListener();
        const { result } = renderHook(() => useWindowPin(listener, true));
        act(() => result.current[1]());
        expect(result.current[0]).toBe(true);

        act(() => hiddenHandler());
        expect(result.current[0]).toBe(false);
        expect(lastArg(listener.sync)).toBe(true);
    });

    it('卸载时摘掉 window_hidden 监听', async () => {
        const listener = makeListener();
        const { unmount } = renderHook(() => useWindowPin(listener, true));
        unmount();
        await Promise.resolve();
        expect(unlistenSpy).toHaveBeenCalled();
    });
});
