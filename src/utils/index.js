// 数字输入框用：把输入夹到 [0, max]，非法输入按 0 处理。
// 只挡明显越界，下限交给 Rust 侧 clamp —— 否则输入 "30" 打到第一个字符 "3" 时
// 就会被改写成下限值，没法继续输入。
export const clampInput = (v, max) => Math.min(max, Math.max(0, parseInt(v) || 0));

export const debounce = (fn, delay = 500) => {
    let timer = null;
    return (...args) => {
        timer && clearTimeout(timer);
        timer = setTimeout(() => fn(...args), delay);
    };
};
