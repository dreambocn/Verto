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

/// 连接 `{url}/{folder}`，列出其中的 zip 备份并返回最新一个的文件名。
/// 供老用户迁移复用（folder 可指向旧版 `pot-app` 文件夹）。
pub async fn webdav_latest_zip(
    url: &str,
    username: &str,
    password: &str,
    folder: &str,
) -> Result<Option<String>, Error> {
    let client = ClientBuilder::new()
        .set_host(format!("{}/{}", url.trim_end_matches("/"), folder))
        .set_auth(Auth::Basic(username.to_string(), password.to_string()))
        .build()?;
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
    let client = ClientBuilder::new()
        .set_host(format!("{}/{}", url.trim_end_matches("/"), folder))
        .set_auth(Auth::Basic(username.to_string(), password.to_string()))
        .build()?;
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
    // build a client
    let client = ClientBuilder::new()
        .set_host(url.clone())
        .set_auth(Auth::Basic(username.clone(), password.clone()))
        .build()?;
    client
        .mkcol(&format!("/{}", WEBDAV_FOLDER))
        .await
        .unwrap_or_default();
    let client = ClientBuilder::new()
        .set_host(format!(
            "{}/{}",
            url.trim_end_matches("/"),
            WEBDAV_FOLDER
        ))
        .set_auth(Auth::Basic(username.clone(), password.clone()))
        .build()?;
    match operate {
        "list" => {
            let res = client.list("/", Depth::Number(1)).await?;
            let result = serde_json::to_string(&res)?;
            Ok(result)
        }
        "get" => {
            let mut config_dir_path = config_dir().unwrap();
            config_dir_path = config_dir_path.join("com.verto.desktop");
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
            let mut config_dir_path = match config_dir() {
                Some(v) => v,
                None => {
                    return Err(Error::Error("WebDav Get Config Dir Error".into()));
                }
            };
            config_dir_path = config_dir_path.join("com.verto.desktop");
            let zip_path = config_dir_path.join("archive.zip");
            let config_path = config_dir_path.join("config.json");
            let database_path = config_dir_path.join("history.db");
            let plugin_path = config_dir_path.join("plugins");

            let zip_file = std::fs::File::create(&zip_path)?;
            let mut zip = zip::ZipWriter::new(zip_file);
            let options =
                SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored);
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
                        None => return Err(Error::Error("WebDav Strip Prefix Error".into())),
                    };
                    if path.is_file() {
                        info!("adding file {path:?} as {file_name:?} ...");
                        zip.start_file(file_name, options)?;
                        zip.write_all(&std::fs::read(entry.path())?)?;
                    } else {
                        continue;
                    }
                }
            }

            zip.finish()?;
            match client
                .put(&format!("/{}", name.unwrap()), std::fs::read(&zip_path)?)
                .await
            {
                Ok(()) => return Ok("".to_string()),
                Err(e) => {
                    return Err(Error::Error(format!("WebDav Put Error: {}", e).into()));
                }
            }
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
            let mut config_dir_path = match config_dir() {
                Some(v) => v,
                None => {
                    return Err(Error::Error("WebDav Get Config Dir Error".into()));
                }
            };
            config_dir_path = config_dir_path.join("com.verto.desktop");
            let config_path = config_dir_path.join("config.json");
            let database_path = config_dir_path.join("history.db");
            let plugin_path = config_dir_path.join("plugins");

            let zip_file = std::fs::File::create(&path)?;
            let mut zip = zip::ZipWriter::new(zip_file);
            let options =
                SimpleFileOptions::default().compression_method(zip::CompressionMethod::Stored);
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
                    } else {
                        continue;
                    }
                }
            }

            zip.finish()?;
            Ok("".to_string())
        }
        "get" => {
            let mut config_dir_path = config_dir().unwrap();
            config_dir_path = config_dir_path.join("com.verto.desktop");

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
            let mut config_dir_path = config_dir().unwrap();
            config_dir_path = config_dir_path.join("com.verto.desktop");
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
