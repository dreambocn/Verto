import { describe, it, expect } from 'vitest';
import {
    ServiceSourceType,
    getServiceSouceType,
    whetherPluginService,
    createServiceInstanceKey,
    getServiceName,
    getDisplayInstanceName,
    whetherAvailableService,
} from './service_instance';

describe('getServiceSouceType', () => {
    it('以 plugin 开头判定为 PLUGIN', () => {
        expect(getServiceSouceType('plugin_foo@abc')).toBe(ServiceSourceType.PLUGIN);
    });
    it('其它判定为 BUILDIN', () => {
        expect(getServiceSouceType('deepl@abc')).toBe(ServiceSourceType.BUILDIN);
        expect(getServiceSouceType('deepl')).toBe(ServiceSourceType.BUILDIN);
    });
});

describe('whetherPluginService', () => {
    it('区分 plugin 与 buildin', () => {
        expect(whetherPluginService('plugin_x@1')).toBe(true);
        expect(whetherPluginService('google@1')).toBe(false);
    });
});

describe('createServiceInstanceKey / getServiceName', () => {
    it('构造的 key 形如 name@id，可反解出 name', () => {
        const key = createServiceInstanceKey('deepl');
        expect(key.startsWith('deepl@')).toBe(true);
        expect(getServiceName(key)).toBe('deepl');
    });
    it('兼容早期无 @ 的 key', () => {
        expect(getServiceName('deepl')).toBe('deepl');
    });
    it('两次构造的随机 id 不同', () => {
        expect(createServiceInstanceKey('deepl')).not.toBe(createServiceInstanceKey('deepl'));
    });
});

describe('getDisplayInstanceName', () => {
    it('有自定义名则用自定义名', () => {
        expect(getDisplayInstanceName('我的服务', () => '默认')).toBe('我的服务');
    });
    it('无自定义名则回退到 supplier', () => {
        expect(getDisplayInstanceName('', () => '默认')).toBe('默认');
    });
});

describe('whetherAvailableService', () => {
    const available = {
        [ServiceSourceType.BUILDIN]: { deepl: {}, google: {} },
        [ServiceSourceType.PLUGIN]: { plugin_x: {} },
    };
    it('buildin 命中', () => {
        expect(whetherAvailableService('deepl@1', available)).toBe(true);
    });
    it('plugin 命中', () => {
        expect(whetherAvailableService('plugin_x@1', available)).toBe(true);
    });
    it('未注册返回 false', () => {
        expect(whetherAvailableService('unknown@1', available)).toBe(false);
    });
});
