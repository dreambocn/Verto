use crate::config::get_or_init_str;
use crate::window::{input_translate, ocr_recognize, ocr_translate, selection_translate};
use crate::APP;
use log::{info, warn};
use tauri::AppHandle;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

fn register<F>(app_handle: &AppHandle, name: &str, handler: F, key: &str) -> Result<(), String>
where
    F: Fn() + Send + Sync + 'static,
{
    let hotkey = {
        if key.is_empty() {
            get_or_init_str(name, "")
        } else {
            key.to_string()
        }
    };

    if !hotkey.is_empty() {
        match app_handle.global_shortcut().on_shortcut(
            hotkey.as_str(),
            move |_app, _shortcut, event| {
                if event.state == ShortcutState::Pressed {
                    handler();
                }
            },
        ) {
            Ok(()) => {
                info!("Registered global shortcut: {} for {}", hotkey, name);
            }
            Err(e) => {
                warn!("Failed to register global shortcut: {} {:?}", hotkey, e);
                return Err(e.to_string());
            }
        };
    }
    Ok(())
}

/// 热键名 → 处理函数。三处枚举（按名注册、"all"、前端改键）原来各写一遍，
/// 加一个热键要改三处，漏掉 "all" 那一处的话热键只有在设置页重新注册后才生效，
/// 而这种缺失没有任何测试挡得住。
const SHORTCUTS: [(&str, fn()); 4] = [
    ("hotkey_selection_translate", selection_translate),
    ("hotkey_input_translate", input_translate),
    ("hotkey_ocr_recognize", ocr_recognize),
    ("hotkey_ocr_translate", ocr_translate),
];

// Register global shortcuts
pub fn register_shortcut(shortcut: &str) -> Result<(), String> {
    let app_handle = APP.get().unwrap();
    for (name, handler) in SHORTCUTS {
        if shortcut == "all" || shortcut == name {
            register(app_handle, name, handler, "")?;
        }
    }
    Ok(())
}

#[tauri::command]
pub fn register_shortcut_by_frontend(name: &str, shortcut: &str) -> Result<(), String> {
    let app_handle = APP.get().unwrap();
    if let Some((name, handler)) = SHORTCUTS.iter().find(|(n, _)| *n == name) {
        register(app_handle, name, *handler, shortcut)?;
    }
    Ok(())
}
