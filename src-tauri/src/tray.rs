use crate::clipboard::*;
use crate::config::{get, set};
use crate::window::config_window;
use crate::window::input_translate;
use crate::window::ocr_recognize;
use crate::window::ocr_translate;
use crate::window::updater_window;
use log::info;
use tauri::menu::{CheckMenuItemBuilder, Menu, MenuBuilder, MenuItemBuilder, SubmenuBuilder};
use tauri::tray::TrayIconBuilder;
use tauri::Emitter;
use tauri::Wry;
use tauri::{AppHandle, Manager};

// Create the tray icon (called once in setup)
pub fn create_tray(app: &AppHandle) -> tauri::Result<()> {
    let menu = tray_menu_en(app, false, "disable");
    // 加载专用托盘图标（原 config trayIcon 的行为）：macOS 用单色模板 tray.ico，
    // 否则用 icon.ico/png。用 default_window_icon 会把彩色 app 图标当模板渲染成实心方块。
    #[cfg(target_os = "macos")]
    let icon = tauri::image::Image::from_bytes(include_bytes!("../icons_mac/tray.ico"))?;
    #[cfg(target_os = "windows")]
    let icon = tauri::image::Image::from_bytes(include_bytes!("../icons/icon.ico"))?;
    #[cfg(target_os = "linux")]
    let icon = tauri::image::Image::from_bytes(include_bytes!("../icons/icon.png"))?;
    let _ = TrayIconBuilder::with_id("main")
        .icon(icon)
        // macOS 菜单栏按模板（单色）渲染
        .icon_as_template(cfg!(target_os = "macos"))
        // Windows 左键留给 on_tray_click（配置的点击动作）；macOS/Linux 保持左键弹菜单的平台惯例。
        // v2 tray-icon 默认左键即弹菜单，会导致 Windows 左键同时弹菜单 + 触发点击动作。
        .show_menu_on_left_click(cfg!(not(target_os = "windows")))
        .menu(&menu)
        .on_menu_event(|app, event| tray_event_handler(app, event.id().as_ref()))
        .on_tray_icon_event(|_tray, _event| {
            #[cfg(target_os = "windows")]
            {
                use tauri::tray::{MouseButton, MouseButtonState, TrayIconEvent};
                if let TrayIconEvent::Click {
                    button: MouseButton::Left,
                    button_state: MouseButtonState::Up,
                    ..
                } = _event
                {
                    on_tray_click();
                }
            }
        })
        .build(app)?;
    Ok(())
}

#[tauri::command]
pub fn update_tray(app_handle: tauri::AppHandle, mut language: String, mut copy_mode: String) {
    if language.is_empty() {
        language = match get("app_language") {
            Some(v) => v.as_str().unwrap().to_string(),
            None => {
                set("app_language", "en");
                "en".to_string()
            }
        };
    }
    if copy_mode.is_empty() {
        copy_mode = match get("translate_auto_copy") {
            Some(v) => v.as_str().unwrap().to_string(),
            None => {
                set("translate_auto_copy", "disable");
                "disable".to_string()
            }
        };
    }

    info!(
        "Update tray with language: {}, copy mode: {}",
        language, copy_mode
    );

    let enable_clipboard_monitor = match get("clipboard_monitor") {
        Some(v) => v.as_bool().unwrap(),
        None => {
            set("clipboard_monitor", false);
            false
        }
    };

    let menu = match language.as_str() {
        "en" => tray_menu_en(&app_handle, enable_clipboard_monitor, &copy_mode),
        "zh_cn" => tray_menu_zh_cn(&app_handle, enable_clipboard_monitor, &copy_mode),
        "zh_tw" => tray_menu_zh_tw(&app_handle, enable_clipboard_monitor, &copy_mode),
        "ja" => tray_menu_ja(&app_handle, enable_clipboard_monitor, &copy_mode),
        "ko" => tray_menu_ko(&app_handle, enable_clipboard_monitor, &copy_mode),
        "fr" => tray_menu_fr(&app_handle, enable_clipboard_monitor, &copy_mode),
        "de" => tray_menu_de(&app_handle, enable_clipboard_monitor, &copy_mode),
        "ru" => tray_menu_ru(&app_handle, enable_clipboard_monitor, &copy_mode),
        "pt_br" => tray_menu_pt_br(&app_handle, enable_clipboard_monitor, &copy_mode),
        "fa" => tray_menu_fa(&app_handle, enable_clipboard_monitor, &copy_mode),
        "uk" => tray_menu_uk(&app_handle, enable_clipboard_monitor, &copy_mode),
        _ => tray_menu_en(&app_handle, enable_clipboard_monitor, &copy_mode),
    };

    if let Some(tray) = app_handle.tray_by_id("main") {
        tray.set_menu(Some(menu)).unwrap();
        #[cfg(not(target_os = "linux"))]
        tray.set_tooltip(Some(format!("Verto {}", app_handle.package_info().version)))
            .unwrap();
    }
}

