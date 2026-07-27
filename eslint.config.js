import js from '@eslint/js';
import globals from 'globals';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';

// Phase 0 基线配置：门禁真实生效——error=0，只拦"新增硬错误"（recommended 里
// 当前 0 命中的规则，如 no-dupe-keys/no-debugger 等）。存量代码风格问题（短路
// 表达式语句、多语言枚举同值、既有 no-undef 等）统一降级为 warn/off 并标 TODO，
// 随 Phase 2 类型化逐步收紧。
export default tseslint.config(
    {
        ignores: ['dist/**', 'node_modules/**', 'src-tauri/**', 'updater/**', '.scripts/**', 'public/**'],
    },
    js.configs.recommended,
    ...tseslint.configs.recommended,
    {
        files: ['src/**/*.{js,jsx,ts,tsx}'],
        plugins: {
            react,
            'react-hooks': reactHooks,
        },
        languageOptions: {
            ecmaVersion: 2022,
            sourceType: 'module',
            globals: {
                ...globals.browser,
                ...globals.node,
            },
            parserOptions: {
                ecmaFeatures: { jsx: true },
            },
        },
        settings: {
            react: { version: 'detect' },
        },
        rules: {
            ...react.configs.recommended.rules,
            ...reactHooks.configs.recommended.rules,
            'react/react-in-jsx-scope': 'off',
            'react/prop-types': 'off',
        },
    },
    // 根目录配置脚本：node 环境
    {
        files: ['*.{js,cjs}', 'vite.config.js', 'eslint.config.js', 'tailwind.config.cjs', 'postcss.config.js'],
        languageOptions: {
            globals: { ...globals.node },
            sourceType: 'module',
        },
        rules: {
            '@typescript-eslint/no-require-imports': 'off',
            'no-undef': 'off',
        },
    },
    // 测试文件：node 全局
    {
        files: ['src/**/*.{test,spec}.{js,jsx,ts,tsx}'],
        languageOptions: {
            globals: { ...globals.node },
        },
    },
    // ── 存量债降级（应用到所有文件，确保最终生效）───────────────────────
    // TODO(Phase 2+): 逐条清理后把 warn 提回 error / 移除本块
    {
        plugins: {
            react,
            'react-hooks': reactHooks,
        },
        rules: {
            // 故意的代码风格 / 数据设计，关闭
            '@typescript-eslint/no-unused-expressions': 'off', // `cond && fn()` 短路语句风格，全库大量使用
            '@typescript-eslint/no-duplicate-enum-values': 'off', // LanguageFlag 多语言映射同一国旗，故意
            '@typescript-eslint/no-this-alias': 'off',
            // 存量待清理，降级为 warn
            'no-unused-vars': 'warn',
            '@typescript-eslint/no-unused-vars': 'warn',
            '@typescript-eslint/no-explicit-any': 'off',
            'no-undef': 'warn',
            'no-func-assign': 'warn',
            'no-useless-escape': 'warn',
            'no-fallthrough': 'warn',
            'no-empty': 'warn',
            'no-cond-assign': 'warn',
            'no-prototype-builtins': 'warn',
            'no-useless-catch': 'warn',
            'no-unsafe-finally': 'warn',
            'getter-return': 'warn',
            'no-constant-binary-expression': 'warn',
            // React：既有问题降级为 warn（含 jsx-key，Phase 后续专项修复）
            'react/no-unescaped-entities': 'off',
            'react/no-children-prop': 'warn',
            'react/jsx-key': 'warn',
            'react-hooks/exhaustive-deps': 'warn',
            'react-hooks/set-state-in-effect': 'warn',
            'react-hooks/immutability': 'warn',
            'react-hooks/use-memo': 'warn',
            'react-hooks/refs': 'warn',
            'react-hooks/globals': 'warn',
            'react-hooks/purity': 'warn',
        },
    },
    prettier
);
