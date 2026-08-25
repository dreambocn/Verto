// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod backup;
mod blocking;
mod clipboard;
mod cmd;
mod config;
mod error;
mod hotkey;
mod lang_detect;
mod migrate;
mod paths;
mod screenshot;
mod server;
mod system_ocr;
mod tray;
mod updater;
mod window;

use backup::*;
use clipboard::*;
use cmd::*;
use config::*;
use hotkey::*;
use lang_detect::*;
use log::info;
use migrate::*;
use once_cell::sync::OnceCell;
use screenshot::screenshot;
use server::*;
use std::sync::Mutex;
use system_ocr::*;
use tauri::Manager;
use tauri_plugin_log::{Target, TargetKind};
use tauri_plugin_notification::NotificationExt;
use tray::*;
use updater::check_update;
use window::config_window;
use window::updater_window;

// Global AppHandle
pub static APP: OnceCell<tauri::AppHandle> = OnceCell::new();

// Text to be translated
pub struct StringWrapper(pub Mutex<String>);

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|_app, _argv, _cwd| {
            // 二次启动就是「用户想把应用叫出来」。原来只弹一条"已在运行"的通知就结束，
            // 配合下面 RunEvent::ExitRequested 里的 prevent_exit（关窗不退进程），在托盘
            // 不可见、全局热键又注册不上的桌面环境里（Linux/Wayland 上这两条兜底本来就
            // 都不可靠）用户会彻底失去入口，只能去 kill 进程。
            // config_window 自己处理新建与复用，并会把窗口带到最前。
            info!("Second instance launched, bringing the config window to front");
            config_window();
        }))
        .plugin(
            tauri_plugin_log::Builder::new()
                .targets([
                    Target::new(TargetKind::LogDir { file_name: None }),
                    Target::new(TargetKind::Stdout),
                ])
                // 插件默认放行到 Trace，实测日志里 tao / hyper / sqlx 的 TRACE 占了
                // 大半，每次建窗和每次翻译请求都在同步写盘。release 收到 Info，
                // 这几个话痨 target 再单独压到 Warn；debug 构建保留 Debug 便于排查。
                .level(if cfg!(debug_assertions) {
                    log::LevelFilter::Debug
                } else {
                    log::LevelFilter::Info
                })
                .level_for("tao", log::LevelFilter::Warn)
                .level_for("wry", log::LevelFilter::Warn)
                .level_for("hyper", log::LevelFilter::Warn)
                .level_for("hyper_util", log::LevelFilter::Warn)
                .level_for("reqwest", log::LevelFilter::Warn)
                .level_for("sqlx", log::LevelFilter::Warn)
                .build(),
        )
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec![]),
        ))
        .plugin(tauri_plugin_sql::Builder::default().build())
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_os::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            info!("============== Start App ==============");
            #[cfg(target_os = "macos")]
            {
                app.set_activation_policy(tauri::ActivationPolicy::Accessory);
                // 辅助功能权限查询要跨进程问系统，首次还会弹授权对话框。取词本来就跑在
                // 后台线程（见 window::selection_translate），这个检查没必要卡住 setup。
                std::thread::spawn(|| {
                    let trusted =
                        macos_accessibility_client::accessibility::application_is_trusted_with_prompt();
                    info!("MacOS Accessibility Trusted: {}", trusted);
                });
            }
            // Global AppHandle
            APP.get_or_init(|| app.handle().clone());
            // Init Config
            info!("Init Config Store");
            init_config(app);
            // Check First Run
            // 必须在前端写入默认配置之前记录，老用户迁移弹窗只在首启时自动触发
            let first_run = is_first_run();
            set_first_run(first_run);
            if first_run {
                // Open Config Window
                info!("First Run, opening config window");
                config_window();
            }
            app.manage(StringWrapper(Mutex::new("".to_string())));
            // 预热系统外观查询（求值要 fork 子进程），别让它压在第一次建窗上
            window::warm_theme_cache();
            // 后台剔除已失效的服务实例（要扫插件目录，是 setup 里最重的同步 IO）
            warm_service_availability();
            // Start http server
            start_server();
            // Register Global Shortcut
            //
            // 排在托盘之前：热键是主路径，托盘只是入口之一，先让热键可用。
            match register_shortcut("all") {
                Ok(()) => {}
                Err(e) => app
                    .notification()
                    .builder()
                    .title("Failed to register global shortcut")
                    .body(&e)
                    .icon("verto")
                    .show()
                    .unwrap(),
            }
            // Create Tray（按实际配置一次建成，见 tray::create_tray）
            create_tray(app.handle())?;
            // 预热截图窗口，省掉首次 OCR 的 WebView 冷启动（macOS 走 screencapture 无此窗口）
            window::precreate_screenshot_window();
            // 预热翻译窗口，省掉首次划词的 WebView 冷启动（仅「关窗行为 = 永久保留」时）
            window::precreate_translate_window();
            match get("proxy_enable") {
                Some(v) => {
                    if v.as_bool().unwrap() && get("proxy_host").map_or(false, |host| !host.as_str().unwrap().is_empty()) {
                        let _ = set_proxy();
                    }
                }
                None => {}
            }
            // Check Update
            check_update(app.handle().clone());
            // 本地检测引擎的语言模型首次加载要 630ms，init_lang_detect 内部丢后台线程预热，
            // 不占启动路径
            if let Some(engine) = get("translate_detect_engine") {
                if engine.as_str().unwrap() == "local" {
                    init_lang_detect();
                }
            }
            app.manage(ClipboardMonitorEnableWrapper(Mutex::new(
                clipboard_monitor_enabled().to_string(),
            )));
            start_clipboard_monitor(app.handle().clone());
            // 后台定时检查配置变更并上传备份（仅 WebDav，默认关闭）
            start_auto_backup();
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_text,
            cut_image,
            get_base64,
            copy_img,
            system_ocr,
            set_proxy,
            unset_proxy,
            run_binary,
            open_devtools,
            open_app_dir,
            register_shortcut_by_frontend,
            update_tray,
            updater_window,
            screenshot,
            lang_detect,
            webdav,
            local,
            install_plugin,
            font_list,
            aliyun,
            detect_legacy,
            migrate_legacy
        ])
        .build(tauri::generate_context!())
        .expect("error while running tauri application")
        // 窗口关闭不退出；托盘「退出」「重启」必须放行
        .run(|_app_handle, event| {
            if let tauri::RunEvent::ExitRequested { api, code, .. } = event {
                // code 为 None 表示由关闭窗口触发，保持后台常驻；
                // app.exit() / app.restart() 会带上 Some(code)，此时必须放行，
                // 否则托盘退出无效，进程常驻还会导致 macOS 权限授予后无法生效。
                if code.is_none() {
                    api.prevent_exit();
                }
            }
        });
}
