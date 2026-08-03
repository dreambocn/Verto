use crate::error::Error;
use dirs::config_dir;
use log::info;
use reqwest_dav::{Auth, ClientBuilder, Depth};
use std::io::Write;
use walkdir::WalkDir;
use zip::read::ZipArchive;
use zip::write::SimpleFileOptions;

/// Verto 自己的 WebDav 备份文件夹（老版本 pot-app 用的是 `pot-app`，迁移时按参数传入）
pub const WEBDAV_FOLDER: &str = "verto";

/// 应用配置目录。
///
/// identifier 从 tauri.conf.json 推导，不要写死 —— 改 bundle identifier（换名、
/// 分发 beta 通道）时写死的那份会和运行时实际用的目录分叉，表现为备份打包了空目录。
fn app_config_dir() -> Result<std::path::PathBuf, Error> {
    let identifier = crate::APP
        .get()
        .map(|app| app.config().identifier.clone())
        .ok_or_else(|| Error::Error("App handle not initialized".into()))?;
    match config_dir() {
        Some(v) => Ok(v.join(identifier)),
        None => Err(Error::Error("Get Config Dir Error".into())),
    }
}

/// 构造 WebDav 客户端。`folder` 为 None 时连到 url 根（用于 mkcol 建目录）。
fn dav_client(
    url: &str,
    username: &str,
    password: &str,
    folder: Option<&str>,
) -> Result<reqwest_dav::Client, Error> {
    let host = match folder {
        Some(f) => format!("{}/{}", url.trim_end_matches('/'), f),
        None => url.to_string(),
    };
    Ok(ClientBuilder::new()
        .set_host(host)
        .set_auth(Auth::Basic(username.to_string(), password.to_string()))
        .build()?)
}

/// 把 config.json / history.db / plugins 打包成 zip 写到 `zip_path`。
///
/// 手动备份（webdav / local）和自动备份共用这一段，各自传不同的落地路径，
/// 免得并发时抢同一个临时文件。
fn create_backup_zip(zip_path: &std::path::Path) -> Result<(), Error> {
    let config_dir_path = app_config_dir()?;
    let config_path = config_dir_path.join("config.json");
    let database_path = config_dir_path.join("history.db");
    let plugin_path = config_dir_path.join("plugins");

    let zip_file = std::fs::File::create(zip_path)?;
    let mut zip = zip::ZipWriter::new(zip_file);
    let options = SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored);
    zip.start_file("config.json", options)?;
    zip.write_all(&std::fs::read(&config_path)?)?;
    if database_path.exists() {
        zip.start_file("history.db", options)?;
        zip.write_all(&std::fs::read(&database_path)?)?;
    }
    if plugin_path.exists() {
        for entry in WalkDir::new(plugin_path) {
            let entry = entry?;
            let path = entry.path();
            let file_name = match path.strip_prefix(&config_dir_path)?.to_str() {
                Some(v) => v,
                None => return Err(Error::Error("Strip Prefix Error".into())),
            };
            if path.is_file() {
                info!("adding file {path:?} as {file_name:?} ...");
                zip.start_file(file_name, options)?;
                zip.write_all(&std::fs::read(entry.path())?)?;
            }
        }
    }
    zip.finish()?;
    Ok(())
}

/// 打包并上传到 `client` 所指目录下的 `{name}`。
///
/// client 由调用方传入（它通常已经建好并 mkcol 过），`zip_path` 也由调用方指定：
/// 手动备份用 archive.zip，自动备份用另一个名字，两边同时跑不会互相覆盖。
async fn webdav_put(
    client: &reqwest_dav::Client,
    name: &str,
    zip_path: &std::path::Path,
) -> Result<(), Error> {
    create_backup_zip(zip_path)?;
    let result = client
        .put(&format!("/{}", name), std::fs::read(zip_path)?)
        .await
        .map_err(|e| Error::Error(format!("WebDav Put Error: {}", e).into()));
    // 传完就删。这个 zip 是打给上传用的中间产物，留在配置目录里只是白占磁盘 ——
    // 它用 Stored 不压缩，体积等于 config.json + history.db + plugins 之和。
    // 失败也删：下一轮会重新打包，留着旧的反而容易被误当成有效备份。
    let _ = std::fs::remove_file(zip_path);
    result
}

