use log::info;
use image::ImageEncoder;

// 整屏抓图 + PNG 编码是几百毫秒量级的活，必须带 (async) 才能下 UI 线程，
// 再用 in_place 把 tokio worker 让出去（原因见 cmd.rs 顶部与 blocking.rs 的说明）。
#[tauri::command(async)]
pub fn screenshot(x: i32, y: i32) {
    crate::blocking::in_place(|| screenshot_inner(x, y))
}

fn screenshot_inner(x: i32, y: i32) {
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
            let app_cache_dir_path = crate::paths::screenshot_path();
            let image = monitor.capture_image().unwrap();
            // image.save() 走 PNG 默认 Adaptive filter，2560x1440 全屏图编码实测 ~2s；
            // 截图这类自然图像用 filter 压缩收益极小，换成便宜的 Sub filter 快一个量级
            let (width, height) = image.dimensions();
            let file = std::fs::File::create(&app_cache_dir_path).unwrap();
            let encoder = image::codecs::png::PngEncoder::new_with_quality(
                file,
                image::codecs::png::CompressionType::Fast,
                image::codecs::png::FilterType::Sub,
            );
            encoder
                .write_image(
                    image.as_raw(),
                    width,
                    height,
                    image::ExtendedColorType::Rgba8,
                )
                .unwrap();
            break;
        }
    }
}
