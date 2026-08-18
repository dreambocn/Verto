//! 老用户（pot-app）配置迁移。
//!
//! 首启 Verto 时探测旧版 `com.pot-app.desktop` 配置目录，以及旧配置里带的 WebDav 凭据
//! 对应的 `/pot-app` 云端备份文件夹，用户确认后复制到 `com.verto.desktop` 并自动重启。
//!
//! 配置键与 pot-app 完全一致，所以迁移是裸拷贝，不需要键映射；备份 zip 格式相同，
//! 云端备份也可以直接解压。旧目录只读不改，迁移是拷贝语义而非移动。
use crate::backup::{restore_from_webdav, webdav_latest_zip};
use crate::config::StoreWrapper;
use crate::error::Error;
use crate::APP;
use dirs::config_dir;
use log::{info, warn};
use once_cell::sync::OnceCell;
use serde_json::json;
use std::path::{Path, PathBuf};
use tauri::Manager;

/// 旧版 pot-app 的配置目录名
const LEGACY_IDENTIFIER: &str = "com.pot-app.desktop";
/// Verto 的配置目录名（与 tauri.conf.json 的 identifier 一致）
const CURRENT_IDENTIFIER: &str = "com.verto.desktop";
/// 旧版 pot-app 在 WebDav 上的备份文件夹
const LEGACY_WEBDAV_FOLDER: &str = "pot-app";
/// 迁移弹窗已展示过的标记键，避免每次启动都打扰用户
const MIGRATION_PROMPTED_KEY: &str = "migration_prompted";

/// 启动时的首启判定结果。必须在前端写入任何默认配置之前采集，
/// 之后 store 就不再为空了。只有首启才自动弹迁移窗，否则会误覆盖老 Verto 用户的数据。
static FIRST_RUN: OnceCell<bool> = OnceCell::new();

pub fn set_first_run(value: bool) {
    let _ = FIRST_RUN.set(value);
}

/// 探测结果。注意不回传 WebDav 密码，凭据只留在后端一侧用于迁移。
#[derive(Debug, Default, serde::Serialize)]
pub struct LegacyDetection {
    /// 旧 config.json 是否存在
    local_available: bool,
    /// 旧 history.db 是否存在
    has_history: bool,
    /// 旧 plugins/ 下的插件数量
    plugin_count: usize,
    /// 旧 config.json 里 webdav_url 是否非空
    webdav_available: bool,
    /// 回显给弹窗的 WebDav 地址
    webdav_url: String,
    /// 本次启动是否首启（store 为空）。只有首启才允许自动弹迁移窗。
    first_run: bool,
}

struct LegacyWebdav {
    url: String,
    username: String,
    password: String,
}

fn legacy_dir() -> Result<PathBuf, Error> {
    match config_dir() {
        Some(v) => Ok(v.join(LEGACY_IDENTIFIER)),
        None => Err(Error::Error("Migrate Get Config Dir Error".into())),
    }
}

fn current_dir() -> Result<PathBuf, Error> {
    match config_dir() {
        Some(v) => Ok(v.join(CURRENT_IDENTIFIER)),
        None => Err(Error::Error("Migrate Get Config Dir Error".into())),
    }
}

/// 统计 `plugins/<type>/plugin*` 目录数量，与 config.rs 的插件目录约定一致
fn count_plugins(plugin_dir: &Path) -> usize {
    let mut count = 0;
    if let Ok(types) = std::fs::read_dir(plugin_dir) {
        for plugin_type in types.flatten() {
            if !plugin_type.path().is_dir() {
                continue;
            }
            if let Ok(plugins) = std::fs::read_dir(plugin_type.path()) {
                for plugin in plugins.flatten() {
                    if plugin.path().is_dir()
                        && plugin.file_name().to_string_lossy().starts_with("plugin")
                    {
                        count += 1;
                    }
                }
            }
        }
    }
    count
}

/// 从旧 config.json 读 WebDav 凭据（pot-app 键名与 Verto 完全一致）
fn read_legacy_webdav(config_path: &Path) -> Option<LegacyWebdav> {
    let content = std::fs::read_to_string(config_path).ok()?;
    let json: serde_json::Value = serde_json::from_str(&content).ok()?;
    let url = json.get("webdav_url")?.as_str()?.trim().to_string();
    if url.is_empty() {
        return None;
    }
    Some(LegacyWebdav {
        url,
        username: json
            .get("webdav_username")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string(),
        password: json
            .get("webdav_password")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string(),
    })
}

fn copy_dir_all(from: &Path, to: &Path) -> Result<(), Error> {
    std::fs::create_dir_all(to)?;
    for entry in std::fs::read_dir(from)? {
        let entry = entry?;
        let target = to.join(entry.file_name());
        if entry.file_type()?.is_dir() {
            copy_dir_all(&entry.path(), &target)?;
        } else {
            std::fs::copy(entry.path(), &target)?;
        }
    }
    Ok(())
}

