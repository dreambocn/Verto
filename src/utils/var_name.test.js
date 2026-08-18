import { describe, it, expect } from 'vitest';
import { transformVarName } from './var_name';

// 这个函数是「按快捷键把选中的变量名换一种风格」的全部逻辑，纯字符串处理。
// 从 SourceArea 里抽出来时改成了表驱动，这组用例锁住轮转顺序逐项等价。
describe('transformVarName 风格轮转', () => {
    it('按固定顺序轮转一整圈回到起点', () => {
        const cycle = [
            'foo_bar', // snake_case
            'FOO_BAR', // SNAKE_CASE
            'foo-bar', // kebab-case
            'foo.bar', // dot.notation
            'foo bar', // space separated
            'Foo Bar', // Title Case
            'fooBar', // CamelCase
            'FooBar', // PascalCase
            'foo_bar', // 回到 snake_case
        ];
        for (let i = 0; i < cycle.length - 1; i++) {
            expect(transformVarName(cycle[i]), `${cycle[i]} 的下一形态`).toBe(cycle[i + 1]);
        }
    });

    it('没有任何一项能改变时原样返回', () => {
        expect(transformVarName('')).toBe('');
        expect(transformVarName('foo')).toBe('foo');
        expect(transformVarName('123')).toBe('123');
    });
});
