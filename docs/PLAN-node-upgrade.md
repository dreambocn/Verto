---
title: PLAN — Node.js 版本升级（21 → 24 LTS）
status: done-pending-ci
created: 2026-07-28
executed: 2026-07-28
note: 纯工程基建改动，不涉及业务代码；核心是把 4 处硬编码 Node 版本收敛为单一事实源。
---

# Node.js 升级计划

## 一、现状清点

Node 版本在仓库里散落 **6 处**，其中 3 套不同版本，且 2 处 job 完全没固定版本：

| #   | 位置                                                | 当前值                                   | 影响范围                                               |
| --- | --------------------------------------------------- | ---------------------------------------- | ------------------------------------------------------ |
| 1   | `.node-version`                                     | `21`（文件无换行符）                     | 本地 nvm / fnm / asdf                                  |
| 2   | `.github/workflows/package.yml:24`                  | `node-version: 21`                       | `lint-and-test` job                                    |
| 3   | `.github/workflows/package.yml:157`                 | `node-version: 21`                       | `build-for-macos`                                      |
| 4   | `.github/workflows/package.yml:248`                 | `node-version: 21`                       | `build-for-windows`                                    |
| 5   | `.github/workflows/package.yml:310`                 | `node-version: 21`                       | `build-for-windows-fix-runtime`                        |
| 6   | `.github/actions/build-for-linux/entrypoint.sh:3-5` | 硬编码下载 **`node-v19.8.1-linux-x64`**  | Linux 全部 4 个 target                                 |
| —   | `release-update` job（第 433 行起）                 | **无 `setup-node`**，用 runner 默认 Node | 跑 `pnpm run updater`（Node 脚本，产出 `update.json`） |
| —   | `package.json`                                      | **无 `engines`、无 `packageManager`**    | 无任何版本约束                                         |
| —   | `README.md` / `README_EN.md` / `README_KR.md`       | `Node.js >= 18.0.0`、`pnpm >= 8.5.0`     | 文档                                                   |

顺带发现的 pnpm 版本也是三套：workflow 里 `version: 10`（1 处）+ `version: 9`（4 处）、
Linux entrypoint 里 `npm install pnpm -g`（永远装 latest）、本地 `10.34.5`。
`pnpm-lock.yaml` 是 `lockfileVersion: 9.0`（pnpm 9 与 10 均使用该格式）。

**Node 21 已于 2024-06 EOL，Node 19 于 2023-06 EOL** —— 两者都不再接收安全补丁。

## 二、目标版本

**Node 24（Active LTS）**，统一到 `24`（不锁 patch，让 CI 取 24 最新）。

-   Node 24：Active LTS，2026-10 转入 Maintenance，支持到 **2028-04**。
-   Node 22：Maintenance LTS，支持到 **2027-04**。
-   保守选项：把本计划所有 `24` 换成 `22` 即可，改动位置与步骤完全一致。

pnpm 统一到 **10**（与本地一致），通过 `packageManager` 字段固定。

## 三、风险点（4 个需要实际验证的）

### R1 — `packageManager` 字段与 `pnpm/action-setup@v4` 冲突（必踩）

`pnpm/action-setup@v4` 若同时检测到 `package.json` 的 `packageManager` 字段
**和** `with.version` 输入，会直接 fail（`Multiple versions of pnpm specified`）。
→ 加 `packageManager` 的同时**必须删掉全部 5 处 `with: version:`**，不能只改一半。

### R2 — pnpm 9 → 10 的 postinstall 行为变更

pnpm 10 默认**不执行**依赖的 build 脚本（postinstall），需 `onlyBuiltDependencies` 白名单。
本仓库当前 `package.json` / `.npmrc` 均无该配置。CI 现在 4 处用 pnpm 9 安装，
若切到 10 而某依赖依赖 postinstall，装出来的 `node_modules` 会缺东西。
→ 验证方式：clean install 后跑完整 build（见步骤 1 验证项）。
→ 若报缺 build 脚本，按提示把具体包加进 `pnpm.onlyBuiltDependencies`。

### R3 — Linux 构建容器的 glibc 版本