pub fn tray_event_handler(app: &AppHandle, id: &str) {
    match id {
        "input_translate" => on_input_translate_click(),
        "copy_source" => on_auto_copy_click(app, "source"),
        "clipboard_monitor" => on_clipboard_monitor_click(app),
        "copy_target" => on_auto_copy_click(app, "target"),
        "copy_source_target" => on_auto_copy_click(app, "source_target"),
        "copy_disable" => on_auto_copy_click(app, "disable"),
        "ocr_recognize" => on_ocr_recognize_click(),
        "ocr_translate" => on_ocr_translate_click(),
        "config" => on_config_click(),
        "check_update" => on_check_update_click(),
        "view_log" => on_view_log_click(app),
        "restart" => on_restart_click(app),
        "quit" => on_quit_click(app),
        _ => {}
    }
}

#[cfg(target_os = "windows")]
fn on_tray_click() {
    let event = match get("tray_click_event") {
        Some(v) => v.as_str().unwrap().to_string(),
        None => {
            set("tray_click_event", "config");
            "config".to_string()
        }
    };
    match event.as_str() {
        "config" => config_window(),
        "translate" => crate::window::input_translate(),
        "ocr_recognize" => crate::window::ocr_recognize(),
        "ocr_translate" => crate::window::ocr_translate(),
        "disable" => {}
        _ => config_window(),
    }
}
fn on_input_translate_click() {
    input_translate();
}
fn on_clipboard_monitor_click(app: &AppHandle) {
    let enable_clipboard_monitor = match get("clipboard_monitor") {
        Some(v) => v.as_bool().unwrap(),
        None => {
            set("clipboard_monitor", false);
            false
        }
    };
    let current = !enable_clipboard_monitor;
    // Update Config File
    set("clipboard_monitor", current);
    // Update State and Start Monitor
    let state = app.state::<ClipboardMonitorEnableWrapper>();
    state
        .0
        .lock()
        .unwrap()
        .replace_range(.., &current.to_string());
    if current {
        start_clipboard_monitor(app.clone());
    }
    // Update Tray Menu Status
    update_tray(app.clone(), "".to_string(), "".to_string());
}
fn on_auto_copy_click(app: &AppHandle, mode: &str) {
    info!("Set copy mode to: {}", mode);
    set("translate_auto_copy", mode);
    app.emit("translate_auto_copy_changed", mode).unwrap();
    update_tray(app.clone(), "".to_string(), mode.to_string());
}
fn on_ocr_recognize_click() {
    ocr_recognize();
}
fn on_ocr_translate_click() {
    ocr_translate();
}

fn on_config_click() {
    config_window();
}

fn on_check_update_click() {
    updater_window();
}
fn on_view_log_click(app: &AppHandle) {
    use tauri_plugin_opener::OpenerExt;
    let log_path = app.path().app_log_dir().unwrap();
    app.opener()
        .open_path(log_path.to_str().unwrap(), None::<&str>)
        .unwrap();
}
fn on_restart_click(app: &AppHandle) {
    info!("============== Restart App ==============");
    app.restart();
}
fn on_quit_click(app: &AppHandle) {
    use tauri_plugin_global_shortcut::GlobalShortcutExt;
    app.global_shortcut().unregister_all().unwrap();
    info!("============== Quit App ==============");
    app.exit(0);
}

