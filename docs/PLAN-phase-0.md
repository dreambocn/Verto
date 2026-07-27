---
title: PLAN — Phase 0 基线与护栏
status: done
phase: 0
created: 2026-07-27
completed: 2026-07-27
---

# Phase 0 — 基线与护栏（详细 PLAN）

目标：在动任何重构前，建立"改坏了能立刻发现"的能力。纯增量，不碰业务逻辑。

## 成功标准（已全部达成 ✅）

- [x] `pnpm typecheck`（`tsc --noEmit`）通过 — exit 0
- [x] `pnpm lint`（eslint）退出码 0 — 0 errors / 930 warnings（存量债，已显式追踪）
- [x] `pnpm test`（vitest）通过 — 16 passed
- [x] `cargo clippy --all-targets` 无 error（exit 0，19 warnings 追踪）；`cargo test` 通过 — 3 passed
- [x] `docs/smoke-checklist.md` 冒烟清单成文
- [x] CI 增加 `lint-and-test` job（未改动现有构建 job）
- [x] 工具链锁定：`rust-toolchain.toml` 就位

## 交付物

- 配置：`tsconfig.json`、`eslint.config.js`、`vite.config.js`(+test 段)、`rust-toolchain.toml`、`package.json`(+scripts/devDeps)
- 测试：`src/utils/{service_instance,language,index}.test.*`（16）、`src-tauri/src/lang_detect.rs` `#[cfg(test)]`（3）
- 文档：`docs/smoke-checklist.md`
- CI：`.github/workflows/package.yml` 新增 `lint-and-test` job
- **顺带修复的真实 bug**：`src-tauri/src/backup.rs` 6 处 `zip.write` → `write_all`（部分写入会静默损坏备份归档，clippy `unused_io_amount` deny 级告警）

## 遗留待办（记录，非本阶段处理）

- 930 前端 lint warning + 19 Rust clippy warning：存量债，随 Phase 2/后续逐步清理（eslint.config.js 内已标 TODO）
- `lang_detect.rs`：`init_lang_detect` 含乌克兰语但 `lang_detect` 的 builder 列表缺乌克兰语，match 臂无法命中（既有小瑕疵，未修）
- CI 的 `lint-and-test` 当前为独立 check，未 `needs:` 阻塞构建 job；如需强制门禁，可加分支保护或 needs（一行改动，留待确认）

## 逐项改动

### JS/TS 工具链
1. `tsconfig.json`：`allowJs`、`checkJs:false`、`jsx:react-jsx`、`moduleResolution:bundler`、`noEmit`、非 strict 起步（后续 Phase 2 收紧）。
2. `eslint.config.js`（flat config）：js + ts + react + react-hooks 推荐规则，噪音规则先降级为 warn/off 并标 TODO；接 `eslint-config-prettier` 关掉与 prettier 冲突的格式规则。
3. Vitest：在 `vite.config.js` 返回对象加 `test` 字段（environment 默认 node，组件测试用 jsdom）。
4. `package.json` scripts：`typecheck` / `lint` / `test` / `test:run`。

### 首批测试（纯函数，不碰 Tauri）
5. `src/utils/service_instance.test.ts`：source type 判定、key 构造/解析、可用性判定。
6. `src/utils/language.test.ts`：`languageList` 与 `LanguageFlag` 键一致性。
7. `src/utils/index.test.js`：`debounce`（fake timers）。

### Rust 侧
8. `rust-toolchain.toml`：固定 stable 版本。
9. clippy 作为门禁；如有纯函数模块补最小 `#[cfg(test)]`（不硬凑）。

### 文档 & CI
10. `docs/smoke-checklist.md`：5 窗口 + 划词/输入/OCR/快捷键/托盘/剪贴板/备份恢复/更新。
11. `.github/workflows/package.yml`：新增 `lint-and-test` job（前端 + Rust 检查）。

## 依赖新增（devDependencies）

- vitest, jsdom, @testing-library/react
- eslint, @eslint/js, typescript-eslint, eslint-plugin-react, eslint-plugin-react-hooks, eslint-config-prettier, globals

## 不做（防止范围蔓延）

- 不改任何业务逻辑 / 组件行为
- 不为测试而重构现有服务（如 baidu 签名与 Tauri fetch 耦合，本阶段不动）
- 不追求零 warning，只要 error=0 且门禁真实生效