`.github/actions/build-for-linux/Dockerfile` 基于 `rust:bullseye`（Debian 11，glibc 2.31）。
Node 24 官方 linux-x64 预编译包要求 glibc ≥ 2.28 → **满足**，可直接换 URL。
注意该 Node 只在宿主 x64 上跑前端构建（vite build），交叉编译 target 不影响它，
所以 i686/aarch64/armv7 四个 target 都继续用 `linux-x64` 包，不要改架构。

### R4 — `change-version` job 的 sed 全局替换

第 84 行 `sed -i "s/\"version\":.*/..../g" package.json` 是**全局**替换所有含
`"version":` 的行。新增 `engines` / `packageManager` 字段不含该串，**安全**；
但后续若在 package.json 里加任何带 `"version":` 的字段会被这条 sed 破坏，记一笔。

### 已排除的风险

-   **无原生依赖**：全仓扫描无 `binding.gyp` / `node-gyp`，不存在需要重新编译的 native 模块。
-   **工具链兼容**：vite 5（engines `^18 || >=20`）、vitest 3、eslint 9、typescript 5.9
    均支持 Node 24。
-   **Rust 侧无关**：`src-tauri` 构建走 Rust toolchain，与 Node 版本无耦合。

## 四、实施步骤

### 步骤 1 — 本地基线验证（先验证，再改）