fn tray_menu_en(app: &AppHandle, clipboard_monitor: bool, copy_mode: &str) -> Menu<Wry> {
    let input_translate = MenuItemBuilder::with_id("input_translate", "Input Translate")
        .build(app)
        .unwrap();
    let clipboard_monitor = CheckMenuItemBuilder::with_id("clipboard_monitor", "Clipboard Monitor")
        .checked(clipboard_monitor)
        .build(app)
        .unwrap();
    let copy_source = CheckMenuItemBuilder::with_id("copy_source", "Source")
        .checked(copy_mode == "source")
        .build(app)
        .unwrap();
    let copy_target = CheckMenuItemBuilder::with_id("copy_target", "Target")
        .checked(copy_mode == "target")
        .build(app)
        .unwrap();
    let copy_source_target = CheckMenuItemBuilder::with_id("copy_source_target", "Source+Target")
        .checked(copy_mode == "source_target")
        .build(app)
        .unwrap();
    let copy_disable = CheckMenuItemBuilder::with_id("copy_disable", "Disable")
        .checked(copy_mode == "disable")
        .build(app)
        .unwrap();
    let ocr_recognize = MenuItemBuilder::with_id("ocr_recognize", "OCR Recognize")
        .build(app)
        .unwrap();
    let ocr_translate = MenuItemBuilder::with_id("ocr_translate", "OCR Translate")
        .build(app)
        .unwrap();
    let config = MenuItemBuilder::with_id("config", "Config").build(app).unwrap();
    let check_update = MenuItemBuilder::with_id("check_update", "Check Update")
        .build(app)
        .unwrap();
    let view_log = MenuItemBuilder::with_id("view_log", "View Log")
        .build(app)
        .unwrap();
    let restart = MenuItemBuilder::with_id("restart", "Restart").build(app).unwrap();
    let quit = MenuItemBuilder::with_id("quit", "Quit").build(app).unwrap();
    let auto_copy = SubmenuBuilder::new(app, "Auto Copy")
        .item(&copy_source)
        .item(&copy_target)
        .item(&copy_source_target)
        .separator()
        .item(&copy_disable)
        .build()
        .unwrap();
    MenuBuilder::new(app)
        .item(&input_translate)
        .item(&clipboard_monitor)
        .item(&auto_copy)
        .separator()
        .item(&ocr_recognize)
        .item(&ocr_translate)
        .separator()
        .item(&config)
        .item(&check_update)
        .item(&view_log)
        .separator()
        .item(&restart)
        .item(&quit)
        .build()
        .unwrap()
}

fn tray_menu_zh_cn(app: &AppHandle, clipboard_monitor: bool, copy_mode: &str) -> Menu<Wry> {
    let input_translate = MenuItemBuilder::with_id("input_translate", "输入翻译")
        .build(app)
        .unwrap();
    let clipboard_monitor = CheckMenuItemBuilder::with_id("clipboard_monitor", "监听剪切板")
        .checked(clipboard_monitor)
        .build(app)
        .unwrap();
    let copy_source = CheckMenuItemBuilder::with_id("copy_source", "原文")
        .checked(copy_mode == "source")
        .build(app)
        .unwrap();
    let copy_target = CheckMenuItemBuilder::with_id("copy_target", "译文")
        .checked(copy_mode == "target")
        .build(app)
        .unwrap();
    let copy_source_target = CheckMenuItemBuilder::with_id("copy_source_target", "原文+译文")
        .checked(copy_mode == "source_target")
        .build(app)
        .unwrap();
    let copy_disable = CheckMenuItemBuilder::with_id("copy_disable", "关闭")
        .checked(copy_mode == "disable")
        .build(app)
        .unwrap();
    let ocr_recognize = MenuItemBuilder::with_id("ocr_recognize", "文字识别")
        .build(app)
        .unwrap();
    let ocr_translate = MenuItemBuilder::with_id("ocr_translate", "截图翻译")
        .build(app)
        .unwrap();
    let config = MenuItemBuilder::with_id("config", "偏好设置").build(app).unwrap();
    let check_update = MenuItemBuilder::with_id("check_update", "检查更新")
        .build(app)
        .unwrap();
    let view_log = MenuItemBuilder::with_id("view_log", "查看日志")
        .build(app)
        .unwrap();
    let restart = MenuItemBuilder::with_id("restart", "重启应用").build(app).unwrap();
    let quit = MenuItemBuilder::with_id("quit", "退出").build(app).unwrap();
    let auto_copy = SubmenuBuilder::new(app, "自动复制")
        .item(&copy_source)
        .item(&copy_target)
        .item(&copy_source_target)
        .separator()
        .item(&copy_disable)
        .build()
        .unwrap();
    MenuBuilder::new(app)
        .item(&input_translate)
        .item(&clipboard_monitor)
        .item(&auto_copy)
        .separator()
        .item(&ocr_recognize)
        .item(&ocr_translate)
        .separator()
        .item(&config)
        .item(&check_update)
        .item(&view_log)
        .separator()
        .item(&restart)
        .item(&quit)
        .build()
        .unwrap()
}

