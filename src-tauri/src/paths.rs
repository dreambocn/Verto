//! 应用缓存目录与截图临时文件的路径。
//!
//! 这几个路径原来在 cmd.rs / screenshot.rs / system_ocr.rs / window.rs 里各拼一遍，
//! 共 9 处，而各处对「要不要先把目录建出来」的处理并不一致（截图窗口和 macOS 的
//! screencapture 分支建，读取方不建），文件名字符串也各写各的。改一处到不了其余几处。

use std::path::{Path, PathBuf};

use crate::APP;

/// 整屏截图的落点：截图窗口 / screencapture 写它，cut_image 读它。
const SCREENSHOT_FILE: &str = "pot_screenshot.png";

/// 裁剪后的截图：OCR、复制图片、取 base64 都读它。
const SCREENSHOT_CUT_FILE: &str = "pot_screenshot_cut.png";

/// 应用缓存目录，并确保它存在。
///
/// 建目录失败不 panic：真正的失败会在随后的读写上报出带路径的错误，
/// 比在这里 expect 掉整个进程有用。
pub fn app_cache_dir() -> PathBuf {
    let identifier = APP
        .get()
        .map(|app| app.config().identifier.clone())
        .unwrap_or_default();
    let dir = dirs::cache_dir()
        .expect("Get Cache Dir Failed")
        .join(identifier);
    let _ = std::fs::create_dir_all(&dir);
    dir
}

pub fn screenshot_path() -> PathBuf {
    app_cache_dir().join(SCREENSHOT_FILE)
}

pub fn screenshot_cut_path() -> PathBuf {
    app_cache_dir().join(SCREENSHOT_CUT_FILE)
}

/// 路径转字符串，并去掉 Windows 的 `\\?\` 扩展长度前缀。
///
/// 交给外部进程（tesseract）和 WinRT 的 StorageFile 时必须去掉，它们不认这个前缀。
/// Linux 的系统 OCR 不经过这条路径，本平台视为死代码。
#[cfg_attr(target_os = "linux", allow(dead_code))]
pub fn to_plain_string(path: &Path) -> String {
    path.to_string_lossy().replace("\\\\?\\", "")
}
