import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { info } from '@tauri-apps/plugin-log';

import { osType } from './env';

const appWindow = getCurrentWebviewWindow();

// 「失焦即关窗」的监听机制。翻译窗和识别窗原来各抄了一份，两份已经跑偏：
// 翻译窗防抖 100ms 且同时监听 focus 和 move 来取消关闭，识别窗防抖 50ms 且**没有**
// move 监听 —— 也就是说注释里写的那个「Windows 下拖动窗口会先 blur 再 focus」的
// 绕行方案，在识别窗上只实现了一半。
//
// 收敛到一处之后，对外只暴露 sync(enabled)：调用方（窗口组件的 effect）在配置或置顶
// 状态每次变化时无条件调它，挂/摘和幂等都由这里负责。原来暴露 arm/disarm 的问题是
// 调用方要自己维护"现在到底挂没挂"，而窗口是**复用**的（见 window.rs 的
// REUSABLE_WINDOWS）—— 组件挂载时按当时的配置摘掉监听之后，用户在设置里把开关打开，
// 没有任何一处会把它重新挂回去，于是开关怎么切都不生效（识别窗默认关闭，所以恒定失效）。
//
// 监听一律走 appWindow.listen 而不是全局 listen。tauri 把 tauri://blur 用
// emit_to_window 发出（manager/window.rs），filter 只匹配 EventTarget::Window{label}；
// 但 listener.rs 的 match_any_or_filter 是 `target == Any || filter(target)`，而
// @tauri-apps/api 的全局 listen() 注册的正是 target: Any —— 结果是**任何一个窗口失焦，
// 所有窗口的回调都会被触发**。两个 Verto 窗口同时可见时，点另一个窗口会把这个窗口
// 待执行的关闭 cancel 掉，表现为失焦关窗时灵时不灵。
export function createCloseOnBlur({ delay, log = false }) {
    let blurTimeout = null;
    let unlisten = null;
    const trace = (msg) => log && info(msg);

    const cancel = (reason) => {
        if (blurTimeout) {
            trace(reason);
            clearTimeout(blurTimeout);
            blurTimeout = null;
        }
    };

    // 拖动窗口时 Windows 会先 blur 再立刻 focus，直接关会导致窗口拖不动
    void appWindow.listen('tauri://focus', () => {
        trace('Focus');
        cancel('Cancel Close');
    });
    // move 取消只挂非 Linux。
    //
    // 它存在的唯一理由是上面那条 Windows 拖窗 blur→focus 的绕行；而在持续投递 move
    // 事件的 Wayland 合成器（Hyprland，上游 #596）上，它会把 blurTimeout 反复取消，
    // 让「失焦自动关闭」永不触发。上游为此留了 patches/hyprland.patch 让用户手工打，
    // 但那个补丁指向的是重构前的 Translate/index.jsx，早就 apply 不上了，等于 Linux
    // 用户一直没有这个修复。
    //
    // 代价：Linux 上如果某个合成器拖窗时也会先 blur，窗口会在拖动中被关掉。真遇到就
    // 把这里的条件放开，别去改 blur 的防抖时长。
    // osType 在此之前已由 main.jsx 的 initEnv() 同步赋值（plugin-os 的 type() 是同步
    // 函数），窗口模块是动态 import 之后才执行到这里的。
    if (osType !== 'Linux') {
        void appWindow.listen('tauri://move', () => {
            trace('Move');
            cancel('Cancel Close');
        });
    }

    return {
        // 挂上或摘掉失焦关窗。同向重复调用是空操作 —— 调用方是 React effect，
        // 每次依赖变化都会调一次，不能指望它自己去重；重复挂还会丢掉上一个 unlisten
        // 句柄，让摘不掉的监听越积越多。
        sync: (enabled) => {
            if (enabled === (unlisten !== null)) {
                return;
            }
            if (enabled) {
                unlisten = appWindow.listen('tauri://blur', () => {
                    cancel('Cancel Close');
                    trace('Blur');
                    blurTimeout = setTimeout(async () => {
                        trace('Confirm Blur');
                        await appWindow.close();
                    }, delay);
                });
            } else {
                const pending = unlisten;
                unlisten = null;
                // 摘监听的同时也要撤掉已经排上的那次关闭：用户正是在这一刻取消置顶或
                // 关掉配置的，不撤的话窗口还是会在 delay 之后关掉。
                cancel('Cancel Close');
                pending.then((f) => f());
            }
        },
    };
}
