/// 系统 OCR 入口。三个平台的实现在下面各自的 `system_ocr_inner`，
/// 这层壳只负责「让出 tokio worker」—— 系统 OCR / tesseract 子进程都是秒级的活，
/// 详见 src/blocking.rs。原来这层壳按平台写了三遍，内容一模一样。
#[tauri::command(async)]
pub fn system_ocr(app_handle: tauri::AppHandle, lang: &str) -> Result<String, String> {
    crate::blocking::in_place(|| system_ocr_inner(app_handle, lang))
}

#[cfg(target_os = "windows")]
fn system_ocr_inner(_app_handle: tauri::AppHandle, lang: &str) -> Result<String, String> {
    use windows::core::HSTRING;
    use windows::Globalization::Language;
    use windows::Graphics::Imaging::BitmapDecoder;
    use windows::Media::Ocr::OcrEngine;
    use windows::Storage::{FileAccessMode, StorageFile};

    let app_cache_dir_path = crate::paths::screenshot_cut_path();

    let path = crate::paths::to_plain_string(&app_cache_dir_path);

    // 这条链路原来通篇 unwrap：截图文件不存在（用户取消框选，或 cut_image 因越界
    // 提前 return）就直接 panic 在 tokio worker 上，前端 invoke 的 Promise 永久
    // pending，识别窗卡在 loading 且看不到任何原因。macOS 与 Linux 两个分支都是
    // 返回 Err 让前端能显示，这里跟它们对齐。
    let to_err = |e: windows::core::Error| e.to_string();

    let file = StorageFile::GetFileFromPathAsync(&HSTRING::from(path))
        .map_err(to_err)?
        .get()
        .map_err(to_err)?;

    let stream = file
        .OpenAsync(FileAccessMode::Read)
        .map_err(to_err)?
        .get()
        .map_err(to_err)?;

    let bitmap =
        BitmapDecoder::CreateWithIdAsync(BitmapDecoder::PngDecoderId().map_err(to_err)?, &stream)
            .map_err(to_err)?
            .get()
            .map_err(to_err)?;

    let bitmap = bitmap
        .GetSoftwareBitmapAsync()
        .map_err(to_err)?
        .get()
        .map_err(to_err)?;

    let engine = match lang {
        "auto" => OcrEngine::TryCreateFromUserProfileLanguages(),
        _ => {
            if let Ok(language) = Language::CreateLanguage(&HSTRING::from(lang)) {
                OcrEngine::TryCreateFromLanguage(&language)
            } else {
                return Err("Language Error".to_string());
            }
        }
    };

    match engine {
        Ok(v) => Ok(v
            .RecognizeAsync(&bitmap)
            .map_err(to_err)?
            .get()
            .map_err(to_err)?
            .Text()
            .map_err(to_err)?
            .to_string_lossy()),
        Err(e) => {
            if e.to_string().contains("0x00000000") {
                Err("Language package not installed!\n\nSee: https://learn.microsoft.com/zh-cn/windows/powertoys/text-extractor#supported-languages".to_string())
            } else {
                Err(e.to_string())
            }
        }
    }
}

#[cfg(target_os = "macos")]
fn system_ocr_inner(app_handle: tauri::AppHandle, lang: &str) -> Result<String, String> {
    let app_cache_dir_path = crate::paths::screenshot_cut_path();

    use tauri::path::BaseDirectory;
    use tauri::Manager;
    let arch = std::env::consts::ARCH;
    let bin_path = match app_handle.path().resolve(
        format!("resources/ocr-{arch}-apple-darwin"),
        BaseDirectory::Resource,
    ) {
        Ok(v) => v,
        Err(_) => return Err("Failed to resolve ocr binary".to_string()),
    };

    // 确保 OCR 二进制有可执行位。原来每次识别都 fork 一个 chmod 子进程；改成直接改
    // 权限位、且只在首次识别时做一次。失败不阻断：bundle 可能在只读卷上，而打包出来的
    // 资源权限通常本来就是对的，真不可执行的话下面起进程时会报出明确错误。
    static ENSURE_EXECUTABLE: std::sync::Once = std::sync::Once::new();
    ENSURE_EXECUTABLE.call_once(|| {
        use std::os::unix::fs::PermissionsExt;
        if let Ok(metadata) = std::fs::metadata(&bin_path) {
            let mut permissions = metadata.permissions();
            if permissions.mode() & 0o111 == 0 {
                permissions.set_mode(permissions.mode() | 0o755);
                let _ = std::fs::set_permissions(&bin_path, permissions);
            }
        }
    });

    let output = match std::process::Command::new(bin_path)
        .arg(app_cache_dir_path.to_str().unwrap())
        .arg(lang)
        .output()
    {
        Ok(v) => v,
        Err(e) => return Err(e.to_string()),
    };

    if output.status.success() {
        let content = String::from_utf8(output.stdout).unwrap_or_default();
        Ok(content)
    } else {
        let content = String::from_utf8(output.stderr).unwrap_or_default();
        Err(content)
    }
}

#[cfg(target_os = "linux")]
fn system_ocr_inner(_app_handle: tauri::AppHandle, lang: &str) -> Result<String, String> {
    let app_cache_dir_path = crate::paths::screenshot_cut_path();
    let mut args = ["", ""];
    if lang != "auto" {
        args = ["-l", lang];
    }

    let output = match std::process::Command::new("tesseract")
        .arg(app_cache_dir_path.to_str().unwrap())
        .arg("stdout")
        .args(args)
        .output()
    {
        Ok(v) => v,
        Err(e) => {
            if e.to_string().contains("os error 2") {
                return Err("Tesseract not installed!".to_string());
            }
            return Err(e.to_string());
        }
    };
    if output.status.success() {
        let content = String::from_utf8(output.stdout).unwrap_or_default();
        Ok(content)
    } else {
        let content = String::from_utf8(output.stderr).unwrap_or_default();

        if content.contains("data") {
            if lang == "auto" {
                return Err(
                    "Language data not installed!\nPlease try install tesseract-ocr-eng"
                        .to_string(),
                );
            } else {
                return Err(format!(
                    "Language data not installed!\nPlease try install tesseract-ocr-{lang}"
                ));
            }
        }
        Err(content)
    }
}