fn tray_menu_zh_tw(app: &AppHandle, clipboard_monitor: bool, copy_mode: &str) -> Menu<Wry> {
    let input_translate = MenuItemBuilder::with_id("input_translate", "輸入翻譯")
        .build(app)
        .unwrap();
    let clipboard_monitor = CheckMenuItemBuilder::with_id("clipboard_monitor", "偵聽剪貼簿")
        .checked(clipboard_monitor)
        .build(app)
        .unwrap();
    let copy_source = CheckMenuItemBuilder::with_id("copy_source", "原文")
        .checked(copy_mode == "source")
        .build(app)
        .unwrap();
    let copy_target = CheckMenuItemBuilder::with_id("copy_target", "譯文")
        .checked(copy_mode == "target")
        .build(app)
        .unwrap();
    let copy_source_target = CheckMenuItemBuilder::with_id("copy_source_target", "原文+譯文")
        .checked(copy_mode == "source_target")
        .build(app)
        .unwrap();
    let copy_disable = CheckMenuItemBuilder::with_id("copy_disable", "關閉")
        .checked(copy_mode == "disable")
        .build(app)
        .unwrap();
    let ocr_recognize = MenuItemBuilder::with_id("ocr_recognize", "文字識別")
        .build(app)
        .unwrap();
    let ocr_translate = MenuItemBuilder::with_id("ocr_translate", "截圖翻譯")
        .build(app)
        .unwrap();
    let config = MenuItemBuilder::with_id("config", "偏好設定").build(app).unwrap();
    let check_update = MenuItemBuilder::with_id("check_update", "檢查更新")
        .build(app)
        .unwrap();
    let view_log = MenuItemBuilder::with_id("view_log", "查看日誌")
        .build(app)
        .unwrap();
    let restart = MenuItemBuilder::with_id("restart", "重啓程式").build(app).unwrap();
    let quit = MenuItemBuilder::with_id("quit", "退出").build(app).unwrap();
    let auto_copy = SubmenuBuilder::new(app, "自動複製")
        .item(&copy_source)
        .item(&copy_target)
        .item(&copy_source_target)
        .separator()
        .item(&copy_disable)
        .build()
        .unwrap();
    MenuBuilder::new(app)
        .item(&input_translate)
        .item(&clipboard_monitor)
        .item(&auto_copy)
        .separator()
        .item(&ocr_recognize)
        .item(&ocr_translate)
        .separator()
        .item(&config)
        .item(&check_update)
        .item(&view_log)
        .separator()
        .item(&restart)
        .item(&quit)
        .build()
        .unwrap()
}

fn tray_menu_ja(app: &AppHandle, clipboard_monitor: bool, copy_mode: &str) -> Menu<Wry> {
    let input_translate = MenuItemBuilder::with_id("input_translate", "翻訳を入力")
        .build(app)
        .unwrap();
    let clipboard_monitor =
        CheckMenuItemBuilder::with_id("clipboard_monitor", "クリップボードを監視する")
            .checked(clipboard_monitor)
            .build(app)
            .unwrap();
    let copy_source = CheckMenuItemBuilder::with_id("copy_source", "原文")
        .checked(copy_mode == "source")
        .build(app)
        .unwrap();
    let copy_target = CheckMenuItemBuilder::with_id("copy_target", "訳文")
        .checked(copy_mode == "target")
        .build(app)
        .unwrap();
    let copy_source_target = CheckMenuItemBuilder::with_id("copy_source_target", "原文+訳文")
        .checked(copy_mode == "source_target")
        .build(app)
        .unwrap();
    let copy_disable = CheckMenuItemBuilder::with_id("copy_disable", "閉じる")
        .checked(copy_mode == "disable")
        .build(app)
        .unwrap();
    let ocr_recognize = MenuItemBuilder::with_id("ocr_recognize", "テキスト認識")
        .build(app)
        .unwrap();
    let ocr_translate = MenuItemBuilder::with_id("ocr_translate", "スクリーンショットの翻訳")
        .build(app)
        .unwrap();
    let config = MenuItemBuilder::with_id("config", "プリファレンス設定")
        .build(app)
        .unwrap();
    let check_update = MenuItemBuilder::with_id("check_update", "更新を確認する")
        .build(app)
        .unwrap();
    let view_log = MenuItemBuilder::with_id("view_log", "ログを見る")
        .build(app)
        .unwrap();
    let restart = MenuItemBuilder::with_id("restart", "アプリの再起動")
        .build(app)
        .unwrap();
    let quit = MenuItemBuilder::with_id("quit", "退出する").build(app).unwrap();
    let auto_copy = SubmenuBuilder::new(app, "自動コピー")
        .item(&copy_source)
        .item(&copy_target)
        .item(&copy_source_target)
        .separator()
        .item(&copy_disable)
        .build()
        .unwrap();
    MenuBuilder::new(app)
        .item(&input_translate)
        .item(&clipboard_monitor)
        .item(&auto_copy)
        .separator()
        .item(&ocr_recognize)
        .item(&ocr_translate)
        .separator()
        .item(&config)
        .item(&check_update)
        .item(&view_log)
        .separator()
        .item(&restart)
        .item(&quit)
        .build()
        .unwrap()
}

