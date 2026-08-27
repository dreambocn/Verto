use std::collections::HashMap;
use std::collections::HashSet;
use std::fs;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use crate::config::get;
use crate::config::get_or_init_i64;
use crate::StringWrapper;
use crate::APP;
use log::{info, warn};
use once_cell::sync::Lazy;
use tauri::Emitter;
#[cfg(not(target_os = "macos"))]
use tauri::Listener;
use tauri::Manager;
use tauri::Monitor;
use tauri::WebviewUrl;
use tauri::WebviewWindow;
use tauri::WebviewWindowBuilder;
// Tauri v2 的 WebviewWindow 内置 set_shadow，无需第三方 window-shadows crate。

// ============================ 窗口复用与空闲回收 ============================
//
// 高频窗口（翻译、识别）每次关闭都销毁 WebView 的话，下次唤起要重新拉起一整套
// WebView 进程 + 重新加载前端，实测约 2 秒。这里改成关闭时只 hide 不 destroy，
// 下次唤起直接复用；但一直留着又会白白占住 WebView 的内存，所以隐藏满
// WINDOW_IDLE_RECLAIM 之后再真正销毁，把内存还回去。

/// 参与复用的窗口。截图窗口虽然每次要全新取图，但它在 OCR 热路径上，冷启动
/// WebView 实测约 2 秒；改为复用 + 前端监听 new_screenshot 重取图（见
/// Screenshot/index.jsx），其余窗口（config / updater）保持"关闭即销毁"。
const REUSABLE_WINDOWS: [&str; 3] = ["translate", "recognize", "screenshot"];

/// 建这一次窗是谁要的。
///
/// 预热窗口背后**没有用户请求**：它不该自己显示，也不该被首屏兜底弹出来。这个区别
/// 以前靠"往 HIDDEN_SINCE 里塞个 key 顺带把兜底挡掉"实现，属于借别人的簿记做自己的
/// 事；现在直接写在类型里。
#[derive(PartialEq, Clone, Copy)]
enum BuildIntent {
    /// 用户请求触发（热键 / 托盘 / HTTP 接口）
    OnDemand,
    /// 启动预热，背后没有用户请求
    Precreate,
}

/// 预热建出来、还没被真正用过的窗口。
///
/// 预热时故意不挂首屏兜底（那个窗口本来就该一直隐藏），但前端要是起不来，用户按热键
/// 会永远没反应、连 Inspect Element 都没得点 —— 所以第一次被真正唤起时要把兜底补上，
/// 这个集合就是那个"欠着一次兜底"的账。
static PRECREATED: Lazy<Mutex<HashSet<String>>> = Lazy::new(|| Mutex::new(HashSet::new()));

/// 注入给预热窗口的标记。
///
/// 翻译窗前端的启动链末端会拉一次待翻译文本，**并在那个回调里把窗口显示出来**
/// （见 main.jsx 的 prefetchInitialText 与 SourceArea 取初始文本的 effect）—— 那是为
/// "用户按了热键才建窗"设计的通路。预热窗口没有这个前提，不跳过的话启动一两秒后会凭空
/// 弹出一个空翻译窗（实测在 t=1000~1750ms 变可见，随前端加载快慢浮动）。
///
/// initialization_script 在全局对象建好、文档解析之前执行，main.jsx 一进来就读得到，
/// 不存在竞态。
const PRECREATE_MARKER: &str = "window.__VERTO_PRECREATED__ = true;";

/// 这个窗口要不要挂首屏兜底。截图窗除外：它在框选完成后会主动 hide 再做裁剪，
/// 而且首次显示要等截图图片 onLoad，超时判断不适用。
fn wants_show_fallback(label: &str) -> bool {
    label != "screenshot"
}

/// 挂系统毛玻璃的窗口。翻译 / 识别窗口不在内：它们弹出频繁，半透明会压低译文可读性，
/// 而且 macOS 上要靠不透明底色防首帧白闪，见 theme_background_color。
#[cfg(any(target_os = "macos", windows))]
const GLASS_WINDOWS: [&str; 2] = ["config", "updater"];

/// 窗口隐藏后闲置多久销毁的默认值。5 分钟：连续使用期间次次秒开，离开工作后内存回落。
const DEFAULT_KEEP_ALIVE_TIMEOUT: u64 = 300;

/// 保活时长的可选范围。下限 5 秒是因为再短就等于不保活，不如直接关掉开关；
/// 上限 1 小时避免误填一个大数导致 WebView 实质常驻。
const KEEP_ALIVE_TIMEOUT_RANGE: std::ops::RangeInclusive<i64> = 5..=3600;

/// 回收线程单次 sleep 的上限。即使离到期还很久也会周期性醒来，好让「中途关掉保活」
/// 「把时长改短」这类改动在秒级生效，而不是等满隐藏那一刻算出的时长。
const RECLAIM_POLL_INTERVAL: Duration = Duration::from_secs(30);

/// label -> 该窗口最近一次被隐藏的时刻。窗口被重新使用时移除，回收线程据此放弃。
static HIDDEN_SINCE: Lazy<Mutex<HashMap<String, Instant>>> =
    Lazy::new(|| Mutex::new(HashMap::new()));

/// 关闭窗口后怎么处置这个 WebView。
#[derive(PartialEq, Clone, Copy)]
enum KeepAliveMode {
    /// 一直留着。唤起最快，代价是 WebView 常驻；不过闲置期间系统会把它的内存压缩
    /// 到接近零物理占用，真正吃内存的是活跃使用的那段时间。
    Forever,
    /// 关掉就销毁。占用最小，每次唤起都要重建 WebView。
    Immediate,
    /// 先留着，闲置超过 window_keep_alive_timeout 再销毁。
    Timeout,
}

/// 读取处置方式。每次用到都重新读，配置改完立即生效，不必重启。
fn keep_alive_mode() -> KeepAliveMode {
    match get("window_keep_alive_mode")
        .and_then(|v| v.as_str().map(str::to_string))
        .as_deref()
    {
        Some("forever") => KeepAliveMode::Forever,
        Some("immediate") => KeepAliveMode::Immediate,
        _ => KeepAliveMode::Timeout,
    }
}

/// 隐藏的窗口闲置多久后销毁。每次用到都重新读，配置改完立即生效，不必重启。
fn keep_alive_timeout() -> Duration {
    let secs = get("window_keep_alive_timeout")
        .and_then(|v| v.as_i64())
        .unwrap_or(DEFAULT_KEEP_ALIVE_TIMEOUT as i64)
        .clamp(
            *KEEP_ALIVE_TIMEOUT_RANGE.start(),
            *KEEP_ALIVE_TIMEOUT_RANGE.end(),
        );
    Duration::from_secs(secs as u64)
}

/// 标记窗口重新投入使用，取消待执行的回收。
fn mark_window_active(label: &str) {
    HIDDEN_SINCE.lock().unwrap().remove(label);
}

