use crate::{error::Error, APP};
use dirs::config_dir;
use log::info;
use serde_json::{json, Value};
use std::sync::Arc;
use tauri::{Manager, Wry};
use tauri_plugin_store::{Store, StoreExt};

pub struct StoreWrapper(pub Arc<Store<Wry>>);

pub fn init_config(app: &mut tauri::App) {
    let config_path = config_dir().unwrap();
    let config_path = config_path.join(app.config().identifier.clone());
    let config_path = config_path.join("config.json");
    info!("Load config from: {:?}", config_path);
    let store = app.store(config_path).unwrap();
    app.manage(StoreWrapper(store));
}

/// 在后台剔除配置里已经失效的服务实例（插件被卸载等）。
///
/// 要扫四个插件目录（read_dir，还会 remove_dir_all 掉不合规的旧插件），是 setup 里最重
/// 的同步 IO，而它跟首帧、跟热键可用性都无关，所以丢后台。
///
/// 代价：清理结果落盘晚于前端读配置快照，那一瞬间开出的窗口可能还列着已经卸载的插件
/// 服务。清理会写 config.json，前端的 watch 收到变更后会重载快照，最终一致；且只在
/// 「刚删过插件目录」这一次启动出现。
pub fn warm_service_availability() {
    std::thread::spawn(|| {
        let _ = check_service_available();
    });
}

fn check_available(list: Vec<String>, builtin: Vec<&str>, plugin: Vec<String>, key: &str) {
    let origin_length = list.len();
    let mut new_list = list.clone();
    for service in list {
        let name = service.split("@").collect::<Vec<&str>>()[0];
        let mut is_available = true;
        if name.starts_with("plugin") {
            if !plugin.contains(&name.to_string()) {
                is_available = false;
            }
        } else {
            if !builtin.contains(&name) {
                is_available = false;
            }
        }
        if !is_available {
            new_list.retain(|x| x != &service);
        }
    }
    if new_list.len() != origin_length {
        set(key, new_list);
    }
}

pub fn check_service_available() -> Result<(), Error> {
    let builtin_recognize_list: Vec<&str> = vec![
        "baidu_ocr",
        "baidu_accurate_ocr",
        "baidu_img_ocr",
        "iflytek_ocr",
        "iflytek_intsig_ocr",
        "iflytek_latex_ocr",
        "qrcode",
        "simple_latex_ocr",
        "system",
        "tencent_ocr",
        "tencent_accurate_ocr",
        "tencent_img_ocr",
        "tesseract",
        "volcengine_ocr",
        "volcengine_multi_lang_ocr",
    ];
    let builtin_translate_list: Vec<&str> = vec![
        "alibaba",
        "baidu",
        "baidu_field",
        "bing",
        "bing_dict",
        "caiyun",
        "cambridge_dict",
        "chatglm",
        "deepl",
        "ecdict",
        "lingva",
        "geminipro",
        "niutrans",
        "ollama",
        "openai",
        "google",
        "tencent",
        "transmart",
        "volcengine",
        "yandex",
        "youdao",
    ];
    let builtin_tts_list: Vec<&str> = vec!["lingva_tts"];
    let builtin_collection_list: Vec<&str> = vec!["anki", "eudic"];

    let plugin_recognize_list: Vec<String> = get_plugin_list("recognize").unwrap_or_default();
    let plugin_translate_list: Vec<String> = get_plugin_list("translate").unwrap_or_default();
    let plugin_tts_list: Vec<String> = get_plugin_list("tts").unwrap_or_default();
    let plugin_collection_list: Vec<String> = get_plugin_list("collection").unwrap_or_default();
    if let Some(recognize_service_list) = get("recognize_service_list") {
        let recognize_service_list: Vec<String> = serde_json::from_value(recognize_service_list)?;
        check_available(
            recognize_service_list,
            builtin_recognize_list,
            plugin_recognize_list,
            "recognize_service_list",
        );
    }
    if let Some(translate_service_list) = get("translate_service_list") {
        let translate_service_list: Vec<String> = serde_json::from_value(translate_service_list)?;
        check_available(
            translate_service_list,
            builtin_translate_list,
            plugin_translate_list,
            "translate_service_list",
        );
    }
    if let Some(tts_service_list) = get("tts_service_list") {
        let tts_service_list: Vec<String> = serde_json::from_value(tts_service_list)?;
        check_available(
            tts_service_list,
            builtin_tts_list,
            plugin_tts_list,
            "tts_service_list",
        );
    }
    if let Some(collection_service_list) = get("collection_service_list") {
        let collection_service_list: Vec<String> = serde_json::from_value(collection_service_list)?;
        check_available(
            collection_service_list,
            builtin_collection_list,
            plugin_collection_list,
            "collection_service_list",
        );
    }
    Ok(())
}

