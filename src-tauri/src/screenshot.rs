use log::info;
use image::ImageEncoder;

// 整屏抓图 + PNG 编码是几百毫秒量级的活，必须带 (async) 才能下 UI 线程，
// 再用 in_place 把 tokio worker 让出去（原因见 cmd.rs 顶部与 blocking.rs 的说明）。
#[tauri::command(async)]
pub fn screenshot(x: i32, y: i32) -> Result<(), String> {
    crate::blocking::in_place(|| screenshot_inner(x, y))
}

fn screenshot_inner(x: i32, y: i32) -> Result<(), String> {
    use xcap::Monitor;
    info!("Screenshot screen with position: x={}, y={}", x, y);

    let path = crate::paths::screenshot_path();
    // 先删旧图。抓不到图时若留着上一次的文件，前端那边 ?v= 会击穿缓存把旧截图当成
    // 新的显示出来，用户在过期画面上框选，全程没有任何报错。
    let _ = std::fs::remove_file(&path);

    let monitors = Monitor::all().map_err(|e| format!("list monitors failed: {e}"))?;
    for monitor in &monitors {
        info!(
            "Monitor: {} ({}, {})",
            monitor.name().unwrap_or_default(),
            monitor.x().unwrap_or_default(),
            monitor.y().unwrap_or_default()
        );
    }
    let monitor = monitors
        .into_iter()
        .find(|m| m.x().unwrap_or_default() == x && m.y().unwrap_or_default() == y)
        .ok_or_else(|| format!("no monitor found at ({x}, {y})"))?;

    let image = monitor
        .capture_image()
        .map_err(|e| format!("capture image failed: {e}"))?;
    // image.save() 走 PNG 默认 Adaptive filter，2560x1440 全屏图编码实测 ~2s；
    // 截图这类自然图像用 filter 压缩收益极小，换成便宜的 Sub filter 快一个量级
    let (width, height) = image.dimensions();
    // 先编到内存再一次性落盘：PNG 编码器按扫描行写出，直接给 File 会退化成成千上万次
    // 小 write 系统调用；同时也让写盘失败能真正报出来（BufWriter 在 drop 里静默吞掉）。
    let mut buf = Vec::new();
    image::codecs::png::PngEncoder::new_with_quality(
        &mut buf,
        image::codecs::png::CompressionType::Fast,
        image::codecs::png::FilterType::Sub,
    )
    .write_image(
        image.as_raw(),
        width,
        height,
        image::ExtendedColorType::Rgba8,
    )
    .map_err(|e| format!("encode png failed: {e}"))?;
    std::fs::write(&path, &buf).map_err(|e| format!("write screenshot failed: {e}"))
}