/// 隐藏窗口并安排空闲回收。每个 label 最多有一个回收线程：已有线程在守时只刷新
/// 时间戳，线程醒来后会读到新值并继续等待。
fn hide_and_schedule_reclaim(window: &WebviewWindow) {
    let label = window.label().to_string();
    let _ = window.hide();
    // 通知前端这个窗口谢幕了。窗口是复用的，WebView 连同 React state 一起留着，
    // 所以「图钉」这种本该只对当次弹窗生效的状态不会自己复位 —— 钉过一次之后，
    // 之后每个弹窗都还是钉住的，永久保留模式下永远回不来。前端收到后把图钉
    // 复位到配置默认值（见 Translate / Recognize 的 window_hidden 监听）。
    //
    // 必须 emit_to 而不是 emit：Manager::emit 是广播，翻译窗和识别窗都挂着同名监听，
    // 广播会让另一个窗口也跟着复位。
    let _ = window.emit_to(
        tauri::EventTarget::WebviewWindow {
            label: label.clone(),
        },
        "window_hidden",
        (),
    );

    let already_pending = {
        let mut map = HIDDEN_SINCE.lock().unwrap();
        let pending = map.contains_key(&label);
        map.insert(label.clone(), Instant::now());
        pending
    };
    if already_pending {
        return;
    }

    std::thread::spawn(move || loop {
        // 每轮重读配置，中途改设置能在一个轮询周期内生效
        let mode = keep_alive_mode();
        let timeout = keep_alive_timeout();

        // 这一步只判断是否到期，**不摘 key**。摘早了就等于提前放弃了"窗口正在待回收"
        // 这个事实：从摘 key 到真正 destroy 之间还要跨一次 is_visible 的事件循环往返，
        // 热键要是落在这段窗口期里，mark_window_active 没有东西可摘，
        // build_window 会把窗口当活的复用，紧接着就被这次回收销毁掉。
        let remaining = {
            let map = HIDDEN_SINCE.lock().unwrap();
            let waited = match map.get(&label) {
                // 窗口已被重新使用，放弃本次回收
                None => return,
                Some(hidden_at) => hidden_at.elapsed(),
            };
            match mode {
                // 永久保留：不回收，但线程继续守着 —— 用户中途改成销毁时还能接上。
                // 窗口被重新使用时上面那个 None 分支会让线程退出，不会长期空转。
                KeepAliveMode::Forever => Some(RECLAIM_POLL_INTERVAL),
                // 中途切成立即销毁：不等了，马上回收
                KeepAliveMode::Immediate => None,
                KeepAliveMode::Timeout => {
                    if waited >= timeout {
                        None
                    } else {
                        Some((timeout - waited).min(RECLAIM_POLL_INTERVAL))
                    }
                }
            }
        };
        if let Some(rest) = remaining {
            std::thread::sleep(rest);
            continue;
        }

        let window = match APP.get().and_then(|app| app.get_webview_window(&label)) {
            Some(w) => w,
            None => {
                HIDDEN_SINCE.lock().unwrap().remove(&label);
                return;
            }
        };
        // is_visible 要跨线程问事件循环，绝不能持锁调用，否则会和主线程互等
        let visible = window.is_visible().unwrap_or(true);

        // 摘 key 与 destroy 放在同一次持锁内：mark_window_active 抢的是同一把锁，
        // 于是"窗口刚被重新唤起"与"这次回收"不可能交叉。destroy 只是往事件循环投一条
        // 消息、不等主线程回话（tauri-runtime-wry 的 destroy 走 send_event），
        // 持锁调用不会死锁。
        let mut map = HIDDEN_SINCE.lock().unwrap();
        if map.remove(&label).is_none() {
            // 等 is_visible 的那段间隙里窗口被重新投入使用了，放弃回收
            return;
        }
        if !visible {
            info!("Reclaiming idle window: {}", label);
            let _ = window.destroy();
        }
        return;
    });
}

// ============================ 首屏显示兜底 ============================
//
// 窗口以 visible(false) 建出来，等前端内容渲染好了自己调 show()，这样不会先闪一下
// webview 的白底。代价是前端一旦起不来，窗口就永远不出现，连右键 Inspect Element
// 都没得点。这里兜底：超时后窗口仍不可见就强制显示。

/// 等前端自己 show 的时长。前端冷启动约 2 秒，留一点余量；即使在慢机器上提前触发，
/// 后果也只是先看到白底（等同于改造前 visible(true) 的表现），不会更差。
const WINDOW_SHOW_FALLBACK: Duration = Duration::from_secs(3);

/// 等在途取词落定的上限。取词最坏约 1.6 秒（osascript 回退），留足余量；超时就按
/// 「取不到」继续，让窗口照常显示，而不是把读取方永久挂住。
const SELECTION_SETTLE_TIMEOUT: Duration = Duration::from_secs(5);

/// 轮询间隔。取词跑在另一个线程上，这里只能轮询；20ms 对 1.6 秒的等待足够细。
const SELECTION_SETTLE_POLL: Duration = Duration::from_millis(20);

/// 等到在途的取词结束（或超时）。
///
/// 划词翻译把建窗和取词并行了（见 selection_translate），于是「文本还没写进
/// StringWrapper」出现了一个可观察的窗口期。读取方必须先等它关掉：窗口冷启动时
/// `emit("new_text")` 必然早于前端挂上 listener，前端主动拉取才是真正的数据通路，
/// 那次调用不能返回一个马上就会被覆盖的值。
///
/// 就绪与否只认 SELECTION_IN_FLIGHT 一个信号 —— 它由 spawn_once 的 Drop 守卫维护，
/// 覆盖范围正好是从建窗之前到 emit 之后，取词 panic 也能归位。
pub(crate) fn wait_for_selection_settled() {
    let deadline = Instant::now() + SELECTION_SETTLE_TIMEOUT;
    while SELECTION_IN_FLIGHT.load(Ordering::SeqCst) {
        if Instant::now() >= deadline {
            warn!("Selection still in flight after {SELECTION_SETTLE_TIMEOUT:?}, giving up");
            return;
        }
        std::thread::sleep(SELECTION_SETTLE_POLL);
    }
}

/// 往窗口投一个事件，失败只记日志。
///
/// 窗口是复用的，句柄有可能在空闲回收和唤起之间的窄窗口期里失效；这时候 emit 返回
/// Err，unwrap 会把调用线程（划词取词那条是后台线程，其余几条在主线程）打挂。
/// 少一次内容刷新可以接受，崩掉整个应用不行。
fn emit_or_warn<S: serde::Serialize + Clone>(window: &WebviewWindow, event: &str, payload: S) {
    if let Err(err) = window.emit(event, payload) {
        warn!("Failed to emit {} to {}: {}", event, window.label(), err);
    }
}

/// 窗口 setter 失败只记日志。
///
/// 与 emit_or_warn 同一个原则。这些 setter 的调用方包括全局热键回调、托盘回调和
/// HTTP server 线程；窗口句柄可能在空闲回收与唤起之间失效，而 set_fullscreen /
/// set_always_on_top / set_skip_taskbar 在 Linux 上走的是 X11 hint，Wayland 下有
/// 真实的失败可能。少一次几何调整可以接受，打挂发起线程不行。
fn set_or_warn(window: &WebviewWindow, what: &str, result: tauri::Result<()>) {
    if let Err(err) = result {
        warn!("Failed to {} on {}: {}", what, window.label(), err);
    }
}

/// 该窗口是否被配置成「翻译/识别完成后不显示窗口」。这类窗口是前端主动 hide 的，
/// 不能被兜底逻辑弹出来。
fn window_hidden_by_config(label: &str) -> bool {
    let key = match label {
        "translate" => "translate_hide_window",
        "recognize" => "recognize_hide_window",
        _ => return false,
    };
    get(key).and_then(|v| v.as_bool()).unwrap_or(false)
}

/// 这个弹窗是不是「失焦即关」的瞬态窗口。
///
/// 决定要不要把它浮到全屏窗口之上（见 build_window 尾部）：失焦就关的窗口在失焦那一刻
/// 已经没了，层级高低观察不到；而关掉失焦自动关闭的用户要的是一个常驻窗口，置顶与否该由
/// 他自己的置顶开关说话，不该被这里悄悄改掉。
/// 默认值与前端 useConfig 对齐：翻译窗默认开、识别窗默认关。
fn transient_popup(label: &str) -> bool {
    let (key, default) = match label {
        "translate" => ("translate_close_on_blur", true),
        "recognize" => ("recognize_close_on_blur", false),
        _ => return false,
    };
    get(key).and_then(|v| v.as_bool()).unwrap_or(default)
}

/// macOS：让窗口除了跟着当前 Space 走，还能出现在全屏应用独占的那个 Space 上。
///
/// builder 的 visible_on_all_workspaces 在 tao 里只落 CanJoinAllSpaces 一位，管的是
/// 普通多桌面；全屏应用各自独占一个 Space，窗口要进得去还得有 FullScreenAuxiliary ——
/// 这一位 tao 没有暴露，只能自己动 NSWindow.collectionBehavior。
#[cfg(target_os = "macos")]
fn allow_over_fullscreen(window: &WebviewWindow) {
    use objc2_app_kit::{NSWindow, NSWindowCollectionBehavior};

    // collectionBehavior 是 AppKit 状态，只能在主线程改（同 apply_window_effects：
    // 建窗是托盘 / 快捷键 / HTTP server 线程发起的）。
    let target = window.clone();
    let label = window.label().to_string();
    let _ = window.run_on_main_thread(move || {
        let ptr = match target.ns_window() {
            Ok(ptr) => ptr.cast::<NSWindow>(),
            Err(e) => {
                warn!("Failed to get ns_window of {label}: {e}");
                return;
            }
        };
        // 窗口刚建出来，闭包又由事件循环立即执行，这期间指针必然有效
        let ns_window = unsafe { &*ptr };
        ns_window.setCollectionBehavior(
            ns_window.collectionBehavior()
                | NSWindowCollectionBehavior::CanJoinAllSpaces
                | NSWindowCollectionBehavior::FullScreenAuxiliary,
        );
    });
}

