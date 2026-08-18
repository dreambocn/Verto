use lingua::{Language, LanguageDetector, LanguageDetectorBuilder};
use once_cell::sync::Lazy;

/// 参与检测的语言。必须和 Cargo.toml 里 lingua 打开的 feature 一一对应 ——
/// 少写一个，那门语言就永远检测不出来（早先这里漏了 Ukrainian，乌克兰语一律
/// 被判成俄语，而下面的 match 里那条 `Ukrainian` 分支成了死代码）。
const LANGUAGES: &[Language] = &[
    Language::Chinese,
    Language::Japanese,
    Language::English,
    Language::Korean,
    Language::French,
    Language::Spanish,
    Language::German,
    Language::Russian,
    Language::Italian,
    Language::Portuguese,
    Language::Turkish,
    Language::Arabic,
    Language::Vietnamese,
    Language::Thai,
    Language::Indonesian,
    Language::Malay,
    Language::Hindi,
    Language::Mongolian,
    Language::Bokmal,
    Language::Nynorsk,
    Language::Persian,
    Language::Ukrainian,
];

/// 检测器本身很便宜（实测重建一次约 17µs），贵的是**第一次检测**——那时 lingua 才把
/// 22 门语言的 n-gram 模型加载进静态缓存，实测 630ms。所以共用一个实例的意义不在
/// 省构造开销，而在于让预热和实际检测走同一条路，确保那 630ms 只发生在预热线程里。
static DETECTOR: Lazy<LanguageDetector> =
    Lazy::new(|| LanguageDetectorBuilder::from_languages(LANGUAGES).build());

/// 预热语言模型。必须在后台线程调用：这一下要 630ms，压在 setup() 的主线程上
/// 就是白白多 0.6 秒启动时间。
pub fn init_lang_detect() {
    std::thread::spawn(|| {
        let _ = DETECTOR.detect_language_of("Hello Language");
    });
}

// 带 (async)：模型未预热时首次检测要 630ms，不能落在 UI 线程上（见 main.rs 的说明）
#[tauri::command(async)]
pub fn lang_detect(text: &str) -> Result<&str, ()> {
    crate::blocking::in_place(|| lang_detect_inner(text))
}

fn lang_detect_inner(text: &str) -> Result<&'static str, ()> {
    // 预热之后单次检测约 100µs。但用户把检测引擎切成 local 又没重启时，
    // init_lang_detect 没跑过，第一次调用会在这里承担那 630ms —— 所以不能同步执行，
    // 而且要用 in_place 让出 tokio worker（见 src/blocking.rs）。
    if let Some(lang) = DETECTOR.detect_language_of(text) {
        match lang {
            Language::Chinese => Ok("zh_cn"),
            Language::Japanese => Ok("ja"),
            Language::English => Ok("en"),
            Language::Korean => Ok("ko"),
            Language::French => Ok("fr"),
            Language::Spanish => Ok("es"),
            Language::German => Ok("de"),
            Language::Russian => Ok("ru"),
            Language::Italian => Ok("it"),
            Language::Portuguese => Ok("pt_pt"),
            Language::Turkish => Ok("tr"),
            Language::Arabic => Ok("ar"),
            Language::Vietnamese => Ok("vi"),
            Language::Thai => Ok("th"),
            Language::Indonesian => Ok("id"),
            Language::Malay => Ok("ms"),
            Language::Hindi => Ok("hi"),
            Language::Mongolian => Ok("mn_cy"),
            Language::Bokmal => Ok("nb_no"),
            Language::Nynorsk => Ok("nn_no"),
            Language::Persian => Ok("fa"),
            Language::Ukrainian => Ok("uk"),
        }
    } else {
        return Ok("en");
    }
}

#[cfg(test)]
mod tests {
    use super::lang_detect;

    #[test]
    fn detects_english() {
        let text = "This is a clearly written English sentence used for language detection.";
        assert_eq!(lang_detect(text), Ok("en"));
    }

    #[test]
    fn detects_chinese() {
        let text = "这是一段用于语言检测的中文文本，内容足够清晰明确。";
        assert_eq!(lang_detect(text), Ok("zh_cn"));
    }

    #[test]
    fn empty_or_unknown_falls_back_to_english() {
        assert_eq!(lang_detect(""), Ok("en"));
    }

    // 乌克兰语曾因为不在检测列表里而被判成俄语
    #[test]
    fn detects_ukrainian_not_russian() {
        let text = "Це речення українською мовою, написане для перевірки визначення мови.";
        assert_eq!(lang_detect(text), Ok("uk"));
    }
}
