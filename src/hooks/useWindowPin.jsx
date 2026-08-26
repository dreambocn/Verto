import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { useEffect, useState } from 'react';

// 窗口句柄在用到时才取，不在模块作用域取：这个文件经 hooks/index.jsx 的 barrel 导出，
// 模块级调用会让任何间接 import 到 hooks 的测试在没有 Tauri 运行时的环境下直接抛错。

// 标题栏图钉的统一逻辑。翻译窗和识别窗共用这一份 —— 两边原来各抄了一份，且已经跑偏。
//
// 图钉的定义（只有这一个）：**钉住 = 这个窗口不会因为失去焦点而关闭，同时置顶**。
// 它是对当次弹窗的一次性覆盖：默认关闭，不从任何配置派生，窗口谢幕即复位。
//
// 于是三条约束：
//
// 1. 默认关闭。原来翻译窗把图钉初值挂在「窗口默认置顶」上，开着这个配置的用户一开窗
//    图钉就是亮的，而识别窗没有这个配置所以恒定是灰的 —— 同一个按钮两端表现不一致。
// 2. 不受选项影响。「窗口默认置顶」从此只管置顶，不再顺手压掉失焦关窗；两个设置项
//    并排放着却互相否决、界面上还看不出来，是比它省下的那一点方便更贵的代价。
// 3. 一次性。窗口是复用的（Rust 侧 REUSABLE_WINDOWS），WebView 连同 React state 一起
//    留着，不复位的话钉过一次之后后续每个弹窗都还是钉住的，「关窗行为 = 永久保留」下
//    永远回不来。复位信号是 Rust 在 hide_and_schedule_reclaim 里发的 window_hidden。
export const useWindowPin = (closeOnBlurListener, closeOnBlur, alwaysOnTop = false) => {
    const [pined, setPined] = useState(false);

    // 置顶和失焦关窗的唯一决策点。
    //
    // 置顶属性只在这里写一次。它有三个来源：图钉、「窗口默认置顶」配置，以及
    // 「失焦即关的瞬态弹窗要浮到全屏应用之上」（Rust 侧建窗时也会提一次，见 window.rs
    // 的 transient_popup）。原来图钉按钮自己写 setAlwaysOnTop(!pined) 去抢同一个属性，
    // 取消图钉会把后两者一并撤掉。
    //
    // 失焦关窗必须双向：窗口是复用的，只在配置为 false 时摘监听、却不在改回 true 时挂
    // 回去的话，用户在设置里打开这个开关对当前这个窗口永远不生效。
    useEffect(() => {
        if (closeOnBlur === null) {
            return;
        }
        void getCurrentWebviewWindow().setAlwaysOnTop(pined || closeOnBlur || alwaysOnTop === true);
        closeOnBlurListener.sync(closeOnBlur && !pined);
    }, [closeOnBlurListener, closeOnBlur, alwaysOnTop, pined]);

    useEffect(() => {
        const unlisten = getCurrentWebviewWindow().listen('window_hidden', () => {
            setPined(false);
        });
        return () => {
            unlisten.then((f) => f());
        };
    }, []);

    return [pined, () => setPined((v) => !v)];
};
