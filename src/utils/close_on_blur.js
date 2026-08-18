import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { listen } from '@tauri-apps/api/event';
import { info } from '@tauri-apps/plugin-log';

const appWindow = getCurrentWebviewWindow();

// 「失焦即关窗」的监听机制。翻译窗和识别窗原来各抄了一份，两份已经跑偏：
// 翻译窗防抖 100ms 且同时监听 focus 和 move 来取消关闭，识别窗防抖 50ms 且**没有**
// move 监听 —— 也就是说注释里写的那个「Windows 下拖动窗口会先 blur 再 focus」的
// 绕行方案，在识别窗上只实现了一半。
//
// 保持原来的模块级生命周期（导入时就挂上，不等 React 挂载），只是把机制收敛到一处；
// 两个窗口各自传自己的防抖时长。move 取消对两边都挂：它只会阻止一次不该发生的关闭，
// 不可能导致多余的关闭。
export function createCloseOnBlur({ delay, log = false }) {
    let blurTimeout = null;
    const trace = (msg) => log && info(msg);

    const cancel = (reason) => {
        if (blurTimeout) {
            trace(reason);
            clearTimeout(blurTimeout);
            blurTimeout = null;
        }
    };

    const listenBlur = () =>
        listen('tauri://blur', () => {
            cancel('Cancel Close');
            trace('Blur');
            blurTimeout = setTimeout(async () => {
                trace('Confirm Blur');
                await appWindow.close();
            }, delay);
        });

    let unlisten = listenBlur();

    // 拖动窗口时 Windows 会先 blur 再立刻 focus，直接关会导致窗口拖不动
    void listen('tauri://focus', () => {
        trace('Focus');
        cancel('Cancel Close');
    });
    void listen('tauri://move', () => {
        trace('Move');
        cancel('Cancel Close');
    });

    return {
        // 重新挂上失焦关窗（取消置顶时用）
        arm: () => {
            unlisten = listenBlur();
        },
        // 摘掉失焦关窗（关闭了该配置、或窗口被置顶时用）
        disarm: () => {
            unlisten.then((f) => f());
        },
    };
}
