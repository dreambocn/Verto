import { Button, Card, CardBody, CardFooter, ButtonGroup, Chip, Tooltip, Spacer } from '@heroui/react';
import { BaseDirectory, readTextFile } from '@tauri-apps/plugin-fs';
import React, { useEffect, useRef, useState } from 'react';
import { writeText } from '@tauri-apps/plugin-clipboard-manager';
import { HiOutlineVolumeUp } from 'react-icons/hi';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import toast, { Toaster } from 'react-hot-toast';
import { listen } from '@tauri-apps/api/event';
import { MdContentCopy } from 'react-icons/md';
import { MdSmartButton } from 'react-icons/md';
import { useTranslation } from 'react-i18next';
import { HiTranslate } from 'react-icons/hi';
import { LuDelete } from 'react-icons/lu';
import { atom, useAtom } from 'jotai';
import { getBase64, takeInitialText } from '../../../../utils/tauri-commands';
import { isPrecreatedWindow } from '../../../../utils/env';
import { getServiceName, getServiceSouceType, ServiceSourceType } from '../../../../utils/service_instance';
import { useConfig, useSyncAtom, useVoice, useToastStyle } from '../../../../hooks';
import { invoke_plugin } from '../../../../utils/invoke_plugin';
import * as recognizeServices from '../../../../services/recognize';
import * as builtinTtsServices from '../../../../services/tts';
import detect from '../../../../utils/lang_detect';
import { transformVarName } from '../../../../utils/var_name';
const appWindow = getCurrentWebviewWindow()

export const sourceTextAtom = atom('');
export const detectLanguageAtom = atom('');

let unlisten = null;

