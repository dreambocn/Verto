---
title: PLAN — 老用户迁移 + 备份导入导出增强
status: design-approved
created: 2026-07-28
note: 备份导入导出已存在（藏在备份类型=local），本计划核心是首启老用户迁移。配置键与 pot-app 一致，迁移可裸拷贝。
---

# 老用户迁移 + 备份导入导出增强（设计）

## 背景与现状纠正

- **备份导入导出功能已完整存在**，无需新建：`Backup/index.jsx`（317 行）+ `utils/{local,webdav,aliyun}.jsx` + `WebDavModal/` + `AliyunModal/` + `utils/tauri-commands.ts`。
  - 本地导入导出：备份类型下拉选「本地(local)」时，「备份」=导出配置 zip（`save` 对话框 → 后端 `local` put），「恢复」=从 zip 导入（`open` 对话框 → 后端 `local` get）。
- **配置键与 pot-app 完全一致**（`webdav_url` / `webdav_username` / `webdav_password` / `aliyun_access_token` / `backup_type`）→ **迁移可裸拷贝 `config.json`，无需键映射**。
- 备份 zip 格式与 pot-app 相同 → **天然兼容老备份文件**。
- **尚未实现的只有「老用户首启迁移」**，为本计划核心。

## 目标

| 项 | 状态 | 动作 |
|---|---|---|
| 备份文件导出 | ✅ 已实现（local put） | 不改逻辑，仅可选 UX 增强 |
| 备份文件导入 | ✅ 已实现（local get） | 同上 |
| 兼容老备份文件 | ✅ 天然兼容 | 仅验证 |
| 老用户首启迁移 | ❌ 未实现 | 本次核心新增 |

迁移目标：首启 Verto（配置为空）→ 探测旧 `com.pot-app.desktop` 本地配置 +（若旧配置含 webdav 凭据）探测旧 `/pot-app` 云端文件夹 → 弹窗确认 → 复制到 `com.verto.desktop` → **自动重启**。

云端策略（已定）：迁移时从 `/pot-app` 拉最新备份；此后 Verto 新备份写 `/verto`（后端已改好）。
迁移后生效（已定）：复制后 `app.restart()` 自动重启。

## 后端设计（Rust，新增 `src-tauri/src/migrate.rs`）

**路径基准**：`dirs::config_dir()` → 旧 `…/com.pot-app.desktop`，新 `…/com.verto.desktop`（与 `backup.rs` 硬编码一致，三平台通用）。
**迁移数据集** = `config.json` + `history.db` + `plugins/`（与备份 zip 相同集合）。用 `std::fs` 直接读旧目录（不受 tauri-plugin-fs scope 限制）。

### 命令 1 — `detect_legacy() -> LegacyDetection`（只读探测）

```rust
struct LegacyDetection {
    local_available: bool,   // 旧 config.json 是否存在
    has_history: bool,       // 旧 history.db 是否存在
    plugin_count: usize,     // 旧 plugins/ 数量
    webdav_available: bool,  // 旧 config 里 webdav_url 非空
    webdav_url: String,      // 回显给弹窗（不回传密码）
}
```
- 读旧 `config.json` → 解析 `webdav_url/webdav_username/webdav_password`（pot-app 键名）。凭据留后端一侧用于迁移，**不回传密码到前端**。

### 命令 2 — `migrate_legacy(sources: Vec<String>) -> Result<(), Error>`

- `sources` 取值 `"local"` / `"webdav"`。
- `local` 分支：`fs::create_dir_all(new_dir)` → copy `config.json`、`history.db`（存在才拷）、递归拷 `plugins/`。**拷贝语义（非移动）**，保留旧 pot-app 不动。
- `webdav` 分支：用旧凭据连 `{url}/pot-app`（**显式旧文件夹**，不复用已改成 `/verto` 的 `webdav` 命令）→ list → 选最新 zip → 下载 → 解压进新目录。抽内部 helper `restore_from_webdav(url, user, pass, folder, config_dir)`，让 `backup.rs` 的 webdav get 与迁移共用，`folder` 作参数。
- local + webdav 同时：**先 local 铺底、再 webdav 最新覆盖**（云端通常更新）。
- 成功后 `APP.get().unwrap().restart()`（自动重启，避免 store/history/热键半重载）。

