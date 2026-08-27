import React, { useEffect, useState, useRef, useCallback } from 'react';
import { appCacheDir, join } from '@tauri-apps/api/path';
import { currentMonitor } from '@tauri-apps/api/window';
import { convertFileSrc } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { emit } from '@tauri-apps/api/event';
import { warn } from '@tauri-apps/plugin-log';
import { screenshot, cutImage } from '../../utils/tauri-commands';
const appWindow = getCurrentWebviewWindow()

export default function Screenshot() {
    const [imgurl, setImgurl] = useState('');
    const [isMoved, setIsMoved] = useState(false);
    const [isDown, setIsDown] = useState(false);
    const [mouseDownX, setMouseDownX] = useState(0);
    const [mouseDownY, setMouseDownY] = useState(0);
    const [mouseMoveX, setMouseMoveX] = useState(0);
    const [mouseMoveY, setMouseMoveY] = useState(0);

    const imgRef = useRef();

    // 取图 + 显示。窗口复用后（Rust 侧 emit new_screenshot）会再次调用；
    // 每次先重置框选状态与旧图，避免残留上一次的选区/截图。
    const startCapture = useCallback(() => {
        setIsDown(false);
        setIsMoved(false);
        setImgurl('');
        // 截图文件的路径是常量，跟截在哪块屏、截得多慢都没关系。原来把它串在
        // screenshot() 之后，等于在最慢的那步（整屏抓图 + PNG 编码）后面又多压了
        // 两次 IPC 往返 —— 而遮罩层的显示挂在 <img> 的 onLoad 上，这两次往返
        // 全都算进用户能看见的延迟里。改成与截图并行算好。
        const filePathReady = appCacheDir().then((dir) => join(dir, 'pot_screenshot.png'));
        currentMonitor()
            // 抓图之前必须确保遮罩不在屏幕上。遮罩还显示着的时候又按一次 OCR 热键也会
            // 走到这里（Rust 侧 screenshot_window 对 Visible 状态同样重新取图），此时整屏
            // 铺的就是上一张截图，直接抓就把旧画面抓进新图里 —— 用户在过期像素上框选，
            // 全程没有任何报错。上面那句 setImgurl('') 只是排一次重渲染，挡不住这个竞态。
            //
            // 隐藏之后由 <img> 的 onLoad 重新 show，和窗口本来就隐藏时走的是同一条路径，
            // 不会额外丢掉 Rust 刚设好的全屏。currentMonitor() 放在隐藏之前问：它返回的是
            // 本窗口所在那块屏，窗口从屏幕上摘掉之后这个归属未必还查得准。
            .then((monitor) => appWindow.hide().then(() => monitor))
            .then((monitor) => screenshot(monitor.position.x, monitor.position.y))
            .then(() => filePathReady)
            // 文件路径不变时 asset 协议 URL 相同，复用窗口里 img 的 src 不变就不会重载、
            // onLoad 不触发、窗口停在旧截图。加 ?v= 击穿缓存并强制换 src。
            .then((filePath) => setImgurl(convertFileSrc(filePath) + '?v=' + Date.now()))
            .catch((e) => console.error('screenshot failed:', e));
    }, []);

    useEffect(() => {
        let unlisten = null;
        let cancelled = false;
        // 必须先挂上 new_screenshot 再报就绪：两者各是一次异步 IPC 往返，先报就绪
        // 的话 Rust 收到信号立刻回发 new_screenshot，可能赶在 listener 挂上之前，
        // 事件丢掉就表现为遮罩不出来。
        // 取图一律由 Rust 按需触发，不在挂载时自取图：启动预热窗口挂载时会误截一张
        // 没人看的图并弹出全屏遮罩。
        listen('new_screenshot', () => startCapture()).then((f) => {
            if (cancelled) {
                f();
                return;
            }
            unlisten = f;
            emit('screenshot_ready');
        });
        return () => {
            cancelled = true;
            if (unlisten) unlisten();
        };
    }, [startCapture]);

    return (
        <>
            <img
                ref={imgRef}
                className='fixed top-0 left-0 w-full select-none'
                src={imgurl}
                draggable={false}
                onLoad={() => {
                    if (imgurl !== '' && imgRef.current.complete) {
                        void appWindow.show();
                        void appWindow.setFocus();
                        void appWindow.setResizable(false);
                    }
                }}
            />
            <div
                className={`fixed bg-[#2080f020] border border-solid border-sky-500 ${!isMoved && 'hidden'}`}
                style={{
                    top: Math.min(mouseDownY, mouseMoveY),
                    left: Math.min(mouseDownX, mouseMoveX),
                    bottom: screen.height - Math.max(mouseDownY, mouseMoveY),
                    right: screen.width - Math.max(mouseDownX, mouseMoveX),
                }}
            />
            <div
                className='fixed top-0 left-0 bottom-0 right-0 cursor-crosshair select-none'
                onMouseDown={(e) => {
                    if (e.buttons === 1) {
                        setIsDown(true);
                        setMouseDownX(e.clientX);
                        setMouseDownY(e.clientY);
                    } else {
                        void appWindow.close();
                    }
                }}
                onMouseMove={(e) => {
                    if (isDown) {
                        setIsMoved(true);
                        setMouseMoveX(e.clientX);
                        setMouseMoveY(e.clientY);
                    }
                }}
                onMouseUp={async (e) => {
                    // 没有配对的 mousedown 就什么都不做。遮罩是复用的，mouseDownX/Y 还留着
                    // 上一次框选的值（startCapture 只重置了 isDown / isMoved / imgurl），
                    // 拿它去裁会裁出一块上次的区域，而且照样往下走完发 success、关窗口。
                    if (!isDown) {
                        return;
                    }
                    appWindow.hide();
                    setIsDown(false);
                    setIsMoved(false);
                    const imgWidth = imgRef.current.naturalWidth;
                    const dpi = imgWidth / screen.width;
                    const left = Math.floor(Math.min(mouseDownX, e.clientX) * dpi);
                    const top = Math.floor(Math.min(mouseDownY, e.clientY) * dpi);
                    const right = Math.floor(Math.max(mouseDownX, e.clientX) * dpi);
                    const bottom = Math.floor(Math.max(mouseDownY, e.clientY) * dpi);
                    const width = right - left;
                    const height = bottom - top;
                    if (width <= 0 || height <= 0) {
                        warn('Screenshot area is too small');
                        await appWindow.close();
                    } else {
                        await cutImage(left, top, width, height);
                        await emit('success');
                        await appWindow.close();
                    }
                }}
            />
        </>
    );
}
