use crate::blocking::in_place;
use crate::config::get;
use crate::config::StoreWrapper;
use crate::error::Error;
use crate::window::wait_for_selection_settled;
use crate::StringWrapper;
use crate::APP;
use log::{error, info};
use serde_json::{json, Value};
use std::io::Read;
use tauri::Manager;

// 关于 `#[tauri::command]` 与 `#[tauri::command(async)]`
//
// 不带 async 的同步命令由宏展开成 body_blocking，在 IPC handler 线程里内联执行；
// macOS 上 WKWebView 的 script message handler 就在主线程，所以这类命令是**在 UI
// 线程上跑的**（实测 font_list 得到 on_main=true）。
// 给同步函数加上 `(async)` 属性能把它挪下 UI 线程，但**挪到的是 tokio worker，不是
// 阻塞线程池** —— 宏只是把函数体包进 `respond_async_serialized(async move { .. })`，
// tracing 里那个 `sync_threadpool` 只是标签。worker 数量等于 CPU 核数，所以真正会
// 阻塞几百毫秒以上的函数体还要再用 `blocking::in_place` 把 worker 让出去，
// 否则双核机器上两个慢命令就能把整条 IPC 通道堵住（详见 src/blocking.rs）。
//
// 所以：解码编码图片、起子进程、解压、枚举系统字体这类有实际耗时的命令一律带
// `(async)` + `blocking::in_place`；只读一个 Mutex / 设个环境变量这种纳秒级的保持
// 同步，省一次线程调度。

/// 取待翻译文本。前端启动时会主动调一次做兜底 —— 而窗口冷启动时 `emit("new_text")`
/// 必然早于前端挂上 listener（前端要 2~3 秒），所以这次调用其实是翻译窗口真正的数据
/// 通路，事件只对复用中的窗口有效。
///
/// 因此必须先等在途的取词落定（划词翻译与建窗并行，见 window::selection_translate），
/// 否则返回的是一个马上就会被覆盖的值，而覆盖它的那个事件早已丢失。
///
/// 带 `(async)`：等待会阻塞，不能占 UI 线程（见文件顶部关于 command 属性的说明）。
#[tauri::command(async)]
pub fn get_text(state: tauri::State<StringWrapper>) -> String {
    in_place(|| {
        wait_for_selection_settled();
        state.0.lock().unwrap().to_string()
    })
}

#[tauri::command]
pub fn reload_store() {
    let state = APP.get().unwrap().state::<StoreWrapper>();
    state.0.reload().unwrap();
}

#[tauri::command(async)]
pub fn cut_image(left: u32, top: u32, width: u32, height: u32, app_handle: tauri::AppHandle) {
    in_place(|| cut_image_inner(left, top, width, height, app_handle))
}

fn cut_image_inner(left: u32, top: u32, width: u32, height: u32, app_handle: tauri::AppHandle) {
    use dirs::cache_dir;
    use image::GenericImage;
    info!("Cut image: {}x{}+{}+{}", width, height, left, top);
    let mut app_cache_dir_path = cache_dir().expect("Get Cache Dir Failed");
    app_cache_dir_path.push(&app_handle.config().identifier);
    app_cache_dir_path.push("pot_screenshot.png");
    if !app_cache_dir_path.exists() {
        return;
    }
    let mut img = match image::open(&app_cache_dir_path) {
        Ok(v) => v,
        Err(e) => {
            error!("{:?}", e.to_string());
            return;
        }
    };
    let img2 = img.sub_image(left, top, width, height);
    app_cache_dir_path.pop();
    app_cache_dir_path.push("pot_screenshot_cut.png");
    match img2.to_image().save(&app_cache_dir_path) {
        Ok(_) => {}
        Err(e) => {
            error!("{:?}", e.to_string());
        }
    }
}

#[tauri::command(async)]
pub fn get_base64(app_handle: tauri::AppHandle) -> String {
    in_place(|| get_base64_inner(app_handle))
}