### 命令注册

`main.rs` 的 `generate_handler![…]` 追加 `detect_legacy, migrate_legacy`。

### 防重复打扰

迁移弹窗展示后（无论确认/取消）写持久标记 `migration_prompted=true` 到 store，避免每次空配置启动都弹。

## 前端设计（React）

### 新增 `src/window/Config/pages/Backup/MigrationModal/index.jsx`

- 挂载时（或父触发）调 `detect_legacy()`；`local_available || webdav_available` 才渲染。
- 展示探测结果：☑ 本地配置（含 history/plugins 概要）、☑ 云端 WebDAV 备份（回显 url）。
- 按钮：`迁移` → `migrate_legacy(选中源)`；`跳过`。确认后后端自动重启，前端先弹 toast「迁移完成，即将重启」。

### 首启触发点

`src/window/Config/index.jsx` 挂载时：若 `detect_legacy()` 有结果且 store 未标记 `migration_prompted` → 打开 MigrationModal。首启时 main.rs 已自动开 Config 窗口，天然衔接。

### 手动入口（补救）

Backup 页 `index.jsx` 底部加「从 pot-app 迁移」按钮，复用 MigrationModal——给关掉首启弹窗的用户二次入口（二次触发须确认会覆盖当前 Verto 配置）。

### 可选 UX 增强（导入导出更显眼）

当前本地导入导出藏在「备份类型=local」下，不直观。可在 Backup 页加独立卡片「配置文件」含「导出到文件 / 从文件导入」两按钮，直接调 `local.backup()/local.get()`——不改后端。（是否做见「待确认」）

## 边界与风险

1. **覆盖风险**：`migrate_legacy` 覆盖新 `com.verto.desktop` 现有内容。首启为空无碍；手动入口须二次确认。
2. **首启判定**：`is_first_run()` = store 空。探测须在 store 被写入前跑；配 `migration_prompted` 标记防重复。
3. **云端失败降级**：`/pot-app` 不可达/为空 → 报错并允许仅本地迁移，不阻断。
4. **部分数据**：旧目录只有 config 没 history/plugins → 拷贝存在的部分。
5. **权限/scope**：迁移读旧目录走 Rust `std::fs`（无 scope 限制），不依赖前端 plugin-fs。
6. **凭据明文**：探测读到明文 webdav 密码——用户本机自有数据，不回传前端密码字段即可。
7. **重启体验**：迁移后强制重启一次，需 toast 告知。

## 分步执行顺序 + 验证点

```
1. 后端 migrate.rs: detect_legacy + migrate_legacy(local) → 注册命令
   验证: 手造 ~/…/com.pot-app.desktop/config.json，detect_legacy 返回正确；migrate_legacy(['local']) 后新目录出现文件
2. 后端 migrate_legacy(webdav) + 抽 restore_from_webdav(folder) helper
   验证: 对着旧 /pot-app 拉最新 zip 解压到新目录成功；失败路径报错
3. 迁移成功后接 app.restart()
   验证: 迁移完重启，重启后 is_first_run=false，配置生效
4. 前端 MigrationModal + Config 根挂载触发 + migration_prompted 标记
   验证: 首启空配置且存在旧目录→弹窗；确认→迁移+重启；跳过→标记不再弹
5. Backup 页手动「从 pot-app 迁移」入口
   验证: 手动触发弹窗，二次确认覆盖
6. (可选) 独立「配置文件 导入/导出」卡片
   验证: 导出得 zip，导入 zip 后配置生效
7. i18n: 迁移文案补进 src/i18n/locales/*（至少 zh/en）
8. 冒烟: pnpm tauri dev 走完首启迁移全流程
```

## 待确认

1. **导入导出 UX 增强**：功能已存在（藏在备份类型=local）。是否额外做独立「配置文件 导入/导出」卡片？（仅前端小改）
2. **local + webdav 同时迁移覆盖顺序**：默认「先本地铺底、云端最新覆盖」。
3. 已按要求把本计划落盘 `docs/PLAN-legacy-migration.md`。
