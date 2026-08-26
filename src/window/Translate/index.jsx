import { DragDropContext, Draggable, Droppable } from '@hello-pangea/dnd';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { currentMonitor } from '@tauri-apps/api/window';
import { Spacer, Button } from '@heroui/react';
import { AiFillCloseCircle } from 'react-icons/ai';
import React, { useState, useEffect, useMemo } from 'react';
import { listen } from '@tauri-apps/api/event';
import { BsPinFill } from 'react-icons/bs';

import LanguageArea from './components/LanguageArea';
import SourceArea from './components/SourceArea';
import TargetArea from './components/TargetArea';
import { EMPTY_PLUGIN_LIST, loadPluginList } from '../../utils/plugin';
import { whetherPluginService } from '../../utils/service_instance';
import { osType } from '../../utils/env';
import { useConfig, useServiceInstanceConfigs } from '../../hooks';
import { setConfigs } from '../../utils/store';
import { createCloseOnBlur } from '../../utils/close_on_blur';
const appWindow = getCurrentWebviewWindow()

let resizeTimeout = null;
let moveTimeout = null;
let unlisten = null;

// 失焦关窗的机制收敛在 utils/close_on_blur.js，识别窗共用同一份
const closeOnBlurListener = createCloseOnBlur({ delay: 100, log: true });

