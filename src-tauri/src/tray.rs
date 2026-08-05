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

/// 从配置解析出建菜单要用的三个参数。空串表示"按配置来"，缺配置时写入默认值。
/// create_tray 和 update_tray 共用，保证首建和重建读的是同一套值。
fn resolve_menu_args(mut language: String, mut copy_mode: String) -> (String, bool, String) {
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
    (language, clipboard_monitor_enabled(), copy_mode)
}

/// 剪贴板监听开关，缺配置时写入默认值。菜单构建、菜单项点击、启动时初始化监听状态
/// 都要读它，key 名和默认值只在这里定义一次 —— 两边不一致会让托盘勾选状态和实际
/// 监听状态对不上。
pub fn clipboard_monitor_enabled() -> bool {
    match get("clipboard_monitor") {
        Some(v) => v.as_bool().unwrap(),
        None => {
            set("clipboard_monitor", false);
            false
        }
    }
}

// Create the tray icon (called once in setup)
pub fn create_tray(app: &AppHandle) -> tauri::Result<()> {
    // 直接按实际配置建。原来先用英文兜底建一套、紧接着让 main.rs 调 update_tray 再建
    // 一套，等于把十几个 MenuItem 的跨 FFI 构建在启动路径上做了两遍。
    let (language, clipboard_monitor, copy_mode) = resolve_menu_args(String::new(), String::new());
    let menu = build_tray_menu(app, tray_labels(&language), clipboard_monitor, &copy_mode);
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
pub fn update_tray(app_handle: tauri::AppHandle, language: String, copy_mode: String) {
    let (language, clipboard_monitor, copy_mode) = resolve_menu_args(language, copy_mode);

    info!(
        "Update tray with language: {}, copy mode: {}",
        language, copy_mode
    );

    let menu = build_tray_menu(
        &app_handle,
        tray_labels(&language),
        clipboard_monitor,
        &copy_mode,
    );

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
    let current = !clipboard_monitor_enabled();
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

/// 一套托盘菜单文案。字段顺序即菜单顺序。
///
/// 原先每种语言各写一个 tray_menu_xx 函数，11 份除了 14 个字符串以外逐行相同，
/// 占了这个文件 800 多行 —— 加一个菜单项要改 11 处，加一门语言要再抄一份。
struct TrayLabels {
    input_translate: &'static str,
    clipboard_monitor: &'static str,
    auto_copy: &'static str,
    copy_source: &'static str,
    copy_target: &'static str,
    copy_source_target: &'static str,
    copy_disable: &'static str,
    ocr_recognize: &'static str,
    ocr_translate: &'static str,
    config: &'static str,
    check_update: &'static str,
    view_log: &'static str,
    restart: &'static str,
    quit: &'static str,
}

/// app_language 取值 → 文案。en 必须排第一：未收录的语言按它兜底。
const TRAY_LABELS: &[(&str, TrayLabels)] = &[
    (
        "en",
        TrayLabels {
            input_translate: "Input Translate",
            clipboard_monitor: "Clipboard Monitor",
            auto_copy: "Auto Copy",
            copy_source: "Source",
            copy_target: "Target",
            copy_source_target: "Source+Target",
            copy_disable: "Disable",
            ocr_recognize: "OCR Recognize",
            ocr_translate: "OCR Translate",
            config: "Config",
            check_update: "Check Update",
            view_log: "View Log",
            restart: "Restart",
            quit: "Quit",
        },
    ),
    (
        "zh_cn",
        TrayLabels {
            input_translate: "输入翻译",
            clipboard_monitor: "监听剪切板",
            auto_copy: "自动复制",
            copy_source: "原文",
            copy_target: "译文",
            copy_source_target: "原文+译文",
            copy_disable: "关闭",
            ocr_recognize: "文字识别",
            ocr_translate: "截图翻译",
            config: "偏好设置",
            check_update: "检查更新",
            view_log: "查看日志",
            restart: "重启应用",
            quit: "退出",
        },
    ),
    (
        "zh_tw",
        TrayLabels {
            input_translate: "輸入翻譯",
            clipboard_monitor: "偵聽剪貼簿",
            auto_copy: "自動複製",
            copy_source: "原文",
            copy_target: "譯文",
            copy_source_target: "原文+譯文",
            copy_disable: "關閉",
            ocr_recognize: "文字識別",
            ocr_translate: "截圖翻譯",
            config: "偏好設定",
            check_update: "檢查更新",
            view_log: "查看日誌",
            restart: "重啓程式",
            quit: "退出",
        },
    ),
    (
        "ja",
        TrayLabels {
            input_translate: "翻訳を入力",
            clipboard_monitor: "クリップボードを監視する",
            auto_copy: "自動コピー",
            copy_source: "原文",
            copy_target: "訳文",
            copy_source_target: "原文+訳文",
            copy_disable: "閉じる",
            ocr_recognize: "テキスト認識",
            ocr_translate: "スクリーンショットの翻訳",
            config: "プリファレンス設定",
            check_update: "更新を確認する",
            view_log: "ログを見る",
            restart: "アプリの再起動",
            quit: "退出する",
        },
    ),
    (
        "ko",
        TrayLabels {
            input_translate: "입력 번역",
            clipboard_monitor: "감청 전단판",
            auto_copy: "자동 복사",
            copy_source: "원문",
            copy_target: "번역문",
            copy_source_target: "원문+번역문",
            copy_disable: "닫기",
            ocr_recognize: "문자인식",
            ocr_translate: "스크린샷 번역",
            config: "기본 설정",
            check_update: "업데이트 확인",
            view_log: "로그 보기",
            restart: "응용 프로그램 다시 시작",
            quit: "퇴출",
        },
    ),
    (
        "fr",
        TrayLabels {
            input_translate: "Traduction d'entrée",
            clipboard_monitor: "Surveiller le presse-papiers",
            auto_copy: "Copier automatiquement",
            copy_source: "Source",
            copy_target: "Cible",
            copy_source_target: "Source+Cible",
            copy_disable: "Désactiver",
            ocr_recognize: "Reconnaissance de texte",
            ocr_translate: "Traduction d'image",
            config: "Paramètres",
            check_update: "Vérifier les mises à jour",
            view_log: "Voir le journal",
            restart: "Redémarrer l'application",
            quit: "Quitter",
        },
    ),
    (
        "de",
        TrayLabels {
            input_translate: "Eingabeübersetzung",
            clipboard_monitor: "Zwischenablage überwachen",
            auto_copy: "Automatisch kopieren",
            copy_source: "Quelle",
            copy_target: "Ziel",
            copy_source_target: "Quelle+Ziel",
            copy_disable: "Deaktivieren",
            ocr_recognize: "Texterkennung",
            ocr_translate: "Bildübersetzung",
            config: "Einstellungen",
            check_update: "Auf Updates prüfen",
            view_log: "Protokoll anzeigen",
            restart: "Anwendung neu starten",
            quit: "Beenden",
        },
    ),
    (
        "ru",
        TrayLabels {
            input_translate: "Ввод перевода",
            clipboard_monitor: "Следить за буфером обмена",
            auto_copy: "Автоматическое копирование",
            copy_source: "Источник",
            copy_target: "Цель",
            copy_source_target: "Источник+Цель",
            copy_disable: "Отключить",
            ocr_recognize: "Распознавание текста",
            ocr_translate: "Перевод изображения",
            config: "Настройки",
            check_update: "Проверить обновления",
            view_log: "Просмотр журнала",
            restart: "Перезапустить приложение",
            quit: "Выход",
        },
    ),
    (
        "fa",
        TrayLabels {
            input_translate: "متن",
            clipboard_monitor: "گوش دادن به تخته برش",
            auto_copy: "کپی خودکار",
            copy_source: "منبع",
            copy_target: "هدف",
            copy_source_target: "منبع + هدف",
            copy_disable: "متن",
            ocr_recognize: "تشخیص متن",
            ocr_translate: "ترجمه عکس",
            config: "تنظیمات ترجیح",
            check_update: "بررسی بروزرسانی",
            view_log: "مشاهده گزارشات",
            restart: "راه‌اندازی مجدد برنامه",
            quit: "خروج",
        },
    ),
    (
        "pt_br",
        TrayLabels {
            input_translate: "Traduzir Entrada",
            clipboard_monitor: "Monitorando a área de transferência",
            auto_copy: "Copiar Automaticamente",
            copy_source: "Origem",
            copy_target: "Destino",
            copy_source_target: "Origem+Destino",
            copy_disable: "Desabilitar",
            ocr_recognize: "Reconhecimento de Texto",
            ocr_translate: "Tradução de Imagem",
            config: "Configurações",
            check_update: "Checar por Atualização",
            view_log: "Exibir Registro",
            restart: "Reiniciar aplicativo",
            quit: "Sair",
        },
    ),
    (
        "uk",
        TrayLabels {
            input_translate: "Введення перекладу",
            clipboard_monitor: "Стежити за буфером обміну",
            auto_copy: "Автоматичне копіювання",
            copy_source: "Джерело",
            copy_target: "Мета",
            copy_source_target: "Джерело+Мета",
            copy_disable: "Відключивши",
            ocr_recognize: "Розпізнавання тексту",
            ocr_translate: "Переклад зображення",
            config: "Настройка",
            check_update: "Перевірити оновлення",
            view_log: "Перегляд журналу",
            restart: "Перезапустити додаток",
            quit: "Вихід",
        },
    ),
];

// 未收录的语言用第一项兜底。把"第一项必须是 en"钉成编译期断言，而不是靠上面那句注释。
const _: () = {
    let code = TRAY_LABELS[0].0.as_bytes();
    assert!(
        code.len() == 2 && code[0] == b'e' && code[1] == b'n',
        "TRAY_LABELS 第一项必须是 en —— tray_labels() 拿它做兜底"
    );
};

fn tray_labels(language: &str) -> &'static TrayLabels {
    TRAY_LABELS
        .iter()
        .find(|(code, _)| *code == language)
        .map_or(&TRAY_LABELS[0].1, |(_, labels)| labels)
}

fn build_tray_menu(
    app: &AppHandle,
    labels: &TrayLabels,
    clipboard_monitor: bool,
    copy_mode: &str,
) -> Menu<Wry> {
    let item = |id: &str, text: &str| MenuItemBuilder::with_id(id, text).build(app).unwrap();
    let check = |id: &str, text: &str, checked: bool| {
        CheckMenuItemBuilder::with_id(id, text)
            .checked(checked)
            .build(app)
            .unwrap()
    };

    let auto_copy = SubmenuBuilder::new(app, labels.auto_copy)
        .item(&check("copy_source", labels.copy_source, copy_mode == "source"))
        .item(&check("copy_target", labels.copy_target, copy_mode == "target"))
        .item(&check(
            "copy_source_target",
            labels.copy_source_target,
            copy_mode == "source_target",
        ))
        .separator()
        .item(&check("copy_disable", labels.copy_disable, copy_mode == "disable"))
        .build()
        .unwrap();

    MenuBuilder::new(app)
        .item(&item("input_translate", labels.input_translate))
        .item(&check("clipboard_monitor", labels.clipboard_monitor, clipboard_monitor))
        .item(&auto_copy)
        .separator()
        .item(&item("ocr_recognize", labels.ocr_recognize))
        .item(&item("ocr_translate", labels.ocr_translate))
        .separator()
        .item(&item("config", labels.config))
        .item(&item("check_update", labels.check_update))
        .item(&item("view_log", labels.view_log))
        .separator()
        .item(&item("restart", labels.restart))
        .item(&item("quit", labels.quit))
        .build()
        .unwrap()
}
