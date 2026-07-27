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

export async function get() {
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

    if (selected !== null && selected.endsWith('zip')) {
        return await local('get', selected);
    } else {
        throw 'Invalid File';
    }
}
