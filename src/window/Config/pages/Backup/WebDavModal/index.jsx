import { Modal, ModalContent, ModalHeader, ModalBody, Button, Skeleton } from '@heroui/react';
import React, { useEffect, useState } from 'react';
import { MdDeleteOutline } from 'react-icons/md';
import toast, { Toaster } from 'react-hot-toast';
import { useTranslation } from 'react-i18next';

import { useToastStyle } from '../../../../../hooks';
import * as webdav from '../utils/webdav';

export default function WebDavModal(props) {
    const { isOpen, onOpenChange, url, username, password } = props;
    const [webdavList, setWebdavList] = useState([]);
    const [loading, setLoading] = useState(false);
    const [downloading, setDownloading] = useState([]);

    const { t } = useTranslation();
    const toastStyle = useToastStyle();

    useEffect(() => {
        if (isOpen) {
            setLoading(true);
            webdav.list(url, username, password).then(
                (v) => {
                    setWebdavList(v);
                    setDownloading(
                        v.map(() => {
                            return false;
                        })
                    );
                    setLoading(false);
                },
                (e) => {
                    toast.error(e.toString(), { style: toastStyle });
                    setLoading(false);
                }
            );
        }
    }, [isOpen]);

    const getBackup = async (name, onClose) => {
        // 恢复成功后后端直接重启（见 config::reload_store_and_restart），Promise 不会
        // resolve，所以提示先弹出来 —— 与老用户迁移弹窗同一套写法。
        toast.success(t('config.backup.restoring'), { style: toastStyle, duration: 10000 });
        webdav.get(url, username, password, name).catch((e) => {
            setDownloading(
                downloading.map(() => {
                    return false;
                })
            );
            toast.error(e.toString(), { style: toastStyle });
            onClose();
        });
    };
    return (
        <Modal
            isOpen={isOpen}
            onOpenChange={onOpenChange}
            scrollBehavior='inside'
        >
            <Toaster />
            <ModalContent className='max-h-[80vh]'>
                {(onClose) => (
                    <>
                        <ModalHeader>{t('config.backup.list')}</ModalHeader>
                        <ModalBody>
                            {loading ? (
                                <div className='space-y-3'>
                                    <Skeleton className='w-4/5 rounded-lg'>
                                        <div className='h-3 w-4/5 rounded-lg bg-default-200'></div>
                                    </Skeleton>
                                    <Skeleton className='w-3/5 rounded-lg'>
                                        <div className='h-3 w-3/5 rounded-lg bg-default-200'></div>
                                    </Skeleton>
                                </div>
                            ) : webdavList.length === 0 ? (
                                <h2>{t('config.backup.empty')}</h2>
                            ) : (
                                <div>
                                    {webdavList.map((file, index) => {
                                        return (
                                            <div
                                                className='flex justify-between'
                                                key={file}
                                            >
                                                <Button
                                                    fullWidth
                                                    variant='flat'
                                                    className='mb-[8px] mr-[8px]'
                                                    isLoading={downloading[index]}
                                                    onPress={async () => {
                                                        setDownloading(
                                                            downloading.map((_, i) => {
                                                                return i === index;
                                                            })
                                                        );
                                                        await getBackup(file, onClose);
                                                    }}
                                                >
                                                    {file}
                                                </Button>
                                                <Button
                                                    isIconOnly
                                                    color='danger'
                                                    variant='flat'
                                                    onPress={() => {
                                                        webdav.remove(url, username, password, file).then(
                                                            () => {
                                                                setWebdavList(
                                                                    webdavList.filter((_, i) => {
                                                                        return i !== index;
                                                                    })
                                                                );
                                                            },
                                                            (e) => {
                                                                toast.error(e.toString(), { style: toastStyle });
                                                            }
                                                        );
                                                    }}
                                                >
                                                    <MdDeleteOutline className='text-xl' />
                                                </Button>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </ModalBody>
                    </>
                )}
            </ModalContent>
        </Modal>
    );
}
