import { readTextFile, BaseDirectory } from '@tauri-apps/plugin-fs';
import { DropdownTrigger } from '@heroui/react';
import { useDisclosure } from '@heroui/react';
import toast, { Toaster } from 'react-hot-toast';
import { DropdownMenu } from '@heroui/react';
import { DropdownItem } from '@heroui/react';
import { useTranslation } from 'react-i18next';
import { CardBody } from '@heroui/react';
import { Dropdown } from '@heroui/react';
import { warn } from '@tauri-apps/plugin-log';
import { Button } from '@heroui/react';
import { Input } from '@heroui/react';
import { Switch } from '@heroui/react';
import { Card } from '@heroui/react';
import { Avatar, Tooltip } from '@heroui/react';
import React, { useEffect, useState } from 'react';

import { useConfig, useToastStyle } from '../../../../hooks';
import { osType } from '../../../../utils/env';
import { clampInput, normalizeInput } from '../../../../utils';
import MigrationModal from './MigrationModal';
import * as webdav from './utils/webdav';
import WebDavModal from './WebDavModal';
import AliyunModal from './AliyunModal';
import * as local from './utils/local';
import * as aliyun from './utils/aliyun';

let refreshTimer = null;

export default function Backup() {
    const [backupType, setBackupType] = useConfig('backup_type', 'webdav');
    // 自动备份：后台定时检查 config.json 的修改时间，变了就上传（仅 WebDav）
    const [autoBackupEnable, setAutoBackupEnable] = useConfig('auto_backup_enable', false);
    const [autoBackupInterval, setAutoBackupInterval] = useConfig('auto_backup_interval', 30);
    const [autoBackupKeep, setAutoBackupKeep] = useConfig('auto_backup_keep', 10);
    const [davUserName, setDavUserName] = useConfig('webdav_username', '');
    const [davPassword, setDavPassword] = useConfig('webdav_password', '');
    const [davUrl, setDavUrl] = useConfig('webdav_url', '');
    const [aliyunQrCodeUrl, setAliyunQrCodeUrl] = useState('');
    const [aliyunUserInfo, setAliyunUserInfo] = useState(null);
    const [aliyunAccessToken, setAliyunAccessToken] = useConfig('aliyun_access_token', '');
    const {
        isOpen: isWebDavListOpen,
        onOpen: onWebDavListOpen,
        onOpenChange: onWebDavListOpenChange,
    } = useDisclosure();
    const {
        isOpen: isAliyunListOpen,
        onOpen: onAliyunListOpen,
        onOpenChange: onAliyunListOpenChange,
    } = useDisclosure();
    const { isOpen: isMigrationOpen, onOpen: onMigrationOpen, onOpenChange: onMigrationOpenChange } = useDisclosure();
    const [uploading, setUploading] = useState(false);
    const toastStyle = useToastStyle();
    const { t } = useTranslation();

    const onBackup = async () => {
        setUploading(true);
        const time = new Date();
        const fileName = `${osType}-${time.getFullYear()}-${
            time.getMonth() + 1
        }-${time.getDate()}-${time.getHours()}-${time.getMinutes()}-${time.getSeconds()}`;

        let result;
        switch (backupType) {
            case 'webdav':
                result = webdav.backup(davUrl, davUserName, davPassword, fileName + '.zip');
                break;
            case 'local':
                result = local.backup(fileName);
                break;
            case 'aliyun':
                if (aliyunAccessToken === '') {
                    toast.error(t('config.backup.aliyun_login_first'), { style: toastStyle });
                    setUploading(false);
                } else {
                    result = aliyun.backup(aliyunAccessToken, fileName + '.zip');
                }
                break;
            default:
                warn('Unknown backup type');
                return;
        }
        result.then(
            () => {
                toast.success(t('config.backup.backup_success'), { style: toastStyle });
                setUploading(false);
            },
            (e) => {
                toast.error(e.toString(), { style: toastStyle });
                setUploading(false);
            }
        );
    };

    const onBackupListOpen = () => {
        switch (backupType) {
            case 'webdav':
                onWebDavListOpen();
                break;
            case 'local':
                onImportFile();
                break;
            case 'aliyun':
                if (aliyunAccessToken === '') {
                    toast.error(t('config.backup.aliyun_login_first'), { style: toastStyle });
                } else {
                    onAliyunListOpen();
                }

                break;
            default:
                warn('Unknown backup type');
        }
    };

    // 备份/恢复的结果处理都是"成功弹一条、失败弹错误"，收敛成一处
    const runBackupTask = (task, successKey) =>
        task.then(
            () => {
                toast.success(t(successKey), { style: toastStyle });
            },
            (e) => {
                toast.error(e.toString(), { style: toastStyle });
            }
        );

    const onExportFile = () => runBackupTask(local.backup(), 'config.backup.backup_success');

    // 本地导入和云端恢复一样，后端恢复完直接重启（见 config::reload_store_and_restart），
    // Promise 不会 resolve —— 提示先弹，只留失败分支。
    //
    // 但比云端多一步选文件：提示必须等文件选定之后再弹，否则用户先看到"正在恢复"、
    // 然后才被要求选文件，取消对话框还会得到"正在恢复"加一条 Invalid File，
    // 而实际什么都没恢复。
    const onImportFile = () => {
        local
            .pickFile()
            .then((path) => {
                toast.success(t('config.backup.restoring'), {
                    style: toastStyle,
                    duration: 10000,
                });
                return local.get(path);
            })
            .catch((e) => {
                toast.error(e.toString(), { style: toastStyle });
            });
    };

    const pollingStatus = async (sid) => {
        refreshTimer = setInterval(async () => {
            try {
                const { status, code } = await aliyun.status(sid);
                switch (status) {
                    case 'QRCodeExpired': {
                        refreshQrCode();
                        break;
                    }
                    case 'LoginSuccess': {
                        clearInterval(refreshTimer);
                        toast.success(t('config.backup.login_success'), { style: toastStyle });
                        const token = await aliyun.accessToken(code);
                        setAliyunAccessToken(token);
                        await refreshUserInfo(token);
                        break;
                    }
                }
            } catch (e) {
                toast.error(e.toString(), { style: toastStyle });
                refreshQrCode();
            }
        }, 2000);
    };

    const refreshQrCode = async () => {
        try {
            const { url, sid } = await aliyun.qrcode();
            setAliyunQrCodeUrl(url);
            if (refreshTimer) {
                clearInterval(refreshTimer);
            }
            pollingStatus(sid);
        } catch (e) {
            setAliyunQrCodeUrl('');
            toast.error(e.toString(), { style: toastStyle });
        }
    };

    const refreshUserInfo = async (token) => {
        try {
            const info = await aliyun.userInfo(token);
            setAliyunQrCodeUrl('');
            setAliyunUserInfo(info);
        } catch (e) {
            toast.error(e.toString(), { style: toastStyle });
            setAliyunAccessToken('');
            refreshQrCode();
        }
    };

    useEffect(() => {
        if (backupType === null || backupType !== 'aliyun') return;
        if (aliyunAccessToken === '') {
            refreshQrCode();
        } else {
            refreshUserInfo(aliyunAccessToken);
        }

        return () => {
            clearInterval(refreshTimer);
        };
    }, [backupType]);

    return (
        <>
            <Card className='mb-[10px]'>
                <Toaster />
                <CardBody>
                    <div className='config-item'>
                        <h3 className='my-auto'>{t('config.backup.type')}</h3>
                        {backupType !== null && (
                            <Dropdown>
                                <DropdownTrigger>
                                    <Button variant='bordered'>{t(`config.backup.${backupType}`)}</Button>
                                </DropdownTrigger>
                                <DropdownMenu
                                    aria-label='backup type'
                                    onAction={(key) => {
                                        setBackupType(key);
                                    }}
                                >
                                    <DropdownItem key='webdav'>{t('config.backup.webdav')}</DropdownItem>
                                    <DropdownItem key='aliyun'>{t('config.backup.aliyun')}</DropdownItem>
                                    <DropdownItem key='local'>{t('config.backup.local')}</DropdownItem>
                                </DropdownMenu>
                            </Dropdown>
                        )}
                    </div>
                    <div className={backupType !== 'webdav' ? 'hidden' : ''}>
                        <div className='config-item'>
                            <h3 className='my-auto'>{t('config.backup.webdav_url')}</h3>
                            {davUrl !== null && (
                                <Input
                                    variant='bordered'
                                    value={davUrl}
                                    label={t('config.backup.webdav_url')}
                                    onValueChange={(v) => {
                                        setDavUrl(v);
                                    }}
                                    className='max-w-[300px]'
                                />
                            )}
                        </div>
                        <div className='config-item'>
                            <h3 className='my-auto'>{t('config.backup.username')}</h3>
                            {davUserName !== null && (
                                <Input
                                    variant='bordered'
                                    value={davUserName}
                                    label={t('config.backup.username')}
                                    onValueChange={(v) => {
                                        setDavUserName(v);
                                    }}
                                    className='max-w-[300px]'
                                />
                            )}
                        </div>
                        <div className='config-item'>
                            <h3 className='my-auto'>{t('config.backup.password')}</h3>
                            {davPassword !== null && (
                                <Input
                                    type='password'
                                    variant='bordered'
                                    value={davPassword}
                                    label={t('config.backup.password')}
                                    onValueChange={(v) => {
                                        setDavPassword(v);
                                    }}
                                    className='max-w-[300px]'
                                />
                            )}
                        </div>
                    </div>
                    <div className={`flex justify-center ${backupType !== 'aliyun' ? 'hidden' : ''}`}>
                        <img
                            src={aliyunQrCodeUrl}
                            className={`h-[200px] mb-2 ${aliyunQrCodeUrl === '' ? 'hidden' : ''}`}
                        />
                    </div>
                    <div className={`config-item ${backupType !== 'aliyun' ? 'hidden' : ''}`}>
                        {aliyunUserInfo !== null && (
                            <>
                                <h3 className='my-auto'>{t('config.backup.username')}</h3>

                                <Tooltip
                                    content={t('config.backup.logout')}
                                    placement='bottom-end'
                                >
                                    <Button
                                        variant='light'
                                        onClick={() => {
                                            setAliyunAccessToken('');
                                            // setAliyunRefreshToken('');
                                            setAliyunUserInfo(null);
                                            refreshQrCode();
                                        }}
                                    >
                                        <Avatar
                                            src={aliyunUserInfo.avatar}
                                            size='sm'
                                        />
                                        <h3 className='my-auto'>{aliyunUserInfo.name}</h3>
                                    </Button>
                                </Tooltip>
                            </>
                        )}
                    </div>
                    <div className='flex justify-around'>
                        <Button
                            color='success'
                            variant='flat'
                            isLoading={uploading}
                            onPress={onBackup}
                        >
                            {t('config.backup.backup')}
                        </Button>
                        <Button
                            color='secondary'
                            variant='flat'
                            onPress={onBackupListOpen}
                        >
                            {t('config.backup.restore')}
                        </Button>
                    </div>
                </CardBody>
                <WebDavModal
                    isOpen={isWebDavListOpen}
                    onOpenChange={onWebDavListOpenChange}
                    url={davUrl}
                    username={davUserName}
                    password={davPassword}
                />
                <AliyunModal
                    isOpen={isAliyunListOpen}
                    onOpenChange={onAliyunListOpenChange}
                    accessToken={aliyunAccessToken}
                    // refreshToken={aliyunRefreshToken}
                />
            </Card>
            {/* 自动备份只支持 WebDav：aliyun 的上传流程在前端且 token 会过期，
                local 要弹文件对话框选路径，都没法后台无人值守地跑 */}
            <Card className={`mb-[10px] ${backupType !== 'webdav' ? 'hidden' : ''}`}>
                <CardBody>
                    <div className='config-item'>
                        <h3 className='my-auto'>{t('config.backup.auto_backup.title')}</h3>
                        {autoBackupEnable !== null && (
                            <Switch
                                isSelected={autoBackupEnable}
                                onValueChange={(v) => {
                                    setAutoBackupEnable(v);
                                }}
                            />
                        )}
                    </div>
                    <div className={`config-item ${!autoBackupEnable ? 'hidden' : ''}`}>
                        <h3 className='my-auto'>{t('config.backup.auto_backup.interval')}</h3>
                        {autoBackupInterval !== null && (
                            <Input
                                type='number'
                                variant='bordered'
                                value={autoBackupInterval}
                                labelPlacement='outside-left'
                                onValueChange={(v) => setAutoBackupInterval(clampInput(v, 1440))}
                                // 下限在失焦时才施加，与 Rust 侧 AUTO_BACKUP_INTERVAL_RANGE 对齐
                                onBlur={() => setAutoBackupInterval(normalizeInput(autoBackupInterval, 1, 1440))}
                                className='max-w-[100px]'
                            />
                        )}
                    </div>
                    {/* 每份自动备份都是全量包，不设保留份数的话网盘会被一直堆下去 */}
                    <div className={`config-item ${!autoBackupEnable ? 'hidden' : ''}`}>
                        <h3 className='my-auto'>{t('config.backup.auto_backup.keep')}</h3>
                        {autoBackupKeep !== null && (
                            <Input
                                type='number'
                                variant='bordered'
                                value={autoBackupKeep}
                                labelPlacement='outside-left'
                                onValueChange={(v) => setAutoBackupKeep(clampInput(v, 200))}
                                // 下限在失焦时才施加，与 Rust 侧 AUTO_BACKUP_KEEP_RANGE 对齐
                                onBlur={() => setAutoBackupKeep(normalizeInput(autoBackupKeep, 1, 200))}
                                className='max-w-[100px]'
                            />
                        )}
                    </div>
                </CardBody>
            </Card>
            <Card className='mb-[10px]'>
                <CardBody>
                    <div className='config-item'>
                        <h3 className='my-auto'>{t('config.backup.config_file')}</h3>
                        <div className='flex gap-[8px]'>
                            <Button
                                variant='flat'
                                onPress={onExportFile}
                            >
                                {t('config.backup.export_to_file')}
                            </Button>
                            <Button
                                variant='flat'
                                onPress={onImportFile}
                            >
                                {t('config.backup.import_from_file')}
                            </Button>
                        </div>
                    </div>
                    <div className='config-item'>
                        <h3 className='my-auto'>{t('config.backup.migration.label')}</h3>
                        <Button
                            color='warning'
                            variant='flat'
                            onPress={onMigrationOpen}
                        >
                            {t('config.backup.migration.entry')}
                        </Button>
                    </div>
                </CardBody>
                <MigrationModal
                    isOpen={isMigrationOpen}
                    onOpenChange={onMigrationOpenChange}
                    manual
                />
            </Card>
        </>
    );
}