/// 连接 `{url}/{folder}`，列出其中的 zip 备份并返回最新一个的文件名。
/// 供老用户迁移复用（folder 可指向旧版 `pot-app` 文件夹）。
pub async fn webdav_latest_zip(
    url: &str,
    username: &str,
    password: &str,
    folder: &str,
) -> Result<Option<String>, Error> {
    let client = dav_client(url, username, password, Some(folder))?;
    let entities = client.list("/", Depth::Number(1)).await?;
    let latest = entities
        .into_iter()
        .filter_map(|entity| match entity {
            reqwest_dav::list_cmd::ListEntity::File(file) => Some(file),
            _ => None,
        })
        .filter(|file| file.href.ends_with(".zip"))
        .max_by_key(|file| file.last_modified)
        .and_then(|file| {
            file.href
                .rsplit('/')
                .next()
                .map(|name| name.to_string())
        });
    Ok(latest)
}

/// 从 `{url}/{folder}/{name}` 下载备份 zip 并解压到 `config_dir_path`。
/// `folder` 作为参数，让 Verto 的恢复（`verto`）与老用户迁移（`pot-app`）共用同一段逻辑。
pub async fn restore_from_webdav(
    url: &str,
    username: &str,
    password: &str,
    folder: &str,
    name: &str,
    config_dir_path: &std::path::Path,
) -> Result<(), Error> {
    let client = dav_client(url, username, password, Some(folder))?;
    let res = client.get(&format!("/{}", name)).await?;
    let data = res.bytes().await?;
    let zip_path = config_dir_path.join("archive.zip");

    let mut zip_file = std::fs::File::create(&zip_path)?;
    zip_file.write_all(&data)?;
    let mut zip_file = std::fs::File::open(&zip_path)?;
    let mut zip = ZipArchive::new(&mut zip_file)?;
    zip.extract(config_dir_path)?;
    Ok(())
}

#[tauri::command(async)]
pub async fn webdav(
    operate: &str,
    url: String,
    username: String,
    password: String,
    name: Option<String>,
) -> Result<String, Error> {
    // 先绑定再 await：`?` 的中间值若跨越 await 点会让整个 future 失去 Send，
    // 而 #[tauri::command] 要求 Send
    let root = dav_client(&url, &username, &password, None)?;
    root.mkcol(&format!("/{}", WEBDAV_FOLDER))
        .await
        .unwrap_or_default();
    let client = dav_client(&url, &username, &password, Some(WEBDAV_FOLDER))?;
    match operate {
        "list" => {
            let res = client.list("/", Depth::Number(1)).await?;
            let result = serde_json::to_string(&res)?;
            Ok(result)
        }
        "get" => {
            let config_dir_path = app_config_dir()?;
            restore_from_webdav(
                &url,
                &username,
                &password,
                WEBDAV_FOLDER,
                &name.unwrap(),
                &config_dir_path,
            )
            .await?;
            Ok("".to_string())
        }
        "put" => {
            let zip_path = app_config_dir()?.join("archive.zip");
            webdav_put(&client, &name.unwrap(), &zip_path).await?;
            Ok("".to_string())
        }

        "delete" => match client.delete(&format!("/{}", name.unwrap())).await {
            Ok(()) => return Ok("".to_string()),
            Err(e) => {
                return Err(Error::Error(format!("WebDav Delete Error: {}", e).into()));
            }
        },
        _ => {
            return Err(Error::Error(
                format!("WebDav Operate Error: {}", operate).into(),
            ));
        }
    }
}

#[tauri::command(async)]
pub async fn local(operate: &str, path: String) -> Result<String, Error> {
    match operate {
        "put" => {
            create_backup_zip(std::path::Path::new(&path))?;
            Ok("".to_string())
        }
        "get" => {
            let config_dir_path = app_config_dir()?;
            let mut zip_file = std::fs::File::open(&path)?;
            let mut zip = ZipArchive::new(&mut zip_file)?;
            zip.extract(config_dir_path)?;
            Ok("".to_string())
        }
        _ => {
            return Err(Error::Error(
                format!("Local Operate Error: {}", operate).into(),
            ));
        }
    }
}