pub fn get_plugin_list(plugin_type: &str) -> Option<Vec<String>> {
    let app_handle = APP.get().unwrap();
    let config_dir = dirs::config_dir()?;
    let config_dir = config_dir.join(app_handle.config().identifier.clone());
    let plugin_dir = config_dir.join("plugins");
    let plugin_dir = plugin_dir.join(plugin_type);

    // dirs in plugin_dir
    let mut plugin_list = vec![];
    if plugin_dir.exists() {
        let read_dir = std::fs::read_dir(plugin_dir).ok()?;
        for entry in read_dir {
            let entry = entry.ok()?;

            if entry.path().is_dir() {
                let name = entry.file_name().to_str()?.to_string();
                if name.starts_with("plugin") {
                    plugin_list.push(name);
                } else {
                    // Remove old plugin
                    let _ = std::fs::remove_dir_all(entry.path());
                }
            }
        }
    }
    Some(plugin_list)
}

pub fn get(key: &str) -> Option<Value> {
    let state = APP.get().unwrap().state::<StoreWrapper>();
    state.0.get(key)
}

/// 读配置；缺失时写入默认值并返回它。
///
/// 这三个 helper 收敛的是散在 11 处的同一段 6 行 match。原来每处都写
/// `v.as_str().unwrap()`，配置里那一项万一是别的类型就直接 panic ——
/// 收到一处之后顺带改成回落到默认值：用户手改坏了 config.json 不该让应用起不来。
pub fn get_or_init_str(key: &str, default: &str) -> String {
    match get(key).as_ref().and_then(Value::as_str) {
        Some(v) => v.to_string(),
        None => {
            set(key, default);
            default.to_string()
        }
    }
}

pub fn get_or_init_i64(key: &str, default: i64) -> i64 {
    match get(key).as_ref().and_then(Value::as_i64) {
        Some(v) => v,
        None => {
            set(key, default);
            default
        }
    }
}

pub fn get_or_init_bool(key: &str, default: bool) -> bool {
    match get(key).as_ref().and_then(Value::as_bool) {
        Some(v) => v,
        None => {
            set(key, default);
            default
        }
    }
}

pub fn set<T: serde::ser::Serialize>(key: &str, value: T) {
    let state = APP.get().unwrap().state::<StoreWrapper>();
    state.0.set(key.to_string(), json!(value));
    state.0.save().unwrap();
}

/// 整份 config.json 被外部替换（备份恢复、老用户迁移）之后必须走这一步，然后重启。
///
/// 两件事都做不了增量：
/// 1. 退出时 store 插件会把内存内容整体写回磁盘，不先 reload 的话恢复结果会被恢复前的
///    内存 store 覆盖掉 —— 拖一次翻译窗口触发的几何回写就足以让恢复静默失效。
/// 2. 托盘菜单、全局热键、代理、剪贴板监听都是启动时按配置一次性建好的，Rust 侧没有
///    重建通路（托盘只有前端改语言/自动复制时才会重建，见 tray::update_tray）。
///    恢复的是整份配置，逐项热更新既漏且脆，重启一次是唯一能保证全部对齐的做法。
///
/// 调用方注意：`app.restart()` 不返回，前端那次 invoke 的 Promise 永远不会 resolve，
/// 所以提示必须在调用**之前**弹出来（见 WebDavModal / Backup 的用法）。
pub fn reload_store_and_restart() -> Result<(), Error> {
    let app = match APP.get() {
        Some(v) => v,
        None => return Err(Error::Error("App handle not initialized".into())),
    };
    if let Err(e) = app.state::<StoreWrapper>().0.reload() {
        log::warn!("Reload store before restart failed: {}", e);
    }
    info!("Config replaced, restarting app");
    app.restart()
}

pub fn is_first_run() -> bool {
    let state = APP.get().unwrap().state::<StoreWrapper>();
    state.0.is_empty()
}