fn get_base64_inner(app_handle: tauri::AppHandle) -> String {
    use base64::{engine::general_purpose, Engine as _};
    use dirs::cache_dir;
    use std::fs::File;
    use std::io::Read;
    let mut app_cache_dir_path = cache_dir().expect("Get Cache Dir Failed");
    app_cache_dir_path.push(&app_handle.config().identifier);
    app_cache_dir_path.push("pot_screenshot_cut.png");
    if !app_cache_dir_path.exists() {
        return "".to_string();
    }
    let mut file = File::open(app_cache_dir_path).unwrap();
    let mut vec = Vec::new();
    match file.read_to_end(&mut vec) {
        Ok(_) => {}
        Err(e) => {
            error!("{:?}", e.to_string());
            return "".to_string();
        }
    }
    let base64 = general_purpose::STANDARD.encode(&vec);
    base64.replace("\r\n", "")
}

#[tauri::command(async)]
pub fn copy_img(app_handle: tauri::AppHandle, width: usize, height: usize) -> Result<(), Error> {
    in_place(|| copy_img_inner(app_handle, width, height))
}

fn copy_img_inner(app_handle: tauri::AppHandle, width: usize, height: usize) -> Result<(), Error> {
    use arboard::{Clipboard, ImageData};
    use dirs::cache_dir;
    use image::ImageReader;
    use std::borrow::Cow;

    let mut app_cache_dir_path = cache_dir().expect("Get Cache Dir Failed");
    app_cache_dir_path.push(&app_handle.config().identifier);
    app_cache_dir_path.push("pot_screenshot_cut.png");
    let data = ImageReader::open(app_cache_dir_path)?.decode()?;

    let img = ImageData {
        width,
        height,
        bytes: Cow::from(data.as_bytes()),
    };
    let result = Clipboard::new()?.set_image(img)?;
    Ok(result)
}

#[tauri::command]
pub fn set_proxy() -> Result<bool, ()> {
    let host = match get("proxy_host") {
        Some(v) => v.as_str().unwrap().to_string(),
        None => return Err(()),
    };
    let port = match get("proxy_port") {
        Some(v) => v.as_i64().unwrap(),
        None => return Err(()),
    };
    let no_proxy = match get("no_proxy") {
        Some(v) => v.as_str().unwrap().to_string(),
        None => return Err(()),
    };
    let proxy = format!("http://{}:{}", host, port);

    std::env::set_var("http_proxy", &proxy);
    std::env::set_var("https_proxy", &proxy);
    std::env::set_var("all_proxy", &proxy);
    std::env::set_var("no_proxy", &no_proxy);
    Ok(true)
}

#[tauri::command]
pub fn unset_proxy() -> Result<bool, ()> {
    std::env::remove_var("http_proxy");
    std::env::remove_var("https_proxy");
    std::env::remove_var("all_proxy");
    std::env::remove_var("no_proxy");
    Ok(true)
}

#[tauri::command(async)]
pub fn install_plugin(path_list: Vec<String>) -> Result<i32, Error> {
    in_place(|| install_plugin_inner(path_list))
}

fn install_plugin_inner(path_list: Vec<String>) -> Result<i32, Error> {
    let mut success_count = 0;

    for path in path_list {
        if !path.ends_with("potext") {
            continue;
        }
        let path = std::path::Path::new(&path);
        let file_name = path.file_name().unwrap().to_str().unwrap();
        let file_name = file_name.replace(".potext", "");
        if !file_name.starts_with("plugin") {
            return Err(Error::Error(
                "Invalid Plugin: file name must start with plugin".into(),
            ));
        }

        let mut zip = zip::ZipArchive::new(std::fs::File::open(path)?)?;
        #[allow(unused_mut)]
        let mut plugin_type: String;
        if let Ok(mut info) = zip.by_name("info.json") {
            let mut content = String::new();
            info.read_to_string(&mut content)?;
            let json: serde_json::Value = serde_json::from_str(&content)?;
            plugin_type = json["plugin_type"]
                .as_str()
                .ok_or(Error::Error("can't find plugin type in info.json".into()))?
                .to_string();
        } else {
            return Err(Error::Error("Invalid Plugin: miss info.json".into()));
        }
        if zip.by_name("main.js").is_err() {
            return Err(Error::Error("Invalid Plugin: miss main.js".into()));
        }
        let config_path = dirs::config_dir().unwrap();
        let config_path =
            config_path.join(APP.get().unwrap().config().identifier.clone());
        let config_path = config_path.join("plugins");
        let config_path = config_path.join(plugin_type);
        let plugin_path = config_path.join(file_name);
        std::fs::create_dir_all(&config_path)?;
        zip.extract(&plugin_path)?;

        success_count += 1;
    }
    Ok(success_count)
}