// ============================ 自动备份 ============================
//
// 后台定时检查 config.json 的修改时间，变了就打包上传一次。放在 Rust 侧而不是前端：
// 前端定时器依赖窗口存在，而翻译窗口关掉就没了，设置窗口更是平时不开。
//
// 只支持 WebDav。aliyun 的备份流程（OAuth token、drive_id/upload_url 多步协商）整个
// 在前端 JS 里，Rust 侧要重写一遍且 token 会过期；local 要弹文件对话框选路径，本身
// 就没法无人值守。这两种类型下自动备份直接跳过。

/// 记录上次成功备份时 config.json 的修改时间。
///
/// 单独存文件而不是写进 config.json：写配置会改 config.json 自己的 mtime，而 mtime
/// 正是触发备份的判据，会陷入「备份完→mtime 变了→又该备份」的死循环。
/// 这个文件也不会被打进备份 zip（zip 只收 config.json / history.db / plugins），
/// 所以恢复备份不会把它带回来。
const AUTO_BACKUP_STATE_FILE: &str = "auto_backup_state";

/// 自动备份用的临时 zip，和手动备份的 archive.zip 分开，两边同时跑不会互相覆盖。
const AUTO_BACKUP_ZIP: &str = "auto_archive.zip";

/// 开着时的心跳。到点与否都按这个节奏醒来，好让改小间隔能及时生效。
const AUTO_BACKUP_TICK: std::time::Duration = std::time::Duration::from_secs(60);

/// 关着时的心跳。自动备份默认关闭，这种情况下没必要每分钟醒来读一次配置，
/// 放慢到 5 分钟——代价只是开启后最多晚 5 分钟才进入正常节奏。
const AUTO_BACKUP_IDLE_TICK: std::time::Duration = std::time::Duration::from_secs(300);

/// 检查间隔的可选范围（分钟）。
const AUTO_BACKUP_INTERVAL_RANGE: std::ops::RangeInclusive<i64> = 1..=1440;

fn auto_backup_enabled() -> bool {
    crate::config::get("auto_backup_enable")
        .and_then(|v| v.as_bool())
        .unwrap_or(false)
}

/// 检查间隔，单位秒。每次用到都重读，改完设置不必重启。
fn auto_backup_interval() -> u64 {
    let minutes = crate::config::get("auto_backup_interval")
        .and_then(|v| v.as_i64())
        .unwrap_or(30)
        .clamp(
            *AUTO_BACKUP_INTERVAL_RANGE.start(),
            *AUTO_BACKUP_INTERVAL_RANGE.end(),
        );
    minutes as u64 * 60
}

/// config.json 当前的修改时间（unix 秒）。取不到返回 None，这一轮就跳过。
fn config_mtime() -> Option<u64> {
    let path = app_config_dir().ok()?.join("config.json");
    let modified = std::fs::metadata(path).ok()?.modified().ok()?;
    modified
        .duration_since(std::time::UNIX_EPOCH)
        .ok()
        .map(|d| d.as_secs())
}

fn read_last_backed_up_mtime() -> u64 {
    app_config_dir()
        .ok()
        .and_then(|dir| std::fs::read_to_string(dir.join(AUTO_BACKUP_STATE_FILE)).ok())
        .and_then(|s| s.trim().parse().ok())
        .unwrap_or(0)
}

fn write_last_backed_up_mtime(mtime: u64) {
    if let Ok(dir) = app_config_dir() {
        let _ = std::fs::write(dir.join(AUTO_BACKUP_STATE_FILE), mtime.to_string());
    }
}

