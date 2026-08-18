import { useEffect, useState } from 'react';

import { readConfigSync, readServiceInstanceConfigs } from '../utils/store';

// 取一组服务实例的配置（各服务的 API key、模型等，一个实例一个 key）。
//
// 两段来源缺一不可：
// 1. 先用启动快照同步铺一层，首帧就有值可用，不必为每个实例各等一次 IPC；
// 2. 再并发拉一遍 store 补上跨窗口的新增和改动 —— 在设置窗口里新加的实例要等
//    config.json 的 watch 回调（默认 2 秒防抖）才会进本窗口的快照，只认快照的话
//    新服务会一直拿着 {} 跑，每次翻译都因为没有 API key 而失败。
//
// 翻译窗和识别窗都要这套逻辑，此前两边各存了一份逐字节相同的 effect。
export function useServiceInstanceConfigs(keys) {
    const [configMap, setConfigMap] = useState({});

    useEffect(() => {
        setConfigMap(Object.fromEntries(keys.map((key) => [key, readConfigSync(key) ?? {}])));
        let cancelled = false;
        readServiceInstanceConfigs(keys)
            .then((map) => {
                if (!cancelled) {
                    setConfigMap(map);
                }
            })
            .catch((e) => console.error('load service instance config failed:', e));
        return () => {
            cancelled = true;
        };
    }, [keys]);

    return configMap;
}