export default function Translate() {
    const [closeOnBlur] = useConfig('translate_close_on_blur', true);
    const [alwaysOnTop] = useConfig('translate_always_on_top', false);
    const [windowPosition] = useConfig('translate_window_position', 'mouse');
    const [rememberWindowSize] = useConfig('translate_remember_window_size', false);
    const [translateServiceInstanceList, setTranslateServiceInstanceList] = useConfig('translate_service_list', [
        'deepl',
        'bing',
        'lingva',
        'yandex',
        'google',
        'ecdict',
    ]);
    const [recognizeServiceInstanceList] = useConfig('recognize_service_list', ['system', 'tesseract']);
    const [ttsServiceInstanceList] = useConfig('tts_service_list', ['lingva_tts']);
    const [collectionServiceInstanceList] = useConfig('collection_service_list', []);
    const [hideLanguage] = useConfig('hide_language', false);
    // 图钉是"对当次弹窗的临时覆盖"，null 表示跟随「默认置顶」配置。
    // 写成派生值而不是 useState + effect：后者是一个 body 里只有 setState 的 effect
    // （React 的 lint 规则会点名），而且多一次渲染。
    const [pinOverride, setPinOverride] = useState(null);
    const pined = pinOverride ?? alwaysOnTop === true;
    const [pluginList, setPluginList] = useState(null);
    const reorder = (list, startIndex, endIndex) => {
        const result = Array.from(list);
        const [removed] = result.splice(startIndex, 1);
        result.splice(endIndex, 0, removed);
        return result;
    };

    const onDragEnd = async (result) => {
        if (!result.destination) return;
        const items = reorder(translateServiceInstanceList, result.source.index, result.destination.index);
        setTranslateServiceInstanceList(items);
    };
    // 失焦关窗和置顶的唯一决策点。
    //
    // 双向是必须的：窗口是复用的，只在配置为 false 时摘监听、却不在改回 true 时挂回去的话，
    // 用户在设置里打开这个开关对当前这个窗口永远不生效。
    //
    // 置顶属性也只在这里写一次。它有两个来源 —— 用户的图钉，以及「失焦即关的瞬态弹窗要
    // 浮到全屏应用之上」（Rust 侧建窗时也会提一次，见 window.rs 的 transient_popup）。
    // 原来图钉按钮直接写 setAlwaysOnTop(!pined) 去抢同一个属性，取消图钉会把后者一并撤掉，
    // 弹窗在全屏应用之上时会突然掉到后面去。图钉从此只表达"留住这个窗口"这一个意思。
    useEffect(() => {
        if (closeOnBlur === null) {
            return;
        }
        void appWindow.setAlwaysOnTop(pined || closeOnBlur);
        closeOnBlurListener.sync(closeOnBlur && !pined);
    }, [closeOnBlur, pined]);
    // 窗口谢幕时撤掉这次的图钉覆盖，回到「默认置顶」配置。
    //
    // 图钉的语义本来就是"只对当次弹窗生效"；是窗口复用（WebView 连同 React state 一起
    // 留着）把它碰坏的 —— 钉过一次之后每个弹窗都还是钉住的，「关窗行为 = 永久保留」下
    // 永远回不来。
    useEffect(() => {
        const unlisten = appWindow.listen('window_hidden', () => {
            setPinOverride(null);
        });
        return () => {
            unlisten.then((f) => f());
        };
    }, []);
    // 保存窗口位置
    useEffect(() => {
        if (windowPosition !== null && windowPosition === 'pre_state') {
            const unlistenMove = listen('tauri://move', async () => {
                if (moveTimeout) {
                    clearTimeout(moveTimeout);
                }
                moveTimeout = setTimeout(async () => {
                    if (appWindow.label === 'translate') {
                        let position = await appWindow.outerPosition();
                        const monitor = await currentMonitor();
                        const factor = monitor.scaleFactor;
                        position = position.toLogical(factor);
                        await setConfigs([
                            ['translate_window_position_x', parseInt(position.x)],
                            ['translate_window_position_y', parseInt(position.y)],
                        ]);
                    }
                }, 100);
            });
            return () => {
                unlistenMove.then((f) => {
                    f();
                });
            };
        }
    }, [windowPosition]);
    // 保存窗口大小
    useEffect(() => {
        if (rememberWindowSize !== null && rememberWindowSize) {
            const unlistenResize = listen('tauri://resize', async () => {
                if (resizeTimeout) {
                    clearTimeout(resizeTimeout);
                }
                resizeTimeout = setTimeout(async () => {
                    if (appWindow.label === 'translate') {
                        let size = await appWindow.outerSize();
                        const monitor = await currentMonitor();
                        const factor = monitor.scaleFactor;
                        size = size.toLogical(factor);
                        await setConfigs([
                            ['translate_window_height', parseInt(size.height)],
                            ['translate_window_width', parseInt(size.width)],
                        ]);
                    }
                }, 100);
            });
            return () => {
                unlistenResize.then((f) => {
                    f();
                });
            };
        }
    }, [rememberWindowSize]);

    const serviceInstanceKeys = useMemo(
        () => [
            ...(translateServiceInstanceList ?? []),
            ...(recognizeServiceInstanceList ?? []),
            ...(ttsServiceInstanceList ?? []),
            ...(collectionServiceInstanceList ?? []),
        ],
        [
            translateServiceInstanceList,
            recognizeServiceInstanceList,
            ttsServiceInstanceList,
            collectionServiceInstanceList,
        ]
    );

    // 各服务实例的配置就存在 config.json 里。先用启动快照同步铺一层（首帧就有值，
    // 不必为每个实例各等一次 IPC），再并发拉一遍 store 补上跨窗口的新增和改动 ——
    // 只认快照的话新加的服务会一直拿着 {}，理由见 readServiceInstanceConfigs。
    const serviceInstanceConfigMap = useServiceInstanceConfigs(serviceInstanceKeys);

    // 插件信息只有插件类服务实例在渲染时要用（图标、显示名）。一个插件服务都没配的用户
    // 既不该为这次目录扫描白等一帧空白窗口，也不必真去扫。
    // 判据用实例 key 而不是上面那份异步补齐的 map：map 在首帧还是空的。
    const needsPluginList = serviceInstanceKeys.some(whetherPluginService);
    const plugins = pluginList ?? EMPTY_PLUGIN_LIST;

    const refreshPluginList = async () => {
        setPluginList(await loadPluginList());
    };

    useEffect(() => {
        if (needsPluginList) {
            refreshPluginList();
        }
        // 装插件后会广播这个事件，那之后就得扫了，所以监听始终挂着
        if (!unlisten) {
            unlisten = listen('reload_plugin_list', refreshPluginList);
        }
    }, [needsPluginList]);

    return (
        (pluginList !== null || !needsPluginList) && (
            <div
                className={`bg-background h-screen w-screen ${
                    osType === 'Linux' && 'rounded-[10px] border-1 border-default-100'
                }`}
            >
                <div
                    className='fixed top-[5px] left-[5px] right-[5px] h-[30px]'
                    data-tauri-drag-region='true'
                />
                <div className={`h-[35px] w-full flex ${osType === 'Darwin' ? 'justify-end' : 'justify-between'}`}>
                    <Button
                        isIconOnly
                        size='sm'
                        variant='flat'
                        disableAnimation
                        className='my-auto bg-transparent'
                        // 只翻意图，置顶和失焦关窗都由上面那个 effect 统一写
                        onPress={() => setPinOverride(!pined)}
                    >
                        <BsPinFill className={`text-[20px] ${pined ? 'text-primary' : 'text-default-400'}`} />
                    </Button>
                    <Button
                        isIconOnly
                        size='sm'
                        variant='flat'
                        disableAnimation
                        className={`my-auto ${osType === 'Darwin' && 'hidden'} bg-transparent`}
                        onPress={() => {
                            void appWindow.close();
                        }}
                    >
                        <AiFillCloseCircle className='text-[20px] text-default-400' />
                    </Button>
                </div>
                <div className={`${osType === 'Linux' ? 'h-[calc(100vh-37px)]' : 'h-[calc(100vh-35px)]'} px-[8px]`}>
                    <div className='h-full overflow-y-auto'>
                        <div>
                            <SourceArea
                                pluginList={plugins}
                                serviceInstanceConfigMap={serviceInstanceConfigMap}
                            />
                        </div>
                        <div className={`${hideLanguage && 'hidden'}`}>
                            <LanguageArea />
                            <Spacer y={2} />
                        </div>
                        <DragDropContext onDragEnd={onDragEnd}>
                            <Droppable
                                droppableId='droppable'
                                direction='vertical'
                            >
                                {(provided) => (
                                    <div
                                        ref={provided.innerRef}
                                        {...provided.droppableProps}
                                    >
                                        {translateServiceInstanceList !== null &&
                                            translateServiceInstanceList.map((serviceInstanceKey, index) => {
                                                const config = serviceInstanceConfigMap[serviceInstanceKey] ?? {};
                                                const enable = config['enable'] ?? true;

                                                return enable ? (
                                                    <Draggable
                                                        key={serviceInstanceKey}
                                                        draggableId={serviceInstanceKey}
                                                        index={index}
                                                    >
                                                        {(provided) => (
                                                            <div
                                                                ref={provided.innerRef}
                                                                {...provided.draggableProps}
                                                                {...provided.dragHandleProps}
                                                            >
                                                                <TargetArea
                                                                    index={index}
                                                                    name={serviceInstanceKey}
                                                                    translateServiceInstanceList={
                                                                        translateServiceInstanceList
                                                                    }
                                                                    pluginList={plugins}
                                                                    serviceInstanceConfigMap={serviceInstanceConfigMap}
                                                                />
                                                                <Spacer y={2} />
                                                            </div>
                                                        )}
                                                    </Draggable>
                                                ) : (
                                                    <></>
                                                );
                                            })}
                                    </div>
                                )}
                            </Droppable>
                        </DragDropContext>
                    </div>
                </div>
            </div>
        )
    );
}
