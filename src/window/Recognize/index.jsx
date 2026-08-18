import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import React, { useState, useEffect, useMemo } from 'react';
import { listen } from '@tauri-apps/api/event';
import { Button } from '@heroui/react';
import { BsPinFill } from 'react-icons/bs';
import { atom, useAtom } from 'jotai';

import WindowControl from '../../components/WindowControl';
import { EMPTY_PLUGIN_INFO, loadServiceTypePlugins } from '../../utils/plugin';
import { whetherPluginService } from '../../utils/service_instance';
import { readConfigSync, readServiceInstanceConfigs } from '../../utils/store';
import { osType } from '../../utils/env';
import { useConfig } from '../../hooks';
import ControlArea from './ControlArea';
import ImageArea from './ImageArea';
import TextArea from './TextArea';
const appWindow = getCurrentWebviewWindow()

// null 表示插件目录还没扫完，跟"扫完了但一个插件都没有"（{}）区分开。
// 读的一方用 `?? EMPTY_PLUGIN_INFO` 兜底，见 TextArea / ControlArea。
export const pluginListAtom = atom(null);

let blurTimeout = null;

const listenBlur = () => {
    return listen('tauri://blur', () => {
        if (appWindow.label === 'recognize') {
            if (blurTimeout) {
                clearTimeout(blurTimeout);
            }
            // 50ms后关闭窗口，因为在 windows 下拖动窗口时会先切换成 blur 再立即切换成 focus
            // 如果直接关闭将导致窗口无法拖动
            blurTimeout = setTimeout(async () => {
                await appWindow.close();
            }, 50);
        }
    });
};

let unlisten = listenBlur();
// 取消 blur 监听
const unlistenBlur = () => {
    unlisten.then((f) => {
        f();
    });
};

// 监听 focus 事件取消 blurTimeout 时间之内的关闭窗口
void listen('tauri://focus', () => {
    if (blurTimeout) {
        clearTimeout(blurTimeout);
    }
});

export default function Recognize() {
    const [pluginList, setPluginList] = useAtom(pluginListAtom);
    const [closeOnBlur] = useConfig('recognize_close_on_blur', false);
    const [pined, setPined] = useState(false);
    const [serviceInstanceList] = useConfig('recognize_service_list', ['system', 'tesseract']);

    // 与翻译窗口同理：先用启动快照铺一层，再并发拉一遍 store 补上跨窗口的新增和改动
    // （只认快照会让新加的服务一直拿着 {}，见 readServiceInstanceConfigs）；
    // 插件目录只在真的配了插件服务时才扫、才等。
    const serviceInstanceKeys = useMemo(() => serviceInstanceList ?? [], [serviceInstanceList]);
    const [serviceInstanceConfigMap, setServiceInstanceConfigMap] = useState({});
    useEffect(() => {
        setServiceInstanceConfigMap(
            Object.fromEntries(serviceInstanceKeys.map((key) => [key, readConfigSync(key) ?? {}]))
        );
        let cancelled = false;
        readServiceInstanceConfigs(serviceInstanceKeys)
            .then((map) => {
                if (!cancelled) {
                    setServiceInstanceConfigMap(map);
                }
            })
            .catch((e) => console.error('load service instance config failed:', e));
        return () => {
            cancelled = true;
        };
    }, [serviceInstanceKeys]);
    const needsPluginList = serviceInstanceKeys.some(whetherPluginService);

    useEffect(() => {
        if (needsPluginList) {
            loadServiceTypePlugins('recognize').then(setPluginList);
        }
    }, [needsPluginList]);
    // 是否自动关闭窗口
    useEffect(() => {
        if (closeOnBlur !== null && !closeOnBlur) {
            unlistenBlur();
        }
    }, [closeOnBlur]);

    return (
        (pluginList !== null || !needsPluginList) && (
            <div
                className={`bg-background h-screen ${
                    osType === 'Linux' && 'rounded-[10px] border-1 border-default-100'
                }`}
            >
                <div
                    data-tauri-drag-region='true'
                    className='fixed top-[5px] left-[5px] right-[5px] h-[30px]'
                />
                <div className={`h-[35px] flex ${osType === 'Darwin' ? 'justify-end' : 'justify-between'}`}>
                    <Button
                        isIconOnly
                        size='sm'
                        variant='flat'
                        disableAnimation
                        className='my-auto mx-[5px] bg-transparent'
                        onPress={() => {
                            if (pined) {
                                if (closeOnBlur) {
                                    unlisten = listenBlur();
                                }
                                appWindow.setAlwaysOnTop(false);
                            } else {
                                unlistenBlur();
                                appWindow.setAlwaysOnTop(true);
                            }
                            setPined(!pined);
                        }}
                    >
                        <BsPinFill className={`text-[20px] ${pined ? 'text-primary' : 'text-default-400'}`} />
                    </Button>
                    {osType !== 'Darwin' && <WindowControl />}
                </div>
                <div
                    className={`${
                        osType === 'Linux' ? 'h-[calc(100vh-87px)]' : 'h-[calc(100vh-85px)]'
                    } grid grid-cols-2`}
                >
                    <ImageArea />
                    <TextArea serviceInstanceConfigMap={serviceInstanceConfigMap} />
                </div>
                <div className='h-[50px]'>
                    <ControlArea
                        serviceInstanceList={serviceInstanceList}
                        serviceInstanceConfigMap={serviceInstanceConfigMap}
                    />
                </div>
            </div>
        )
    );
}