fn tray_menu_ko(app: &AppHandle, clipboard_monitor: bool, copy_mode: &str) -> Menu<Wry> {
    let input_translate = MenuItemBuilder::with_id("input_translate", "입력 번역")
        .build(app)
        .unwrap();
    let clipboard_monitor = CheckMenuItemBuilder::with_id("clipboard_monitor", "감청 전단판")
        .checked(clipboard_monitor)
        .build(app)
        .unwrap();
    let copy_source = CheckMenuItemBuilder::with_id("copy_source", "원문")
        .checked(copy_mode == "source")
        .build(app)
        .unwrap();
    let copy_target = CheckMenuItemBuilder::with_id("copy_target", "번역문")
        .checked(copy_mode == "target")
        .build(app)
        .unwrap();
    let copy_source_target = CheckMenuItemBuilder::with_id("copy_source_target", "원문+번역문")
        .checked(copy_mode == "source_target")
        .build(app)
        .unwrap();
    let copy_disable = CheckMenuItemBuilder::with_id("copy_disable", "닫기")
        .checked(copy_mode == "disable")
        .build(app)
        .unwrap();
    let ocr_recognize = MenuItemBuilder::with_id("ocr_recognize", "문자인식")
        .build(app)
        .unwrap();
    let ocr_translate = MenuItemBuilder::with_id("ocr_translate", "스크린샷 번역")
        .build(app)
        .unwrap();
    let config = MenuItemBuilder::with_id("config", "기본 설정").build(app).unwrap();
    let check_update = MenuItemBuilder::with_id("check_update", "업데이트 확인")
        .build(app)
        .unwrap();
    let view_log = MenuItemBuilder::with_id("view_log", "로그 보기")
        .build(app)
        .unwrap();
    let restart = MenuItemBuilder::with_id("restart", "응용 프로그램 다시 시작")
        .build(app)
        .unwrap();
    let quit = MenuItemBuilder::with_id("quit", "퇴출").build(app).unwrap();
    let auto_copy = SubmenuBuilder::new(app, "자동 복사")
        .item(&copy_source)
        .item(&copy_target)
        .item(&copy_source_target)
        .separator()
        .item(&copy_disable)
        .build()
        .unwrap();
    MenuBuilder::new(app)
        .item(&input_translate)
        .item(&clipboard_monitor)
        .item(&auto_copy)
        .separator()
        .item(&ocr_recognize)
        .item(&ocr_translate)
        .separator()
        .item(&config)
        .item(&check_update)
        .item(&view_log)
        .separator()
        .item(&restart)
        .item(&quit)
        .build()
        .unwrap()
}

fn tray_menu_fr(app: &AppHandle, clipboard_monitor: bool, copy_mode: &str) -> Menu<Wry> {
    let input_translate = MenuItemBuilder::with_id("input_translate", "Traduction d'entrée")
        .build(app)
        .unwrap();
    let clipboard_monitor =
        CheckMenuItemBuilder::with_id("clipboard_monitor", "Surveiller le presse-papiers")
            .checked(clipboard_monitor)
            .build(app)
            .unwrap();
    let copy_source = CheckMenuItemBuilder::with_id("copy_source", "Source")
        .checked(copy_mode == "source")
        .build(app)
        .unwrap();
    let copy_target = CheckMenuItemBuilder::with_id("copy_target", "Cible")
        .checked(copy_mode == "target")
        .build(app)
        .unwrap();
    let copy_source_target = CheckMenuItemBuilder::with_id("copy_source_target", "Source+Cible")
        .checked(copy_mode == "source_target")
        .build(app)
        .unwrap();
    let copy_disable = CheckMenuItemBuilder::with_id("copy_disable", "Désactiver")
        .checked(copy_mode == "disable")
        .build(app)
        .unwrap();
    let ocr_recognize = MenuItemBuilder::with_id("ocr_recognize", "Reconnaissance de texte")
        .build(app)
        .unwrap();
    let ocr_translate = MenuItemBuilder::with_id("ocr_translate", "Traduction d'image")
        .build(app)
        .unwrap();
    let config = MenuItemBuilder::with_id("config", "Paramètres").build(app).unwrap();
    let check_update = MenuItemBuilder::with_id("check_update", "Vérifier les mises à jour")
        .build(app)
        .unwrap();
    let view_log = MenuItemBuilder::with_id("view_log", "Voir le journal")
        .build(app)
        .unwrap();
    let restart = MenuItemBuilder::with_id("restart", "Redémarrer l'application")
        .build(app)
        .unwrap();
    let quit = MenuItemBuilder::with_id("quit", "Quitter").build(app).unwrap();
    let auto_copy = SubmenuBuilder::new(app, "Copier automatiquement")
        .item(&copy_source)
        .item(&copy_target)
        .item(&copy_source_target)
        .separator()
        .item(&copy_disable)
        .build()
        .unwrap();
    MenuBuilder::new(app)
        .item(&input_translate)
        .item(&clipboard_monitor)
        .item(&auto_copy)
        .separator()
        .item(&ocr_recognize)
        .item(&ocr_translate)
        .separator()
        .item(&config)
        .item(&check_update)
        .item(&view_log)
        .separator()
        .item(&restart)
        .item(&quit)
        .build()
        .unwrap()
}