/// Windows：COM 必须按线程初始化，而建窗是托盘 / 快捷键 / HTTP server 线程发起的
/// （取词那条路每次还是新线程，见 spawn_once）。thread_local 守卫保证每线程只初始化
/// 一次，线程退出时 CoUninitialize —— 与 tao 自己的 com_initialized 同一个写法。
#[cfg(windows)]
fn com_initialized() {
    use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED};

    struct ComGuard(bool);
    impl Drop for ComGuard {
        fn drop(&mut self) {
            if self.0 {
                unsafe { CoUninitialize() };
            }
        }
    }
    thread_local! {
        static COM: ComGuard =
            ComGuard(unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED) }.is_ok());
    }
    COM.with(|_| {});
}

/// Windows：把复用的窗口挪到当前虚拟桌面。
///
/// Windows 没有「窗口出现在所有虚拟桌面」这种能力，tao 的 visible_on_all_workspaces
/// 在这一端也没有实现（`tao/src/window.rs:1227` 只在 macos/linux 分支调用），所以只能
/// 每次唤起时搬一次，走公开的 IVirtualDesktopManager。
///
/// 「当前是哪个桌面」没有公开 API 能直接问，只能借前台窗口反查 GetWindowDesktopId。
/// 这要求调用发生在 Verto 被激活之前 —— build_window 全程不碰焦点（见 focus_if_visible），
/// 此刻的前台窗口还是用户正在用的那个 app，必然在当前桌面上。
///
/// 任何一步失败都只记日志：退化成改造前的行为（窗口留在原桌面），不是崩。
#[cfg(windows)]
fn move_to_current_desktop(window: &WebviewWindow) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::System::Com::{CoCreateInstance, CLSCTX_ALL};
    use windows::Win32::UI::Shell::{IVirtualDesktopManager, VirtualDesktopManager};
    use windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow;

    let label = window.label();
    // window.hwnd() 来自 tao（windows 0.61），与本工程 windows 0.58 的类型不同，
    // 重新包一层本工程的 HWND 才能传给 IVirtualDesktopManager
    let hwnd = match window.hwnd() {
        Ok(hwnd) => HWND(hwnd.0),
        Err(e) => {
            warn!("Failed to get hwnd of {}: {}", label, e);
            return;
        }
    };
    com_initialized();
    unsafe {
        let manager: IVirtualDesktopManager =
            match CoCreateInstance(&VirtualDesktopManager, None, CLSCTX_ALL) {
                Ok(manager) => manager,
                Err(e) => {
                    warn!("Failed to create IVirtualDesktopManager: {}", e);
                    return;
                }
            };
        match manager.IsWindowOnCurrentVirtualDesktop(hwnd) {
            // 已经在当前桌面，绝大多数调用走这一条，后面两次 COM 调用都省掉
            Ok(on_current) if on_current.0 != 0 => return,
            Ok(_) => {}
            Err(e) => {
                warn!("IsWindowOnCurrentVirtualDesktop failed on {}: {}", label, e);
                return;
            }
        }
        let foreground = GetForegroundWindow();
        // 前台窗口是自己（窗口还停在别的桌面上却握着焦点），或者当前桌面上什么都没有，
        // 反查出来的桌面就不可信，宁可不搬
        if foreground.is_invalid() || foreground == hwnd {
            warn!(
                "No usable foreground window to resolve current desktop for {}",
                label
            );
            return;
        }
        let desktop = match manager.GetWindowDesktopId(foreground) {
            Ok(desktop) => desktop,
            Err(e) => {
                warn!("GetWindowDesktopId failed: {}", e);
                return;
            }
        };
        if let Err(e) = manager.MoveWindowToDesktop(hwnd, &desktop) {
            warn!("MoveWindowToDesktop failed on {}: {}", label, e);
        }
    }
}

/// 安排首屏显示兜底。只在窗口新建时挂一次。
fn schedule_show_fallback(window: &WebviewWindow) {
    let label = window.label().to_string();
    std::thread::spawn(move || {
        std::thread::sleep(WINDOW_SHOW_FALLBACK);
        // 只有翻译窗口的内容来自取词。划词会在取词完成前就把窗口建起来，那时「建了
        // 3 秒还不可见」是预期状态而不是前端崩了 —— 这时候弹出来只会是个空窗口，还会
        // 抢走焦点、让没跑完的取词读到 Verto 自己。其余窗口与取词无关，不该被它拖延。
        if label == "translate" {
            wait_for_selection_settled();
        }

        let window = match APP.get().and_then(|app| app.get_webview_window(&label)) {
            Some(w) => w,
            None => return,
        };
        if window.is_visible().unwrap_or(true) {
            return;
        }
        // 走过 CloseRequested 说明前端是活的、用户已经主动关掉了，别把它弹回来
        if HIDDEN_SINCE.lock().unwrap().contains_key(&label) {
            return;
        }
        if window_hidden_by_config(&label) {
            return;
        }

        warn!(
            "Window {} still hidden after {:?}, forcing show. Frontend may have failed to start.",
            label, WINDOW_SHOW_FALLBACK
        );
        let _ = window.show();
        let _ = window.set_focus();
    });
}

/// 新建窗口时的初始几何。
///
/// 不给的话窗口会先落在显示器左上角、用 Tauri 的默认尺寸，等建完再 set_size +
/// set_position 挪过去 —— 中间隔着十几毫秒的错位状态。虽然眼下 visible(false)
/// 把它藏住了，但这个中间态很脆：兜底 show 一旦撞进来，或者哪天有人把窗口改回
/// 建出来就可见，用户就会看到窗口先在角落闪一下再飞过来。直接一次建到位。
///
/// 两个字段都是**逻辑**像素 —— Tauri builder 的 position/inner_size 收的是逻辑值，
/// 而 monitor.position()/size() 给的是物理值，换算别漏。
struct InitialGeometry {
    position: (f64, f64),
    size: (f64, f64),
}

/// 系统是否处于深色模式。查一次就缓存：只用于决定窗口首帧底色，值得不了每次建窗
/// 都去 spawn 一个进程。代价是用户中途切换系统外观后要重启应用才更新底色。
///
/// 求值要 fork 一个 `defaults` 子进程（几十毫秒），别让它落在建窗热路径上 ——
/// 启动时用 warm_theme_cache() 在后台先算好。
#[cfg(target_os = "macos")]
static SYSTEM_PREFERS_DARK: Lazy<bool> = Lazy::new(|| {
    // 浅色模式下这个 key 不存在，命令返回非零，正好落到 false
    std::process::Command::new("defaults")
        .args(["read", "-g", "AppleInterfaceStyle"])
        .output()
        .map(|o| String::from_utf8_lossy(&o.stdout).trim() == "Dark")
        .unwrap_or(false)
});

/// 在后台预热系统外观缓存，免得第一次建窗时同步等一个子进程。
///
/// 只有 macOS 需要：其余平台的窗口是 transparent 的，底色由前端 CSS 决定，
/// 见 theme_background_color 的说明。
pub fn warm_theme_cache() {
    #[cfg(target_os = "macos")]
    std::thread::spawn(|| {
        let _ = *SYSTEM_PREFERS_DARK;
    });
}

/// 窗口首帧的底色，取自 tailwind.config.cjs 里两套主题的 background。
///
/// 仅 macOS 使用。Windows / Linux 的窗口是 `transparent(true) + decorations(false)`，
/// 圆角靠前端 `html { border-radius }` 画出来 —— 而 tao 对 **窗口层**的
/// background_color 是无条件应用的（Linux 走 GTK CSS，Windows 走 WM_ERASEBKGND 的
/// FillRect），不透明底色会从透明 webview 的圆角处透出来，把圆角卡片变成直角方块。
#[cfg(target_os = "macos")]
fn theme_background_color() -> tauri::utils::config::Color {
    let dark = match get("app_theme").and_then(|v| v.as_str().map(str::to_string)) {
        Some(t) if t == "dark" => true,
        Some(t) if t == "light" => false,
        // "system" 或未设置
        _ => *SYSTEM_PREFERS_DARK,
    };
    if dark {
        tauri::utils::config::Color(0x20, 0x20, 0x20, 0xff)
    } else {
        tauri::utils::config::Color(0xff, 0xff, 0xff, 0xff)
    }
}