/// 迁移后把标记写进新 config.json：迁移会覆盖 config.json，
/// 标记若只存在于内存 store 会被冲掉，导致重启后又弹一次迁移窗。
fn mark_migration_prompted(config_path: &Path) -> Result<(), Error> {
    let mut json = std::fs::read_to_string(config_path)
        .ok()
        .and_then(|content| serde_json::from_str::<serde_json::Value>(&content).ok())
        .filter(|value| value.is_object())
        .unwrap_or_else(|| json!({}));
    json[MIGRATION_PROMPTED_KEY] = json!(true);
    std::fs::write(config_path, serde_json::to_string_pretty(&json)?)?;
    Ok(())
}

fn detect_in(legacy_dir: &Path) -> LegacyDetection {
    let legacy_config = legacy_dir.join("config.json");
    let mut detection = LegacyDetection {
        local_available: legacy_config.exists(),
        ..Default::default()
    };
    if !detection.local_available {
        return detection;
    }
    detection.has_history = legacy_dir.join("history.db").exists();
    detection.plugin_count = count_plugins(&legacy_dir.join("plugins"));
    if let Some(dav) = read_legacy_webdav(&legacy_config) {
        detection.webdav_available = true;
        detection.webdav_url = dav.url;
    }
    detection
}

/// 拷贝语义（非移动）：旧 pot-app 目录保持不动
fn copy_legacy_files(legacy_dir: &Path, current_dir: &Path) -> Result<(), Error> {
    let legacy_config = legacy_dir.join("config.json");
    if !legacy_config.exists() {
        return Err(Error::Error("Migrate: legacy config.json not found".into()));
    }
    std::fs::create_dir_all(current_dir)?;
    std::fs::copy(&legacy_config, current_dir.join("config.json"))?;
    let legacy_history = legacy_dir.join("history.db");
    if legacy_history.exists() {
        std::fs::copy(&legacy_history, current_dir.join("history.db"))?;
    }
    let legacy_plugins = legacy_dir.join("plugins");
    if legacy_plugins.exists() {
        copy_dir_all(&legacy_plugins, &current_dir.join("plugins"))?;
    }
    Ok(())
}

// 带 (async)：要走一遍旧配置目录（多次 exists + 一次 readdir + 解析 JSON），别占 UI 线程
#[tauri::command(async)]
pub fn detect_legacy() -> Result<LegacyDetection, Error> {
    crate::blocking::in_place(detect_legacy_inner)
}

fn detect_legacy_inner() -> Result<LegacyDetection, Error> {
    let mut detection = detect_in(&legacy_dir()?);
    detection.first_run = *FIRST_RUN.get().unwrap_or(&false);
    info!("Legacy detection: {:?}", detection);
    Ok(detection)
}

