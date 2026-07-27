import { webdav } from '../../../../../utils/tauri-commands';

export async function backup(url, username, password, name) {
    return await webdav('put', url, username, password, name);
}

export async function list(url, username, password) {
    const backup_list_text = await webdav('list', url, username, password);
    let backup_list = JSON.parse(backup_list_text);
    backup_list = backup_list.filter((item) => {
        return item.hasOwnProperty('File');
    });
    return backup_list.map((file) => {
        return file.File.href.split('/').slice(-1)[0];
    });
}

export async function get(url, username, password, name) {
    const _ = await webdav('get', url, username, password, name);
}

export async function remove(url, username, password, name) {
    return await webdav('delete', url, username, password, name);
}
