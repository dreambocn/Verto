import { useCallback, useEffect } from 'react';
import { listen, emit } from '@tauri-apps/api/event';
import { useGetState } from './useGetState';
import { store, readConfigSync, updateConfigSnapshot } from '../utils/store';
import { debounce } from '../utils';

export const useConfig = (key, defaultValue, options = {}) => {
    // 启动时已把整个 config.json 读进快照，这里同步取初值：首帧就是真实值，
    // 既省掉一次 store.get 往返，也没有 null → 真值的二次渲染。
    // 快照未命中（首次运行、新增的配置项）时退回下面的异步读取。
    const cached = readConfigSync(key) ?? null;
    const [property, setPropertyState, getProperty] = useGetState(cached);
    const { sync = true } = options;

    // 所有赋值路径都走这里，免得哪条路漏配对。
    //
    // 只有**会落盘**的值才写进全局快照：`sync: false` 是各服务的 Config 弹窗在用的模式，
    // 语义是"提交前不持久化"。把它也写进快照的话，用户改了 API key 又点取消，
    // 那份废弃对象仍留在快照里 —— 重开弹窗会把它当成已保存值显示出来，
    // 而 ServiceItem 切启用开关时又会把整个对象以 sync:true 写回去，
    // 等于把取消掉的编辑持久化了。
    const apply = useCallback((v, persist) => {
        setPropertyState(v);
        if (persist) {
            updateConfigSnapshot(key, v);
        }
    }, []);

    // 同步到Store (State -> Store)
    const syncToStore = useCallback(
        debounce((v) => {
            store.set(key, v);
            store.save();
            let eventKey = key.replaceAll('.', '_').replaceAll('@', ':');
            emit(`${eventKey}_changed`, v);
        }),
        []
    );

    // 同步到State (Store -> State)。这里的值都来自 store 或跨窗口事件，即已落盘，
    // 或者是马上要落盘的默认值，所以一律进快照。
    const syncToState = useCallback((v) => {
        if (v !== null) {
            apply(v, true);
        } else {
            store.get(key).then((v) => {
                // v2 plugin-store 对缺失的 key 返回 undefined（v1 为 null），两者都视为"未设置"
                if (v === null || v === undefined) {
                    apply(defaultValue, true);
                    store.set(key, defaultValue);
                    store.save();
                } else {
                    apply(v, true);
                }
            });
        }
    }, []);

    const setProperty = useCallback((v, forceSync = false) => {
        const isSync = forceSync || sync;
        apply(v, isSync);
        isSync && syncToStore(v);
    }, []);

    // 初始化
    useEffect(() => {
        // 快照命中时初值已经是对的，不必再读一次
        if (cached === null) {
            syncToState(null);
        }
        const eventKey = key.replaceAll('.', '_').replaceAll('@', ':');
        const unlisten = listen(`${eventKey}_changed`, (e) => {
            syncToState(e.payload);
        });
        return () => {
            unlisten.then((f) => {
                f();
            });
        };
    }, []);

    return [property, setProperty, getProperty];
};

export const deleteKey = (key) => {
    if (store.has(key)) {
        store.delete(key);
        store.save();
    }
};
