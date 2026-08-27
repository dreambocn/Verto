#!/bin/bash
# apt 失败必须立刻终止：早先没有 set -e，apt 装不上依赖也照样往下跑，最后在
# pkg-config 处报「找不到 gdk-3.0」，把真正的报错埋在两分钟前的日志里。
set -euo pipefail

# 只做同架构原生构建。Debian 里 libwebkit2gtk-4.1-dev / libayatana-appindicator3-dev /
# libxdo-dev / patchelf 都是 Multi-Arch: none，apt 按规矩就装不了外来架构的版本；
# 而 libgtk-3-dev 一线的 gobject-introspection 又依赖 Arch: all 的 python3-mako /
# python3-markdown，同样无法为外来架构满足。所以 dpkg --add-architecture 那条交叉
# 编译路线在 bookworm 上根本走不通，aarch64 改由 arm64 runner 原生构建（见 package.yml）。
case "$INPUT_TARGET" in
    x86_64-unknown-linux-gnu)
        HOST_ARCH=x86_64
        NODE_ARCH=x64
        ;;
    aarch64-unknown-linux-gnu)
        HOST_ARCH=aarch64
        NODE_ARCH=arm64
        ;;
    *)
        echo "Unsupported target: $INPUT_TARGET" >&2
        exit 1
        ;;
esac

if [ "$(uname -m)" != "$HOST_ARCH" ]; then
    echo "Target $INPUT_TARGET needs a $HOST_ARCH runner, but this one is $(uname -m)" >&2
    exit 1
fi

NODE_VERSION=v24.18.0
wget "https://nodejs.org/dist/${NODE_VERSION}/node-${NODE_VERSION}-linux-${NODE_ARCH}.tar.xz"
tar -Jxvf "./node-${NODE_VERSION}-linux-${NODE_ARCH}.tar.xz"
export PATH=$(pwd)/node-${NODE_VERSION}-linux-${NODE_ARCH}/bin:$PATH
npm install pnpm@10.34.5 -g

rustup target add "$INPUT_TARGET"
rustup toolchain install --force-non-host "$INPUT_TOOLCHAIN"

apt-get update
# xcap 在 Linux 上依赖 pipewire 与 gbm（见 Cargo.lock 的 pipewire / gbm-sys），
# 少了这两个 -dev 包会在 libspa-sys 的 build script 处失败；libspa-sys 用
# bindgen 生成绑定，还需要 libclang（rust:bookworm 镜像本身不带 clang）；
# tauri 打包 AppImage 时要用 xdg-open，镜像里也没有 xdg-utils
apt-get install -y libgtk-3-dev libwebkit2gtk-4.1-dev libayatana-appindicator3-dev \
    librsvg2-dev patchelf libxdo-dev libxcb1 libxrandr2 libdbus-1-3 \
    libpipewire-0.3-dev libgbm-dev libclang-dev xdg-utils

bash .github/actions/build.sh
