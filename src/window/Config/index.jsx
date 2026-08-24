import { BrowserRouter, useLocation, useRoutes } from 'react-router-dom';
import React, { useEffect, useState, Suspense } from 'react';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { Card, Divider } from '@heroui/react';
import { useTranslation } from 'react-i18next';

import MigrationModal from './pages/Backup/MigrationModal';
import { detectLegacy } from '../../utils/tauri-commands';
import WindowControl from '../../components/WindowControl';
import SideBar from './components/SideBar';
import { hasWindowBlur, osType } from '../../utils/env';
import { useConfig } from '../../hooks';
import { readConfigSync } from '../../utils/store';
import routes from './routes';
import './style.css';
const appWindow = getCurrentWebviewWindow();

// BrowserRouter 从 App 挪到这里：只有设置窗口用路由，放在 App 会让每个窗口都加载它。
export default function ConfigWindow() {
    return (
        <BrowserRouter>
            <Config />
        </BrowserRouter>
    );
}

function Config() {
    const [transparent] = useConfig('transparent', true);
    // 有系统毛玻璃的平台要透到能看见模糊层为止：深色主题下 #202020 盖到 75% 就几乎全灰，
    // 实测 40% 才既透得出背景色又不压文字。Linux 拿不到系统模糊，透多了就是桌面直接映在
    // 文字后面，维持原来的 90%
    const sidebarTransparency = hasWindowBlur() ? 'bg-background/40' : 'bg-background/90';
    const [migrationOpen, setMigrationOpen] = useState(false);
    const [migrationDetection, setMigrationDetection] = useState(null);
    const { t } = useTranslation();
    const location = useLocation();
    const page = useRoutes(routes);

    useEffect(() => {
        if (appWindow.label === 'config') {
            appWindow.show();
            // 窗口是以 visible(false) 建出来的，Rust 侧建窗时那次 set_focus 作用在还不
            // 可见的窗口上，不生效。macOS 下应用又是 Accessory 策略，不参与常规激活，
            // 必须在显示之后再 focus 一次，窗口才会真正到最前。
            appWindow.setFocus();
        }
    }, []);

    // 老用户首启迁移：仅首启（配置为空）且未打扰过、且存在 pot-app 旧数据时弹一次迁移窗。
    // 非首启不自动弹，避免覆盖已有 Verto 数据；这种情况走备份页的手动入口。
    useEffect(() => {
        if (appWindow.label !== 'config') return;
        (async () => {
            try {
                if (readConfigSync('migration_prompted')) return;
                const detection = await detectLegacy();
                if (detection.first_run && (detection.local_available || detection.webdav_available)) {
                    // 探测结果传给弹窗复用，省掉它再扫一遍旧配置目录
                    setMigrationDetection(detection);
                    setMigrationOpen(true);
                }
            } catch (e) {
                console.error('detect legacy config failed:', e);
            }
        })();
    }, []);

    return (
        <>
            <Card
                shadow='none'
                className={`${
                    transparent ? sidebarTransparency : 'bg-content1'
                } float-left w-[230px] h-screen rounded-none ${
                    osType === 'Linux' && 'rounded-l-[10px] border-1'
                } border-r-1 border-default-100 select-none cursor-default`}
            >
                <div className='h-[35px] p-[5px]'>
                    <div
                        className='w-full h-full'
                        data-tauri-drag-region='true'
                    />
                </div>
                <div className='p-[5px]'>
                    <div data-tauri-drag-region='true'>
                        <img
                            alt='verto logo'
                            src='icon.svg'
                            className='h-[60px] w-[60px] m-auto mb-[30px]'
                            draggable={false}
                        />
                    </div>
                </div>
                <SideBar />
            </Card>
            <div
                className={`bg-background ml-[230px] h-screen select-none cursor-default ${
                    osType === 'Linux' && 'rounded-r-[10px] border-1 border-l-0 border-default-100'
                }`}
            >
                <div
                    data-tauri-drag-region='true'
                    className='top-[5px] left-[235px] right-[5px] h-[30px] fixed'
                />
                <div className='h-[35px] flex justify-between'>
                    <div className='flex'>
                        <h2 className='m-auto ml-[10px]'>{t(`config.${location.pathname.slice(1)}.title`)}</h2>
                    </div>

                    <div className='flex'>{osType !== 'Darwin' && <WindowControl />}</div>
                </div>
                <Divider />
                <div
                    className={`p-[10px] overflow-y-auto ${
                        osType === 'Linux' ? 'h-[calc(100vh-38px)]' : 'h-[calc(100vh-36px)]'
                    }`}
                >
                    <Suspense fallback={<div />}>{page}</Suspense>
                </div>
            </div>
            <MigrationModal
                detection={migrationDetection}
                isOpen={migrationOpen}
                onOpenChange={setMigrationOpen}
            />
        </>
    );
}