export default function SourceArea(props) {
    const { pluginList, serviceInstanceConfigMap } = props;
    const [appFontSize] = useConfig('app_font_size', 16);
    const [sourceText, setSourceText, syncSourceText] = useSyncAtom(sourceTextAtom);
    const [detectLanguage, setDetectLanguage] = useAtom(detectLanguageAtom);
    const [incrementalTranslate] = useConfig('incremental_translate', false);
    const [dynamicTranslate] = useConfig('dynamic_translate', false);
    const [deleteNewline] = useConfig('translate_delete_newline', false);
    const [recognizeLanguage] = useConfig('recognize_language', 'auto');
    const [recognizeServiceList] = useConfig('recognize_service_list', ['system', 'tesseract']);
    const [ttsServiceList] = useConfig('tts_service_list', ['lingva_tts']);
    const [hideWindow] = useConfig('translate_hide_window', false);
    const [hideSource] = useConfig('hide_source', false);
    const [ttsPluginInfo, setTtsPluginInfo] = useState();
    const [windowType, setWindowType] = useState('[SELECTION_TRANSLATE]');
    const toastStyle = useToastStyle();
    const { t } = useTranslation();
    const textAreaRef = useRef();
    const speak = useVoice();

    // 三条进文本的路径（插件识别、内置识别、划词/输入）此前各自抄了同一段
    // 「按配置去换行 → 增量拼接或替换 → 检测语言 → 同步」。
    const applyIncomingText = (raw) => {
        const newText = deleteNewline ? raw.replace(/\-\s+/g, '').replace(/\s+/g, ' ') : raw.trim();
        if (incrementalTranslate) {
            setSourceText((old) => old + ' ' + newText);
        } else {
            setSourceText(newText);
        }
        detect_language(newText).then(() => {
            syncSourceText();
        });
    };

    const handleNewText = async (text) => {
        text = text.trim();
        if (hideWindow) {
            appWindow.hide();
        } else {
            appWindow.show();
            appWindow.setFocus();
        }
        // 清空检测语言
        setDetectLanguage('');
        if (text === '[INPUT_TRANSLATE]') {
            setWindowType('[INPUT_TRANSLATE]');
            appWindow.show();
            appWindow.setFocus();
            setSourceText('', true);
        } else if (text === '[IMAGE_TRANSLATE]') {
            setWindowType('[IMAGE_TRANSLATE]');
            const base64 = await getBase64();
            const serviceInstanceKey = recognizeServiceList[0];
            if (getServiceSouceType(serviceInstanceKey) === ServiceSourceType.PLUGIN) {
                if (recognizeLanguage in pluginList['recognize'][getServiceName(serviceInstanceKey)].language) {
                    const pluginConfig = serviceInstanceConfigMap[serviceInstanceKey];

                    let [func, utils] = await invoke_plugin('recognize', getServiceName(serviceInstanceKey));
                    func(
                        base64,
                        pluginList['recognize'][getServiceName(serviceInstanceKey)].language[recognizeLanguage],
                        {
                            config: pluginConfig,
                            utils,
                        }
                    ).then(
                        (v) => {
                            applyIncomingText(v);
                        },
                        (e) => {
                            setSourceText(e.toString());
                        }
                    );
                } else {
                    setSourceText('Language not supported');
                }
            } else {
                if (recognizeLanguage in recognizeServices[getServiceName(serviceInstanceKey)].Language) {
                    const instanceConfig = serviceInstanceConfigMap[serviceInstanceKey];
                    recognizeServices[getServiceName(serviceInstanceKey)]
                        .recognize(
                            base64,
                            recognizeServices[getServiceName(serviceInstanceKey)].Language[recognizeLanguage],
                            {
                                config: instanceConfig,
                            }
                        )
                        .then(
                            (v) => {
                                applyIncomingText(v);
                            },
                            (e) => {
                                setSourceText(e.toString());
                            }
                        );
                } else {
                    setSourceText('Language not supported');
                }
            }
        } else {
            setWindowType('[SELECTION_TRANSLATE]');
            applyIncomingText(text);
        }
    };

    const keyDown = (event) => {
        if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();
            detect_language(sourceText).then(() => {
                syncSourceText();
            });
        }
        if (event.key === 'Escape') {
            appWindow.close();
        }
    };

    const handleSpeak = async () => {
        const instanceKey = ttsServiceList[0];
        let detected = detectLanguage;
        if (detected === '') {
            detected = await detect(sourceText);
            setDetectLanguage(detected);
        }
        if (getServiceSouceType(instanceKey) === ServiceSourceType.PLUGIN) {
            if (!(detected in ttsPluginInfo.language)) {
                throw new Error('Language not supported');
            }
            const pluginConfig = serviceInstanceConfigMap[instanceKey];
            let [func, utils] = await invoke_plugin('tts', getServiceName(instanceKey));
            let data = await func(sourceText, ttsPluginInfo.language[detected], {
                config: pluginConfig,
                utils,
            });
            speak(data);
        } else {
            if (!(detected in builtinTtsServices[getServiceName(instanceKey)].Language)) {
                throw new Error('Language not supported');
            }
            const instanceConfig = serviceInstanceConfigMap[instanceKey];
            let data = await builtinTtsServices[getServiceName(instanceKey)].tts(
                sourceText,
                builtinTtsServices[getServiceName(instanceKey)].Language[detected],
                {
                    config: instanceConfig,
                }
            );
            speak(data);
        }
    };

    // 翻译窗口是被复用的，不会在每次划词翻译时重新挂载，而这个 effect 只在
    // hideWindow 变化时才重新订阅。若直接闭包 handleNewText，后续 incrementalTranslate
    // 等配置的变更就不会被正在运行的监听器看到，划词翻译会一直用挂载时那一刻的旧配置。
    // 用 ref 存住最新的 handleNewText，监听器每次都读 ref，不需要为此重新订阅事件。
    const handleNewTextRef = useRef(handleNewText);
    useEffect(() => {
        handleNewTextRef.current = handleNewText;
    });

    // 下面这次 new_text 订阅和再往下那次初始文本拉取，是同一份数据的两条通路，谁先到
    // 都算送达。listen() 是异步注册的，而拉取要等在途取词落定（见 cmd::get_text 的
    // wait_for_selection_settled）—— 取词比前端加载慢时，事件会在拉取返回之前先到，
    // 两条都跑一遍的话，增量翻译会把同一段文本拼两次。
    const newTextDeliveredRef = useRef(false);

    useEffect(() => {
        if (hideWindow !== null) {
            if (unlisten) {
                unlisten.then((f) => {
                    f();
                });
            }
            unlisten = listen('new_text', (event) => {
                appWindow.setFocus();
                newTextDeliveredRef.current = true;
                handleNewTextRef.current(event.payload);
            });
        }
    }, [hideWindow]);

    useEffect(() => {
        if (ttsServiceList && getServiceSouceType(ttsServiceList[0]) === ServiceSourceType.PLUGIN) {
            readTextFile(`plugins/tts/${getServiceName(ttsServiceList[0])}/info.json`, {
                baseDir: BaseDirectory.AppConfig,
            }).then((infoStr) => {
                setTtsPluginInfo(JSON.parse(infoStr));
            });
        }
    }, [ttsServiceList]);

    // 这个 effect 只用来处理冷启动时可能已经在途的初始文本（见 takeInitialText 注释），
    // 只需要在这 5 个配置从 null 首次加载完成时跑一次。但依赖数组里的配置项之后任何一次
    // 变化（例如用户在设置页切换增量翻译开关，跨窗口同步过来）都会让它重新触发，
    // 于是又调一次 handleNewText 把翻译面板弹出来、并把上一次的文本再叠一遍。加一个
    // ref 门槛保证只执行一次。
    const initialTextTakenRef = useRef(false);
    useEffect(() => {
        if (
            !initialTextTakenRef.current &&
            deleteNewline !== null &&
            incrementalTranslate !== null &&
            recognizeLanguage !== null &&
            recognizeServiceList !== null &&
            hideWindow !== null
        ) {
            initialTextTakenRef.current = true;
            // 预热建出来的窗口背后没有用户请求，handleNewText 又是窗口的显示入口，
            // 所以拉到空文本时不能走它，否则启动一两秒后会凭空弹出一个空翻译窗。
            //
            // 但**不能整段跳过这次拉取**：预热窗口的前端要加载一两秒，这期间落下的热键，
            // 它那次 emit("new_text") 早于 listener 注册完成，事件被丢弃，文本只剩在
            // Rust 侧的 StringWrapper 里 —— 这次拉取是唯一的取回通路。跳过的话用户按了
            // 热键什么都不会出现，3 秒后还会被兜底 show 出一个空窗（见 window.rs 的
            // PRECREATED）。
            //
            // 拉到空文本就等于"确实没人请求过"：StringWrapper 启动时是空串，预热只发生在
            // 启动那一次（见 main.rs 的 setup），不存在上一次翻译残留的旧文本。
            const precreated = isPrecreatedWindow();
            takeInitialText().then(
                (v) => {
                    if (newTextDeliveredRef.current) {
                        return;
                    }
                    if (precreated && v.trim() === '') {
                        return;
                    }
                    handleNewText(v);
                },
                (e) => {
                    // 窗口的显示挂在 handleNewText 上，取词失败也得走一遍，
                    // 否则用户按了热键什么都不会出现（Rust 侧还有 3 秒兜底 show，
                    // 但那是异常提示路径，不该当正常流程用）。预热窗口没有"用户按了
                    // 热键"这个前提，继续隐藏着等 new_text。
                    console.error('take initial text failed:', e);
                    if (!precreated && !newTextDeliveredRef.current) {
                        handleNewText('');
                    }
                }
            );
        }
    }, [deleteNewline, incrementalTranslate, recognizeLanguage, recognizeServiceList, hideWindow]);

    useEffect(() => {
        textAreaRef.current.style.height = '50px';
        textAreaRef.current.style.height = textAreaRef.current.scrollHeight + 'px';
    }, [sourceText]);

    const detect_language = async (text) => {
        setDetectLanguage(await detect(text));
    };

    // 计时器必须放在 ref 里。写成组件体里的 let 时它每次渲染都被重置为 null，而
    // setSourceText 会在两次按键之间触发重渲染 —— clearTimeout 永远看不到上一个计时器，
    // 于是打 N 个字就排队 N 个 1 秒后触发的定时器，每个都跑一次语言检测（网络请求）
    // 再 syncSourceText 扇出到每个 TargetArea 的完整翻译。
    const sourceTextChangeTimer = useRef(null);
    const changeSourceText = async (text) => {
        setDetectLanguage('');
        await setSourceText(text);
        if (dynamicTranslate) {
            if (sourceTextChangeTimer.current) {
                clearTimeout(sourceTextChangeTimer.current);
            }
            sourceTextChangeTimer.current = setTimeout(() => {
                detect_language(text).then(() => {
                    syncSourceText();
                });
            }, 1000);
        }
    }

    useEffect(() => {
        textAreaRef.current.addEventListener("keydown", async (event) => {
            if (event.altKey && event.shiftKey && event.code === 'KeyU') {
                const originText = textAreaRef.current.value;
                const selectionStart = textAreaRef.current.selectionStart;
                const selectionEnd = textAreaRef.current.selectionEnd;
                const selectionText = originText.substring(selectionStart, selectionEnd);

                const convertedText = transformVarName(selectionText);
                const targetText = originText.substring(0, selectionStart) + convertedText + originText.substring(selectionEnd);

                await changeSourceText(targetText);
                textAreaRef.current.selectionStart = selectionStart;
                textAreaRef.current.selectionEnd = selectionStart + convertedText.length;
            }
        });
    }, [textAreaRef]);


    return (
        <div className={hideSource && windowType !== '[INPUT_TRANSLATE]' && 'hidden'}>
            <Card
                shadow='none'
                className='bg-content1 rounded-[10px] mt-[1px] pb-0'
            >
                <Toaster />
                <CardBody className='bg-content1 p-[12px] pb-0 max-h-[40vh] overflow-y-auto'>
                    <textarea
                        autoFocus
                        ref={textAreaRef}
                        className={`text-[${appFontSize}px] bg-content1 h-full resize-none outline-none`}
                        value={sourceText}
                        onKeyDown={keyDown}
                        onChange={(e) => {
                            const v = e.target.value;
                            changeSourceText(v);
                        }}
                    />
                </CardBody>

                <CardFooter className='bg-content1 rounded-none rounded-b-[10px] flex justify-between px-[12px] p-[5px]'>
                    <div className='flex justify-start'>
                        <ButtonGroup className='mr-[5px]'>
                            <Tooltip content={t('translate.speak')}>
                                <Button
                                    isIconOnly
                                    variant='light'
                                    size='sm'
                                    onPress={() => {
                                        handleSpeak().catch((e) => {
                                            toast.error(e.toString(), { style: toastStyle });
                                        });
                                    }}
                                >
                                    <HiOutlineVolumeUp className='text-[16px]' />
                                </Button>
                            </Tooltip>
                            <Tooltip content={t('translate.copy')}>
                                <Button
                                    isIconOnly
                                    variant='light'
                                    size='sm'
                                    onPress={() => {
                                        writeText(sourceText);
                                    }}
                                >
                                    <MdContentCopy className='text-[16px]' />
                                </Button>
                            </Tooltip>
                            <Tooltip content={t('translate.delete_newline')}>
                                <Button
                                    isIconOnly
                                    variant='light'
                                    size='sm'
                                    onPress={() => {
                                        const newText = sourceText.replace(/\-\s+/g, '').replace(/\s+/g, ' ');
                                        setSourceText(newText);
                                        detect_language(newText).then(() => {
                                            syncSourceText();
                                        });
                                    }}
                                >
                                    <MdSmartButton className='text-[16px]' />
                                </Button>
                            </Tooltip>
                            <Tooltip content={t('common.clear')}>
                                <Button
                                    variant='light'
                                    size='sm'
                                    isIconOnly
                                    isDisabled={sourceText === ''}
                                    onPress={() => {
                                        setSourceText('');
                                    }}
                                >
                                    <LuDelete className='text-[16px]' />
                                </Button>
                            </Tooltip>
                        </ButtonGroup>
                        {detectLanguage !== '' && (
                            <Chip
                                size='sm'
                                color='secondary'
                                variant='dot'
                                className='my-auto'
                            >
                                {t(`languages.${detectLanguage}`)}
                            </Chip>
                        )}
                    </div>
                    <Tooltip content={t('translate.translate')}>
                        <Button
                            size='sm'
                            color='primary'
                            variant='light'
                            isIconOnly
                            className='text-[14px] font-bold'
                            startContent={<HiTranslate className='text-[16px]' />}
                            onPress={() => {
                                detect_language(sourceText).then(() => {
                                    syncSourceText();
                                });
                            }}
                        />
                    </Tooltip>
                </CardFooter>
            </Card>
            <Spacer y={2} />
        </div>
    );
}