/// 应用主题在窗口层的对应值；`"system"` 或没设过时给 None，交回系统决定。
///
/// 必须把它告诉窗口，而不是只改前端的 CSS class：macOS 的 NSVisualEffectView 跟的是窗口
/// NSAppearance，Windows 的 Mica 也分深浅两套。只改 CSS 的话，系统深色 + 应用浅色会得到
/// 一块深色毛玻璃垫在浅色 UI 下面，侧栏发灰，和右侧不透明的面板对不上。
fn app_window_theme() -> Option<tauri::Theme> {
    match get("app_theme")
        .as_ref()
        .and_then(serde_json::Value::as_str)
    {
        Some("dark") => Some(tauri::Theme::Dark),
        Some("light") => Some(tauri::Theme::Light),
        _ => None,
    }
}

/// 用户是否开着"透明效果"。缺省开启，与前端 useConfig('transparent', true) 对齐。
#[cfg(any(target_os = "macos", windows))]
fn transparent_effect_enabled() -> bool {
    get("transparent")
        .as_ref()
        .and_then(serde_json::Value::as_bool)
        .unwrap_or(true)
}

/// 这个窗口这次要不要建成透明的。
#[cfg(target_os = "macos")]
fn glass_enabled(label: &str) -> bool {
    GLASS_WINDOWS.contains(&label) && transparent_effect_enabled()
}

/// 给窗口挂系统毛玻璃：macOS 用 NSVisualEffectView 的 Sidebar 材质，Windows 11 用 Mica、
/// Windows 10 退到 Acrylic（Mica 只有 11 才有，apply_mica 在 10 上返回 Err）。
///
/// Linux 没有对应的系统能力（tauri 的 set_window_effects 在 Linux 是空实现），模糊与否
/// 取决于用户的合成器，那边只靠前端 CSS 的半透明。
fn apply_window_effects(window: &WebviewWindow, label: &str) {
    let _ = (window, label);

    #[cfg(any(target_os = "macos", windows))]
    if GLASS_WINDOWS.contains(&label) {
        let enabled = transparent_effect_enabled();
        let label = label.to_string();
        let target = window.clone();
        // 建窗是 HTTP server / 托盘 / 快捷键线程发起的，而 NSVisualEffectView 只能挂在主
        // 线程上（apply_vibrancy 对非主线程直接返回 NotMainThread）。窗口建好后先不可见，
        // 要等前端渲染完才 show，这一趟投递来得及在首帧之前落地。
        let _ = window.run_on_main_thread(move || {
            #[cfg(target_os = "macos")]
            // 关掉时窗口本来就没建成透明的（见 build_window），不用再清一次
            if enabled {
                if let Err(e) = window_vibrancy::apply_vibrancy(
                    &target,
                    window_vibrancy::NSVisualEffectMaterial::Sidebar,
                    None,
                    None,
                ) {
                    warn!("Failed to apply vibrancy to {label}: {e}");
                }
            }

            #[cfg(windows)]
            if enabled {
                let dark = match app_window_theme() {
                    Some(tauri::Theme::Dark) => Some(true),
                    Some(tauri::Theme::Light) => Some(false),
                    _ => None,
                };
                if window_vibrancy::apply_mica(&target, dark).is_err() {
                    if let Err(e) = window_vibrancy::apply_acrylic(&target, None) {
                        warn!("Failed to apply acrylic to {label}: {e}");
                    }
                }
            } else {
                // Windows 的窗口一直是 transparent 的，关掉时得把上一次的效果撤掉
                let _ = window_vibrancy::clear_mica(&target);
                let _ = window_vibrancy::clear_acrylic(&target);
            }
        });
    }
}

/// 显示器可用区域在逻辑坐标系（points）下的边界：(left, top, right, bottom)。
///
/// 用 work_area 而不是 size：后者是整块屏，按它夹取会把窗口推到菜单栏底下或让
/// Dock 压住窗口下沿。
///
/// monitor 给的是物理值（= points × 该屏缩放比），而鼠标位置、builder 的
/// position/inner_size、以及配置里存的窗口位置尺寸全都是 points。多屏下每块屏的
/// 缩放比可能不同（内置 Retina 是 2、外接屏常是 1），所以换算必须用这块屏自己的
/// scale_factor —— 早先把鼠标的 points 直接当物理值和 monitor 混算，在 scale 为 1
/// 的屏上碰巧相等看不出问题，到 Retina 屏上落点就整个偏掉。
fn monitor_logical_bounds(monitor: &Monitor) -> (f64, f64, f64, f64) {
    let scale = monitor.scale_factor();
    let area = monitor.work_area();
    let left = area.position.x as f64 / scale;
    let top = area.position.y as f64 / scale;
    (
        left,
        top,
        left + area.size.width as f64 / scale,
        top + area.size.height as f64 / scale,
    )
}

/// 鼠标当前的位置（逻辑坐标 points —— macOS 下 CGEvent 给的就是 points），
/// 取不到时退回 (0, 0)。
fn current_mouse_position() -> (i32, i32) {
    use mouse_position::mouse_position::Mouse;
    match Mouse::get_mouse_position() {
        Mouse::Position { x, y } => (x, y),
        Mouse::Error => {
            warn!("Mouse position not found, using (0, 0) as default");
            (0, 0)
        }
    }
}

/// 在鼠标所在显示器上居中的初始几何（全程 points）。
fn centered_geometry(size: (f64, f64)) -> InitialGeometry {
    let mouse = current_mouse_position();
    let position = match get_current_monitor(mouse.0, mouse.1) {
        Some(monitor) => {
            let (left, top, right, bottom) = monitor_logical_bounds(&monitor);
            (
                left + (right - left - size.0) / 2.0,
                top + (bottom - top - size.1) / 2.0,
            )
        }
        None => (0.0, 0.0),
    };
    InitialGeometry { position, size }
}

/// 鼠标在翻译窗口内的落点（逻辑像素，相对窗口左上角）。
///
/// 对准源文本输入框的文字起始处，窗口一出来鼠标就在输入区里，抬手就能改写要翻译的
/// 内容；同时也避开了 CardFooter 上的翻译按钮 —— 原来窗口的角是贴着鼠标放的，靠近
/// 屏幕右/下边缘触发翻转时右下角落在鼠标底下，正好压住按钮。
///
/// 数值来自 Translate 窗口布局：纵向是顶部工具条 35 + Card 的 mt 1 + CardBody 的
/// padding 12 = 48；横向是内容区 px-8 + CardBody padding 12 = 20。布局改了要同步。
const CURSOR_ANCHOR: (f64, f64) = (20.0, 48.0);

/// build_window 的结果状态，决定调用方要不要重算尺寸和位置。
#[derive(PartialEq, Clone, Copy)]
enum WindowState {
    /// 本次新建，前端尚未加载
    Created,
    /// 复用了一个隐藏中的窗口，需要重新定位，由前端在收到事件后显示
    Restored,
    /// 复用了当前就在屏幕上的窗口，保持原位
    Visible,
}

/// 复用一个已经在屏幕上的窗口时，把它带到前台。
///
/// 新建的窗口和复用的隐藏窗口都不在这里聚焦：它们由前端渲染完成后自己 show + setFocus
/// （五个窗口的前端都这么做）。建窗阶段全程不碰焦点，划词翻译才能在取词完成前就把窗口
/// 拉起来 —— Verto 一旦到前台，取词读到的就是它自己。
fn focus_if_visible(window: &WebviewWindow, state: WindowState) {
    if state == WindowState::Visible {
        let _ = window.set_focus();
    }
}