fn tray_menu_de(app: &AppHandle, clipboard_monitor: bool, copy_mode: &str) -> Menu<Wry> {
    let input_translate = MenuItemBuilder::with_id("input_translate", "Eingabeübersetzung")
        .build(app)
        .unwrap();
    let clipboard_monitor =
        CheckMenuItemBuilder::with_id("clipboard_monitor", "Zwischenablage überwachen")
            .checked(clipboard_monitor)
            .build(app)
            .unwrap();
    let copy_source = CheckMenuItemBuilder::with_id("copy_source", "Quelle")
        .checked(copy_mode == "source")
        .build(app)
        .unwrap();
    let copy_target = CheckMenuItemBuilder::with_id("copy_target", "Ziel")
        .checked(copy_mode == "target")
        .build(app)
        .unwrap();
    let copy_source_target = CheckMenuItemBuilder::with_id("copy_source_target", "Quelle+Ziel")
        .checked(copy_mode == "source_target")
        .build(app)
        .unwrap();
    let copy_disable = CheckMenuItemBuilder::with_id("copy_disable", "Deaktivieren")
        .checked(copy_mode == "disable")
        .build(app)
        .unwrap();
    let ocr_recognize = MenuItemBuilder::with_id("ocr_recognize", "Texterkennung")
        .build(app)
        .unwrap();
    let ocr_translate = MenuItemBuilder::with_id("ocr_translate", "Bildübersetzung")
        .build(app)
        .unwrap();
    let config = MenuItemBuilder::with_id("config", "Einstellungen").build(app).unwrap();
    let check_update = MenuItemBuilder::with_id("check_update", "Auf Updates prüfen")
        .build(app)
        .unwrap();
    let view_log = MenuItemBuilder::with_id("view_log", "Protokoll anzeigen")
        .build(app)
        .unwrap();
    let restart = MenuItemBuilder::with_id("restart", "Anwendung neu starten")
        .build(app)
        .unwrap();
    let quit = MenuItemBuilder::with_id("quit", "Beenden").build(app).unwrap();
    let auto_copy = SubmenuBuilder::new(app, "Automatisch kopieren")
        .item(&copy_source)
        .item(&copy_target)
        .item(&copy_source_target)
        .separator()
        .item(&copy_disable)
        .build()
        .unwrap();
    MenuBuilder::new(app)
        .item(&input_translate)
        .item(&clipboard_monitor)
        .item(&auto_copy)
        .separator()
        .item(&ocr_recognize)
        .item(&ocr_translate)
        .separator()
        .item(&config)
        .item(&check_update)
        .item(&view_log)
        .separator()
        .item(&restart)
        .item(&quit)
        .build()
        .unwrap()
}

fn tray_menu_ru(app: &AppHandle, clipboard_monitor: bool, copy_mode: &str) -> Menu<Wry> {
    let input_translate = MenuItemBuilder::with_id("input_translate", "Ввод перевода")
        .build(app)
        .unwrap();
    let clipboard_monitor =
        CheckMenuItemBuilder::with_id("clipboard_monitor", "Следить за буфером обмена")
            .checked(clipboard_monitor)
            .build(app)
            .unwrap();
    let copy_source = CheckMenuItemBuilder::with_id("copy_source", "Источник")
        .checked(copy_mode == "source")
        .build(app)
        .unwrap();
    let copy_target = CheckMenuItemBuilder::with_id("copy_target", "Цель")
        .checked(copy_mode == "target")
        .build(app)
        .unwrap();
    let copy_source_target = CheckMenuItemBuilder::with_id("copy_source_target", "Источник+Цель")
        .checked(copy_mode == "source_target")
        .build(app)
        .unwrap();
    let copy_disable = CheckMenuItemBuilder::with_id("copy_disable", "Отключить")
        .checked(copy_mode == "disable")
        .build(app)
        .unwrap();
    let ocr_recognize = MenuItemBuilder::with_id("ocr_recognize", "Распознавание текста")
        .build(app)
        .unwrap();
    let ocr_translate = MenuItemBuilder::with_id("ocr_translate", "Перевод изображения")
        .build(app)
        .unwrap();
    let config = MenuItemBuilder::with_id("config", "Настройки").build(app).unwrap();
    let check_update = MenuItemBuilder::with_id("check_update", "Проверить обновления")
        .build(app)
        .unwrap();
    let view_log = MenuItemBuilder::with_id("view_log", "Просмотр журнала")
        .build(app)
        .unwrap();
    let restart = MenuItemBuilder::with_id("restart", "Перезапустить приложение")
        .build(app)
        .unwrap();
    let quit = MenuItemBuilder::with_id("quit", "Выход").build(app).unwrap();
    let auto_copy = SubmenuBuilder::new(app, "Автоматическое копирование")
        .item(&copy_source)
        .item(&copy_target)
        .item(&copy_source_target)
        .separator()
        .item(&copy_disable)
        .build()
        .unwrap();
    MenuBuilder::new(app)
        .item(&input_translate)
        .item(&clipboard_monitor)
        .item(&auto_copy)
        .separator()
        .item(&ocr_recognize)
        .item(&ocr_translate)
        .separator()
        .item(&config)
        .item(&check_update)
        .item(&view_log)
        .separator()
        .item(&restart)
        .item(&quit)
        .build()
        .unwrap()
}