```bash
fnm install 24 && fnm use 24   # 或 nvm install 24 && nvm use 24
node -v                        # 期望 v24.x
rm -rf node_modules && pnpm install --frozen-lockfile
pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

**验证**：四条命令全绿，且 `pnpm install` 无 "ignored build scripts" 警告（→ R2）。
若出现该警告，先补 `pnpm.onlyBuiltDependencies` 再继续。

### 步骤 2 — 单一事实源

-   `.node-version`：`21` → `24`（补上结尾换行）
-   `package.json` 新增：
    ```json
    "packageManager": "pnpm@10.34.5",
    "engines": { "node": ">=24", "pnpm": ">=10" }
    ```
    **验证**：`pnpm install` 不报 engines 错误；`git diff package.json` 只有这两块新增。

### 步骤 3 — CI workflow（`.github/workflows/package.yml`）

-   4 处 `node-version: 21` → `24`（第 24 / 157 / 248 / 310 行）
-   删除全部 5 处 `pnpm/action-setup` 的 `with: version:`（第 19 / 166 / 258 / 320 / 453 行）→ R1
-   `release-update` job（第 450 行前）**补一个 `actions/setup-node@v4` + `node-version: 24`**，
    顺序为 pnpm-setup → setup-node（`cache: pnpm` 要求 pnpm 先就位）
    **验证**：`actionlint .github/workflows/package.yml`（或推分支跑一次 `lint-and-test`）。

### 步骤 4 — Linux 构建容器（`.github/actions/build-for-linux/entrypoint.sh`）

把第 3-5 行的 `v19.8.1` 三处替换为目标版本，抽成变量避免再漏：

```bash
NODE_VERSION=v24.x.y
wget https://nodejs.org/dist/${NODE_VERSION}/node-${NODE_VERSION}-linux-x64.tar.xz
tar -Jxf ./node-${NODE_VERSION}-linux-x64.tar.xz
export PATH=$(pwd)/node-${NODE_VERSION}-linux-x64/bin:$PATH
npm install -g pnpm@10        # 原来是 latest，一起固定
```

**验证**：这条链路只能靠 CI 验证（Docker action，本地无法完整复现）——
必须在 master 之外的分支先跑通 `build-for-linux` 的 x86_64 target 再合。
注意 workflow 触发条件是 `on.push.branches: [master]`，
所以需临时加分支名或用 `workflow_dispatch` 触发一次。

### 步骤 5 — 文档

`README.md` / `README_EN.md` / `README_KR.md` 第 249-250 行附近：
`Node.js >= 18.0.0` → `>= 24.0.0`，`pnpm >= 8.5.0` → `>= 10.0.0`。
**验证**：三个 README 的对应段落一致。

## 五、验证矩阵（合并前必过）

| 链路                            | 验证方式                                | 能否本地验 |
| ------------------------------- | --------------------------------------- | ---------- |
| lint / typecheck / test / build | 步骤 1 命令                             | ✅         |
| macOS 打包                      | CI `build-for-macos`                    | ❌ 需 CI   |
| Windows 打包 ×2                 | CI `build-for-windows*`                 | ❌ 需 CI   |
| Linux 打包 ×4 target            | CI `build-for-linux`（R3 主战场）       | ❌ 需 CI   |
| updater 脚本                    | `pnpm run updater`（需 `GITHUB_TOKEN`） | ⚠️ 半      |

## 六、范围外（本次不做，只记录）

-   `updater/*.mjs` 里的 `node-fetch` 可换成 Node 内置 `fetch` 并删依赖 —— 独立改动，别混进来。
-   vite 5 → 6/7、eslint / tailwind 等依赖大版本升级 —— 独立需求。
-   给 workflow 加 `NODE_VERSION` 全局 env 彻底去重 —— 收益有限，且 Docker action 读不到，暂不做。

## 七、回滚

单个 commit 完成步骤 2-5，回滚即 `git revert`。
Linux 构建若在 CI 挂掉，最小回滚是只把 `entrypoint.sh` 的 `NODE_VERSION` 退回
一个已知可用版本（如 `v22.x`），其余改动保留。

## 八、执行记录（2026-07-28）

目标版本落定 **Node 24.18.0 (Krypton)** —— 查 `nodejs.org/dist/index.json` 确认为当时
最新 LTS（v26.5.0 是 Current，非 LTS）。

### 与计划的偏差

-   **R2 实际命中**：pnpm 10 clean install 报 `Ignored build scripts:
@heroui/shared-utils@2.1.12, esbuild@0.21.5, tesseract.js@5.1.1`。
    逐个查了三者的 postinstall 后**只白名单 esbuild**（`node install.js`，保证平台二进制就位）；
    另两个分别是 `opencollective-postinstall || true`（捐赠提示）和被 `try{}catch{}`
    包裹的可选脚本，无功能作用 → 放进 `ignoredBuiltDependencies` 显式声明，消除 CI 日志噪音。
    注：即使在跳过状态下 `pnpm build` 也成功（esbuild 靠 optionalDependencies 分发二进制），
    白名单是为了与 CI 原本 pnpm 9 的行为保持一致，不留隐性差异。
-   **R3 从"只能靠 CI 验"降级为已排除**：直接下载 Node 24.18.0 linux-x64 二进制，
    实测符号需求 `GLIBC_2.28` / `GLIBCXX_3.4.21` / `CXXABI_1.3.11`，
    bullseye 提供 2.31 / 3.4.28 / 1.3.12，**三项均满足**。
-   **`entrypoint.sh` 保留 `tar -Jxvf`**：计划里写的 `-Jxf` 与 Node 升级无关，
    按"精准修改"原则不顺手改。
-   **README 的 prettier 不合规未修**：三个 README 在改动前就不合 prettier
    （`*斜体*` vs `_斜体_`、`[X]` vs `[x]`），与本次改的两行无关，不顺手改。
    `.github/workflows/package.yml` 尾部多余空行同理，改动前即存在。

### 本地验证结果（Node 24.18.0 + pnpm 10.34.5）

| 项                                    | 结果                                     |
| ------------------------------------- | ---------------------------------------- |
| `fnm use` 按 `.node-version` 自动切换 | ✅ v24.18.0                              |
| `pnpm install --frozen-lockfile`      | ✅ 无警告，lockfile 未变更               |
| `pnpm lint`                           | ✅ 0 errors（933 warnings 为升级前既有） |
| `pnpm typecheck`                      | ✅                                       |
| `pnpm test`                           | ✅ 3 files / 16 tests 全过               |
| `pnpm build`                          | ✅ built in ~6s                          |

### 仍需 CI 验证（合并到 master 前）

`build-for-macos` / `build-for-windows` ×2 / `build-for-linux` ×4 target 四条打包链路，
以及 `release-update` 的 `pnpm run updater`。workflow 触发条件仍是
`on.push.branches: [master]`，需临时加分支名或 `workflow_dispatch` 才能提前验。
