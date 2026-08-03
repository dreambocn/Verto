// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';

// Config.jsx 会连带拉起 hooks 桶，而 useVoice 在模块顶层就 new AudioContext()，
// jsdom 没有实现它。vi.hoisted 会被提到所有 import 之前执行，正好来得及补上。
vi.hoisted(() => {
    globalThis.AudioContext = class {
        createBufferSource() {
            return { connect() {}, start() {}, stop() {} };
        }
        decodeAudioData() {
            return Promise.resolve();
        }
    };
});

import * as translateServices from './translate';
import * as translateConfigs from './translate/configs';
import * as recognizeServices from './recognize';
import * as recognizeConfigs from './recognize/configs';
import * as ttsServices from './tts';
import * as ttsConfigs from './tts/configs';
import * as collectionServices from './collection';
import * as collectionConfigs from './collection/configs';

// 运行时桶（index.jsx）和界面桶（configs.jsx）是两份手工维护的服务清单，调用方
// 用同一个 serviceName 同时索引两边（见 Config 页各 ConfigModal）。两边必须键集合
// 一致 —— 而识别类的注册键和目录名大多不同（baidu_ocr 对应 ./baidu），照目录名生成
// 就会静默错位，直到用户点开那个服务的设置才炸。这里把它变成编译期之外的硬校验。
describe('服务桶键集合一致', () => {
    const pairs = [
        ['translate', translateServices, translateConfigs],
        ['recognize', recognizeServices, recognizeConfigs],
        ['tts', ttsServices, ttsConfigs],
        ['collection', collectionServices, collectionConfigs],
    ];

    // 第三份清单在 Rust 侧：config.rs 的 builtin_*_list 决定启动时哪些服务实例会被
    // 判定为"已失效"并从用户配置里剔除。它和 index.jsx 对不上就会静默删掉用户配好的服务。
    it('Rust 侧 builtin 清单与 index.jsx 键集合相同', () => {
        const rust = readFileSync('src-tauri/src/config.rs', 'utf8');
        for (const [type, services] of pairs.map(([t, s]) => [t, s])) {
            const block = rust.match(new RegExp(`let builtin_${type}_list: Vec<&str> = vec!\\[([\\s\\S]*?)\\];`));
            expect(block, `config.rs 里找不到 builtin_${type}_list`).not.toBeNull();
            const rustKeys = [...block[1].matchAll(/"([\w]+)"/g)].map((m) => m[1]);
            expect(new Set(rustKeys), `${type}`).toEqual(new Set(Object.keys(services)));
        }
    });

    for (const [type, services, configs] of pairs) {
        it(`${type}: configs.jsx 与 index.jsx 键集合相同`, () => {
            expect(new Set(Object.keys(configs))).toEqual(new Set(Object.keys(services)));
        });

        it(`${type}: 每个服务都导出了 Config 组件`, () => {
            for (const [name, mod] of Object.entries(configs)) {
                expect(typeof mod.Config, `${type}.${name}.Config`).toBe('function');
            }
        });
    }
});