fn tray_menu_fa(app: &AppHandle, clipboard_monitor: bool, copy_mode: &str) -> Menu<Wry> {
    let input_translate = MenuItemBuilder::with_id("input_translate", "متن").build(app).unwrap();
    let clipboard_monitor =
        CheckMenuItemBuilder::with_id("clipboard_monitor", "گوش دادن به تخته برش")
            .checked(clipboard_monitor)
            .build(app)
            .unwrap();
    let copy_source = CheckMenuItemBuilder::with_id("copy_source", "منبع")
        .checked(copy_mode == "source")
        .build(app)
        .unwrap();
    let copy_target = CheckMenuItemBuilder::with_id("copy_target", "هدف")
        .checked(copy_mode == "target")
        .build(app)
        .unwrap();
    let copy_source_target = CheckMenuItemBuilder::with_id("copy_source_target", "منبع + هدف")
        .checked(copy_mode == "source_target")
        .build(app)
        .unwrap();
    let copy_disable = CheckMenuItemBuilder::with_id("copy_disable", "متن")
        .checked(copy_mode == "disable")
        .build(app)
        .unwrap();
    let ocr_recognize = MenuItemBuilder::with_id("ocr_recognize", "تشخیص متن")
        .build(app)
        .unwrap();
    let ocr_translate = MenuItemBuilder::with_id("ocr_translate", "ترجمه عکس")
        .build(app)
        .unwrap();
    let config = MenuItemBuilder::with_id("config", "تنظیمات ترجیح").build(app).unwrap();
    let check_update = MenuItemBuilder::with_id("check_update", "بررسی بروزرسانی")
        .build(app)
        .unwrap();
    let view_log = MenuItemBuilder::with_id("view_log", "مشاهده گزارشات")
        .build(app)
        .unwrap();
    let restart = MenuItemBuilder::with_id("restart", "راه‌اندازی مجدد برنامه")
        .build(app)
        .unwrap();
    let quit = MenuItemBuilder::with_id("quit", "خروج").build(app).unwrap();
    let auto_copy = SubmenuBuilder::new(app, "کپی خودکار")
        .item(&copy_source)
        .item(&copy_target)
        .item(&copy_source_target)
        .separator()
        .item(&copy_disable)
        .build()
        .unwrap();
    MenuBuilder::new(app)
        .item(&input_translate)
        .item(&clipboard_monitor)
        .item(&auto_copy)
        .separator()
        .item(&ocr_recognize)
        .item(&ocr_translate)
        .separator()
        .item(&config)
        .item(&check_update)
        .item(&view_log)
        .separator()
        .item(&restart)
        .item(&quit)
        .build()
        .unwrap()
}

