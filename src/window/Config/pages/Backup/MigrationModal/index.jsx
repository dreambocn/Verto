import { Modal, ModalContent, ModalHeader, ModalBody, ModalFooter, Button, Checkbox, Spinner } from '@heroui/react';
import React, { useEffect, useState } from 'react';
import toast, { Toaster } from 'react-hot-toast';
import { useTranslation } from 'react-i18next';

import { detectLegacy, migrateLegacy } from '../../../../../utils/tauri-commands';
import { useToastStyle } from '../../../../../hooks';
import { setConfig } from '../../../../../utils/store';

/**
 * 老用户（pot-app）迁移弹窗。
 *
 * - 首启时由 Config 根组件在探测到旧配置且未打扰过用户时打开。
 * - `manual` 为 true 时是备份页的手动补救入口，需要二次确认（会覆盖当前 Verto 配置）。
 */
export default function MigrationModal(props) {
    const { isOpen, onOpenChange, manual = false, detection: presetDetection = null } = props;
    const [detection, setDetection] = useState(null);
    const [selected, setSelected] = useState([]);
    const [loading, setLoading] = useState(false);
    const [migrating, setMigrating] = useState(false);
    const [confirming, setConfirming] = useState(false);

    const { t } = useTranslation();
    const toastStyle = useToastStyle();

    useEffect(() => {
        if (!isOpen) {
            setConfirming(false);
            setMigrating(false);
            return;
        }
        // 弹窗展示过就打标记，无论用户最终确认还是跳过，都不再重复打扰
        void setConfig('migration_prompted', true);
        // 首启路径下 Config 已经探测过并把结果传了进来，别再扫一遍旧配置目录；
        // 备份页的手动入口没有预探测结果，才自己查
        if (presetDetection) {
            applyDetection(presetDetection);
            return;
        }
        setLoading(true);
        detectLegacy().then(
            (v) => {
                applyDetection(v);
                setLoading(false);
            },
            (e) => {
                toast.error(e.toString(), { style: toastStyle });
                setLoading(false);
            }
        );
    }, [isOpen]);

    const applyDetection = (v) => {
        setDetection(v);
        setSelected([...(v.local_available ? ['local'] : []), ...(v.webdav_available ? ['webdav'] : [])]);
    };

    const toggleSource = (key, checked) => {
        setSelected(checked ? [...selected, key] : selected.filter((v) => v !== key));
    };

    const onMigrate = () => {
        if (selected.length === 0) {
            toast.error(t('config.backup.migration.no_source'), { style: toastStyle });
            return;
        }
        if (manual && !confirming) {
            setConfirming(true);
            return;
        }
        setMigrating(true);
        // 迁移成功后后端直接重启，Promise 不会 resolve，所以先把提示弹出来
        toast.success(t('config.backup.migration.migrating'), { style: toastStyle, duration: 10000 });
        migrateLegacy(selected).catch((e) => {
            toast.error(e.toString(), { style: toastStyle });
            setMigrating(false);
            setConfirming(false);
        });
    };

    const localDetail = detection
        ? [
              'config.json',
              detection.has_history && t('config.backup.migration.history'),
              detection.plugin_count > 0 && t('config.backup.migration.plugins', { num: detection.plugin_count }),
          ]
              .filter(Boolean)
              .join(' · ')
        : '';

    return (
        <Modal
            isOpen={isOpen}
            onOpenChange={onOpenChange}
            isDismissable={!migrating}
            scrollBehavior='inside'
        >
            <Toaster />
            <ModalContent className='max-h-[80vh]'>
                {(onClose) => (
                    <>
                        <ModalHeader>{t('config.backup.migration.title')}</ModalHeader>
                        <ModalBody>
                            {loading ? (
                                <Spinner className='m-auto' />
                            ) : (
                                <>
                                    <p className='text-sm text-default-500'>
                                        {t('config.backup.migration.description')}
                                    </p>
                                    {detection?.local_available && (
                                        <Checkbox
                                            isSelected={selected.includes('local')}
                                            onValueChange={(v) => toggleSource('local', v)}
                                        >
                                            <div>
                                                <h3>{t('config.backup.migration.local')}</h3>
                                                <p className='text-xs text-default-400 break-all'>{localDetail}</p>
                                            </div>
                                        </Checkbox>
                                    )}
                                    {detection?.webdav_available && (
                                        <Checkbox
                                            isSelected={selected.includes('webdav')}
                                            onValueChange={(v) => toggleSource('webdav', v)}
                                        >
                                            <div>
                                                <h3>{t('config.backup.migration.webdav')}</h3>
                                                <p className='text-xs text-default-400 break-all'>
                                                    {detection.webdav_url}
                                                </p>
                                            </div>
                                        </Checkbox>
                                    )}
                                    {detection && !detection.local_available && !detection.webdav_available && (
                                        <h3>{t('config.backup.migration.not_found')}</h3>
                                    )}
                                    {confirming && (
                                        <p className='text-sm text-danger'>
                                            {t('config.backup.migration.overwrite_warning')}
                                        </p>
                                    )}
                                </>
                            )}
                        </ModalBody>
                        <ModalFooter>
                            <Button
                                variant='light'
                                isDisabled={migrating}
                                onPress={onClose}
                            >
                                {manual ? t('common.cancel') : t('config.backup.migration.skip')}
                            </Button>
                            <Button
                                color={confirming ? 'danger' : 'primary'}
                                variant='flat'
                                isLoading={migrating}
                                isDisabled={loading || selected.length === 0}
                                onPress={onMigrate}
                            >
                                {confirming
                                    ? t('config.backup.migration.overwrite_confirm')
                                    : t('config.backup.migration.confirm')}
                            </Button>
                        </ModalFooter>
                    </>
                )}
            </ModalContent>
        </Modal>
    );
}
