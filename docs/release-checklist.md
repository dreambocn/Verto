# 发布前检查清单

`CHANGELOG.md` 现在被 CI 直接当作 GitHub Release 的正文
（`.github/workflows/package.yml` 的 `body_path`），所以只放面向用户的变更记录，
内部待办放这里。

## 4.0.0

1. **打 tag 时补上本条目的发布日期**，把标题里的「待发布」换成实际日期。
2. **macOS 产物未签名**（无 Developer ID 证书），用户首次打开需执行 `xattr -cr /Applications/Verto.app`，README 已说明。
3. **发布产物需带 updater 签名私钥**（`TAURI_SIGNING_PRIVATE_KEY`），本地构建会在生成更新包时失败，不影响 dmg / app 本身。

已完成：版本号已定为 `4.0.0`（`package.json` 与 `src-tauri/tauri.conf.json` 同步；
`src-tauri/Cargo.toml` 固定为 `0.0.0`，版本由 tauri.conf.json 提供，不需要改）；
`pnpm-lock.yaml` 已纳入版本库；上游遗留的无扩展名 `CHANGELOG` 已删除，`CHANGELOG.md` 是唯一入口。