fn tray_menu_pt_br(app: &AppHandle, clipboard_monitor: bool, copy_mode: &str) -> Menu<Wry> {
    let input_translate = MenuItemBuilder::with_id("input_translate", "Traduzir Entrada")
        .build(app)
        .unwrap();
    let clipboard_monitor =
        CheckMenuItemBuilder::with_id("clipboard_monitor", "Monitorando a área de transferência")
            .checked(clipboard_monitor)
            .build(app)
            .unwrap();
    let copy_source = CheckMenuItemBuilder::with_id("copy_source", "Origem")
        .checked(copy_mode == "source")
        .build(app)
        .unwrap();
    let copy_target = CheckMenuItemBuilder::with_id("copy_target", "Destino")
        .checked(copy_mode == "target")
        .build(app)
        .unwrap();
    let copy_source_target = CheckMenuItemBuilder::with_id("copy_source_target", "Origem+Destino")
        .checked(copy_mode == "source_target")
        .build(app)
        .unwrap();
    let copy_disable = CheckMenuItemBuilder::with_id("copy_disable", "Desabilitar")
        .checked(copy_mode == "disable")
        .build(app)
        .unwrap();
    let ocr_recognize = MenuItemBuilder::with_id("ocr_recognize", "Reconhecimento de Texto")
        .build(app)
        .unwrap();
    let ocr_translate = MenuItemBuilder::with_id("ocr_translate", "Tradução de Imagem")
        .build(app)
        .unwrap();
    let config = MenuItemBuilder::with_id("config", "Configurações").build(app).unwrap();
    let check_update = MenuItemBuilder::with_id("check_update", "Checar por Atualização")
        .build(app)
        .unwrap();
    let view_log = MenuItemBuilder::with_id("view_log", "Exibir Registro")
        .build(app)
        .unwrap();
    let restart = MenuItemBuilder::with_id("restart", "Reiniciar aplicativo")
        .build(app)
        .unwrap();
    let quit = MenuItemBuilder::with_id("quit", "Sair").build(app).unwrap();
    let auto_copy = SubmenuBuilder::new(app, "Copiar Automaticamente")
        .item(&copy_source)
        .item(&copy_target)
        .item(&copy_source_target)
        .separator()
        .item(&copy_disable)
        .build()
        .unwrap();
    MenuBuilder::new(app)
        .item(&input_translate)
        .item(&clipboard_monitor)
        .item(&auto_copy)
        .separator()
        .item(&ocr_recognize)
        .item(&ocr_translate)
        .separator()
        .item(&config)
        .item(&check_update)
        .item(&view_log)
        .separator()
        .item(&restart)
        .item(&quit)
        .build()
        .unwrap()
}

fn tray_menu_uk(app: &AppHandle, clipboard_monitor: bool, copy_mode: &str) -> Menu<Wry> {
    let input_translate = MenuItemBuilder::with_id("input_translate", "Введення перекладу")
        .build(app)
        .unwrap();
    let clipboard_monitor =
        CheckMenuItemBuilder::with_id("clipboard_monitor", "Стежити за буфером обміну")
            .checked(clipboard_monitor)
            .build(app)
            .unwrap();
    let copy_source = CheckMenuItemBuilder::with_id("copy_source", "Джерело")
        .checked(copy_mode == "source")
        .build(app)
        .unwrap();
    let copy_target = CheckMenuItemBuilder::with_id("copy_target", "Мета")
        .checked(copy_mode == "target")
        .build(app)
        .unwrap();
    let copy_source_target = CheckMenuItemBuilder::with_id("copy_source_target", "Джерело+Мета")
        .checked(copy_mode == "source_target")
        .build(app)
        .unwrap();
    let copy_disable = CheckMenuItemBuilder::with_id("copy_disable", "Відключивши")
        .checked(copy_mode == "disable")
        .build(app)
        .unwrap();
    let ocr_recognize = MenuItemBuilder::with_id("ocr_recognize", "Розпізнавання тексту")
        .build(app)
        .unwrap();
    let ocr_translate = MenuItemBuilder::with_id("ocr_translate", "Переклад зображення")
        .build(app)
        .unwrap();
    let config = MenuItemBuilder::with_id("config", "Настройка").build(app).unwrap();
    let check_update = MenuItemBuilder::with_id("check_update", "Перевірити оновлення")
        .build(app)
        .unwrap();
    let view_log = MenuItemBuilder::with_id("view_log", "Перегляд журналу")
        .build(app)
        .unwrap();
    let restart = MenuItemBuilder::with_id("restart", "Перезапустити додаток")
        .build(app)
        .unwrap();
    let quit = MenuItemBuilder::with_id("quit", "Вихід").build(app).unwrap();
    let auto_copy = SubmenuBuilder::new(app, "Автоматичне копіювання")
        .item(&copy_source)
        .item(&copy_target)
        .item(&copy_source_target)
        .separator()
        .item(&copy_disable)
        .build()
        .unwrap();
    MenuBuilder::new(app)
        .item(&input_translate)
        .item(&clipboard_monitor)
        .item(&auto_copy)
        .separator()
        .item(&ocr_recognize)
        .item(&ocr_translate)
        .separator()
        .item(&config)
        .item(&check_update)
        .item(&view_log)
        .separator()
        .item(&restart)
        .item(&quit)
        .build()
        .unwrap()
}
