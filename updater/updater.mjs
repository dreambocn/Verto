import fetch from 'node-fetch';
import fs from 'fs';

async function resolveUpdater() {
    if (process.env.GITHUB_TOKEN === undefined) {
        throw new Error('GITHUB_TOKEN is required');
    }

    const TOKEN = process.env.GITHUB_TOKEN;
    let version = await getVersion(TOKEN);
    let changelog = await getChangeLog(TOKEN);

    const darwin_aarch64 = `https://github.com/dreambocn/Verto/releases/download/${version}/Verto_${version}_aarch64.app.tar.gz`;
    const darwin_aarch64_sig = await getSignature(`https://github.com/dreambocn/Verto/releases/download/${version}/Verto_${version}_aarch64.app.tar.gz.sig`);
    const darwin_x86_64 = `https://github.com/dreambocn/Verto/releases/download/${version}/Verto_${version}_x64.app.tar.gz`;
    const darwin_x86_64_sig = await getSignature(`https://github.com/dreambocn/Verto/releases/download/${version}/Verto_${version}_x64.app.tar.gz.sig`);
    const windows_x86_64 = `https://github.com/dreambocn/Verto/releases/download/${version}/Verto_${version}_x64-setup.nsis.zip`;
    const windows_x86_64_sig = await getSignature(`https://github.com/dreambocn/Verto/releases/download/${version}/Verto_${version}_x64-setup.nsis.zip.sig`);
    const windows_i686 = `https://github.com/dreambocn/Verto/releases/download/${version}/Verto_${version}_x86-setup.nsis.zip`;
    const windows_i686_sig = await getSignature(`https://github.com/dreambocn/Verto/releases/download/${version}/Verto_${version}_x86-setup.nsis.zip.sig`);
    const windows_aarch64 = `https://github.com/dreambocn/Verto/releases/download/${version}/Verto_${version}_arm64-setup.nsis.zip`;
    const windows_aarch64_sig = await getSignature(`https://github.com/dreambocn/Verto/releases/download/${version}/Verto_${version}_arm64-setup.nsis.zip.sig`);
    const linux_x86_64 = `https://github.com/dreambocn/Verto/releases/download/${version}/Verto_${version}_amd64.AppImage.tar.gz`;
    const linux_x86_64_sig = await getSignature(`https://github.com/dreambocn/Verto/releases/download/${version}/Verto_${version}_amd64.AppImage.tar.gz.sig`);

    let updateData = {
        // Tauri v2 updater manifest 使用 `version` 字段（v1 曾用 `name`）
        version: version,
        notes: changelog,
        pub_date: new Date().toISOString(),
        platforms: {
            'darwin-aarch64': { signature: darwin_aarch64_sig, url: darwin_aarch64 },
            'darwin-x86_64': { signature: darwin_x86_64_sig, url: darwin_x86_64 },
            'windows-x86_64': { signature: windows_x86_64_sig, url: windows_x86_64 },
            'windows-i686': { signature: windows_i686_sig, url: windows_i686 },
            'windows-aarch64': { signature: windows_aarch64_sig, url: windows_aarch64 },
            'linux-x86_64': { signature: linux_x86_64_sig, url: linux_x86_64 },
            // 只列实际构建出更新产物的平台。linux-aarch64 当前只出 deb/rpm、
            // 不出 AppImage 更新包，不写进清单（写进去也只能指向不存在或错误的资产）。
        },
    };
    fs.writeFile('./update.json', JSON.stringify(updateData), (e) => {
        console.log(e);
    });
}

async function getVersion(token) {
    const res = await fetch('https://api.github.com/repos/dreambocn/Verto/releases/latest', {
        method: 'GET',
        headers: {
            Authorization: `Bearer ${token}`,
        },
    });

    if (res.ok) {
        let data = await res.json();
        if (data['tag_name']) {
            return data['tag_name'];
        }
    }
}

async function getChangeLog(token) {
    const res = await fetch('https://api.github.com/repos/dreambocn/Verto/releases/latest', {
        method: 'GET',
        headers: {
            Authorization: `Bearer ${token}`,
        },
    });

    if (res.ok) {
        let data = await res.json();
        if (data['body']) {
            let changelog_md = data['body'];

            return changelog_md;
        }
    }
}

async function getSignature(url) {
    const response = await fetch(url, {
        method: 'GET',
        headers: { 'Content-Type': 'application/octet-stream' },
    });
    // 拿不到签名必须炸掉整个发布：原来返回空串会让清单照常发出去，客户端拉到的是
    // 一份签名为空的条目，报的是签名校验失败，比发布阶段直接失败难查得多。
    // 这条同时兜住 version 取空的情况 —— URL 里带 undefined 必然 404，会在这里被拦下。
    if (!response.ok) {
        throw new Error(`signature fetch failed (${response.status}): ${url}`);
    }
    return response.text();
}

resolveUpdater().catch((e) => {
    // 不设退出码的话脚本抛错后 job 依旧是绿的，会把上一步遗留或不完整的清单发出去
    console.error(e);
    process.exitCode = 1;
});
