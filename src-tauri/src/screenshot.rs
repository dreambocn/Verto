use log::info;

// 整屏抓图 + PNG 编码是几百毫秒量级的活，必须带 (async) 才能下 UI 线程，
// 再用 in_place 把 tokio worker 让出去（原因见 cmd.rs 顶部与 blocking.rs 的说明）。
#[tauri::command(async)]
pub fn screenshot(x: i32, y: i32) {
    crate::blocking::in_place(|| screenshot_inner(x, y))
}

fn screenshot_inner(x: i32, y: i32) {
    use crate::APP;
    use dirs::cache_dir;
    use std::fs;
    use xcap::Monitor;
    info!("Screenshot screen with position: x={}, y={}", x, y);
    let monitors = Monitor::all().unwrap();
    for monitor in monitors {
        info!(
            "Monitor: {} ({}, {})",
            monitor.name().unwrap_or_default(),
            monitor.x().unwrap_or_default(),
            monitor.y().unwrap_or_default()
        );
        if monitor.x().unwrap_or_default() == x && monitor.y().unwrap_or_default() == y {
            let handle = APP.get().unwrap();
            let mut app_cache_dir_path = cache_dir().expect("Get Cache Dir Failed");
            app_cache_dir_path.push(&handle.config().identifier);
            if !app_cache_dir_path.exists() {
                // 创建目录
                fs::create_dir_all(&app_cache_dir_path).expect("Create Cache Dir Failed");
            }
            app_cache_dir_path.push("pot_screenshot.png");

            let image = monitor.capture_image().unwrap();
            image.save(&app_cache_dir_path).unwrap();
            break;
        }
    }
}
