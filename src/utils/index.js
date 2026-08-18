// 数字输入框用（输入过程中）：允许留空，其余情况夹到 [0, max]。
//
// 留空必须原样返回：早先把空输入折成 0，用户就没法清掉重填了 —— 光标一进框删完字符
// 立刻变成 "0"，只能在它后面接着打。
// 下限这里不管，交给失焦时的 normalizeInput：输入 "30" 打到第一个字符 "3" 时
// 就把它改写成下限值的话，同样没法继续输入。
export const clampInput = (v, max) => {
    if (v === '' || v === null || v === undefined) {
        return '';
    }
    const n = parseInt(v, 10);
    if (Number.isNaN(n)) {
        return '';
    }
    return Math.min(max, Math.max(0, n));
};

// 数字输入框用（失焦时）：把值收进 [min, max]，空值取 min。
//
// 下限一定要在前端也施加一次。只靠 Rust 侧 clamp 的话，设置页会一直显示用户填的 0，
// 而后台实际跑的是 clamp 之后的最小值 —— 显示和生效值不一致，用户无从察觉。
export const normalizeInput = (v, min, max) => {
    const n = parseInt(v, 10);
    return Number.isNaN(n) ? min : Math.min(max, Math.max(min, n));
};

export const debounce = (fn, delay = 500) => {
    let timer = null;
    return (...args) => {
        timer && clearTimeout(timer);
        timer = setTimeout(() => fn(...args), delay);
    };
};