/// 跑一次自动备份。返回 Ok(true) 表示确实上传了，Ok(false) 表示没到条件、跳过。
async fn run_auto_backup_once() -> Result<bool, Error> {
    let backup_type = crate::config::get("backup_type")
        .and_then(|v| v.as_str().map(str::to_string))
        .unwrap_or_else(|| "webdav".to_string());
    if backup_type != "webdav" {
        info!("Auto backup skipped: type {} not supported", backup_type);
        return Ok(false);
    }

    let mtime = match config_mtime() {
        Some(v) => v,
        None => return Ok(false),
    };
    // 首次运行时状态文件不存在，last 为 0，于是会先备份一次把基线建起来
    if mtime == read_last_backed_up_mtime() {
        return Ok(false);
    }

    let url = crate::config::get("webdav_url")
        .and_then(|v| v.as_str().map(str::to_string))
        .unwrap_or_default();
    let username = crate::config::get("webdav_username")
        .and_then(|v| v.as_str().map(str::to_string))
        .unwrap_or_default();
    let password = crate::config::get("webdav_password")
        .and_then(|v| v.as_str().map(str::to_string))
        .unwrap_or_default();
    if url.is_empty() || username.is_empty() || password.is_empty() {
        return Err(Error::Error("WebDav credentials not configured".into()));
    }

    // 沿用手动备份的命名风格，便于在同一个备份列表里混排查看；中间插 auto
    // 让用户一眼分得出哪些是自动传的。前缀对齐前端 osType 的取值。
    let os = match std::env::consts::OS {
        "macos" => "Darwin",
        "windows" => "Windows_NT",
        other => other,
    };
    let name = format!(
        "{}-auto-{}.zip",
        os,
        chrono::Local::now().format("%Y-%m-%d-%H-%M-%S")
    );
    let zip_path = app_config_dir()?.join(AUTO_BACKUP_ZIP);

    info!("Auto backup: config changed, uploading {}", name);
    let root = dav_client(&url, &username, &password, None)?;
    root.mkcol(&format!("/{}", WEBDAV_FOLDER))
        .await
        .unwrap_or_default();
    let client = dav_client(&url, &username, &password, Some(WEBDAV_FOLDER))?;
    webdav_put(&client, &name, &zip_path).await?;
    // 只有传成功才记账；失败保持旧值，下一轮会重试
    write_last_backed_up_mtime(mtime);
    info!("Auto backup finished: {}", name);
    Ok(true)
}

/// 启动后台自动备份线程。
pub fn start_auto_backup() {
    std::thread::spawn(|| {
        let mut elapsed = 0u64;
        loop {
            if !auto_backup_enabled() {
                elapsed = 0;
                std::thread::sleep(AUTO_BACKUP_IDLE_TICK);
                continue;
            }
            std::thread::sleep(AUTO_BACKUP_TICK);
            elapsed += AUTO_BACKUP_TICK.as_secs();
            if elapsed < auto_backup_interval() {
                continue;
            }
            elapsed = 0;

            if let Err(e) = tauri::async_runtime::block_on(run_auto_backup_once()) {
                // 只记日志不弹通知：网络抖动导致的偶发失败没必要打扰，
                // 而且没写状态文件，下一轮会自动重试
                log::warn!("Auto backup failed: {}", e);
            }
        }
    });
}

#[tauri::command(async)]
pub async fn aliyun(operate: &str, path: String, url: String) -> Result<String, Error> {
    match operate {
        "put" => {
            let _ = reqwest::Client::new()
                .put(&url)
                .body(std::fs::read(&path)?)
                .send()
                .await?;
            Ok("".to_string())
        }
        "get" => {
            let res = reqwest::Client::new().get(&url).send().await?;
            let data = res.bytes().await?;
            let config_dir_path = app_config_dir()?;
            let zip_path = config_dir_path.join("archive.zip");

            let mut zip_file = std::fs::File::create(&zip_path)?;
            zip_file.write_all(&data)?;
            let mut zip_file = std::fs::File::open(&zip_path)?;
            let mut zip = ZipArchive::new(&mut zip_file)?;
            zip.extract(config_dir_path)?;
            Ok("".to_string())
        }
        _ => {
            return Err(Error::Error(
                format!("Local Operate Error: {}", operate).into(),
            ));
        }
    }
}