// Get monitor where the mouse is currently located
//
// Tauri v2 的 AppHandle 直接提供 monitor 查询（v1 时代只能挂在 Window 上，
// 因此曾靠一个常驻的空白 daemon 窗口来查询），无需任何窗口实例。
fn get_current_monitor(x: i32, y: i32) -> Option<Monitor> {
    info!("Mouse position: {}, {}", x, y);
    let app_handle = APP.get().unwrap();

    match app_handle.monitor_from_point(x as f64, y as f64) {
        Ok(Some(m)) => {
            info!("Current Monitor: {:?}", m);
            Some(m)
        }
        _ => {
            warn!("Current Monitor not found, using primary monitor");
            // 无头会话、部分 Wayland 环境下一块显示器都查不到。启动时预热截图窗口
            // 就会走到这里，unwrap 会让整个应用起不来，所以退化成 None 由调用方兜底。
            app_handle.primary_monitor().ok().flatten()
        }
    }
}

/// 鼠标所在显示器的左上角（逻辑像素）。查不到显示器时退到原点。
fn current_monitor_origin() -> (f64, f64) {
    let mouse = current_mouse_position();
    match get_current_monitor(mouse.0, mouse.1) {
        Some(monitor) => {
            let (left, top, _, _) = monitor_logical_bounds(&monitor);
            (left, top)
        }
        None => (0.0, 0.0),
    }
}

// Creating a window on the mouse monitor
fn build_window(
    label: &str,
    title: &str,
    geometry: Option<InitialGeometry>,
    intent: BuildIntent,
) -> (WebviewWindow, WindowState) {
    let app_handle = APP.get().unwrap();
    let (window, state) = match app_handle.get_webview_window(label) {
        Some(v) => {
            info!("Window existence: {}", label);
            mark_window_active(label);
            // 预热窗口第一次被真正唤起：把当时故意没挂的首屏兜底补上。只有
            // wants_show_fallback 的 label 会被登记，这里不必再判一次。
            if intent == BuildIntent::OnDemand && PRECREATED.lock().unwrap().remove(label) {
                schedule_show_fallback(&v);
            }
            if v.is_visible().unwrap_or(true) {
                // 建窗阶段一律不碰焦点，聚焦交给调用方，理由见 focus_if_visible
                (v, WindowState::Visible)
            } else {
                // 隐藏的窗口还停在上次的位置，由调用方按各自的规则重新摆放。
                // 不在这里 show：交给前端，它才知道 hide_window 之类的配置。
                info!("Restoring hidden window: {}", label);
                (v, WindowState::Restored)
            }
        }
        None => {
            info!("Window not existence, Creating new window: {}", label);
            let (position, size) = match geometry {
                Some(g) => (g.position, Some(g.size)),
                None => {
                    // 只有没给初始几何的窗口（截图窗）才需要现查显示器：落到鼠标
                    // 所在屏的左上角，由调用方随后自己摆放。
                    (current_monitor_origin(), None)
                }
            };

            let mut builder =
                WebviewWindowBuilder::new(app_handle, label, WebviewUrl::App("index.html".into()))
                    .position(position.0, position.1)
                    .title(title)
                    // 窗口建好后先不可见，由前端在内容渲染完成后自己显出来，避免 webview 白底
                    // 在内容加载前先闪一下。异常兜底见下方 schedule_show_fallback，前端崩溃时
                    // 也能让窗口出来。不聚焦的理由见 focus_if_visible。
                    .visible(false)
                    .focused(false)
                    .theme(app_window_theme());

            if let Some((w, h)) = size {
                builder = builder.inner_size(w, h);
            }

            if intent == BuildIntent::Precreate {
                builder = builder.initialization_script(PRECREATE_MARKER);
            }

            // 复用型窗口关闭时只 hide 不 destroy，而 macOS 的 NSWindow 默认被钉在它上次
            // 显示时所在的那个 Space（虚拟桌面）上：切到另一个桌面再按热键，位置算的是
            // 鼠标所在屏没错，show() 却把窗口摆回了原来那个桌面，看上去就是"弹窗永远在
            // 另一个桌面"。加入所有 Space 让复用的窗口跟着当前桌面走。tao 在 macOS 上
            // 映射为 CanJoinAllSpaces、Linux 上走窗管的 stick 请求；Windows 这一端 tao
            // 没实现，改由 move_to_current_desktop 每次唤起时搬一次。
            if REUSABLE_WINDOWS.contains(&label) {
                builder = builder.visible_on_all_workspaces(true);
            }

            #[cfg(target_os = "macos")]
            {
                builder = builder
                    .title_bar_style(tauri::TitleBarStyle::Overlay)
                    .hidden_title(true);
                if glass_enabled(label) {
                    // 毛玻璃层本身就是首帧的底色，不用再铺下面那层不透明底。
                    // macOS 的透明窗口要 app.macOSPrivateApi，见 tauri.macos.conf.json。
                    builder = builder.transparent(true);
                } else {
                    // webview 在窗口显示前不会绘制首帧，show() 那一瞬间露出的是窗口
                    // 自身的背景色 —— macOS 上默认是白的，深色主题下就是一道白闪。
                    // 这里预先铺上主题底色，首帧画出来之前看到的就接近成品。
                    // 只对 macOS 这么做，原因见 theme_background_color。
                    builder = builder.background_color(theme_background_color());
                }
            }
            #[cfg(not(target_os = "macos"))]
            {
                builder = builder.transparent(true).decorations(false);
            }
            let window = builder.build().unwrap();
            apply_window_effects(&window, label);
            #[cfg(target_os = "macos")]
            if REUSABLE_WINDOWS.contains(&label) {
                allow_over_fullscreen(&window);
            }

            if wants_show_fallback(label) {
                // Tauri v2 内置窗口阴影（Windows/macOS 生效，Linux 无操作）
                #[cfg(not(target_os = "linux"))]
                let _ = window.set_shadow(true);

                // 预热窗口本来就该一直隐藏，兜底显示对它没有意义；等它第一次被真正
                // 唤起时再补（见 PRECREATED）。
                match intent {
                    BuildIntent::OnDemand => schedule_show_fallback(&window),
                    BuildIntent::Precreate => {
                        PRECREATED.lock().unwrap().insert(label.to_string());
                    }
                }
            }

            if REUSABLE_WINDOWS.contains(&label) {
                // 只捕获 label，不要捕获窗口本身：回调挂在窗口上，再持一份窗口的
                // clone 就成了自引用，窗口句柄（连同 AppHandle）会一直活到进程结束。
                let label = label.to_string();
                window.on_window_event(move |event| {
                    if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                        // 前端各处的 appWindow.close()（失焦、ESC、关闭按钮）都会走到这里。
                        // 除"立即销毁"外都拦下来只隐藏，保住 WebView 以便下次秒开。
                        if keep_alive_mode() == KeepAliveMode::Immediate {
                            return;
                        }
                        if let Some(w) = APP.get().and_then(|app| app.get_webview_window(&label)) {
                            api.prevent_close();
                            hide_and_schedule_reclaim(&w);
                        }
                    }
                });
            }

            (window, WindowState::Created)
        }
    };

    // Windows 的虚拟桌面只能搬，不能像另两端那样"待在所有桌面上"。这里刻意不看 state：
    // 窗口停在别的桌面时 is_visible() 仍然是 true，而那正是最该搬的情形 —— 不搬的话
    // 紧随其后的 set_focus（见 focus_if_visible）会把用户整个切到那个桌面去。
    #[cfg(windows)]
    if REUSABLE_WINDOWS.contains(&label) {
        move_to_current_desktop(&window);
    }

    // 全屏应用之上：macOS 的全屏应用独占一个 Space，弹窗必须浮到全屏窗口之上才看得见
    // （两者默认同在 Normal 层，FullScreenAuxiliary 只解决"进得去"）；Windows / Linux
    // 的全屏窗口就在当前桌面里，弹窗被激活后本来就在最前，只有全屏窗口自己置顶（游戏、
    // 播放器）时才需要这一层。
    // 只对失焦即关的瞬态弹窗提层，理由见 transient_popup。已经在屏幕上的窗口不动：
    // 用户可能刚用标题栏的图钉取消了置顶。
    // Linux Wayland 没有 keep_above 对应的协议，set_always_on_top 会失败，set_or_warn
    // 记一行日志后退化成不置顶，那边靠合成器窗口规则兜（见 README 的 windowrulev2）。
    if state != WindowState::Visible && transient_popup(label) {
        set_or_warn(&window, "set_always_on_top", window.set_always_on_top(true));
    }

    (window, state)
}

