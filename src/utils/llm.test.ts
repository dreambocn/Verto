import { describe, it, expect } from 'vitest';
import { renderPromptList, DEFAULT_TRANSLATE_PROMPT, type PromptMessage } from './llm';

describe('renderPromptList', () => {
    it('替换 $text/$from/$to/$detect 占位符', () => {
        const list: PromptMessage[] = [{ role: 'user', content: 'from $from to $to detect $detect: $text' }];
        const out = renderPromptList(list, { text: 'hello', from: 'en', to: 'Chinese', detect: 'English' });
        expect(out[0].content).toBe('from en to Chinese detect English: hello');
    });

    it('$detect 缺省时替换为空串', () => {
        const list: PromptMessage[] = [{ role: 'user', content: 'x$detect' }];
        expect(renderPromptList(list, { text: 't', from: 'a', to: 'b' })[0].content).toBe('x');
    });

    it('同一占位符多次出现全部替换', () => {
        const list: PromptMessage[] = [{ role: 'user', content: '$text $text' }];
        expect(renderPromptList(list, { text: 'a', from: '', to: '' })[0].content).toBe('a a');
    });

    it('不修改入参数组', () => {
        const list: PromptMessage[] = [{ role: 'system', content: '$text' }];
        renderPromptList(list, { text: 'x', from: '', to: '' });
        expect(list[0].content).toBe('$text');
    });

    it('默认 prompt 含 system + user 两条', () => {
        expect(DEFAULT_TRANSLATE_PROMPT).toHaveLength(2);
        expect(DEFAULT_TRANSLATE_PROMPT[0].role).toBe('system');
        expect(DEFAULT_TRANSLATE_PROMPT[1].content).toContain('$text');
    });
});