/// 迁移旧数据到 Verto 配置目录，成功后自动重启。
///
/// `sources` 取值 `"local"` / `"webdav"`。两者同时选择时先本地铺底、再用云端最新备份覆盖。
#[tauri::command(async)]
pub async fn migrate_legacy(sources: Vec<String>) -> Result<(), Error> {
    let migrate_local = sources.iter().any(|s| s == "local");
    let migrate_webdav = sources.iter().any(|s| s == "webdav");
    if !migrate_local && !migrate_webdav {
        return Err(Error::Error("Migrate: no source selected".into()));
    }

    let legacy_dir = legacy_dir()?;
    let current_dir = current_dir()?;
    std::fs::create_dir_all(&current_dir)?;

    if migrate_local {
        copy_legacy_files(&legacy_dir, &current_dir)?;
        info!("Migrated legacy local config from {:?}", legacy_dir);
    }

    if migrate_webdav {
        let dav = match read_legacy_webdav(&legacy_dir.join("config.json")) {
            Some(v) => v,
            None => {
                return Err(Error::Error(
                    "Migrate: no webdav credentials in legacy config".into(),
                ))
            }
        };
        let latest = webdav_latest_zip(
            &dav.url,
            &dav.username,
            &dav.password,
            LEGACY_WEBDAV_FOLDER,
        )
        .await?;
        match latest {
            Some(name) => {
                restore_from_webdav(
                    &dav.url,
                    &dav.username,
                    &dav.password,
                    LEGACY_WEBDAV_FOLDER,
                    &name,
                    &current_dir,
                )
                .await?;
                info!("Migrated legacy webdav backup: {}", name);
            }
            None => {
                return Err(Error::Error(
                    format!("Migrate: no backup found in /{}", LEGACY_WEBDAV_FOLDER).into(),
                ))
            }
        }
    }

    mark_migration_prompted(&current_dir.join("config.json"))?;

    let app = match APP.get() {
        Some(v) => v,
        None => return Err(Error::Error("Migrate: app handle not initialized".into())),
    };
    // 退出时 store 插件会把内存内容整体写回磁盘，先 reload 让内存与刚迁移的
    // config.json 一致，否则迁移结果会被迁移前的内存 store 覆盖掉。
    if let Err(e) = app.state::<StoreWrapper>().0.reload() {
        warn!("Reload store after migration failed: {}", e);
    }
    info!("Migration finished, restarting app");
    app.restart()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering};

    static COUNTER: AtomicUsize = AtomicUsize::new(0);

    /// 临时目录容器，Drop 时自动清理，避免污染真实配置目录
    struct TempDir(PathBuf);

    impl TempDir {
        fn new() -> Self {
            let unique = format!(
                "verto-migrate-test-{}-{}",
                std::process::id(),
                COUNTER.fetch_add(1, Ordering::Relaxed)
            );
            let path = std::env::temp_dir().join(unique);
            let _ = std::fs::remove_dir_all(&path);
            std::fs::create_dir_all(&path).unwrap();
            TempDir(path)
        }

        fn path(&self) -> &Path {
            &self.0
        }
    }

    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    /// 造一个旧版 pot-app 配置目录：config.json + history.db + 一个插件
    fn make_legacy_dir(dir: &Path, webdav_url: &str) {
        std::fs::write(
            dir.join("config.json"),
            json!({
                "webdav_url": webdav_url,
                "webdav_username": "old-user",
                "webdav_password": "old-pass",
                "backup_type": "webdav",
                "app_language": "zh_cn",
            })
            .to_string(),
        )
        .unwrap();
        std::fs::write(dir.join("history.db"), b"fake-sqlite").unwrap();
        let plugin_dir = dir.join("plugins").join("translate").join("plugin_demo");
        std::fs::create_dir_all(&plugin_dir).unwrap();
        std::fs::write(plugin_dir.join("main.js"), b"// demo").unwrap();
    }

    #[test]
    fn detect_reports_nothing_when_legacy_dir_is_empty() {
        let legacy = TempDir::new();
        let detection = detect_in(legacy.path());
        assert!(!detection.local_available);
        assert!(!detection.has_history);
        assert!(!detection.webdav_available);
        assert_eq!(detection.plugin_count, 0);
    }

    #[test]
    fn detect_reports_local_history_plugins_and_webdav() {
        let legacy = TempDir::new();
        make_legacy_dir(legacy.path(), "https://dav.example.com/dav");
        let detection = detect_in(legacy.path());
        assert!(detection.local_available);
        assert!(detection.has_history);
        assert_eq!(detection.plugin_count, 1);
        assert!(detection.webdav_available);
        assert_eq!(detection.webdav_url, "https://dav.example.com/dav");
    }

    #[test]
    fn detect_treats_empty_webdav_url_as_unavailable() {
        let legacy = TempDir::new();
        make_legacy_dir(legacy.path(), "   ");
        let detection = detect_in(legacy.path());
        assert!(detection.local_available);
        assert!(!detection.webdav_available);
        assert_eq!(detection.webdav_url, "");
    }

    #[test]
    fn copy_legacy_files_copies_config_history_and_plugins() {
        let legacy = TempDir::new();
        let current = TempDir::new();
        make_legacy_dir(legacy.path(), "https://dav.example.com/dav");

        copy_legacy_files(legacy.path(), current.path()).unwrap();

        assert!(current.path().join("config.json").exists());
        assert!(current.path().join("history.db").exists());
        assert!(current
            .path()
            .join("plugins/translate/plugin_demo/main.js")
            .exists());
        // 拷贝语义：旧目录保持不动
        assert!(legacy.path().join("config.json").exists());
        assert!(legacy.path().join("history.db").exists());
    }

    #[test]
    fn copy_legacy_files_tolerates_missing_history_and_plugins() {
        let legacy = TempDir::new();
        let current = TempDir::new();
        std::fs::write(legacy.path().join("config.json"), json!({}).to_string()).unwrap();

        copy_legacy_files(legacy.path(), current.path()).unwrap();

        assert!(current.path().join("config.json").exists());
        assert!(!current.path().join("history.db").exists());
        assert!(!current.path().join("plugins").exists());
    }

    #[test]
    fn copy_legacy_files_fails_without_legacy_config() {
        let legacy = TempDir::new();
        let current = TempDir::new();
        assert!(copy_legacy_files(legacy.path(), current.path()).is_err());
    }

    #[test]
    fn mark_migration_prompted_keeps_existing_keys() {
        let dir = TempDir::new();
        let config_path = dir.path().join("config.json");
        std::fs::write(&config_path, json!({"app_language": "zh_cn"}).to_string()).unwrap();

        mark_migration_prompted(&config_path).unwrap();

        let value: serde_json::Value =
            serde_json::from_str(&std::fs::read_to_string(&config_path).unwrap()).unwrap();
        assert_eq!(value[MIGRATION_PROMPTED_KEY], json!(true));
        assert_eq!(value["app_language"], json!("zh_cn"));
    }

    #[test]
    fn mark_migration_prompted_recovers_from_unreadable_config() {
        let dir = TempDir::new();
        let config_path = dir.path().join("config.json");
        std::fs::write(&config_path, b"not json at all").unwrap();

        mark_migration_prompted(&config_path).unwrap();

        let value: serde_json::Value =
            serde_json::from_str(&std::fs::read_to_string(&config_path).unwrap()).unwrap();
        assert_eq!(value[MIGRATION_PROMPTED_KEY], json!(true));
    }
}
