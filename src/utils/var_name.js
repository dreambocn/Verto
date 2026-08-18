// 变量名风格轮转：按固定顺序试一遍，返回第一个真正改变了输入的结果。
//
// 顺序即轮转顺序，连着按就是
// snake_case → SNAKE_CASE → kebab-case → dot.notation → space separated →
// Title Case → CamelCase → PascalCase → snake_case。
//
// 原来每一项都写成「改一下 → 比一下 → 不同就 return」的三段式，8 项占了 24 行纯样板，
// 加第 9 种风格得手抄一遍样板。每一步实际拿到的都是原始输入（上一步若改动了就已经
// 返回），所以下面这张表与原来逐字等价。
const TRANSFORMS = [
    // snake_case → SNAKE_CASE
    (s) => (/_[a-z]/.test(s) ? s.split('_').map((it) => it.toLocaleUpperCase()).join('_') : s),
    // SNAKE_CASE → kebab-case
    (s) => (/^[A-Z]+(_[A-Z]+)*$/.test(s) ? s.split('_').map((it) => it.toLocaleLowerCase()).join('-') : s),
    // kebab-case → dot.notation
    (s) => (/-/.test(s) ? s.split('-').map((it) => it.toLocaleLowerCase()).join('.') : s),
    // dot.notation → space separated
    (s) => (/\.[a-z]/.test(s) ? s.replaceAll(/(\.)([a-z])/g, (_, _2, it) => ' ' + it) : s),
    // space separated → Title Case
    (s) => {
        if (!/\s[a-z]/.test(s)) return s;
        const t = s.replaceAll(/\s([a-z])/g, (_, it) => ' ' + it.toLocaleUpperCase());
        return t.substring(0, 1).toLocaleUpperCase() + t.substring(1);
    },
    // Title Case → CamelCase
    (s) => {
        if (!/\s[A-Z]/.test(s)) return s;
        const t = s.replaceAll(/\s([A-Z])/g, (_, it) => it);
        return t.substring(0, 1).toLocaleLowerCase() + t.substring(1);
    },
    // CamelCase → PascalCase
    (s) => (/^[a-z]+[A-Z]+/.test(s) ? s.substring(0, 1).toLocaleUpperCase() + s.substring(1) : s),
    // PascalCase → snake_case
    (s) =>
        /[^\s][A-Z]/.test(s)
            ? s.replaceAll(/[A-Z]/g, (it, offset) => (offset === 0 ? '' : '_') + it.toLocaleLowerCase())
            : s,
];

export function transformVarName(str) {
    for (const transform of TRANSFORMS) {
        const out = transform(str);
        if (out !== str) {
            return out;
        }
    }
    return str;
}
