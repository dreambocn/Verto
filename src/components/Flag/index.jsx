import React from 'react';

import { LanguageFlag } from '../../utils/language';

// 语言对应的国旗。
//
// 不用 flag-icons 提供的 `fi fi-xx` CSS 类：那个样式表把全世界 260 面旗以 data URI
// 内联在一起，有 421KB，而这里只会用到 LanguageFlag 里的二十来面。改成直接引用
// public/flags/ 下的单个 svg（从 flag-icons 的 flags/4x3 复制而来），只有真正显示
// 出来的旗帜才会被加载。
//
// 新增语言时：在 utils/language.ts 的 LanguageFlag 里加映射，并把对应的
// node_modules/flag-icons/flags/4x3/<code>.svg 复制到 public/flags/。
export default function Flag({ language, className = 'h-[1em] w-[1.333em]' }) {
    const code = LanguageFlag[language];
    if (!code) {
        return null;
    }
    return (
        <img
            src={`flags/${code}.svg`}
            alt=''
            className={`inline-block object-contain align-middle ${className}`}
        />
    );
}
