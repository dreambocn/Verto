import React, { useEffect, useMemo } from 'react';
import { Button } from '@heroui/react';
import { BsPinFill } from 'react-icons/bs';
import { atom, useAtom } from 'jotai';

import WindowControl from '../../components/WindowControl';
import { EMPTY_PLUGIN_INFO, loadServiceTypePlugins } from '../../utils/plugin';
import { whetherPluginService } from '../../utils/service_instance';
import { createCloseOnBlur } from '../../utils/close_on_blur';
import { osType } from '../../utils/env';
import { useConfig, useServiceInstanceConfigs, useWindowPin } from '../../hooks';
import ControlArea from './ControlArea';
import ImageArea from './ImageArea';
import TextArea from './TextArea';

// null 表示插件目录还没扫完，跟"扫完了但一个插件都没有"（{}）区分开。
// 读的一方用 `?? EMPTY_PLUGIN_INFO` 兜底，见 TextArea / ControlArea。
export const pluginListAtom = atom(null);

// 失焦关窗的机制收敛在 utils/close_on_blur.js，翻译窗共用同一份
const closeOnBlurListener = createCloseOnBlur({ delay: 50 });

export default function Recognize() {
    const [pluginList, setPluginList] = useAtom(pluginListAtom);
    const [closeOnBlur] = useConfig('recognize_close_on_blur', false);
    // 「窗口默认置顶」两个弹窗共用一项，沿用翻译窗那个 key 而不是再开一个
    // recognize_always_on_top：这是一条设置管两个窗口，不是两条各管各的。
    // key 名带 translate_ 前缀是历史包袱（上游只有翻译窗有这个开关），改名要连带迁移
    // 老用户的 config.json，不值当。
    const [alwaysOnTop] = useConfig('translate_always_on_top', false);
    // 图钉：与翻译窗共用同一份定义
    const [pined, togglePin] = useWindowPin(closeOnBlurListener, closeOnBlur, alwaysOnTop);
    const [serviceInstanceList] = useConfig('recognize_service_list', ['system', 'tesseract']);

    // 与翻译窗口同理：先用启动快照铺一层，再并发拉一遍 store 补上跨窗口的新增和改动
    // （只认快照会让新加的服务一直拿着 {}，见 readServiceInstanceConfigs）；
    // 插件目录只在真的配了插件服务时才扫、才等。
    const serviceInstanceKeys = useMemo(() => serviceInstanceList ?? [], [serviceInstanceList]);
    const serviceInstanceConfigMap = useServiceInstanceConfigs(serviceInstanceKeys);
    const needsPluginList = serviceInstanceKeys.some(whetherPluginService);

    useEffect(() => {
        if (needsPluginList) {
            loadServiceTypePlugins('recognize').then(setPluginList);
        }
    }, [needsPluginList]);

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
                        // 只翻意图，置顶和失焦关窗都由上面那个 effect 统一写
                        onPress={togglePin}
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