#[tauri::command(async)]
pub fn run_binary(
    plugin_type: String,
    plugin_name: String,
    cmd_name: String,
    args: Vec<String>,
) -> Result<Value, Error> {
    in_place(|| run_binary_inner(plugin_type, plugin_name, cmd_name, args))
}

fn run_binary_inner(
    plugin_type: String,
    plugin_name: String,
    cmd_name: String,
    args: Vec<String>,
) -> Result<Value, Error> {
    #[cfg(target_os = "windows")]
    use std::os::windows::process::CommandExt;
    use std::process::Command;

    let config_path = dirs::config_dir().unwrap();
    let config_path = config_path.join(APP.get().unwrap().config().identifier.clone());
    let config_path = config_path.join("plugins");
    let config_path = config_path.join(plugin_type);
    let plugin_path = config_path.join(plugin_name);

    #[cfg(target_os = "windows")]
    let mut cmd = Command::new(&cmd_name);
    #[cfg(target_os = "windows")]
    let cmd = cmd.creation_flags(0x08000000);
    #[cfg(not(target_os = "windows"))]
    let mut cmd = Command::new(&cmd_name);

    let output = cmd.args(args).current_dir(plugin_path).output()?;
    Ok(json!({
        "stdout": String::from_utf8_lossy(&output.stdout).to_string(),
        "stderr": String::from_utf8_lossy(&output.stderr).to_string(),
        "status": output.status.code().unwrap_or(-1),
    }))
}

#[tauri::command(async)]
pub fn font_list() -> Result<Vec<String>, Error> {
    in_place(|| {
        use font_kit::source::SystemSource;
        let source = SystemSource::new();

        Ok(source.all_families()?)
    })
}

/// 打开应用的日志 / 配置目录。
///
/// 不能让前端直接调 opener 的 `open_path`：`opener:allow-open-path` 不带任何预置
/// 作用域，路径需逐条配 scope 才放行，而 `opener:default` 只含 URL 相关权限。
/// 从 Rust 侧调不走 scope 校验，且路径完全由后端算出，前端只能在固定枚举里选。
#[tauri::command]
pub fn open_app_dir(app_handle: tauri::AppHandle, kind: &str) -> Result<(), Error> {
    use tauri_plugin_opener::OpenerExt;
    let dir = match kind {
        "log" => app_handle.path().app_log_dir()?,
        "config" => app_handle.path().app_config_dir()?,
        _ => return Err(Error::Error(format!("Unknown app dir: {}", kind).into())),
    };
    // 目录可能尚未被创建过（如还没写过日志），先建出来，否则系统会提示路径不存在
    std::fs::create_dir_all(&dir)?;
    let path = match dir.to_str() {
        Some(v) => v,
        None => return Err(Error::Error("App Dir Path Is Not Valid Utf-8".into())),
    };
    app_handle
        .opener()
        .open_path(path, None::<&str>)
        .map_err(|e| Error::Error(Box::new(e)))
}

#[tauri::command]
pub fn open_devtools(window: tauri::WebviewWindow) {
    if !window.is_devtools_open() {
        window.open_devtools();
    } else {
        window.close_devtools();
    }
}