pub fn config_window() {
    let (window, state) = build_window(
        "config",
        "Config",
        Some(centered_geometry((800.0, 600.0))),
        BuildIntent::OnDemand,
    );
    set_or_warn(
        &window,
        "set_min_size",
        window.set_min_size(Some(tauri::LogicalSize::new(800, 400))),
    );
    // 新建的窗口已按 centered_geometry 建到位，不必再算一次；复用已有窗口才需要归位
    if state != WindowState::Created {
        let _ = window.center();
    }
    // macOS 是 Accessory 应用（见 main.rs 的 set_activation_policy），不参与常规激活，
    // 建窗时的 focused(true) 只会 makeKeyAndOrderFront，窗口出得来但不到最前。
    // set_focus 内部额外调 activateIgnoringOtherApps，才能把应用真正带到顶层。
    let _ = window.set_focus();
}

/// 翻译窗口的定位方式：`"mouse"` 跟随鼠标，其余为记住的上次位置。
///
/// 缺省不写回配置（与其它 get_or_init_* 不同）：这一项没设置过时按跟随鼠标处理，
/// 但用户还没在设置里选过，不该替他落一个值。
fn translate_window_position_type() -> String {
    get("translate_window_position")
        .as_ref()
        .and_then(serde_json::Value::as_str)
        .unwrap_or("mouse")
        .to_string()
}

/// 翻译窗口的尺寸（逻辑像素），来自配置。
fn translate_window_size() -> (f64, f64) {
    let width = get_or_init_i64("translate_window_width", 350);
    let height = get_or_init_i64("translate_window_height", 420);
    (width as f64, height as f64)
}

/// 算出翻译窗口该摆在哪（逻辑坐标 points）。
///
/// 跟随鼠标时把窗口摆成「鼠标正好落在源文本输入框里」（见 CURSOR_ANCHOR）；贴近
/// 屏幕边缘放不下时整体平移回屏内，而不是翻到鼠标另一侧 —— 翻转会让锚点彻底失效，
/// 平移只是让落点偏离一些。
fn translate_window_position(
    monitor: Option<&Monitor>,
    mouse: (i32, i32),
    size: (f64, f64),
) -> (f64, f64) {
    if translate_window_position_type() != "mouse" {
        // 前端存这两个值时调过 toLogical，本来就是 points，直接用
        let x = get("translate_window_position_x")
            .and_then(|v| v.as_i64())
            .unwrap_or(0) as f64;
        let y = get("translate_window_position_y")
            .and_then(|v| v.as_i64())
            .unwrap_or(0) as f64;
        return (x, y);
    }

    // 一块显示器都查不到时没有可夹的边界，锚点直接对到鼠标上
    let Some(monitor) = monitor else {
        return (
            mouse.0 as f64 - CURSOR_ANCHOR.0,
            mouse.1 as f64 - CURSOR_ANCHOR.1,
        );
    };
    let (left, top, right, bottom) = monitor_logical_bounds(monitor);

    // 把锚点对到鼠标上，再整体夹回屏幕内。窗口比屏幕还大时 max(left/top) 兜住下界，
    // 保证 clamp 的区间不会反过来。
    let x = (mouse.0 as f64 - CURSOR_ANCHOR.0).clamp(left, (right - size.0).max(left));
    let y = (mouse.1 as f64 - CURSOR_ANCHOR.1).clamp(top, (bottom - size.1).max(top));
    (x, y)
}

/// 取到（或建出）翻译窗口并摆到位。聚焦交给调用方（见 focus_if_visible）—— 划词翻译
/// 要等取词结束才能碰焦点，其余入口拿到窗口就能直接聚焦。
fn translate_window(intent: BuildIntent) -> (WebviewWindow, WindowState) {
    let mouse = current_mouse_position();
    // 先把几何算好再建窗，让窗口一次性落到最终位置和尺寸。这里不能靠
    // window.current_monitor()：窗口还没建出来，而且复用的窗口可能还停在别的屏上。
    let monitor = get_current_monitor(mouse.0, mouse.1);
    let size = translate_window_size();
    let position = translate_window_position(monitor.as_ref(), mouse, size);

    let (window, state) = build_window(
        "translate",
        "Translate",
        Some(InitialGeometry { position, size }),
        intent,
    );
    // 已经在屏幕上的窗口保持原位，只把新文本推过去
    if state == WindowState::Visible {
        return (window, state);
    }
    set_or_warn(&window, "set_skip_taskbar", window.set_skip_taskbar(true));
    // 复用的隐藏窗口还停在上次的位置和尺寸，得摆到本次算出的几何上；
    // 新建的窗口已经建到位，不必再动。
    if state == WindowState::Restored {
        let _ = window.set_size(tauri::LogicalSize::new(size.0, size.1));
        let _ = window.set_position(tauri::LogicalPosition::new(position.0, position.1));
    }

    (window, state)
}

/// 启动时预热翻译窗口，省掉首次划词的 WebView 冷启动（实测约 2 秒，主要花在拉起 webview
/// 进程 + 加载前端）。之后热键唤起复用的就是这份已经就绪的 WebView。
///
/// **只在「关窗行为 = 永久保留」时预热**：另两种模式下预热出来的窗口会闲置到点（延时销毁）
/// 或立刻（立即销毁）被回收，白建一次、白占一段内存 —— 用户选那两项本来就是不要常驻
/// WebView 的意思。
///
/// BuildIntent::Precreate 负责两件事：给前端注入跳过"启动即显示"的标记，以及不挂首屏
/// 兜底（欠的那次兜底记在 PRECREATED 上，第一次真正唤起时补）。
///
/// 建完再登记待回收：永久保留模式下回收线程只是周期性醒来看一眼、不会真销毁
/// （见 KeepAliveMode::Forever），用户中途改成销毁时它能立刻接上。
pub fn precreate_translate_window() {
    if keep_alive_mode() != KeepAliveMode::Forever {
        return;
    }
    // 走正常的建窗路径，预热的和热键唤起拿到的是同一份窗口。位置按当下鼠标算，窗口不可见、
    // 下次唤起还会按新的鼠标位置重摆（state == Restored 分支），算在哪儿都不影响观感。
    let (window, _) = translate_window(BuildIntent::Precreate);
    hide_and_schedule_reclaim(&window);
}

// ============================ 慢操作的在途去重 ============================
//
// 取词和框选截图都很慢（取词实测最长 1.6 秒，截图取决于用户框多久），而触发它们的
// 热键会被连按、也会被系统的按键重复触发。不去重就会并发起多个 osascript /
// screencapture 子进程：前者各自往剪贴板发一遍 Cmd+C 并抢同一个 StringWrapper，
// 后者更糟——多个交互式截图共用同一个输出文件，而"文件是否存在"正是判断截图成功的依据。

static SELECTION_IN_FLIGHT: AtomicBool = AtomicBool::new(false);

/// 取词是否在途。剪贴板监听据此跳过一轮 —— 三端的取词兜底路径都会短暂改写剪贴板
/// 再复原（macOS 的 osascript、Windows 的模拟 Ctrl+C、Linux 的 xdotool），500ms 的
/// 轮询有可能采到中间态，把刚选中的文本再翻译一遍。见 clipboard.rs。
pub fn selection_in_flight() -> bool {
    SELECTION_IN_FLIGHT.load(Ordering::SeqCst)
}
#[cfg(target_os = "macos")]
static CAPTURE_IN_FLIGHT: AtomicBool = AtomicBool::new(false);

