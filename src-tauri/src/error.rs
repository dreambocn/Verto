// create the error type that represents all errors possible in our program
#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error(transparent)]
    Io(#[from] std::io::Error),
    // 必须带 Send + Sync：`#[tauri::command(async)]` 会把命令包进 async block 交给
    // 线程池，返回值得能跨线程送。裸的 `Box<dyn Error>` 不满足，整个 Error 就不是 Send，
    // 任何返回它的命令都没法改成异步执行。
    // clippy 的 enum_variant_names 嫌它和 enum 同名。这是兜底的装箱错误，
    // 改名要连带改 23 处调用点，为一条纯命名 lint 不值当，就地放行。
    #[allow(clippy::enum_variant_names)]
    #[error(transparent)]
    Error(#[from] Box<dyn std::error::Error + Send + Sync>),
    #[error(transparent)]
    Dav(#[from] reqwest_dav::Error),
    // reqwest_dav 0.2 起复用 reqwest 0.12，其 re_exports::reqwest::Error 与下方
    // Reqwest(reqwest::Error) 同类型，故不再单列 DavRe（否则 From 实现冲突）
    #[error(transparent)]
    Serde(#[from] serde_json::Error),
    #[error(transparent)]
    Zip(#[from] zip::result::ZipError),
    #[error(transparent)]
    WalkDir(#[from] walkdir::Error),
    #[error(transparent)]
    Tauri(#[from] tauri::Error),
    #[error(transparent)]
    StripPrefix(#[from] std::path::StripPrefixError),
    #[error(transparent)]
    Arboard(#[from] arboard::Error),
    #[error(transparent)]
    Image(#[from] image::ImageError),
    #[error(transparent)]
    Selection(#[from] font_kit::error::SelectionError),
    #[error(transparent)]
    Reqwest(#[from] reqwest::Error),
}

// we must manually implement serde::Serialize
impl serde::Serialize for Error {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::ser::Serializer,
    {
        serializer.serialize_str(self.to_string().as_ref())
    }
}
