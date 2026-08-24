use crate::window::text_translate;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use tauri::Manager;
use tauri_plugin_clipboard_manager::ClipboardExt;

pub struct ClipboardMonitorEnableWrapper(pub Mutex<String>);

/// 监听循环是否已在运行。关掉再快速打开时，旧循环最多还要一个轮询周期才醒来退出，
/// 这段窗口内如果又 spawn 一个，就会有两个循环同时读剪贴板，同一段内容被翻译两次。
static MONITOR_RUNNING: AtomicBool = AtomicBool::new(false);

const POLL_INTERVAL: std::time::Duration = std::time::Duration::from_millis(500);

/// 退出时放开 MONITOR_RUNNING。用 Drop 而不是在循环末尾写一行 store：
/// panic 时也会跑，否则标志会永久卡在 true，监听再也起不来。
struct RunningGuard;

impl Drop for RunningGuard {
    fn drop(&mut self) {
        MONITOR_RUNNING.store(false, Ordering::SeqCst);
    }
}

pub fn start_clipboard_monitor(app_handle: tauri::AppHandle) {
    if MONITOR_RUNNING.swap(true, Ordering::SeqCst) {
        return;
    }
    // 这是个纯阻塞的轮询循环（读剪贴板 + sleep），不该占 tauri::async_runtime 的
    // tokio 工作线程 —— 那样等于永久扣掉一个 worker，而它整个生命周期都在 sleep。
    std::thread::spawn(move || {
        let _guard = RunningGuard;
        let mut pre_text = "".to_string();
        loop {
            // 取词在途时不读剪贴板：三端的取词兜底都会短暂改写剪贴板再复原，这一轮
            // 读到的可能是中间态，会把刚选中的文本再翻译一遍。
            if crate::window::selection_in_flight() {
                std::thread::sleep(POLL_INTERVAL);
                continue;
            }
            let handle = app_handle.app_handle();
            let state = handle.state::<ClipboardMonitorEnableWrapper>();
            if let Ok(clipboard_monitor) = state.0.try_lock() {
                if clipboard_monitor.contains("true") {
                    if let Ok(v) = app_handle.clipboard().read_text() {
                        if v != pre_text {
                            text_translate(v.clone());
                            pre_text = v;
                        }
                    }
                } else {
                    break;
                }
            }
            std::thread::sleep(POLL_INTERVAL);
        }
    });
}
