import { save, open } from '@tauri-apps/plugin-dialog';
import { local } from '../../../../../utils/tauri-commands';

export async function backup() {
    const selected = await save({
        filters: [
            {
                name: 'Backup',
                extensions: ['zip'],
            },
        ],
    });
    if (selected !== null) {
        return await local('put', selected);
    } else {
        throw 'Invalid File';
    }
}

/**
 * 让用户挑一个备份文件。取消对话框或挑了非 zip 都抛 'Invalid File'。
 *
 * 和 get 分开是因为调用方要在"文件已选定"和"开始恢复"之间插提示 —— 恢复一旦开始
 * 后端就重启，提示只能提前弹，但不能提前到用户还没选文件（见 Backup 的 onImportFile）。
 */
export async function pickFile() {
    const selected = await open({
        multiple: false,
        directory: false,
        filters: [
            {
                name: '*.zip',
                extensions: ['zip'],
            },
        ],
    });

    if (selected === null || !selected.endsWith('zip')) {
        throw 'Invalid File';
    }
    return selected;
}

export async function get(path) {
    return await local('get', path);
}