/// 起一个后台线程跑 `task`，但同一个 flag 上已有在途任务时直接丢弃本次触发。
/// 标志用 Drop 归还，task panic 也不会把它永久卡在 true。
fn spawn_once(flag: &'static AtomicBool, task: impl FnOnce() + Send + 'static) {
    if flag.swap(true, Ordering::SeqCst) {
        info!("Previous run still in flight, ignoring this trigger");
        return;
    }
    std::thread::spawn(move || {
        struct Guard(&'static AtomicBool);
        impl Drop for Guard {
            fn drop(&mut self) {
                self.0.store(false, Ordering::SeqCst);
            }
        }
        let _guard = Guard(flag);
        task();
    });
}

/// 取选中文本。
///
/// selection crate 三端能力并不对等：macOS 是 AX 属性 → osascript 发 Cmd+C 两级，
/// Windows 是 UIAutomation TextPattern → 模拟 Ctrl+C 两级，而 Linux 只读 X11 PRIMARY /
/// Wayland primary-selection，这一条路走不通就返回空串。不导出主选区的应用
/// （Chromium / Electron 系、部分 GTK4 与 Qt 应用）在 Linux 上因此永远取不到文本，
/// 而调用方只会收到一个空串 —— 用户看到的是翻译窗弹出来但完全空白，没有任何提示。
fn selection_text() -> String {
    let text = selection::get_text();
    if text.trim().is_empty() {
        return selection_fallback();
    }
    text
}

/// macOS / Windows 的第二级兜底在 selection crate 内部就做完了，这里没有可加的东西；
/// 取到空串就是「用户确实没选中任何东西」。
#[cfg(not(target_os = "linux"))]
fn selection_fallback() -> String {
    String::new()
}

/// Linux 的第二级兜底：用 xdotool 发一次 Ctrl+C，从剪贴板取，取完复原剪贴板。
///
/// 只在 X11 / XWayland 下有效 —— xdotool 是 X11 工具，纯 Wayland 合成器下发不出按键，
/// 那种环境仍然取不到文本，退回空串（外部调用方案见 README 的 Wayland 章节）。
/// xdotool 未安装时给一次性提示，不静默失败。
#[cfg(target_os = "linux")]
fn selection_fallback() -> String {
    use tauri_plugin_clipboard_manager::ClipboardExt;

    // Ctrl+C 是异步的：目标应用要自己把数据放上剪贴板，这里只能轮询等。
    const POLL: std::time::Duration = std::time::Duration::from_millis(50);
    const POLL_TIMES: usize = 12;

    let Some(app_handle) = APP.get() else {
        return String::new();
    };
    let clipboard = app_handle.clipboard();
    let saved = clipboard.read_text().ok();

    match std::process::Command::new("xdotool")
        .args(["key", "--clearmodifiers", "ctrl+c"])
        .status()
    {
        Ok(status) if status.success() => {}
        Ok(status) => {
            warn!("xdotool exited with {status}; selection fallback unavailable");
            return String::new();
        }
        Err(err) => {
            warn!("Cannot run xdotool ({err}); selection fallback unavailable");
            notify_selection_fallback_missing(app_handle);
            return String::new();
        }
    }

    let mut picked = String::new();
    for _ in 0..POLL_TIMES {
        std::thread::sleep(POLL);
        if let Ok(current) = clipboard.read_text() {
            if !current.trim().is_empty() && Some(&current) != saved.as_ref() {
                picked = current;
                break;
            }
        }
    }

    // 取词不该顺手改掉用户的剪贴板 —— macOS / Windows 的兜底路径在 selection crate
    // 里也是读旧值、发按键、再写回。saved 为 None（剪贴板本来是空的或读不出来）时
    // 没有可复原的内容，复制来的文本会留在剪贴板上。
    if let Some(saved) = saved {
        if let Err(err) = clipboard.write_text(saved) {
            warn!("Failed to restore clipboard after selection fallback: {err}");
        }
    }
    if picked.trim().is_empty() {
        warn!("Selection fallback via xdotool got nothing");
    }
    picked
}

/// xdotool 缺失只提示一次。整个进程生命周期内一次，避免用户每次空按热键都被打扰；
/// 文案在「确实没选中东西」的情况下读起来也不算错。
#[cfg(target_os = "linux")]
fn notify_selection_fallback_missing(app_handle: &tauri::AppHandle) {
    use tauri_plugin_notification::NotificationExt;

    static NOTIFIED: std::sync::Once = std::sync::Once::new();
    NOTIFIED.call_once(|| {
        if let Err(err) = app_handle
            .notification()
            .builder()
            .title("Selection translate got no text")
            .body(
                "If you did have text selected, install xdotool: Verto can then fall back to \
                 Ctrl+C for apps that do not export the primary selection.",
            )
            .icon("verto")
            .show()
        {
            warn!("Failed to show selection fallback notification: {err}");
        }
    });
}

pub fn selection_translate() {
    // 整段挪到后台线程。取词在 AX 拿不到选区时会回退到 osascript —— 那段 AppleScript
    // 要起子进程、走 System Events、里面还写死了 delay 0.1，实测一次 1.6 秒。而全局热键
    // 回调是 Carbon 装在 GetApplicationEventTarget() 上的，跑在主线程，同步等于把整个
    // UI（已开的窗口、托盘、事件循环）冻住那么久。
    //
    // 建窗与取词并行。两段各约 1.6 秒和 2 秒（WebView 冷启动 + 前端加载），串起来就是
    // 用户实测的 5 秒，而它们之间没有数据依赖：窗口不需要知道文本就能开始加载，文本
    // 通过随后的 new_text 事件送进去。
    //
    // 硬约束是**焦点**，不是顺序：AX 路径读的是系统级 focused element，osascript 回退
    // 路径是给最前台应用发 Cmd+C —— Verto 一旦到前台，两条路径拿到的都会是 Verto
    // 自己。所以建窗全程不碰焦点（build_window 建成 visible(false) + focused(false)，
    // 也不聚焦复用的窗口），聚焦推到取词之后，显示则交给前端收到 new_text 再做。
    //
    // 读取方怎么知道文本还没写进来：见 wait_for_selection_settled。
    //
    // 非主线程建窗是支持的：tauri-runtime-wry 的 send_user_message 会把请求投递给
    // 事件循环并等回执（剪贴板监听那条路径本来就是这么建窗的）。
    spawn_once(&SELECTION_IN_FLIGHT, || {
        let (window, state) = translate_window(BuildIntent::OnDemand);

        let text = selection_text();
        if !text.trim().is_empty() {
            // Write into State
            let Some(app_handle) = APP.get() else { return };
            let wrapper: tauri::State<StringWrapper> = app_handle.state();
            wrapper.0.lock().unwrap().replace_range(.., &text);
        }
        emit_or_warn(&window, "new_text", text);
        // 取词已结束，现在可以安全地聚焦了
        focus_if_visible(&window, state);
    });
}

/// 把 payload 写进共享状态、开翻译窗、投 new_text。
///
/// 三个入口（输入翻译 / 指定文本翻译 / 截图翻译）只差 payload，和输入翻译要不要
/// 重新居中。划词翻译不走这里：它必须先建窗后取词（见 selection_translate）。
fn dispatch_translate(payload: &str, recenter: bool) {
    let app_handle = APP.get().unwrap();
    let state: tauri::State<StringWrapper> = app_handle.state();
    state.0.lock().unwrap().replace_range(.., payload);

    let (window, window_state) = translate_window(BuildIntent::OnDemand);
    focus_if_visible(&window, window_state);
    // 「跟随鼠标」模式下，输入翻译不该跟着鼠标跑，居中更合适
    if recenter && translate_window_position_type() == "mouse" {
        let _ = window.center();
    }
    emit_or_warn(&window, "new_text", payload);
}

pub fn input_translate() {
    dispatch_translate("[INPUT_TRANSLATE]", true);
}

pub fn text_translate(text: String) {
    dispatch_translate(&text, false);
}

pub fn image_translate() {
    dispatch_translate("[IMAGE_TRANSLATE]", false);
}

pub fn recognize_window() {
    let width = get_or_init_i64("recognize_window_width", 800);
    let height = get_or_init_i64("recognize_window_height", 400);
    let size = (width as f64, height as f64);

    // 识别窗口居中显示。同样先算好几何再建窗，避免先落在屏幕角上再 center 的中间态。
    let (window, state) = build_window(
        "recognize",
        "Recognize",
        Some(centered_geometry(size)),
        BuildIntent::OnDemand,
    );
    if state == WindowState::Restored {
        let _ = window.set_size(tauri::LogicalSize::new(size.0, size.1));
        let _ = window.center();
    }
    focus_if_visible(&window, state);
    emit_or_warn(&window, "new_image", "");
}

/// 截图窗口的前端是否已挂载并发出就绪信号。
///
/// 「窗口存在」不等于「前端能收事件」：启动预热建出来的窗口一直是隐藏的，WebView
/// 加载实测约 2 秒，这段时间内 emit new_screenshot 会因为 listener 还没挂上而丢掉，
/// 表现为按了 OCR 热键没有任何反应，要再按一次。
#[cfg(not(target_os = "macos"))]
static SCREENSHOT_READY: AtomicBool = AtomicBool::new(false);

/// 前端就绪之前收到的取图请求，就绪后补发。
#[cfg(not(target_os = "macos"))]
static SCREENSHOT_PENDING: AtomicBool = AtomicBool::new(false);

/// 建（或复用）截图窗口。新建时重置就绪标记，并挂上就绪监听负责补发取图请求。
#[cfg(not(target_os = "macos"))]
fn build_screenshot_window(intent: BuildIntent) -> (WebviewWindow, WindowState) {
    let (window, state) = build_window("screenshot", "Screenshot", None, intent);
    if state == WindowState::Created {
        SCREENSHOT_READY.store(false, Ordering::SeqCst);
        // 上一个窗口被回收时可能留下没兑现的取图请求；不清掉的话新窗口一就绪就会
        // 无缘无故弹出全屏遮罩。请求是在本函数返回之后才登记的，这里清是安全的。
        SCREENSHOT_PENDING.store(false, Ordering::SeqCst);
        // 只按 label 回查窗口，不捕获窗口本身，理由见 build_window 里的同类说明
        window.once("screenshot_ready", |_| {
            SCREENSHOT_READY.store(true, Ordering::SeqCst);
            if SCREENSHOT_PENDING.swap(false, Ordering::SeqCst) {
                if let Some(w) = APP
                    .get()
                    .and_then(|app| app.get_webview_window("screenshot"))
                {
                    let _ = w.emit("new_screenshot", ());
                }
            }
        });
    }
    (window, state)
}

/// 通知截图窗口重新取图。前端还没就绪就先记下，等 screenshot_ready 到了再补发。
#[cfg(not(target_os = "macos"))]
fn request_new_screenshot(window: &WebviewWindow) {
    if SCREENSHOT_READY.load(Ordering::SeqCst) {
        let _ = window.emit("new_screenshot", ());
    } else {
        SCREENSHOT_PENDING.store(true, Ordering::SeqCst);
    }
}

#[cfg(not(target_os = "macos"))]
fn screenshot_window() -> WebviewWindow {
    // 截图窗口随后要 set_fullscreen，初始几何交给默认值即可
    let (window, state) = build_screenshot_window(BuildIntent::OnDemand);
    focus_if_visible(&window, state);

    set_or_warn(&window, "set_skip_taskbar", window.set_skip_taskbar(true));
    // 复用的窗口还全屏停在上一次那块屏上，而 set_fullscreen(true) 对已经全屏的窗口
    // 是空操作 —— 多屏下遮罩和抓图都会落回上次那块屏。先退出全屏挪到鼠标所在屏。
    if state != WindowState::Created {
        let (left, top) = current_monitor_origin();
        let _ = window.set_fullscreen(false);
        let _ = window.set_position(tauri::LogicalPosition::new(left, top));
    }
    // 函数本身已是 cfg(not(macos))，这里不必也不能再按平台分叉
    set_or_warn(&window, "set_fullscreen", window.set_fullscreen(true));

    set_or_warn(&window, "set_always_on_top", window.set_always_on_top(true));
    // 三种状态都要重新取图：Visible（遮罩还在屏幕上时又按了另一个 OCR 热键）不重取
    // 就会拿上一张旧截图去框选。
    request_new_screenshot(&window);
    window
}

/// 启动时预热截图窗口（仅非 macOS 有此窗口）。
///
/// 首次 OCR 的 WebView 冷启动实测约 2 秒，主要花在拉起整套 webview 进程 + 加载前端。
/// 启动时提前把窗口建出来（隐藏、不取图），让前端在后台加载完；之后首次 OCR 直接
/// 复用这份就绪的 WebView，只剩抓图那几百毫秒。预热窗口按 keep-alive 时长回收：
/// 一直不用的话内存到点回落，用了就走正常复用循环。
pub fn precreate_screenshot_window() {
    #[cfg(not(target_os = "macos"))]
    {
        // 立即销毁模式下用户明确不要常驻 WebView，预热会建了又立刻被回收，跳过
        if keep_alive_mode() == KeepAliveMode::Immediate {
            return;
        }
        // 走 build_screenshot_window 而不是裸 build_window：预热窗口同样要挂就绪
        // 监听，否则首次 OCR 的取图事件会在前端挂载前发出去而丢掉。
        let (window, _) = build_screenshot_window(BuildIntent::Precreate);
        // 回收时长/模式跟随「关窗行为」配置（window_keep_alive_mode / _timeout）：
        // timeout 模式闲置到点回收，forever 模式常驻，immediate 模式上面已跳过
        hide_and_schedule_reclaim(&window);
    }
}

/// 截图窗口当前挂着的 success 监听。复用后同一个窗口可能残留上一次未触发的监听，
/// 不摘掉的话下次 success 会同时命中新旧多个回调，错开识别/截图翻译两条路径。
#[cfg(not(target_os = "macos"))]
static SCREENSHOT_SUCCESS_LISTENER: Lazy<Mutex<Option<tauri::EventId>>> =
    Lazy::new(|| Mutex::new(None));

/// 框选截图，成功后调用 `on_captured`。识别和截图翻译只差这个回调。
///
/// macOS 用系统自带的 screencapture；其余平台用自绘的截图窗口。
fn capture_screen_then(on_captured: fn()) {
    #[cfg(target_os = "macos")]
    {
        // screencapture -i 一直阻塞到用户框完或按 ESC，可能是好几秒。热键回调和托盘
        // 菜单回调都在主线程，同步等会把 UI 冻住整个框选过程，所以丢后台线程。
        // 后续的建窗从非主线程发起没问题，见 selection_translate 的说明。
        spawn_once(&CAPTURE_IN_FLIGHT, move || {
            let app_cache_dir_path = crate::paths::screenshot_cut_path();
            let path = crate::paths::to_plain_string(&app_cache_dir_path);
            info!("Screenshot path: {}", path);
            // 先删除旧截图：screencapture 在用户按 ESC 取消或直接点击不拖拽时，
            // 退出码仍是 0 但不会写文件。若不删除旧文件，无法区分"本次截了图"与
            // "用户取消后残留的上次截图"，会导致重复识别上次的截图。
            let _ = fs::remove_file(&app_cache_dir_path);
            let _ = std::process::Command::new("/usr/sbin/screencapture")
                .arg("-i")
                .arg("-r")
                .arg(path)
                .output();
            // 用文件存在性判断而非退出码：实测 screencapture ESC 取消时退出码为 0 但不写文件，
            // 只有真正截图成功才会生成。进程起不来同样落到 else，不必再判一次 is_ok。
            if app_cache_dir_path.exists() {
                on_captured();
            } else {
                warn!("screencapture cancelled, no file written");
            }
        });
    }
    #[cfg(not(target_os = "macos"))]
    {
        let window = screenshot_window();
        let window_ = window.clone();
        // 复用后窗口可能残留上次未触发的监听，先摘掉再挂新的，避免 success 命中旧回调
        if let Some(prev) = SCREENSHOT_SUCCESS_LISTENER.lock().unwrap().take() {
            let _ = window.unlisten(prev);
        }
        // 回调里不回写静态：并发触发时会把后一次注册的 id 抹成 None，导致下次
        // take() 摘不到监听而两个回调同时活着。摘旧监听由上面的 take() 负责，
        // 对已自摘的 id 再 unlisten 一次是空操作。
        let id = window.listen("success", move |event| {
            on_captured();
            window_.unlisten(event.id())
        });
        *SCREENSHOT_SUCCESS_LISTENER.lock().unwrap() = Some(id);
    }
}

pub fn ocr_recognize() {
    capture_screen_then(recognize_window);
}

pub fn ocr_translate() {
    capture_screen_then(image_translate);
}

#[tauri::command(async)]
pub fn updater_window() {
    let (window, state) = build_window(
        "updater",
        "Updater",
        Some(centered_geometry((600.0, 400.0))),
        BuildIntent::OnDemand,
    );
    set_or_warn(
        &window,
        "set_min_size",
        window.set_min_size(Some(tauri::LogicalSize::new(600, 400))),
    );
    if state != WindowState::Created {
        let _ = window.center();
    }
    focus_if_visible(&window, state);
}
