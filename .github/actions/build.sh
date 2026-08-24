# pnpm install --resolution-only
pnpm install
sed -i "s/#openssl/openssl={version=\"0.10\",features=[\"vendored\"]}/g" src-tauri/Cargo.toml
# 两个架构都按 tauri.conf.json 的 bundle.targets（"all"）出 deb / rpm / AppImage。
# aarch64 原来只出 deb rpm，两个后果：linux-aarch64 没有 AppImage 更新包，
# 该架构永远收不到自动更新；而 createUpdaterArtifacts 是全局开启的，这个架构
# 一个 updater-enabled target 都没有，bundler 会为此报错。
pnpm tauri build --target $INPUT_TARGET
