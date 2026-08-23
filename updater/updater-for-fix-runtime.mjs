import fetch from 'node-fetch';
import fs from 'fs';

async function resolveUpdater() {
    if (process.env.GITHUB_TOKEN === undefined) {
        throw new Error('GITHUB_TOKEN is required');
    }

    const TOKEN = process.env.GITHUB_TOKEN;
    let version = await getVersion(TOKEN);
    let changelog = await getChangeLog(TOKEN);

    const windows_x86_64 = `https://github.com/dreambocn/Verto/releases/download/${version}/Verto_${version}_x64_fix_webview2_runtime-setup.nsis.zip`;
    const windows_x86_64_sig = await getSignature(`https://github.com/dreambocn/Verto/releases/download/${version}/Verto_${version}_x64_fix_webview2_runtime-setup.nsis.zip.sig`);
    const windows_i686 = `https://github.com/dreambocn/Verto/releases/download/${version}/Verto_${version}_x86_fix_webview2_runtime-setup.nsis.zip`;
    const windows_i686_sig = await getSignature(`https://github.com/dreambocn/Verto/releases/download/${version}/Verto_${version}_x86_fix_webview2_runtime-setup.nsis.zip.sig`);
    const windows_aarch64 = `https://github.com/dreambocn/Verto/releases/download/${version}/Verto_${version}_arm64_fix_webview2_runtime-setup.nsis.zip`;
    const windows_aarch64_sig = await getSignature(`https://github.com/dreambocn/Verto/releases/download/${version}/Verto_${version}_arm64_fix_webview2_runtime-setup.nsis.zip.sig`);

    let updateData = {
        version: version,
        notes: changelog,
        pub_date: new Date().toISOString(),
        platforms: {
            'windows-x86_64': { signature: windows_x86_64_sig, url: windows_x86_64 },
            'windows-i686': { signature: windows_i686_sig, url: windows_i686 },
            'windows-aarch64': { signature: windows_aarch64_sig, url: windows_aarch64 }
        },
    };
    fs.writeFile('./update-fix-runtime.json', JSON.stringify(updateData), (e) => {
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
