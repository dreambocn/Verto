import { Card, CardBody, CardFooter, Button, Tooltip } from '@heroui/react';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import React, { useEffect, useRef } from 'react';
import { listen } from '@tauri-apps/api/event';
import { MdContentCopy } from 'react-icons/md';
import { useTranslation } from 'react-i18next';
import { atom, useAtom } from 'jotai';

import { getBase64, copyImg } from '../../../utils/tauri-commands';
import { useConfig } from '../../../hooks';
const appWindow = getCurrentWebviewWindow()

export const base64Atom = atom('');
let unlisten = null;

export default function ImageArea() {
    const [hideWindow] = useConfig('recognize_hide_window', false);
    const [base64, setBase64] = useAtom(base64Atom);
    const imgRef = useRef();
    const { t } = useTranslation();
    const load_img = () => {
        // 窗口是复用的，base64Atom 里还留着上一次的截图，textAtom 里还留着上一次的
        // 识别结果。先把图清掉再显示窗口，否则第二次 OCR 会先弹出上一次的图和文本，
        // 等几 MB 的 base64 回来才替换。文本由 TextArea 里那个跟着 base64 变化的
        // effect 一起清。
        setBase64('');
        // 先摆出窗口再取图。截图 PNG 走 base64 跨 IPC 传字符串（体积还要 +33%），
        // 全屏截图能有几 MB —— 把 show 挂在它的回调上等于让窗口白等一次大 payload。
        // 翻译窗口那条路本来就是先 show 再取 base64（见 SourceArea），这里对齐它。
        if (hideWindow) {
            appWindow.hide();
        } else {
            appWindow.show();
            appWindow.setFocus(true);
        }
        getBase64()
            .then(setBase64)
            .catch((e) => console.error('get screenshot base64 failed:', e));
    };

    useEffect(() => {
        if (hideWindow !== null) {
            load_img();
            if (unlisten) {
                unlisten.then((f) => {
                    f();
                });
            }
            unlisten = listen('new_image', (_) => {
                load_img();
            });
        }
    }, [hideWindow]);

    return (
        <Card
            shadow='none'
            className='bg-content1 h-full ml-[12px] mr-[6px]'
            radius='10'
        >
            <CardBody className='bg-content1 h-full p-0'>
                {base64 !== '' && (
                    <img
                        ref={imgRef}
                        draggable={false}
                        className='object-contain h-full w-full'
                        src={'data:image/png;base64,' + base64}
                    />
                )}
            </CardBody>
            <CardFooter className='bg-content1 flex justify-start px-[12px]'>
                <Tooltip content={t('recognize.copy_img')}>
                    <Button
                        isIconOnly
                        size='sm'
                        variant='light'
                        onPress={async () => {
                            await copyImg(imgRef.current.naturalWidth, imgRef.current.naturalHeight);
                        }}
                    >
                        <MdContentCopy className='text-[16px]' />
                    </Button>
                </Tooltip>
            </CardFooter>
        </Card>
    );
}
